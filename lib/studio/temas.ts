// Temas da vitrine pública (escolhidos em /dashboard/vitrine). Todos com contraste WCAG
// ≥ 4,5:1 entre texto/destaque e fundo/cartão (medido para cada combinação).
import type { VitrineTema } from "@/lib/studio/types";

export interface TemaInfo {
  nome: string;
  fundo: string;
  card: string;
  destaque: string;
  /** Texto escuro sobre o botão de destaque. */
  destaqueTexto: string;
  texto: string;
  secundario: string;
  /** Cor decorativa (degradês e brilhos; não é usada em texto). */
  decorativa: string;
}

export const TEMA_INFO: Record<VitrineTema, TemaInfo> = {
  "grafite-rosa": { nome: "Grafite & rosa (marca)", fundo: "#1b1f25", card: "#252b32", destaque: "#f7accf", destaqueTexto: "#2a1b24", texto: "#e0e0e0", secundario: "#b4bac1", decorativa: "#a16585" },
  "noir-dourado": { nome: "Noir & dourado", fundo: "#121212", card: "#1d1d1d", destaque: "#e5c88f", destaqueTexto: "#211a0d", texto: "#ede6d6", secundario: "#bdb6a7", decorativa: "#8a6d3b" },
  "vinho-rose": { nome: "Vinho & rosé", fundo: "#241015", card: "#321a20", destaque: "#f1c4cf", destaqueTexto: "#2a1218", texto: "#f3e6e1", secundario: "#cdb8b3", decorativa: "#8c3b52" },
};

/** Variáveis CSS do tema para aplicar num contêiner .theme-studio da vitrine. */
export function temaCssVars(tema: VitrineTema): Record<string, string> {
  const t = TEMA_INFO[tema];
  return {
    "--background": t.fundo,
    "--card": t.card,
    "--popover": t.card,
    "--muted": t.card,
    "--primary": t.destaque,
    "--primary-foreground": t.destaqueTexto,
    "--foreground": t.texto,
    "--card-foreground": t.texto,
    "--popover-foreground": t.texto,
    "--muted-foreground": t.secundario,
    "--ring": t.destaque,
    "--brand-malva": t.decorativa,
    "--brand-rosa": t.destaque,
    "--brand-rose": t.destaque,
  };
}
