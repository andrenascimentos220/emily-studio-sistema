import { aplicar, compor, escalar, fotoParaSaida, inverter, retanguloMarca, tamanhoSaida, type Matriz, type Tamanho } from "./geometria";
import type { Pixels } from "./limpeza";
import { lumaDaLogo, type Area, type Mascara } from "./mascara";
import { FRAG_BILATERAL, FRAG_FINAL, FRAG_GAUSS, FRAG_MARCA, VERT_FINAL, VERT_MARCA, VERT_PASSE } from "./shaders";
import type { Estado, EstiloLogo } from "./tipos";
import { uniformsDeAjustes } from "./uniforms";

// Motor WebGL2. Guarda só referências ao que veio de fora (foto, máscara, logo): se o iOS derrubar o
// contexto com o app em segundo plano, tudo é recriado a partir delas.

export class SemWebGL extends Error {}

export interface Quadro {
  estado: Estado;
  /** Saída (px da foto) → px do canvas. */
  saidaParaDestino: Matriz;
  /** false = foto inteira, sem recortar (aba Recorte). */
  comCorte: boolean;
  /** true na tela (fora da foto fica transparente); false no arquivo. */
  recortar: boolean;
  original?: boolean;
  verMascara?: boolean;
}

interface Programa {
  p: WebGLProgram;
  u: (nome: string) => WebGLUniformLocation | null;
}

interface Alvo extends Tamanho {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

// Lado das bases. Iguais na prévia e na exportação: o mesmo desfoque nos dois.
const LADO_PELE = 800;
const LADO_MEDIA = 400;
const LADO_AMPLA = 200;

const BRANCO = [1, 1, 1];
const GRAFITE = [0.12, 0.1, 0.11];
const TINTA: Record<EstiloLogo, number[]> = { original: [0, 0, 0, 0], clara: [...BRANCO, 1], escura: [...GRAFITE, 1] };

const mat3 = (m: Matriz) => new Float32Array([m.a, m.b, 0, m.c, m.d, 0, m.e, m.f, 1]);

export class Motor {
  readonly canvas: HTMLCanvasElement;
  readonly ladoMax: number;
  private gl: WebGL2RenderingContext;
  private programas = new Map<string, Programa>();
  private flutuante = false;
  private foto: HTMLCanvasElement | null = null;
  /** Foto sem as limpezas, para o "antes". null = igual a `foto`. */
  private antes: HTMLCanvasElement | null = null;
  private mascara: Mascara | null = null;
  private logo: HTMLCanvasElement | null = null;
  private texFoto: WebGLTexture | null = null;
  private texAntes: WebGLTexture | null = null;
  private logoClara = true;
  private texMascara: WebGLTexture | null = null;
  private texLogo: WebGLTexture | null = null;
  private bases: { pele: Alvo; fina: Alvo; media: Alvo; ampla: Alvo } | null = null;
  private basesProntas = false;
  private raioPronto = -1;
  private perdido = false;
  private descartado = false;
  private pulso = false;

  constructor(canvas: HTMLCanvasElement, private aoVoltar?: () => void, private aoCair?: () => void) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) throw new SemWebGL("WebGL2 indisponível");
    this.canvas = canvas;
    this.gl = gl;
    this.ladoMax = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    canvas.addEventListener("webglcontextlost", this.aoPerder);
    canvas.addEventListener("webglcontextrestored", this.aoRestaurar);
    this.preparar();
  }

  private aoPerder = (e: Event) => {
    e.preventDefault(); // sem isto o navegador não devolve o contexto
    this.perdido = true;
    if (!this.descartado) this.aoCair?.();
  };

  private aoRestaurar = () => {
    if (this.descartado) return;
    this.perdido = false;
    this.programas.clear();
    this.texFoto = this.texAntes = this.texMascara = this.texLogo = null;
    this.bases = null;
    this.raioPronto = -1;
    this.preparar();
    if (this.foto) this.enviarFoto();
    if (this.mascara) this.definirMascara(this.mascara);
    if (this.logo) this.definirLogo(this.logo);
    this.aoVoltar?.();
  };

  private preparar() {
    const { gl } = this;
    this.flutuante = !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
    if (this.flutuante) {
      // A extensão existir não garante o framebuffer: confere num alvo de 4 px.
      const t = this.novoAlvo({ w: 4, h: 4 });
      this.flutuante = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      this.apagarAlvo(t);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.bindVertexArray(gl.createVertexArray()); // os vértices vêm de gl_VertexID
  }

  private programa(nome: string, vert: string, frag: string): Programa {
    const pronto = this.programas.get(nome);
    if (pronto) return pronto;
    const { gl } = this;
    const p = gl.createProgram();
    for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, fonte);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join(" ");
      throw new SemWebGL(`shader ${nome}: ${logs || gl.getProgramInfoLog(p)}`);
    }
    const locais = new Map<string, WebGLUniformLocation | null>();
    const prog: Programa = {
      p,
      u: (n) => {
        if (!locais.has(n)) locais.set(n, gl.getUniformLocation(p, n));
        return locais.get(n)!;
      },
    };
    this.programas.set(nome, prog);
    return prog;
  }

  private novaTextura(minFiltro: number): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFiltro);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private novoAlvo(t: Tamanho, formato = this.flutuante ? this.gl.RGBA16F : this.gl.RGBA8): Alvo {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    const tex = this.novaTextura(gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, formato, t.w, t.h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { ...t, tex, fbo };
  }

  private apagarAlvo(a: Alvo) {
    this.gl.deleteFramebuffer(a.fbo);
    this.gl.deleteTexture(a.tex);
  }

  /** Foto de trabalho, já em pé. O canvas precisa continuar vivo enquanto o motor existir. */
  definirFoto(foto: HTMLCanvasElement, antes: HTMLCanvasElement | null = null) {
    this.foto = foto;
    this.antes = antes;
    if (!this.perdido) this.enviarFoto();
  }

  /** Reenvia só o pedaço limpo. O canvas da foto já precisa ter os mesmos pixels (contexto perdido). */
  atualizarFoto(p: Pixels, a: Area) {
    if (!this.texFoto || this.perdido) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texFoto);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, p.w);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, a.x, a.y, a.w, a.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(p.dados.buffer, p.dados.byteOffset, p.dados.byteLength), (a.y * p.w + a.x) * 4);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.basesProntas = false; // o ponto escuro ainda está nos desfoques
  }

  private texturaDe(foto: HTMLCanvasElement): WebGLTexture {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    const t = this.novaTextura(gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, foto);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  private enviarFoto() {
    const { gl } = this;
    gl.deleteTexture(this.texFoto);
    gl.deleteTexture(this.texAntes);
    this.texAntes = null; // só é enviada se alguém pedir o "antes"
    this.texFoto = this.texturaDe(this.foto!);
    if (this.bases) Object.values(this.bases).forEach((b) => this.apagarAlvo(b));
    this.bases = null;
    this.raioPronto = -1;
  }

  definirMascara(m: Mascara) {
    this.mascara = m;
    if (this.perdido) return;
    const { gl } = this;
    gl.deleteTexture(this.texMascara);
    gl.activeTexture(gl.TEXTURE0);
    this.texMascara = this.novaTextura(gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.w, m.h, 0, gl.RED, gl.UNSIGNED_BYTE, m.dados);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  /** Reenvia só o retângulo pintado. */
  atualizarMascara(a: Area) {
    const m = this.mascara;
    if (!m || !this.texMascara || this.perdido) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texMascara);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, m.w);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, a.x, a.y, a.w, a.h, gl.RED, gl.UNSIGNED_BYTE, m.dados, a.y * m.w + a.x);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  definirLogo(logo: HTMLCanvasElement | null) {
    this.logo = logo;
    const ctx = logo?.getContext("2d", { willReadFrequently: true });
    if (logo && ctx) this.logoClara = lumaDaLogo(ctx.getImageData(0, 0, logo.width, logo.height).data) > 90;
    if (this.perdido) return;
    const { gl } = this;
    gl.deleteTexture(this.texLogo);
    this.texLogo = null;
    if (!logo) return;
    gl.activeTexture(gl.TEXTURE0);
    this.texLogo = this.novaTextura(gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, logo);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  // ── Bases ─────────────────────────────────────────────────────────────────────────────────────

  private menor(lado: number): Tamanho {
    const { width: w, height: h } = this.foto!;
    const k = Math.min(1, lado / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  /** Dois passes (horizontal e vertical); `sigma` é fração do maior lado. */
  private desfocar(qual: "gauss" | "bilateral", origem: WebGLTexture, destino: Alvo, sigma: number) {
    const { gl } = this;
    const prog = this.programa(qual, VERT_PASSE, qual === "gauss" ? FRAG_GAUSS : FRAG_BILATERAL);
    const { width: w, height: h } = this.foto!;
    const lado = Math.max(w, h);
    const meio = this.novoAlvo(destino);
    gl.useProgram(prog.p);
    gl.uniform1i(prog.u("u_tex"), 0);
    gl.viewport(0, 0, destino.w, destino.h);
    gl.activeTexture(gl.TEXTURE0);
    for (const [entra, sai, px, py] of [[origem, meio, (sigma * lado) / w, 0], [meio.tex, destino, 0, (sigma * lado) / h]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sai.fbo);
      gl.bindTexture(gl.TEXTURE_2D, entra);
      gl.uniform2f(prog.u("u_passo"), px, py);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    this.apagarAlvo(meio);
  }

  private garantirBases(raio: number) {
    if (!this.bases) {
      const pele = this.menor(LADO_PELE);
      this.bases = { pele: this.novoAlvo(pele), fina: this.novoAlvo(pele), media: this.novoAlvo(this.menor(LADO_MEDIA)), ampla: this.novoAlvo(this.menor(LADO_AMPLA)) };
      this.basesProntas = false;
    }
    if (!this.basesProntas) {
      this.desfocar("gauss", this.texFoto!, this.bases.fina, 0.0022);
      this.desfocar("gauss", this.texFoto!, this.bases.media, 0.014);
      this.desfocar("gauss", this.bases.media.tex, this.bases.ampla, 0.035);
      this.basesProntas = true;
      this.raioPronto = -1;
    }
    if (Math.abs(raio - this.raioPronto) > 0.0002) {
      const primeira = this.novoAlvo(this.bases.pele);
      this.desfocar("bilateral", this.texFoto!, primeira, raio);
      this.desfocar("bilateral", primeira.tex, this.bases.pele, raio * 0.7);
      this.apagarAlvo(primeira);
      this.raioPronto = raio;
    }
  }

  // ── Imagem final ──────────────────────────────────────────────────────────────────────────────

  desenhar(q: Quadro) {
    const { gl, foto } = this;
    if (this.contextoPerdido || this.descartado || !foto || !this.texFoto || !this.texMascara) return;
    const { ajustes: a, corretivo: k, geometria, marca } = q.estado;
    this.garantirBases(k.raio);

    const W = this.canvas.width;
    const H = this.canvas.height;
    const tam = { w: foto.width, h: foto.height };
    const saida = tamanhoSaida(tam, geometria, q.comCorte);
    const destinoParaSaida = inverter(q.saidaParaDestino);
    const paraFoto = compor(escalar(1 / tam.w, 1 / tam.h), compor(inverter(fotoParaSaida(tam, geometria, q.comCorte)), destinoParaSaida));

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const p = this.programa("final", VERT_FINAL, FRAG_FINAL);
    gl.useProgram(p.p);
    const b = this.bases!;
    if (q.original && this.antes) this.texAntes ??= this.texturaDe(this.antes);
    const texFoto = q.original && this.texAntes ? this.texAntes : this.texFoto;
    [["u_foto", texFoto], ["u_pele", b.pele.tex], ["u_fina", b.fina.tex], ["u_media", b.media.tex], ["u_ampla", b.ampla.tex], ["u_mascara", this.texMascara]].forEach(([nome, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex as WebGLTexture);
      gl.uniform1i(p.u(nome as string), i);
    });
    gl.uniform2f(p.u("u_destino"), W, H);
    gl.uniformMatrix3fv(p.u("u_paraFoto"), false, mat3(paraFoto));
    gl.uniformMatrix3fv(p.u("u_paraSaida"), false, mat3(compor(escalar(1 / saida.w, 1 / saida.h), destinoParaSaida)));
    // Na aba Recorte a foto inteira aparece: só o limite da própria foto corta.
    gl.uniform1i(p.u("u_recortar"), q.recortar ? 1 : 0);
    if (!q.comCorte) gl.uniformMatrix3fv(p.u("u_paraSaida"), false, mat3({ a: 0, b: 0, c: 0, d: 0, e: 0.5, f: 0.5 }));
    gl.uniform1i(p.u("u_original"), q.original ? 1 : 0);
    gl.uniform1f(p.u("u_verMascara"), q.verMascara ? 0.5 : 0);
    gl.uniform3f(p.u("u_corMascara"), 0.96, 0.42, 0.6);
    gl.uniform2f(p.u("u_tamanho"), tam.w, tam.h);
    gl.uniform4f(p.u("u_corretivo"), k.intensidade / 100, k.textura / 100, k.brilho / 100, 0);
    const u = uniformsDeAjustes(a);
    gl.uniform3fv(p.u("u_balanco"), u.u_balanco);
    gl.uniform4fv(p.u("u_luz"), u.u_luz);
    gl.uniform2fv(p.u("u_pontas"), u.u_pontas);
    gl.uniform4fv(p.u("u_tom"), u.u_tom);
    gl.uniform3fv(p.u("u_detalhe"), u.u_detalhe);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (marca.ativa && marca.opacidade > 0 && this.logo && this.texLogo && q.comCorte && !q.original) {
      const r = retanguloMarca(saida, marca, this.logo.width / this.logo.height);
      const o = aplicar(q.saidaParaDestino, r.x, r.y);
      const m = this.programa("marca", VERT_MARCA, FRAG_MARCA);
      gl.useProgram(m.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texLogo);
      gl.uniform1i(m.u("u_tex"), 0);
      gl.uniform2f(m.u("u_destino"), W, H);
      gl.uniform4f(m.u("u_ret"), o.x, o.y, r.w * q.saidaParaDestino.a, r.h * q.saidaParaDestino.d);
      gl.uniform1f(m.u("u_alfa"), marca.opacidade / 100);
      // Sombra escura atrás de logo clara; halo claro atrás de logo escura.
      const clara = marca.estilo === "clara" || (marca.estilo === "original" && this.logoClara);
      const raio = Math.min(Math.min(r.w, r.h) * 0.14, Math.min(saida.w, saida.h) * 0.012);
      gl.uniform4fv(m.u("u_tinta"), TINTA[marca.estilo]);
      gl.uniform4fv(m.u("u_sombra"), [...(clara ? GRAFITE : BRANCO), marca.sombra ? (clara ? 0.5 : 0.6) : 0]);
      gl.uniform2f(m.u("u_raio"), raio / r.w, raio / r.h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }
  }

  get contextoPerdido() {
    return this.perdido || this.gl.isContextLost();
  }

  /**
   * A placa de vídeo ainda obedece? Pinta um alvo de 1 px e lê de volta. O iOS pode parar de desenhar sem
   * avisar: sem esta conferência os controles andam e a foto fica parada.
   */
  vivo(): boolean {
    if (this.descartado || this.contextoPerdido) return false;
    const { gl } = this;
    const alvo = this.novoAlvo({ w: 1, h: 1 }, gl.RGBA8);
    const lido = new Uint8Array(4);
    const cor = this.pulso ? [1, 0] : [0, 1];
    this.pulso = !this.pulso;
    gl.clearColor(cor[0], cor[1], 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, lido);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.apagarAlvo(alvo);
    return lido[0] === cor[0] * 255 && lido[1] === cor[1] * 255 && !gl.isContextLost();
  }

  /**
   * Solta texturas, programas e referências. `soltarContexto` devolve também a memória do contexto: só
   * para canvas descartável, porque um canvas na tela não consegue criar outro contexto depois.
   */
  descartar(soltarContexto = false) {
    if (this.descartado) return;
    this.descartado = true;
    this.canvas.removeEventListener("webglcontextlost", this.aoPerder);
    this.canvas.removeEventListener("webglcontextrestored", this.aoRestaurar);
    const { gl } = this;
    if (this.bases) Object.values(this.bases).forEach((b) => this.apagarAlvo(b));
    for (const t of [this.texFoto, this.texAntes, this.texMascara, this.texLogo]) gl.deleteTexture(t);
    for (const { p } of this.programas.values()) gl.deleteProgram(p);
    this.programas.clear();
    this.foto = this.antes = this.mascara = this.logo = null;
    if (soltarContexto) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      this.canvas.width = this.canvas.height = 1;
    }
  }
}
