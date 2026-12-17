import { detectarPele, ErroAutomatico, liberarAutomatico } from "./auto-skin-mask";
import { exportar, type Exportada } from "./exportar";
import { tamanhoMascara, type FotoAberta } from "./foto";
import * as G from "./geometria";
import { bytesIguais, desfazer, novoHistorico, refazer, registrar, type Historico } from "./historico";
import { aplicarLimpeza, novaLimpeza, pontosDoTraco, raioDoToque, refazerLimpezas, tocaEmLimpeza, type Pixels } from "./limpeza";
import { compactar, descompactar, mascaraVazia, novaMascara, pintarSegmento, unirAreas, type Area, type Mascara } from "./mascara";
import { Motor } from "./motor";
import { aplicarPreset, PRESETS, type Preset, type PresetId } from "./presets";
import { ESTADO_INICIAL, LIMITES, limitar, type Ajustes, type ChaveAjuste, type Corretivo, type Estado, type Geometria, type Limpeza, type MarcaDagua, type Retangulo } from "./tipos";

// Uma foto aberta no editor. Junta foto, máscara, histórico, zoom e motor fora do React: arrastar um
// controle ou pintar só agenda um quadro; a tela (React) assina o resumo que precisa mostrar.

export interface Resumo {
  estado: Estado;
  podeDesfazer: boolean;
  podeRefazer: boolean;
  temMascara: boolean;
  /** Há mudança que ainda não foi para um arquivo. */
  pendente: boolean;
  verMascara: boolean;
  original: boolean;
  recortando: boolean;
  zoom: number;
  automatico: "baixando" | "analisando" | null;
  palco: G.Palco;
  /** Muda quando o canvas precisa ser trocado por um novo (o iPhone soltou a memória gráfica). */
  tela: number;
  grafico: "ok" | "voltando" | "parado";
}

const MARGEM = 12;
const MARGEM_RECORTE = 28;
const ESPERA_VOLTA = 900; // ms para o navegador devolver o contexto sozinho
const TENTATIVAS = 4;
const QUADRO_PERDIDO = 400; // ms: quadro pedido e nunca entregue
const DPR_MAX = 2; // acima disso o ganho não se vê e o custo por quadro dobra

export class Sessao {
  readonly foto: G.Tamanho;
  private aberta: FotoAberta;
  private logo: HTMLCanvasElement | null = null;
  private mascara: Mascara;
  private historico: Historico<Estado>;
  private salvo: Historico<Estado>["atual"];
  private motor: Motor | null = null;
  private lupa: HTMLCanvasElement | null = null;
  private vista: G.Vista = G.VISTA_INICIAL;
  private dpr = 1;
  private quadro = 0;
  private pedidoEm = 0;
  private vigia: ReturnType<typeof setTimeout> | undefined;
  private tentativas = 0;
  private escondidaEm = 0;
  private areaSuja: Area | null = null;
  private traco: { x: number; y: number; inicio: number; mudou: boolean } | null = null;
  private resumo: Resumo;
  private ouvintes = new Set<() => void>();
  private aoDesenhar: (() => void) | null = null;
  /** Pixels da ferramenta Limpar: só existem depois do primeiro toque. */
  private limpa: { canvas: HTMLCanvasElement; original: Pixels; atual: Pixels } | null = null;
  private limpezaSuja: Area | null = null;
  private tracoLimpar: { x: number; y: number; inicio: number; antes: readonly Limpeza[] } | null = null;
  private encerrada = false;

  constructor(aberta: FotoAberta) {
    this.aberta = aberta;
    this.foto = { w: aberta.previa.width, h: aberta.previa.height };
    const t = tamanhoMascara(this.foto);
    this.mascara = novaMascara(t.w, t.h);
    this.historico = novoHistorico({ estado: ESTADO_INICIAL, mascara: null });
    this.salvo = this.historico.atual;
    this.resumo = {
      estado: ESTADO_INICIAL, podeDesfazer: false, podeRefazer: false, temMascara: false, pendente: false, verMascara: false,
      original: false, recortando: false, zoom: 1, automatico: null, palco: { w: 0, h: 0, margem: MARGEM }, tela: 0, grafico: "ok",
    };
  }

  // ── Assinatura (useSyncExternalStore) ──────────────────────────────────────────────────────────

  assinar = (f: () => void) => {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  };
  ler = () => this.resumo;

  private publicar(m: Partial<Resumo>) {
    this.resumo = { ...this.resumo, ...m };
    this.ouvintes.forEach((f) => f());
    this.agendar();
  }

  private publicarHistorico(h: Historico<Estado>) {
    this.historico = h;
    this.publicar({
      estado: h.atual.estado, podeDesfazer: h.passado.length > 0, podeRefazer: h.futuro.length > 0,
      temMascara: h.atual.mascara !== null, pendente: h.atual !== this.salvo && !(h.atual.estado === ESTADO_INICIAL && h.atual.mascara === null),
    });
  }

  // ── Tela ───────────────────────────────────────────────────────────────────────────────────────

  /** Liga o canvas da tela. Lança `SemWebGL` em aparelho sem suporte. */
  montar(canvas: HTMLCanvasElement, lupa: HTMLCanvasElement | null) {
    this.motor = new Motor(canvas, () => this.agendar(), () => this.recuperar());
    this.lupa = lupa;
    this.motor.definirFoto(this.limpa?.canvas ?? this.aberta.previa, this.limpa && this.aberta.previa);
    this.motor.definirMascara(this.mascara);
    this.motor.definirLogo(this.logo);
    this.agendar();
  }

  /** `soltarContexto`: só quando este canvas não volta mais à tela. */
  desmontar(soltarContexto = false) {
    cancelAnimationFrame(this.quadro);
    this.quadro = 0;
    this.motor?.descartar(soltarContexto);
    this.motor = null;
    this.lupa = null;
  }

  // ── Recuperação da parte gráfica ───────────────────────────────────────────────────────────────

  /** Espera o navegador devolver o contexto; se não devolver, pede um canvas novo. A edição não se perde. */
  private recuperar() {
    if (this.vigia || this.encerrada) return;
    if (this.resumo.grafico === "ok") this.publicar({ grafico: "voltando" });
    this.vigia = setTimeout(() => {
      this.vigia = undefined;
      if (this.encerrada || document.hidden) return; // `voltou` retoma
      if (this.motor?.vivo()) return this.desenharAgora();
      if (this.tentativas++ < TENTATIVAS) this.trocarTela();
      else this.publicar({ grafico: "parado" });
    }, ESPERA_VOLTA);
  }

  private trocarTela() {
    this.publicar({ tela: this.resumo.tela + 1 });
  }

  /** Não deu para criar o motor no canvas novo: tenta outra vez em vez de fechar o editor. */
  telaFalhou() {
    this.recuperar();
  }

  tentarDeNovo() {
    this.tentativas = 0;
    this.publicar({ grafico: "voltando" });
    this.trocarTela();
  }

  /**
   * A página saiu da frente ou voltou (trocar de app no iPhone). Na volta o canvas é sempre refeito: é
   * nessa hora que o Safari derruba ou congela o WebGL, às vezes sem avisar.
   */
  visibilidade(escondida: boolean) {
    if (escondida) {
      this.escondidaEm ||= performance.now();
      return;
    }
    const fora = this.escondidaEm ? performance.now() - this.escondidaEm : 0;
    this.escondidaEm = 0;
    this.tentativas = 0;
    if (fora > 500 || !this.motor?.vivo()) this.trocarTela();
    else this.desenharAgora();
  }

  medir(w: number, h: number) {
    if (!this.motor || !w || !h) return;
    this.dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    const cv = this.motor.canvas;
    const [cw, ch] = [Math.round(w * this.dpr), Math.round(h * this.dpr)];
    if (cv.width !== cw || cv.height !== ch) {
      cv.width = cw;
      cv.height = ch;
    }
    this.publicar({ palco: { w, h, margem: this.resumo.recortando ? MARGEM_RECORTE : MARGEM } });
    this.moverVista(this.vista);
    this.desenharAgora(); // mudar o tamanho apaga o canvas: sem isto a foto pisca
  }

  definirLogo(logo: HTMLCanvasElement | null) {
    if (this.encerrada) return;
    this.logo = logo;
    this.motor?.definirLogo(logo);
    this.agendar();
  }

  private get saida() {
    return G.tamanhoSaida(this.foto, this.resumo.estado.geometria, !this.resumo.recortando);
  }

  /** Saída (px) → tela (px de CSS). */
  matrizDaTela(): G.Matriz {
    return G.saidaParaTela(this.saida, this.resumo.palco, this.vista);
  }

  private agendar() {
    if (!this.motor) return;
    if (this.quadro) {
      // Um quadro que o navegador engoliu não pode travar todos os seguintes.
      if (performance.now() - this.pedidoEm < QUADRO_PERDIDO) return;
      cancelAnimationFrame(this.quadro);
    }
    this.pedidoEm = performance.now();
    this.quadro = requestAnimationFrame(() => this.desenharAgora());
  }

  private desenharAgora() {
    cancelAnimationFrame(this.quadro);
    this.quadro = 0;
    if (!this.motor || !this.resumo.palco.w) return;
    if (this.areaSuja) {
      this.motor.atualizarMascara(this.areaSuja);
      this.areaSuja = null;
    }
    if (this.limpezaSuja && this.limpa) {
      const a = this.limpezaSuja;
      const { canvas, atual } = this.limpa;
      // O canvas acompanha a textura: é dele que a foto volta se o iPhone derrubar a memória gráfica.
      canvas.getContext("2d")?.putImageData(new ImageData(atual.dados as Uint8ClampedArray<ArrayBuffer>, atual.w, atual.h), 0, 0, a.x, a.y, a.w, a.h);
      this.motor.atualizarFoto(atual, a);
      this.limpezaSuja = null;
    }
    if (this.motor.contextoPerdido) return this.recuperar();
    const { estado, recortando, original, verMascara } = this.resumo;
    this.motor.desenhar({
      estado, original, verMascara, comCorte: !recortando, recortar: true,
      saidaParaDestino: G.compor(G.escalar(this.dpr), this.matrizDaTela()),
    });
    this.desenharLupa();
    this.aoDesenhar?.();
    if (this.resumo.grafico !== "ok" && !this.vigia && !this.motor.contextoPerdido) {
      this.tentativas = 0;
      this.publicar({ grafico: "ok" });
    }
  }

  /** Avisa a cada quadro desenhado (a moldura da logo anda junto com a foto, sem passar pelo React). */
  acompanhar(f: () => void) {
    this.aoDesenhar = f;
    f();
    return () => {
      if (this.aoDesenhar === f) this.aoDesenhar = null;
    };
  }

  /** Ampliação do ponto sob o dedo, lida do canvas logo depois do desenho (mesma tarefa). */
  private desenharLupa() {
    const t = this.traco ?? this.tracoLimpar;
    const ctx = t && this.lupa?.getContext("2d");
    if (!ctx || !t || !this.motor) return;
    const { width: l } = ctx.canvas;
    const lado = (l / 1.8) * (this.dpr / 2);
    ctx.fillStyle = "#14171b";
    ctx.fillRect(0, 0, l, l);
    ctx.drawImage(this.motor.canvas, t.x * this.dpr - lado / 2, t.y * this.dpr - lado / 2, lado, lado, 0, 0, l, l);
  }

  // ── Zoom ───────────────────────────────────────────────────────────────────────────────────────

  get vistaAtual() {
    return this.vista;
  }

  moverVista(v: G.Vista) {
    this.vista = this.resumo.recortando ? G.VISTA_INICIAL : G.limitarVista(v, this.saida, this.resumo.palco);
    const zoom = Math.round(this.vista.zoom * 10) / 10;
    if (zoom !== this.resumo.zoom) this.publicar({ zoom });
    else this.agendar();
  }

  aproximar(ponto: { x: number; y: number }, fator: number) {
    this.moverVista(G.pinca(this.vista, ponto, ponto, fator, this.resumo.palco));
  }

  // ── Ajustes ────────────────────────────────────────────────────────────────────────────────────

  /** Mudança ao vivo (arrastando); só entra no histórico em `confirmar`. */
  alterar(m: Partial<Estado>) {
    this.publicar({ estado: { ...this.resumo.estado, ...m } });
  }

  ajustar(k: ChaveAjuste, v: number) {
    const ajustes: Ajustes = { ...this.resumo.estado.ajustes, [k]: limitar(v, LIMITES[k].min, LIMITES[k].max) };
    this.alterar({ ajustes });
  }

  ajustarCorretivo(m: Partial<Corretivo>) {
    this.alterar({ corretivo: { ...this.resumo.estado.corretivo, ...m } });
  }

  ajustarMarca(m: Partial<MarcaDagua>) {
    this.alterar({ marca: { ...this.resumo.estado.marca, ...m } });
  }

  /** Onde a logo está na tela (px de CSS); null = sem logo à vista. */
  logoNaTela(): Retangulo | null {
    const { estado, recortando, palco } = this.resumo;
    if (!this.logo || !estado.marca.ativa || recortando || !palco.w) return null;
    const r = G.retanguloMarca(this.saida, estado.marca, this.logo.width / this.logo.height);
    const m = this.matrizDaTela();
    const o = G.aplicar(m, r.x, r.y);
    return { x: o.x, y: o.y, w: r.w * m.a, h: r.h * m.d };
  }

  /** Arraste ao vivo, em px da tela desde o início do gesto. */
  arrastarLogo(inicio: MarcaDagua, dxTela: number, dyTela: number) {
    if (!this.logo) return;
    const k = this.matrizDaTela().a;
    this.ajustarMarca(G.arrastarMarca(this.saida, inicio, this.logo.width / this.logo.height, dxTela / k, dyTela / k));
  }

  ajustarGeometria(m: Partial<Omit<Geometria, "corte">>) {
    this.alterar({ geometria: G.mudarGeometria(this.foto, this.resumo.estado.geometria, m) });
  }

  arrastarCorte(inicio: Geometria["corte"], alca: G.Alca, dxTela: number, dyTela: number) {
    const g = this.resumo.estado.geometria;
    const girado = G.tamanhoGirado(this.foto, g.giro);
    const k = this.matrizDaTela().a;
    const corte = G.arrastarCorte(inicio, alca, dxTela / k / girado.w, dyTela / k / girado.h, girado, g.inclinacao, G.razaoDe(g.proporcao, girado));
    this.alterar({ geometria: { ...g, corte } });
  }

  usarPreset(p: Preset) {
    this.alterar({ ajustes: aplicarPreset(p), corretivo: { ...this.resumo.estado.corretivo, ...p.corretivo } });
    this.confirmar();
  }

  /** Fecha a mudança em andamento como um passo do desfazer. */
  confirmar(mascaraMudou = false) {
    // Fim de gesto: hora barata de conferir se a foto está mesmo acompanhando os controles.
    if (this.motor && !this.motor.vivo()) this.recuperar();
    const { atual } = this.historico;
    const { estado } = this.resumo;
    if (!mascaraMudou && JSON.stringify(estado) === JSON.stringify(atual.estado)) return;
    let mascara = atual.mascara;
    if (mascaraMudou) {
      mascara = mascaraVazia(this.mascara) ? null : compactar(this.mascara);
      if (bytesIguais(mascara, atual.mascara)) mascara = atual.mascara;
    }
    this.publicarHistorico(registrar(this.historico, { estado, mascara }));
  }

  private irPara(h: Historico<Estado>) {
    if (h === this.historico) return;
    if (h.atual.mascara !== this.historico.atual.mascara) this.trocarMascara(h.atual.mascara);
    this.sincronizarLimpezas(h.atual.estado.limpezas);
    this.publicarHistorico(h);
    this.moverVista(this.vista);
  }

  private trocarMascara(bytes: Uint8Array | null) {
    const { w, h } = this.mascara;
    this.mascara = bytes ? descompactar(bytes, w, h) : novaMascara(w, h);
    this.areaSuja = null;
    this.motor?.definirMascara(this.mascara);
  }

  desfazer() {
    this.confirmar();
    this.irPara(desfazer(this.historico));
  }

  refazer() {
    this.irPara(refazer(this.historico));
  }

  /** Volta à foto original; continua dando para desfazer. */
  resetar() {
    this.confirmar();
    this.irPara(registrar(this.historico, { estado: ESTADO_INICIAL, mascara: null }));
  }

  // ── Modos da tela ──────────────────────────────────────────────────────────────────────────────

  mostrarOriginal(original: boolean) {
    if (original !== this.resumo.original) this.publicar({ original });
  }

  mostrarMascara(verMascara: boolean) {
    this.publicar({ verMascara });
  }

  recortar(recortando: boolean) {
    if (recortando === this.resumo.recortando) return;
    this.vista = G.VISTA_INICIAL;
    this.publicar({ recortando, zoom: 1, palco: { ...this.resumo.palco, margem: recortando ? MARGEM_RECORTE : MARGEM } });
  }

  // ── Pincel e borracha ──────────────────────────────────────────────────────────────────────────

  private telaParaFoto(x: number, y: number) {
    return G.aplicar(G.inverter(G.compor(this.matrizDaTela(), G.fotoParaSaida(this.foto, this.resumo.estado.geometria, !this.resumo.recortando))), x, y);
  }

  private telaParaMascara(x: number, y: number) {
    const p = this.telaParaFoto(x, y);
    const k = this.mascara.w / this.foto.w;
    return { x: p.x * k, y: p.y * k };
  }

  iniciarTraco(x: number, y: number, raio: number, apagar: boolean) {
    this.traco = { x, y, inicio: performance.now(), mudou: false };
    this.pintarAte(x, y, raio, apagar);
  }

  /** `raio` em px da tela: com zoom o mesmo pincel fica mais fino na foto. */
  pintarAte(x: number, y: number, raio: number, apagar: boolean) {
    if (!this.traco) return;
    const de = this.telaParaMascara(this.traco.x, this.traco.y);
    const ate = this.telaParaMascara(x, y);
    const k = this.mascara.w / this.foto.w / this.matrizDaTela().a;
    const area = pintarSegmento(this.mascara, de.x, de.y, ate.x, ate.y, raio * k, { apagar });
    this.traco.x = x;
    this.traco.y = y;
    if (area) {
      this.traco.mudou = true;
      this.areaSuja = unirAreas(this.areaSuja, area);
    }
    this.agendar();
  }

  terminarTraco() {
    const t = this.traco;
    this.traco = null;
    if (t?.mudou) this.confirmar(true);
  }

  /** Segundo dedo na tela: pincelada recém-começada era uma pinça; as mais longas valem. */
  interromperTraco() {
    const l = this.tracoLimpar;
    if (l) {
      if (performance.now() - l.inicio > 300) return this.terminarLimpeza();
      this.tracoLimpar = null;
      this.sincronizarLimpezas(l.antes);
      this.alterar({ limpezas: l.antes });
      return;
    }
    const t = this.traco;
    if (!t) return;
    if (performance.now() - t.inicio > 300) return this.terminarTraco();
    this.traco = null;
    if (t.mudou) this.trocarMascara(this.historico.atual.mascara);
    this.agendar();
  }

  limparMascara() {
    if (!this.resumo.temMascara) return;
    this.trocarMascara(null);
    this.confirmar(true);
  }

  // ── Limpar (um toque apaga o pontinho) ─────────────────────────────────────────────────────────

  private prepararLimpeza() {
    if (this.limpa) return this.limpa;
    const { previa } = this.aberta;
    const canvas = document.createElement("canvas");
    canvas.width = previa.width;
    canvas.height = previa.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(previa, 0, 0);
    const original: Pixels = { w: canvas.width, h: canvas.height, dados: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
    this.limpa = { canvas, original, atual: { ...original, dados: original.dados.slice() } };
    this.motor?.definirFoto(canvas, previa);
    return this.limpa;
  }

  /** Deixa os pixels iguais à lista (desfazer, refazer, voltar tudo). */
  private sincronizarLimpezas(lista: readonly Limpeza[]) {
    if (lista === this.resumo.estado.limpezas) return;
    const l = this.prepararLimpeza();
    if (!l) return;
    l.atual = refazerLimpezas(l.original, lista);
    this.limpezaSuja = { x: 0, y: 0, w: l.atual.w, h: l.atual.h };
    this.agendar();
  }

  private limparPontos(pontos: { x: number; y: number }[], raioTela: number, apagar: boolean) {
    const l = this.prepararLimpeza();
    if (!l) return;
    const { w, h } = l.atual;
    const r = raioDoToque(raioTela, this.matrizDaTela().a, Math.max(this.foto.w, this.foto.h));
    const lista = [...this.resumo.estado.limpezas];
    const antes = lista.length;
    for (const p of pontos) {
      const nova = apagar ? (tocaEmLimpeza(lista, p.x, p.y, r, w, h) ? { ...p, r, de: null } : null) : novaLimpeza(l.atual, p.x, p.y, r);
      if (!nova) continue;
      this.limpezaSuja = unirAreas(this.limpezaSuja, aplicarLimpeza(l.atual, l.original, nova));
      lista.push(nova);
    }
    if (lista.length > antes) this.alterar({ limpezas: lista });
  }

  private telaParaFracao(x: number, y: number) {
    const p = this.telaParaFoto(x, y);
    return { x: p.x / this.foto.w, y: p.y / this.foto.h };
  }

  iniciarLimpeza(x: number, y: number, raio: number, apagar: boolean) {
    this.confirmar();
    this.tracoLimpar = { x, y, inicio: performance.now(), antes: this.resumo.estado.limpezas };
    this.limparPontos([this.telaParaFracao(x, y)], raio, apagar);
    this.agendar();
  }

  /** Traço curto: novos pontos só a cada pedaço de raio, para o tremor do dedo não repetir o toque. */
  limparAte(x: number, y: number, raio: number, apagar: boolean) {
    const t = this.tracoLimpar;
    if (!t) return;
    const r = raioDoToque(raio, this.matrizDaTela().a, Math.max(this.foto.w, this.foto.h));
    const pontos = pontosDoTraco(this.telaParaFracao(t.x, t.y), this.telaParaFracao(x, y), r, this.foto.w, this.foto.h);
    if (!pontos.length) return;
    this.limparPontos(pontos, raio, apagar);
    const fim = pontos[pontos.length - 1];
    const m = G.compor(this.matrizDaTela(), G.fotoParaSaida(this.foto, this.resumo.estado.geometria, !this.resumo.recortando));
    Object.assign(t, G.aplicar(m, fim.x * this.foto.w, fim.y * this.foto.h)); // o resto do caminho fica para o próximo movimento
  }

  /** Um toque ou um traço = um passo do desfazer. */
  terminarLimpeza() {
    if (!this.tracoLimpar) return;
    this.tracoLimpar = null;
    this.confirmar();
  }

  // ── Automático ─────────────────────────────────────────────────────────────────────────────────

  /** Soma a pele detectada ao que já foi pintado. Devolve quantos rostos achou; lança `ErroAutomatico`. */
  async automatico(): Promise<number> {
    if (this.resumo.automatico) return 0;
    this.confirmar();
    this.publicar({ automatico: "analisando" });
    try {
      const { w, h } = this.mascara;
      const r = await detectarPele(this.aberta.previa, { w, h }, {
        giro: this.resumo.estado.geometria.giro,
        aoMudarEtapa: (automatico) => !this.encerrada && this.publicar({ automatico }),
      });
      if (this.encerrada) return 0;
      this.traco = null;
      for (let i = 0; i < r.mascara.dados.length; i++) if (r.mascara.dados[i] > this.mascara.dados[i]) this.mascara.dados[i] = r.mascara.dados[i];
      this.areaSuja = null;
      this.motor?.definirMascara(this.mascara);
      this.ajustarCorretivo({ raio: r.raio });
      this.confirmar(true);
      return r.rostos;
    } catch (e) {
      throw e instanceof ErroAutomatico ? e : new ErroAutomatico("aparelho", "O Automático falhou nesta foto. Use o pincel.");
    } finally {
      if (!this.encerrada) this.publicar({ automatico: null });
    }
  }

  // ── Saída ──────────────────────────────────────────────────────────────────────────────────────

  async exportar(formato: "jpeg" | "png"): Promise<Exportada> {
    this.confirmar();
    return exportar(this.aberta.arquivo, this.historico.atual.estado, this.mascara, this.logo, formato);
  }

  /** A versão atual foi entregue: sair não pede mais confirmação. */
  marcarSalva() {
    this.salvo = this.historico.atual;
    this.publicar({ pendente: false });
  }

  /** Prévia de cada preset na própria foto. */
  miniaturas(lado = 144): Record<PresetId, string> {
    const { estado } = this.resumo;
    const cv = document.createElement("canvas");
    const mini = document.createElement("canvas");
    const motor = new Motor(cv);
    try {
      const k = 400 / Math.max(this.foto.w, this.foto.h);
      mini.width = Math.max(1, Math.round(this.foto.w * Math.min(1, k)));
      mini.height = Math.max(1, Math.round(this.foto.h * Math.min(1, k)));
      mini.getContext("2d")?.drawImage(this.limpa?.canvas ?? this.aberta.previa, 0, 0, mini.width, mini.height);
      motor.definirFoto(mini);
      motor.definirMascara(this.mascara);
      const saida = G.tamanhoSaida({ w: mini.width, h: mini.height }, estado.geometria);
      cv.width = cv.height = lado;
      const e = Math.max(lado / saida.w, lado / saida.h); // preenche o quadrado
      const m: G.Matriz = { a: e, b: 0, c: 0, d: e, e: (lado - saida.w * e) / 2, f: (lado - saida.h * e) * 0.35 };
      return Object.fromEntries(
        PRESETS.map((p) => {
          motor.desenhar({
            estado: { ...estado, ajustes: aplicarPreset(p), corretivo: { ...estado.corretivo, ...p.corretivo }, marca: { ...estado.marca, ativa: false } },
            saidaParaDestino: m, comCorte: true, recortar: false,
          });
          return [p.id, cv.toDataURL("image/jpeg", 0.8)];
        }),
      ) as Record<PresetId, string>;
    } finally {
      motor.descartar(true);
      mini.width = mini.height = 0;
    }
  }

  encerrar() {
    this.encerrada = true;
    clearTimeout(this.vigia);
    this.desmontar();
    this.ouvintes.clear();
    if (this.limpa) this.limpa.canvas.width = this.limpa.canvas.height = 0;
    this.limpa = null;
    this.aberta.previa.width = this.aberta.previa.height = 0; // o Safari demora a recolher canvas
    liberarAutomatico();
  }
}
