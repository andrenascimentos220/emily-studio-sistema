import { novaMascara, preencherComMargem, preencherPoligono, suavizar, type Mascara, type Ponto } from "./mascara";
import { limitar, RAIO_MAX, RAIO_MIN } from "./tipos";

// Dos 478 pontos do Face Landmarker para a máscara de pele: rosto inteiro MENOS olhos com cílios,
// sobrancelhas, narinas e lábios. Conta pura, sem MediaPipe nem DOM. Contornos na ordem do anel, conferidos
// com as conexões do pacote instalado (scripts/test-photo-editor.mts). "dir" = direita da pessoa.

export const OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54,
  103, 67, 109,
] as const;
export const LABIOS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185] as const;
export const OLHOS = {
  dir: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  esq: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
} as const;
export const SOBRANCELHAS = {
  dir: [46, 53, 52, 65, 55, 107, 66, 105, 63, 70],
  esq: [276, 283, 282, 295, 285, 336, 296, 334, 293, 300],
} as const;
/** Sem lista oficial no MediaPipe: pontos em volta da abertura de cada narina. */
export const NARINAS = {
  dir: [98, 97, 99, 60, 75, 240, 20, 242, 79, 166],
  esq: [327, 326, 328, 290, 305, 460, 250, 462, 309, 392],
} as const;

const TOPO = 10;
const QUEIXO = 152;
const LATERAL_DIR = 234;
const LATERAL_ESQ = 454;
export const PONTOS_MINIMOS = 468;
/** Borda suave das exclusões e a menor margem que a contém inteira (o desfoque alcança ~1,8 × a borda). */
const BORDA_EXCLUSAO = 0.012;
const MARGEM_MIN = 0.024;

export function fechoConvexo(pts: readonly Ponto[]): Ponto[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 4) return p;
  const lado = (o: Ponto, a: Ponto, b: Ponto) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const metade = (lista: Ponto[]) => {
    const s: Ponto[] = [];
    for (const q of lista) {
      while (s.length >= 2 && lado(s[s.length - 2], s[s.length - 1], q) <= 0) s.pop();
      s.push(q);
    }
    s.pop();
    return s;
  };
  return [...metade(p), ...metade(p.reverse())];
}

/** Medidas do rosto: largura e altura em px e o eixo "para cima" (o rosto pode estar deitado). */
export function medidas(r: readonly Ponto[]) {
  const topo = r[TOPO];
  const queixo = r[QUEIXO];
  const altura = Math.hypot(topo.x - queixo.x, topo.y - queixo.y);
  const largura = Math.hypot(r[LATERAL_DIR].x - r[LATERAL_ESQ].x, r[LATERAL_DIR].y - r[LATERAL_ESQ].y);
  return { altura, largura, cima: { x: (topo.x - queixo.x) / (altura || 1), y: (topo.y - queixo.y) / (altura || 1) } };
}

/** Escala do rosto que não encolhe de perfil (de lado, a largura some mas a altura não). */
const escalaDoRosto = (r: readonly Ponto[]) => {
  const { altura, largura } = medidas(r);
  return Math.max(largura, altura * 0.72);
};

/** Contorno do rosto com a testa estendida até perto da raiz do cabelo. */
export function contornoDoRosto(r: readonly Ponto[]): Ponto[] {
  const { cima, altura } = medidas(r);
  const base = { x: (r[OLHOS.dir[0]].x + r[OLHOS.esq[0]].x) / 2, y: (r[OLHOS.dir[0]].y + r[OLHOS.esq[0]].y) / 2 };
  return OVAL.map((i) => {
    const p = r[i];
    const sobe = (p.x - base.x) * cima.x + (p.y - base.y) * cima.y; // altura acima da linha dos olhos
    const extra = Math.max(0, sobe) * 0.3; // o que passar da raiz do cabelo sai em retirarEscuros
    return sobe > 0 && altura > 0 ? { x: p.x + cima.x * extra, y: p.y + cima.y * extra } : p;
  });
}

/** Olho com os cílios: cresce mais para cima e para o canto de fora, onde as extensões são longas. */
export function olhoComCilios(r: readonly Ponto[], qual: "dir" | "esq"): Ponto[] {
  const anel = OLHOS[qual].map((i) => r[i]);
  const fora = anel[0];
  const dentro = anel[8];
  const larg = Math.hypot(fora.x - dentro.x, fora.y - dentro.y) || 1;
  const eixo = { x: (fora.x - dentro.x) / larg, y: (fora.y - dentro.y) / larg };
  const { cima } = medidas(r);
  const c = { x: (fora.x + dentro.x) / 2, y: (fora.y + dentro.y) / 2 };
  const pts: Ponto[] = [...anel];
  for (const p of anel) {
    const u = (p.x - c.x) * eixo.x + (p.y - c.y) * eixo.y;
    const abre = u > 0 ? 1.4 : 1.12;
    const q = { x: p.x + eixo.x * u * (abre - 1), y: p.y + eixo.y * u * (abre - 1) };
    pts.push({ x: q.x + cima.x * larg * 0.34, y: q.y + cima.y * larg * 0.34 });
    pts.push({ x: q.x - cima.x * larg * 0.2, y: q.y - cima.y * larg * 0.2 });
  }
  return fechoConvexo(pts);
}

/** Tudo o que o corretivo nunca pode tocar, sem a margem. */
export function poligonosExcluidos(r: readonly Ponto[]): { nome: string; pontos: Ponto[]; margem: number }[] {
  const e = escalaDoRosto(r);
  const anel = (ids: readonly number[]) => ids.map((i) => r[i]);
  return [
    { nome: "olho-dir", pontos: olhoComCilios(r, "dir"), margem: e * MARGEM_MIN },
    { nome: "olho-esq", pontos: olhoComCilios(r, "esq"), margem: e * MARGEM_MIN },
    { nome: "sobrancelha-dir", pontos: fechoConvexo(anel(SOBRANCELHAS.dir)), margem: e * 0.03 },
    { nome: "sobrancelha-esq", pontos: fechoConvexo(anel(SOBRANCELHAS.esq)), margem: e * 0.03 },
    { nome: "narina-dir", pontos: fechoConvexo(anel(NARINAS.dir)), margem: e * MARGEM_MIN },
    { nome: "narina-esq", pontos: fechoConvexo(anel(NARINAS.esq)), margem: e * MARGEM_MIN },
    { nome: "labios", pontos: anel(LABIOS), margem: e * 0.026 },
  ];
}

/** Raio do corretivo (fração do maior lado) proporcional ao rosto: pele de perto pede mais, de longe menos. */
export function raioParaRosto(larguraRosto: number, ladoMaior: number): number {
  return limitar((larguraRosto / ladoMaior) * 0.026, RAIO_MIN, RAIO_MAX);
}

/** Tira da máscara o que é muito mais escuro que a pele daquele rosto (franja, óculos, fios soltos). */
export function retirarEscuros(m: Mascara, rgba: Uint8ClampedArray): void {
  const luma = (i: number) => 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < m.dados.length; i++) {
    if (m.dados[i] < 200) continue;
    hist[Math.round(luma(i))]++;
    total++;
  }
  if (!total) return;
  let mediana = 0;
  for (let soma = 0; mediana < 255; mediana++) if ((soma += hist[mediana]) >= total / 2) break;
  for (let i = 0; i < m.dados.length; i++) {
    if (!m.dados[i]) continue;
    const t = limitar((luma(i) / Math.max(mediana, 1) - 0.32) / 0.18, 0, 1);
    m.dados[i] = Math.round(m.dados[i] * t * t * (3 - 2 * t));
  }
}

/** Um rosto só, já com as bordas suaves. Pontos em px da máscara. */
function mascaraDoRosto(r: readonly Ponto[], w: number, h: number, rgba?: Uint8ClampedArray): Mascara {
  const e = escalaDoRosto(r);
  const rosto = novaMascara(w, h);
  preencherPoligono(rosto, contornoDoRosto(r));
  if (rgba) retirarEscuros(rosto, rgba);
  const pele = suavizar(rosto, e * 0.028);
  const fora = novaMascara(w, h);
  for (const p of poligonosExcluidos(r)) preencherComMargem(fora, p.pontos, p.margem);
  // A borda da exclusão é mais estreita que a margem: no olho, na boca e no fio o valor é zero.
  const exclusao = suavizar(fora, e * BORDA_EXCLUSAO);
  for (let i = 0; i < pele.dados.length; i++) pele.dados[i] = Math.round((pele.dados[i] * (255 - exclusao.dados[i])) / 255);
  return pele;
}

/**
 * Máscara de pele de todos os rostos. Recebe os pontos normalizados (0 a 1) do MediaPipe.
 * null = nenhum rosto com tamanho útil.
 */
export function mascaraDePele(rostos: readonly (readonly Ponto[])[], w: number, h: number, rgba?: Uint8ClampedArray): { mascara: Mascara; raio: number; rostos: number } | null {
  const uteis = rostos
    .filter((r) => r.length >= PONTOS_MINIMOS)
    .map((r) => r.map((p) => ({ x: p.x * w, y: p.y * h })))
    .filter((r) => escalaDoRosto(r) >= Math.max(w, h) * 0.04);
  if (!uteis.length) return null;
  const todas = uteis.map((r) => mascaraDoRosto(r, w, h, rgba));
  const mascara = todas[0];
  for (const m of todas.slice(1)) for (let i = 0; i < m.dados.length; i++) if (m.dados[i] > mascara.dados[i]) mascara.dados[i] = m.dados[i];
  return { mascara, raio: raioParaRosto(Math.max(...uteis.map(escalaDoRosto)), Math.max(w, h)), rostos: uteis.length };
}
