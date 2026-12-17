// Banco de fotos reais e humanizadas por nicho (Pexels, licença livre para uso comercial:
// https://www.pexels.com/license/). Cada foto foi escolhida a dedo e revista visualmente
// em 2026-11-17: pessoas reais, luz natural ou de estúdio, sem renders 3D, sem marcas de
// terceiros e sem textos em outro idioma. O número é o ID da página
// https://www.pexels.com/photo/<id>/.
//
// A cada nova arte, pickNichePhoto() roda o banco do nicho (ver lib/design/engine.ts),
// para que posts seguidos do mesmo cliente nunca repitam a mesma foto.

const NICHE_PHOTO_IDS = {
  // Os 5 nichos do produto (beleza, estética e barbearia). Revisto em 2026-11-22: saíram a
  // foto de maquiagem dos cílios e duas fracas de unhas; entraram design de sobrancelha e
  // esmaltação em gel de estúdio.
  // Estética: facial, corporal e procedimentos estéticos.
  estetica_facial: [3985329, 7446671, 3738349, 19242406, 5069612],
  // Cílios e sobrancelhas: extensão, lash lifting, design de sobrancelha, henna, brow lamination.
  // Curadoria editorial de 2026-11-22: saíram as fotos clínicas (luva preta com pinça, pad branco
  // colado no olho, sala branca estourada). Ficam só resultados prontos com luz quente/natural:
  // olhar com cílios, sobrancelha feita em enquadramento de revista, rosto com pele real (sem rímel:
  // extensão de cílios não é máscara). Revisto em 2026-11-23: saíram o close frontal com olheiras
  // marcadas e cílios discretos (7588368) e o ângulo de baixo para cima com cílios naturais demais
  // (7298692); o olhar marcante (3581556) abre o banco.
  beleza_cilios_maquiagem: [3581556, 21412169, 7479587, 3373716, 8558248],
  unhas_manicure: [16363470, 4677845, 14018564, 19988191, 14267564],
  cabeleireiro_salao: [3993290, 3065171, 8467969, 3993312],
  barbearia: [2076930, 1836983, 3105409, 7518731, 1813272],
} as const satisfies Record<string, readonly number[]>;

export type NicheCategory = keyof typeof NICHE_PHOTO_IDS;

/** Os 5 nichos do produto, na ordem do seletor do painel. */
export const NICHE_CATEGORIES: readonly NicheCategory[] = [
  "estetica_facial",
  "beleza_cilios_maquiagem",
  "unhas_manicure",
  "cabeleireiro_salao",
  "barbearia",
];

/** Nicho usado quando um registro antigo (pizzaria, moda…) ou um texto livre não casa com nenhum. */
export const NICHO_FALLBACK: NicheCategory = "estetica_facial";

/** URL direta da foto no CDN do Pexels, com largura suficiente para o story (960 px úteis). */
export function pexelsUrl(id: number): string {
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;
}

/** Banco de fotos de cada nicho (URLs). */
export const NICHE_PHOTO_POOLS = Object.fromEntries(
  Object.entries(NICHE_PHOTO_IDS).map(([k, ids]) => [k, ids.map(pexelsUrl)]),
) as unknown as Record<NicheCategory, readonly string[]>;

export function isNicheCategory(value: unknown): value is NicheCategory {
  return typeof value === "string" && Object.hasOwn(NICHE_PHOTO_IDS, value);
}

/**
 * Escolhe a foto do nicho para uma arte. `seed` deve mudar a cada geração (ex: número de
 * posts do cliente): seeds consecutivas percorrem o banco inteiro antes de repetir uma foto.
 */
export function pickNichePhoto(categoria: NicheCategory, seed: number): string {
  const pool = NICHE_PHOTO_POOLS[categoria];
  const i = ((Math.trunc(seed) % pool.length) + pool.length) % pool.length;
  return pool[i];
}

/** Semente estável para um texto (ex: telefone do cliente), para variar o ponto de partida. */
export function hashSeed(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Palavras-chave para inferir a categoria a partir do nicho em texto livre (fallback). */
const KEYWORDS: [RegExp, NicheCategory][] = [
  [/barb|masculin/, "barbearia"],
  [/c[ií]lio|lash|brow|sobrancelha|henna|maquiag|make/, "beleza_cilios_maquiagem"],
  [/unha|manicure|pedicure|nail|esmalt/, "unhas_manicure"],
  [/cabel|sal[aã]o|hair|escova|mecha|colora/, "cabeleireiro_salao"],
  [/est[eé]tica|beleza|spa|skin|pele|facial|corporal|depila|drenag|massag/, "estetica_facial"],
];

/** Categoria a partir do nicho em texto livre; o que não é dos 5 nichos cai no fallback seguro. */
export function categoryFromNiche(nicho: string): NicheCategory {
  const n = nicho.toLowerCase();
  return KEYWORDS.find(([re]) => re.test(n))?.[1] ?? NICHO_FALLBACK;
}
