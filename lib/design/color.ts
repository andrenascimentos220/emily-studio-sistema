// Utilitários de cor (WCAG) usados pelo motor de design.

const LIGHT = "#FFFFFF";
const DARK = "#1A1A1A";

/** Contraste mínimo WCAG AA para texto normal. */
export const MIN_CONTRAST = 4.5;

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Cor "de identidade" (com saturação perceptível). Branco, preto, cinzas e quase-pretos
 * como #111827 são neutros: não servem de cor de destaque.
 */
export function isChromatic(hex: string, minChroma = 0.2): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return Math.max(r, g, b) - Math.min(r, g, b) >= minChroma;
}

/** Mistura duas cores #RRGGBB (t = 0 → a, t = 1 → b). */
export function mixColors(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return (
    "#" +
    [1, 3, 5]
      .map((i) => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/** Razão de contraste WCAG entre duas cores #RRGGBB (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Adapta uma cor da marca a um fundo novo mantendo o tom: escurece (fundo claro) ou clareia
 * (fundo escuro) aos poucos até o contraste mínimo; só então cai para branco/preto.
 */
export function adaptToBackground(color: string, background: string, min = MIN_CONTRAST): string {
  if (contrastRatio(color, background) >= min) return color;
  const alvo = contrastRatio(LIGHT, background) >= contrastRatio(DARK, background) ? "#FFFFFF" : "#000000";
  for (let t = 0.15; t <= 0.9; t += 0.15) {
    const c = mixColors(color, alvo, t);
    if (contrastRatio(c, background) >= min) return c;
  }
  return ensureContrast(undefined, background);
}

/** Mantém a cor se tiver contraste suficiente com o fundo; senão usa branco ou preto. */
export function ensureContrast(color: string | undefined, background: string): string {
  if (color && contrastRatio(color, background) >= MIN_CONTRAST) return color;
  return contrastRatio(LIGHT, background) >= contrastRatio(DARK, background)
    ? LIGHT
    : DARK;
}

// ---------------------------------------------------------------------------
// Título (texto grande): legível sem perder a cor pedida
// ---------------------------------------------------------------------------

/** Contraste mínimo de título/manchete (texto grande, WCAG 3:1, com folga). */
export const MIN_CONTRAST_TITULO = 3.2;

export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Ajusta a LUMINOSIDADE de uma cor até ter contraste com o fundo, mantendo a matiz (rosa continua
 * rosa) e uma saturação de estúdio (≤ 58%, sem neon). Ex.: #F7ACCF no branco vira um rosa mais
 * fechado e legível — não um malva acinzentado como a mistura com preto de adaptToBackground.
 */
export function adaptarMantendoMatiz(color: string, background: string, min = MIN_CONTRAST_TITULO): string {
  if (contrastRatio(color, background) >= min) return color.toUpperCase();
  const [h, s, l] = hexToHsl(color);
  if (s < 0.12) return adaptToBackground(color, background, min); // cinza/neutro: não há matiz a manter
  const escurecer = contrastRatio(DARK, background) >= contrastRatio(LIGHT, background);
  const sat = Math.min(s, 0.58);
  for (let passo = 1; passo <= 45; passo++) {
    const L = escurecer ? l - passo * 0.02 : l + passo * 0.02;
    if (L < 0.12 || L > 0.94) break;
    const c = hslToHex(h, sat, L);
    if (contrastRatio(c, background) >= min) return c;
  }
  return adaptToBackground(color, background, min);
}

/** Cor do título legível sobre o fundo (texto grande: 3.2:1), preservando a matiz pedida. */
export function tituloLegivel(color: string, background: string): string {
  return adaptarMantendoMatiz(color, background, MIN_CONTRAST_TITULO);
}
