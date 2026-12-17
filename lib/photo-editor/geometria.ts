import { INCLINACAO_MAX, limitar, type Geometria, type MarcaDagua, type Proporcao, type Retangulo } from "./tipos";

// Recorte, giro e inclinação numa matriz só. A mesma conta serve para a tela (shader), para o dedo
// (onde a pincelada cai) e para a exportação (canvas 2D): nada pode discordar.
//
// Espaços:  foto (px)  →  quadro (foto girada/espelhada e inclinada, origem no centro)  →  saída (recorte)

/** Matriz afim: x' = a·x + c·y + e ; y' = b·x + d·y + f (mesma ordem do canvas 2D). */
export interface Matriz {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTIDADE: Matriz = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Aplica `n` e depois `m`. */
export function compor(m: Matriz, n: Matriz): Matriz {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f,
  };
}

export function inverter(m: Matriz): Matriz {
  const det = m.a * m.d - m.b * m.c;
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}

export const aplicar = (m: Matriz, x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
export const transladar = (e: number, f: number): Matriz => ({ ...IDENTIDADE, e, f });
export const escalar = (a: number, d = a): Matriz => ({ ...IDENTIDADE, a, d });

export interface Tamanho {
  w: number;
  h: number;
}

/** Tamanho da foto depois do giro de 90°. */
export function tamanhoGirado(foto: Tamanho, giro: Geometria["giro"]): Tamanho {
  return giro % 180 === 0 ? foto : { w: foto.h, h: foto.w };
}

const VALOR: Record<Exclude<Proporcao, "livre" | "original">, number> = { "4:5": 4 / 5, "9:16": 9 / 16, "1:1": 1 };

/** Largura ÷ altura pedida; null = livre. */
export function razaoDe(p: Proporcao, girado: Tamanho): number | null {
  if (p === "livre") return null;
  return p === "original" ? girado.w / girado.h : VALOR[p];
}

/** Maior retângulo centralizado com a razão pedida que não mostra canto vazio na foto inclinada. */
export function maiorCorte(girado: Tamanho, graus: number, razao: number): Tamanho {
  const t = (Math.abs(graus) * Math.PI) / 180;
  const cos = Math.cos(t);
  const sen = Math.sin(t);
  // Um retângulo (w,h) inclinado cabe na foto quando sua caixa no sistema da foto cabe nela.
  const h = Math.min(girado.w / (razao * cos + sen), girado.h / (razao * sen + cos));
  return { w: h * razao, h };
}

/** O recorte (px, centro relativo ao centro da foto) está todo dentro da foto inclinada? */
export function dentroDaFoto(girado: Tamanho, graus: number, cx: number, cy: number, w: number, h: number, folga = 0.5): boolean {
  const t = (graus * Math.PI) / 180;
  const cos = Math.cos(t);
  const sen = Math.sin(t);
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      const x = cx + sx * w;
      const y = cy + sy * h;
      // desfaz a inclinação
      const u = x * cos + y * sen;
      const v = -x * sen + y * cos;
      if (Math.abs(u) > girado.w / 2 + folga || Math.abs(v) > girado.h / 2 + folga) return false;
    }
  }
  return true;
}

export const CORTE_MINIMO = 0.08;

const emPx = (c: Retangulo, g: Tamanho) => ({ cx: (c.x + c.w / 2 - 0.5) * g.w, cy: (c.y + c.h / 2 - 0.5) * g.h, w: c.w * g.w, h: c.h * g.h });
const emFracao = (cx: number, cy: number, w: number, h: number, g: Tamanho): Retangulo => ({ x: cx / g.w + 0.5 - w / g.w / 2, y: cy / g.h + 0.5 - h / g.h / 2, w: w / g.w, h: h / g.h });

/**
 * Traz o recorte para dentro da foto: aproxima do centro o mínimo necessário e, se ainda assim não
 * couber, encolhe mantendo a razão. O centro sempre é solução, então a busca termina.
 */
export function ajustarCorte(corte: Retangulo, girado: Tamanho, graus: number, razao: number | null): Retangulo {
  let { cx, cy, w, h } = emPx(corte, girado);
  w = Math.max(w, CORTE_MINIMO * girado.w);
  h = Math.max(h, CORTE_MINIMO * girado.h);
  const r = razao ?? w / h;
  const max = maiorCorte(girado, graus, r);
  if (razao !== null) {
    // mantém a área visível parecida ao trocar de proporção
    if (w / h > r) w = h * r;
    else h = w / r;
  }
  const k = Math.min(1, max.w / w, max.h / h);
  w *= k;
  h *= k;
  if (!dentroDaFoto(girado, graus, cx, cy, w, h)) {
    let ok = 0;
    let fora = 1;
    for (let i = 0; i < 24; i++) {
      const meio = (ok + fora) / 2;
      if (dentroDaFoto(girado, graus, cx * meio, cy * meio, w, h)) ok = meio;
      else fora = meio;
    }
    cx *= ok;
    cy *= ok;
  }
  return emFracao(cx, cy, w, h, girado);
}

/** Recorte máximo centralizado para a proporção. */
export function corteInicial(foto: Tamanho, g: Pick<Geometria, "giro" | "inclinacao" | "proporcao">): Retangulo {
  const girado = tamanhoGirado(foto, g.giro);
  const { w, h } = maiorCorte(girado, g.inclinacao, razaoDe(g.proporcao, girado) ?? girado.w / girado.h);
  return emFracao(0, 0, w, h, girado);
}

/** Muda giro, inclinação ou proporção mantendo um recorte válido. */
export function mudarGeometria(foto: Tamanho, atual: Geometria, m: Partial<Omit<Geometria, "corte">>): Geometria {
  const nova: Geometria = { ...atual, ...m, inclinacao: limitar(m.inclinacao ?? atual.inclinacao, -INCLINACAO_MAX, INCLINACAO_MAX) };
  const girado = tamanhoGirado(foto, nova.giro);
  const razao = razaoDe(nova.proporcao, girado);
  // Trocar de proporção ou girar recomeça do maior recorte; inclinar parte do maior na mesma posição.
  if (nova.giro !== atual.giro || nova.proporcao !== atual.proporcao) return { ...nova, corte: corteInicial(foto, nova) };
  if (nova.espelhar !== atual.espelhar) {
    return { ...nova, inclinacao: -nova.inclinacao, corte: { ...atual.corte, x: 1 - atual.corte.x - atual.corte.w } };
  }
  return { ...nova, corte: ajustarCorte(atual.corte, girado, nova.inclinacao, razao) };
}

export type Alca = "mover" | "se" | "sd" | "ie" | "id";

/** Arrasta o recorte inteiro ou um canto. `dx`/`dy` em fração da foto girada, a partir do início do gesto. */
export function arrastarCorte(inicio: Retangulo, alca: Alca, dx: number, dy: number, girado: Tamanho, graus: number, razao: number | null): Retangulo {
  if (alca === "mover") {
    const { w, h, cx, cy } = emPx(inicio, girado);
    const px = cx + dx * girado.w;
    const py = cy + dy * girado.h;
    // desliza na borda: tenta o movimento inteiro e depois cada eixo
    for (const [x, y] of [[px, py], [px, cy], [cx, py]] as const) if (dentroDaFoto(girado, graus, x, y, w, h)) return emFracao(x, y, w, h, girado);
    return ajustarCorte(emFracao(px, py, w, h, girado), girado, graus, razao);
  }
  const esquerda = alca === "se" || alca === "ie";
  const cima = alca === "se" || alca === "sd";
  // canto oposto fica parado
  const fx = esquerda ? inicio.x + inicio.w : inicio.x;
  const fy = cima ? inicio.y + inicio.h : inicio.y;
  let w = Math.max(CORTE_MINIMO, inicio.w + (esquerda ? -dx : dx));
  let h = Math.max(CORTE_MINIMO, inicio.h + (cima ? -dy : dy));
  if (razao !== null) {
    const porLargura = (w * girado.w) / razao / girado.h;
    if (porLargura > h) h = porLargura;
    else w = (h * girado.h * razao) / girado.w;
  }
  const montar = (k: number): Retangulo => {
    const nw = inicio.w + (w - inicio.w) * k;
    const nh = inicio.h + (h - inicio.h) * k;
    return { x: esquerda ? fx - nw : fx, y: cima ? fy - nh : fy, w: nw, h: nh };
  };
  const cabe = (c: Retangulo) => {
    const p = emPx(c, girado);
    return dentroDaFoto(girado, graus, p.cx, p.cy, p.w, p.h);
  };
  if (cabe(montar(1))) return montar(1);
  let ok = 0;
  let fora = 1;
  for (let i = 0; i < 18; i++) {
    const meio = (ok + fora) / 2;
    if (cabe(montar(meio))) ok = meio;
    else fora = meio;
  }
  return montar(ok);
}

/** Foto (px) → quadro (px, origem no centro): gira, espelha e inclina. */
export function fotoParaQuadro(foto: Tamanho, g: Geometria): Matriz {
  const q = (g.giro * Math.PI) / 180;
  const t = (g.inclinacao * Math.PI) / 180;
  const cosQ = Math.round(Math.cos(q));
  const senQ = Math.round(Math.sin(q));
  const giro: Matriz = { a: cosQ, b: senQ, c: -senQ, d: cosQ, e: 0, f: 0 };
  const inclina: Matriz = { a: Math.cos(t), b: Math.sin(t), c: -Math.sin(t), d: Math.cos(t), e: 0, f: 0 };
  return compor(inclina, compor(escalar(g.espelhar ? -1 : 1, 1), compor(giro, transladar(-foto.w / 2, -foto.h / 2))));
}

/** Tamanho da saída (px da foto). Sem recorte = a foto girada inteira (usado na aba Recorte). */
export function tamanhoSaida(foto: Tamanho, g: Geometria, comCorte = true): Tamanho {
  const girado = tamanhoGirado(foto, g.giro);
  return comCorte ? { w: Math.max(1, g.corte.w * girado.w), h: Math.max(1, g.corte.h * girado.h) } : girado;
}

/** Foto (px) → saída (px, origem no canto superior esquerdo do recorte). */
export function fotoParaSaida(foto: Tamanho, g: Geometria, comCorte = true): Matriz {
  const girado = tamanhoGirado(foto, g.giro);
  const x = comCorte ? g.corte.x : 0;
  const y = comCorte ? g.corte.y : 0;
  return compor(transladar((0.5 - x) * girado.w, (0.5 - y) * girado.h), fotoParaQuadro(foto, g));
}

// ── Vista (zoom e arraste na tela) ─────────────────────────────────────────────────────────────

export interface Vista {
  /** 1 = a foto inteira cabe na tela. */
  zoom: number;
  /** Deslocamento do centro, em px da tela. */
  x: number;
  y: number;
}

export const ZOOM_MAX = 5;
export const VISTA_INICIAL: Vista = { zoom: 1, x: 0, y: 0 };

export interface Palco extends Tamanho {
  /** Respiro em volta da foto. */
  margem: number;
}

export function escalaBase(saida: Tamanho, palco: Palco): number {
  return Math.min(Math.max(1, palco.w - 2 * palco.margem) / saida.w, Math.max(1, palco.h - 2 * palco.margem) / saida.h);
}

/** Saída (px) → tela (px). */
export function saidaParaTela(saida: Tamanho, palco: Palco, v: Vista): Matriz {
  const k = escalaBase(saida, palco) * v.zoom;
  return { a: k, b: 0, c: 0, d: k, e: palco.w / 2 + v.x - (saida.w * k) / 2, f: palco.h / 2 + v.y - (saida.h * k) / 2 };
}

/** Zoom entre 1x e 5x; a foto ampliada não some da tela e, em 1x, volta ao centro. */
export function limitarVista(v: Vista, saida: Tamanho, palco: Palco): Vista {
  const zoom = limitar(v.zoom, 1, ZOOM_MAX);
  const k = escalaBase(saida, palco) * zoom;
  const sobraX = Math.max(0, (saida.w * k - (palco.w - 2 * palco.margem)) / 2);
  const sobraY = Math.max(0, (saida.h * k - (palco.h - 2 * palco.margem)) / 2);
  return { zoom, x: limitar(v.x, -sobraX, sobraX), y: limitar(v.y, -sobraY, sobraY) };
}

/** Pinça: o ponto que estava entre os dedos continua entre os dedos. */
export function pinca(inicio: Vista, de: { x: number; y: number }, para: { x: number; y: number }, fator: number, palco: Tamanho): Vista {
  const zoom = limitar(inicio.zoom * fator, 1, ZOOM_MAX);
  const k = zoom / inicio.zoom;
  const cx = palco.w / 2;
  const cy = palco.h / 2;
  return { zoom, x: para.x - cx - (de.x - cx - inicio.x) * k, y: para.y - cy - (de.y - cy - inicio.y) * k };
}

// ── Marca d'água e tamanho do arquivo ──────────────────────────────────────────────────────────

/** Espaço que a logo pode percorrer na saída (px), já descontada a margem. Logo alta é limitada pela altura. */
function espacoDaMarca(saida: Tamanho, tamanho: number, razaoLogo: number) {
  const margem = Math.min(saida.w, saida.h) * 0.03;
  let w = (saida.w * limitar(tamanho, 8, 45)) / 100;
  let h = w / razaoLogo;
  const teto = saida.h * 0.3;
  if (h > teto) {
    h = teto;
    w = h * razaoLogo;
  }
  return { margem, w, h, livreX: saida.w - 2 * margem - w, livreY: saida.h - 2 * margem - h };
}

/** Onde a logo entra na saída (px). `razaoLogo` = largura ÷ altura. */
export function retanguloMarca(saida: Tamanho, marca: Pick<MarcaDagua, "tamanho" | "x" | "y">, razaoLogo: number): Retangulo {
  const e = espacoDaMarca(saida, marca.tamanho, razaoLogo);
  return { x: e.margem + e.livreX * limitar(marca.x, 0, 1), y: e.margem + e.livreY * limitar(marca.y, 0, 1), w: e.w, h: e.h };
}

/** Arrasta a logo `dx`/`dy` px da saída a partir de onde o gesto começou; para na borda do quadro. */
export function arrastarMarca(saida: Tamanho, inicio: Pick<MarcaDagua, "tamanho" | "x" | "y">, razaoLogo: number, dx: number, dy: number): { x: number; y: number } {
  const e = espacoDaMarca(saida, inicio.tamanho, razaoLogo);
  return { x: limitar(inicio.x + dx / e.livreX, 0, 1), y: limitar(inicio.y + dy / e.livreY, 0, 1) };
}

/** Limite clássico de área de canvas no Safari do iOS (4096 × 4096). */
export const AREA_MAX = 16_777_216;

/** Tamanho seguro (inteiro, sem ampliar) para um lado e uma área máximos. */
export function tamanhoSeguro(t: Tamanho, ladoMax: number, areaMax = AREA_MAX): Tamanho {
  const k = Math.min(1, ladoMax / Math.max(t.w, t.h), Math.sqrt(areaMax / (t.w * t.h)));
  return { w: Math.max(1, Math.floor(t.w * k + 1e-6)), h: Math.max(1, Math.floor(t.h * k + 1e-6)) };
}
