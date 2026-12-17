// Formatos da arte e detecção do pedido de story.

export type ArtFormat = "feed" | "story";

/**
 * Story quando o cliente pede "story(s)", "vertical", "status" ou "9:16" — inclusive como sai da
 * digitação/áudio: "stores", "stori", "istory", "estories", "storys". Senão feed 1:1.
 * ("história" e "store" no singular não contam.)
 */
const STORY_PATTERN =
  /\b((e|i)?st[oó]r(y|ys|ies|ie|is|i|es)|st[oó]ri(e|es|s)?|status|vertical|9\s*(:|x|\/|por)\s*16)\b/i;

export function detectFormat(mensagem: string): ArtFormat {
  return STORY_PATTERN.test(mensagem) ? "story" : "feed";
}
