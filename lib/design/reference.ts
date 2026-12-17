// Imagem enviada como REFERÊNCIA de estilo ("faz nesse estilo", "pega as cores desse post").
// A referência nunca entra na arte (não é foto do post nem é colada dentro do layout): dela só
// se aproveita o que o motor sabe reproduzir — clima de cor, disposição e formato. Este módulo é
// puro (testável sem servidor); a leitura da imagem fica em lib/render/reference.ts (sharp) e
// lib/ai/reference.ts (visão).

import { isChromatic, mixColors } from "@/lib/design/color";
import type { ArtFormat } from "@/lib/design/layouts";
import { COMPOSICOES, type LayoutStyle, type PaletaVariante } from "@/lib/design/styles";

/** Disposições que o motor sabe reproduzir (a visão escolhe a mais próxima da referência). */
export const DISPOSICOES_REFERENCIA = ["foto_grande", "texto_central", "foto_lateral", "moldura_arco", "foto_e_card", "so_texto"] as const;
export type DisposicaoReferencia = (typeof DISPOSICOES_REFERENCIA)[number];

/** Disposição da referência → estilo + composição equivalentes do motor. */
export const DISPOSICAO_PARA_LAYOUT: Record<DisposicaoReferencia, { estilo: LayoutStyle; composicao: number }> = {
  foto_grande: { estilo: "editorial", composicao: 0 },
  texto_central: { estilo: "editorial", composicao: 2 },
  foto_lateral: { estilo: "minimal", composicao: 1 },
  moldura_arco: { estilo: "luxury", composicao: 0 },
  foto_e_card: { estilo: "magazine", composicao: 0 },
  so_texto: { estilo: "minimal", composicao: 0 },
};

/** O que a análise da imagem (sharp + visão) conseguiu extrair. */
export interface LeituraReferencia {
  /** Cor média das bordas (o fundo da referência, na maioria dos posts). */
  fundo: string;
  /** Cores dominantes (sem branco/preto puros), da mais frequente à menos. */
  cores: string[];
  /** Luminância média 0–1. */
  luz: number;
  /** Altura / largura. */
  proporcao: number;
  /** Leitura da visão (null se indisponível). */
  visao: {
    ocasiao: string;
    clima: string;
    disposicao: DisposicaoReferencia;
    /** Elementos que o motor não copia (ilustrações, enfeites, colagem…). */
    elementos: string[];
  } | null;
}

export interface PlanoReferencia {
  variantePaleta?: number;
  corFundo?: string;
  corDestaque?: string;
  layoutStyle?: LayoutStyle;
  composicao?: number;
  formato?: ArtFormat;
  /** O que foi aproveitado, em português curto (vai para a cliente). */
  aproveitado: string[];
  /** O que a referência tem e o motor não reproduz (vai para a cliente, sem prometer). */
  fora: string[];
  /** Contexto para o texto do post (ocasião/clima), ex.: "Natal, clima aconchegante". */
  contexto: string;
}

const dist = (a: string, b: string) =>
  [1, 3, 5].reduce((s, i) => s + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0);

const luz = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Variação da paleta da marca mais próxima do fundo da referência (identidade preservada). */
export function varianteMaisProxima(fundoRef: string, variantes: PaletaVariante[]): number {
  let melhor = 0;
  for (let i = 1; i < variantes.length; i++) {
    if (dist(variantes[i].paleta.fundo, fundoRef) < dist(variantes[melhor].paleta.fundo, fundoRef)) melhor = i;
  }
  return melhor;
}

/** Cor da referência suavizada para o padrão premium (nada de neon/saturado puro). */
export function suavizarCor(hex: string): string {
  const c = hex.toUpperCase();
  if (!isChromatic(c, 0.55)) return c;
  return mixColors(c, luz(c) < 0.45 ? "#141414" : "#FAF7F2", 0.3);
}

/**
 * Plano de aplicação da referência:
 *  - cores: se a cliente pediu as cores ("pega as cores"), o fundo e o destaque vêm da
 *    referência (suavizados; o motor ajusta o contraste). Senão, a variação da paleta da marca
 *    mais próxima do clima da referência — a identidade da Emily continua.
 *  - disposição: a composição equivalente do motor.
 *  - formato: story se a referência é vertical 9:16 (e a cliente não pediu outro).
 */
export function planoDaReferencia(
  ref: LeituraReferencia,
  opts: { variantes?: PaletaVariante[] | null; querCores: boolean; formatoPedido?: boolean },
): PlanoReferencia {
  const plano: PlanoReferencia = { aproveitado: [], fora: [], contexto: "" };
  const destaqueRef = ref.cores.find((c) => isChromatic(c, 0.18) && dist(c, ref.fundo) > 3000);
  if (opts.querCores || !opts.variantes?.length) {
    plano.corFundo = suavizarCor(ref.fundo);
    if (destaqueRef) plano.corDestaque = suavizarCor(destaqueRef);
    plano.aproveitado.push("as cores da referência");
  } else {
    plano.variantePaleta = varianteMaisProxima(ref.fundo, opts.variantes);
    plano.aproveitado.push(`o clima de cor (paleta ${opts.variantes[plano.variantePaleta].nome}, nas cores da marca)`);
  }
  if (ref.visao) {
    const l = DISPOSICAO_PARA_LAYOUT[ref.visao.disposicao];
    plano.layoutStyle = l.estilo;
    plano.composicao = l.composicao;
    plano.aproveitado.push(`a disposição (${COMPOSICOES[l.estilo][l.composicao].toLowerCase()})`);
    plano.contexto = [ref.visao.ocasiao, ref.visao.clima].filter(Boolean).join(", ");
    plano.fora = ref.visao.elementos.slice(0, 3);
  }
  if (!opts.formatoPedido && ref.proporcao >= 1.5) {
    plano.formato = "story";
    plano.aproveitado.push("o formato vertical (story)");
  }
  return plano;
}
