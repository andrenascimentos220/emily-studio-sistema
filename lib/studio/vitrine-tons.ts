// Tons editoriais da vitrine (puro): escuro QUENTE (obsidiana / grafite-ameixa) derivado da cor
// decorativa do tema, em vez do cinza-azulado de sistema — funciona com qualquer paleta futura.
// CTA com leve gradiente na cor de destaque (texto escuro com contraste ≥ 4.5:1).
import type { TemaInfo } from "@/lib/studio/temas";

const hex = (h: string) => {
  const v = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
};
const paraHex = (rgb: number[]) => `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")}`;

/** Mistura a → b na proporção t (0 = a, 1 = b). */
export function misturar(a: string, b: string, t: number): string {
  const [x, y] = [hex(a), hex(b)];
  return paraHex(x.map((c, i) => c + (y[i] - c) * t));
}

const rgba = (h: string, a: number) => `rgba(${hex(h).join(", ")}, ${a})`;

function luminancia(h: string): number {
  const [r, g, b] = hex(h).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const BASE = "#08070a";

export interface TonsEditoriais {
  fundo: string;
  superficie: string;
  card: string;
  /** Fim do gradiente do botão principal (destaque um pouco mais profundo). */
  ctaFim: string;
  vars: Record<string, string>;
}

export function tonsEditoriais(t: Pick<TemaInfo, "destaque" | "decorativa" | "destaqueTexto">): TonsEditoriais {
  const fundo = misturar(BASE, t.decorativa, 0.07);
  const superficie = misturar(BASE, t.decorativa, 0.11);
  const card = misturar(BASE, t.decorativa, 0.16);
  const ctaFim = misturar(t.destaque, t.decorativa, 0.28);
  return {
    fundo,
    superficie,
    card,
    ctaFim,
    vars: {
      "--background": fundo,
      "--card": card,
      "--popover": card,
      "--muted": card,
      "--superficie": superficie,
      "--borda": rgba(t.destaque, 0.13),
      "--borda-forte": rgba(t.destaque, 0.42),
      "--cta-inicio": t.destaque,
      "--cta-fim": ctaFim,
      "--cta-texto": t.destaqueTexto,
      "--cta-sombra": rgba(t.destaque, 0.28),
      "--aura": rgba(t.destaque, 0.32),
      "--aura-quente": rgba("#ffb48a", 0.14),
    },
  };
}
