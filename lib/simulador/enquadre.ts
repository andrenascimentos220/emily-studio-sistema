import type { Ajuste, Lado, LinhaOlho, Pt } from "./geometria";

// Enquadre da FOTO no Simulador Lash: giro em quartos de volta (foto deitada na maca),
// inclinação fina, zoom e posição. A foto de trabalho é redesenhada a partir da original com uma
// única matriz, e os olhos acompanham pela mesma matriz. Como tudo (cílios, Dividir, Antes e
// depois) usa a foto de trabalho, o resultado exportado sai exatamente como na tela.

export interface Enquadre {
  /** Quartos de volta no sentido horário (0–3). */
  quartos: number;
  /** Inclinação fina em graus (-20 a 20). */
  inclinacao: number;
  /** 1 a 3. */
  zoom: number;
  /** Deslocamento em pixels da foto de trabalho. */
  px: number;
  py: number;
}

export const ENQUADRE_PADRAO: Enquadre = { quartos: 0, inclinacao: 0, zoom: 1, px: 0, py: 0 };
export const ZOOM_MAX = 3;
export const INCLINACAO_MAX = 20;

/** Matriz afim no formato do canvas: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matriz = [number, number, number, number, number, number];

const RAD = Math.PI / 180;

export const ehPadrao = (e: Enquadre) => e.quartos === 0 && e.inclinacao === 0 && e.zoom === 1 && e.px === 0 && e.py === 0;

/** Tamanho da foto de trabalho (troca largura/altura a cada quarto de volta). */
export function dimensoes(W: number, H: number, e: Enquadre): [number, number] {
  return e.quartos % 2 ? [H, W] : [W, H];
}

/** Escala mínima para a foto inclinada cobrir o quadro todo (sem cantos vazios). */
function cobertura(Wo: number, Ho: number, graus: number): number {
  const a = Math.abs(graus) * RAD;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return Math.max((Wo * c + Ho * s) / Wo, (Wo * s + Ho * c) / Ho);
}

/** Mantém zoom, inclinação e deslocamento dentro do que a foto consegue cobrir. */
export function limitar(W: number, H: number, e: Enquadre): Enquadre {
  const quartos = ((Math.round(e.quartos) % 4) + 4) % 4;
  const inclinacao = Math.max(-INCLINACAO_MAX, Math.min(INCLINACAO_MAX, e.inclinacao));
  const zoom = Math.max(1, Math.min(ZOOM_MAX, e.zoom));
  const [Wo, Ho] = dimensoes(W, H, { ...e, quartos });
  const cob = cobertura(Wo, Ho, inclinacao);
  const folgaX = (Wo * cob * (zoom - 1)) / 2;
  const folgaY = (Ho * cob * (zoom - 1)) / 2;
  return {
    quartos,
    inclinacao,
    zoom,
    px: Math.max(-folgaX, Math.min(folgaX, e.px)),
    py: Math.max(-folgaY, Math.min(folgaY, e.py)),
  };
}

/** Da foto original (W×H) para a foto de trabalho. */
export function matriz(W: number, H: number, e: Enquadre): Matriz {
  const [Wo, Ho] = dimensoes(W, H, e);
  const ang = (e.quartos * 90 + e.inclinacao) * RAD;
  const s = e.zoom * cobertura(Wo, Ho, e.inclinacao);
  const cos = Math.cos(ang) * s;
  const sin = Math.sin(ang) * s;
  // T(centro + desloc) · R · S · T(-centro original)
  return [cos, sin, -sin, cos, Wo / 2 + e.px - (cos * W) / 2 + (sin * H) / 2, Ho / 2 + e.py - (sin * W) / 2 - (cos * H) / 2];
}

export function aplicar(m: Matriz, p: Pt): Pt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export function inverter(m: Matriz): Matriz {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c || 1;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** m2 depois de m1. */
export function compor(m2: Matriz, m1: Matriz): Matriz {
  return [
    m2[0] * m1[0] + m2[2] * m1[1],
    m2[1] * m1[0] + m2[3] * m1[1],
    m2[0] * m1[2] + m2[2] * m1[3],
    m2[1] * m1[2] + m2[3] * m1[3],
    m2[0] * m1[4] + m2[2] * m1[5] + m2[4],
    m2[1] * m1[4] + m2[3] * m1[5] + m2[5],
  ];
}

/** Matriz que leva um ponto da foto de trabalho antiga para a nova. */
export function transicao(W: number, H: number, de: Enquadre, para: Enquadre): Matriz {
  return compor(matriz(W, H, para), inverter(matriz(W, H, de)));
}

/** Os olhos (e o arraste manual) acompanham a foto: mesma matriz, o deslocamento só gira/escala. */
export function acompanhar(
  m: Matriz,
  olhos: Record<Lado, LinhaOlho>,
  ajustes: Record<Lado, Ajuste>,
): { olhos: Record<Lado, LinhaOlho>; ajustes: Record<Lado, Ajuste> } {
  const linear = (a: Ajuste): Ajuste => ({ ...a, dx: m[0] * a.dx + m[2] * a.dy, dy: m[1] * a.dx + m[3] * a.dy });
  return {
    olhos: { esq: olhos.esq.map((p) => aplicar(m, p)), dir: olhos.dir.map((p) => aplicar(m, p)) },
    ajustes: { esq: linear(ajustes.esq), dir: linear(ajustes.dir) },
  };
}

/** Redesenha a foto de trabalho (reaproveita o canvas: no Safari, canvas novo a cada quadro pesa). */
export function renderizarEm(destino: HTMLCanvasElement, original: HTMLCanvasElement, e: Enquadre): void {
  const [Wo, Ho] = dimensoes(original.width, original.height, e);
  if (destino.width !== Wo || destino.height !== Ho) {
    destino.width = Wo;
    destino.height = Ho;
  }
  const ctx = destino.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, Wo, Ho);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.setTransform(...matriz(original.width, original.height, e));
  ctx.drawImage(original, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
