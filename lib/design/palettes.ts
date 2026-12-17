// Paletas profissionais por nicho: tons sofisticados, neutros elegantes e contraste limpo.
// Cada paleta é validada (scripts/test-design.mjs) para texto e destaque com contraste
// ≥ 4.5:1 sobre o fundo, e o fundo com ≥ 4.5:1 sobre o destaque (texto do botão CTA).

import {
  categoryFromNiche,
  isNicheCategory,
  type NicheCategory,
} from "@/lib/images/niche-photos";
import { ensureContrast, isHexColor } from "@/lib/design/color";
import type { BrandPalette } from "@/lib/design/styles";

/** Paleta do nicho: fundo, texto secundário e destaque (o título usa o destaque). */
export interface DesignPalette {
  fundo: string;
  texto: string;
  destaque: string;
}

const NICHE_BASE: Record<NicheCategory, DesignPalette> = {
  // Os 5 nichos do produto: nudes, rosé, champanhe, vinho e grafite (dessaturados).
  estetica_facial: { fundo: "#F3EDE6", texto: "#4A3F38", destaque: "#6E4436" },
  beleza_cilios_maquiagem: { fundo: "#1C1718", texto: "#E9DCD3", destaque: "#D8B4A0" },
  unhas_manicure: { fundo: "#F6E9E6", texto: "#5A3E3B", destaque: "#7A2E3A" },
  cabeleireiro_salao: { fundo: "#2E2A27", texto: "#EDE6DE", destaque: "#D4AF8A" },
  barbearia: { fundo: "#151515", texto: "#E0D6C8", destaque: "#C8A165" },
};

/** Paletas por nicho, já no formato por função (título = destaque). */
export const NICHE_PALETTES: Record<NicheCategory, BrandPalette> = Object.fromEntries(
  Object.entries(NICHE_BASE).map(([k, p]) => [k, { ...p, titulo: p.destaque }]),
) as unknown as Record<NicheCategory, BrandPalette>;

/** Categoria final do post: a escolhida pelo GPT, ou inferida pelo nicho em texto livre. */
export function resolveCategory(categoria: unknown, nicho: string): NicheCategory {
  return isNicheCategory(categoria) ? categoria : categoryFromNiche(nicho);
}

export interface ResolvedPalette extends BrandPalette {
  categoria: NicheCategory;
  /** "marca" = paleta definida no painel; "nicho" = paleta profissional do nicho. */
  origem: "nicho" | "marca";
}

function isPalette(p: unknown): p is BrandPalette {
  if (typeof p !== "object" || p === null) return false;
  const v = p as Record<string, unknown>;
  return ["fundo", "titulo", "destaque", "texto"].every((k) => isHexColor(v[k]));
}

/**
 * Paleta da arte: a da marca (definida no painel) quando existir, senão a do nicho.
 * Título, destaque e texto são corrigidos para contraste ≥ 4.5:1 com o fundo.
 */
export function resolvePalette(
  categoria: unknown,
  nicho: string,
  brandPalette?: BrandPalette | null,
): ResolvedPalette {
  const cat = resolveCategory(categoria, nicho);
  const marca = isPalette(brandPalette);
  const base = marca ? brandPalette : NICHE_PALETTES[cat];
  const fundo = base.fundo.toUpperCase();
  return {
    fundo,
    titulo: ensureContrast(base.titulo.toUpperCase(), fundo),
    destaque: ensureContrast(base.destaque.toUpperCase(), fundo),
    texto: ensureContrast(base.texto.toUpperCase(), fundo),
    categoria: cat,
    origem: marca ? "marca" : "nicho",
  };
}