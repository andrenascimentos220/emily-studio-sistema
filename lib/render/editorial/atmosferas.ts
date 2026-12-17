// As 3 atmosferas do Kit Editorial, derivadas AUTOMATICAMENTE da paleta da marca (nenhuma cor de
// estúdio fixa): a mesma identidade em três climas, sempre com contraste de leitura garantido.
//  - editorial-claro: papel off-white tingido pelo destaque, tinta escura da marca;
//  - soft-marca: o rosado/tom da marca como fundo pastel;
//  - luxo-escuro: a cor mais escura da marca aprofundada, texto claro e acento luminoso.

import { adaptToBackground, contrastRatio, luminance, mixColors } from "@/lib/design/color";
import type { BrandPalette } from "@/lib/design/styles";

import { ATMOSFERAS, type Atmosfera } from "@/lib/design/kit";

export { ATMOSFERAS, type Atmosfera };

export interface Tinta {
  atmosfera: Atmosfera;
  escuro: boolean;
  /** Fundo da peça. */
  fundo: string;
  /** Títulos (serifa). */
  titulo: string;
  /** Texto corrido, pílulas e @. */
  texto: string;
  /** Fios, setas, brilhos e números (≥ 3:1 com o fundo). */
  acento: string;
  /** Cursiva e palavra-chave destacada (≥ 4.5:1 com o fundo). */
  enfase: string;
  /** Base das pílulas translúcidas (rgba). */
  vidro: string;
  /** Borda das pílulas e molduras (rgba). */
  borda: string;
}

const rgba = (hex: string, a: number) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${a})`;
};

/** A cor da marca que mais lê sobre o fundo (ou a mais próxima ajustada até ler). */
function legivel(cores: string[], fundo: string, min: number): string {
  return cores.find((c) => contrastRatio(c, fundo) >= min) ?? adaptToBackground(cores[0], fundo, min);
}

/** Saturação (0 a 1) de um hex: o tom mais "vivo" da marca é o que dá ênfase. */
function saturacao(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export function tintaDa(atmosfera: Atmosfera, p: BrandPalette): Tinta {
  const cores = [p.fundo, p.titulo, p.destaque, p.texto];
  const porLuz = [...cores].sort((a, b) => luminance(a) - luminance(b));
  const escura = porLuz[0];
  // Tom da marca para fundos/acentos (o destaque) e o mais saturado para a ÊNFASE (palavra-chave, cursiva).
  const tom = p.destaque;
  const vivo = [...cores].sort((a, b) => saturacao(b) - saturacao(a))[0];

  if (atmosfera === "luxo-escuro") {
    const fundo = luminance(escura) < 0.08 ? escura : mixColors(escura, "#000000", 0.35);
    const claras = [...porLuz].reverse();
    return {
      atmosfera, escuro: true, fundo,
      titulo: legivel(["#F7F2EF", ...claras], fundo, 10),
      texto: adaptToBackground(mixColors("#FFFFFF", fundo, 0.25), fundo, 7),
      acento: legivel([vivo, tom, ...claras], fundo, 3),
      enfase: legivel([vivo, tom, ...claras], fundo, 4.5),
      vidro: rgba("#FFFFFF", 0.1),
      borda: rgba("#FFFFFF", 0.28),
    };
  }
  const fundo = atmosfera === "soft-marca" ? mixColors(tom, "#FFFFFF", 0.6) : mixColors(tom, "#FBF8F6", 0.92);
  const tinta = legivel(porLuz, fundo, 7);
  const malva = mixColors(tom, escura, 0.45);
  return {
    atmosfera, escuro: false, fundo,
    titulo: tinta,
    texto: adaptToBackground(mixColors(tinta, fundo, 0.2), fundo, 4.5),
    acento: adaptToBackground(atmosfera === "soft-marca" ? malva : tom, fundo, 3),
    // O tom vivo escurecido só até ler (4.5:1): continua rosa/magenta, não vira cinza.
    enfase: adaptToBackground(mixColors(vivo, escura, 0.12), fundo, 4.5),
    vidro: rgba("#FFFFFF", atmosfera === "soft-marca" ? 0.42 : 0.55),
    borda: rgba("#FFFFFF", 0.75),
  };
}

export { rgba };
