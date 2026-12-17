// Mapa de cores editoriais por nome para estúdios de beleza (puro, sem dependências de I/O).
//
// "Coloca o fundo vermelho" NUNCA vira #FF0000 com texto preto: vira um rubi/bordô de revista com
// textos em creme e champanhe. Cada cor pedida por nome tem um tom de FUNDO (profundo, para a
// arte inteira), um TOM médio (para título/destaque quando a cor vai num elemento) e o trio de
// textos que conversa com aquele fundo. Hex vindo do GPT sem a cliente ter digitado um hex passa
// por `suavizarCorPedida` (sem neon); "harmoniza o tom" ajusta saturação/luz mantendo a matiz.

import { contrastRatio, hexToHsl, hslToHex, isHexColor, MIN_CONTRAST } from "@/lib/design/color";

export interface CorEditorial {
  /** Nome editorial do tom (vai na mensagem: "fundo rubi editorial"). */
  nome: string;
  /** Fundo da arte (profundo ou claro de estúdio), nunca a cor pura. */
  fundo: string;
  /** Tom médio da cor, para título/destaque/texto pintados com ela. */
  tom: string;
  /** Título sobre esse fundo. */
  titulo: string;
  /** Destaque (selo, botão, filetes) sobre esse fundo. */
  destaque: string;
  /** Subtítulo e @ sobre esse fundo. */
  texto: string;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Tabela editorial (ordem importa: "vinho"/"bordô" antes de "rosa"; "rosê" ≠ "rosa choque"). */
const TABELA: readonly [RegExp, CorEditorial][] = [
  [/\b(vermelh\w*|rubi|bordo|bordeaux|vinho|carmim|cereja|marsala|escarlate|encarnad\w*)\b/,
    { nome: "rubi editorial", fundo: "#7A1E2E", tom: "#9E2F3F", titulo: "#FAF3EC", destaque: "#EBD2B4", texto: "#F3E3D6" }],
  [/\b(verde\w*|oliva|musgo|salvia|esmeralda|pinheiro)\b/,
    { nome: "verde pinheiro", fundo: "#1F3A2F", tom: "#4E6B57", titulo: "#F1E9DA", destaque: "#D9C08F", texto: "#E6E1D3" }],
  [/\b(azul\w*|marinho|navy|petroleo|anil)\b/,
    { nome: "azul noite", fundo: "#1C2A44", tom: "#3F5A82", titulo: "#F2EDE4", destaque: "#C9B48A", texto: "#E3E7EE" }],
  [/\b(rox\w*|lilas|lavanda|violeta|uva|ameixa|berinjela)\b/,
    { nome: "ameixa", fundo: "#3A2340", tom: "#6E4A78", titulo: "#F3E9EF", destaque: "#D8B6CF", texto: "#EADDE7" }],
  [/\b(pink|magenta|fucsia|rosa choque|pink choque)\b/,
    { nome: "rosé framboesa", fundo: "#6E2A48", tom: "#A0466E", titulo: "#FAEFF3", destaque: "#F0C6D6", texto: "#F1DEE6" }],
  [/\b(ros[ae]\w*|rose|blush|nude rosado)\b/,
    { nome: "rosé editorial", fundo: "#F3E1E1", tom: "#B05A75", titulo: "#7A3550", destaque: "#9C4A66", texto: "#5E3A45" }],
  [/\b(amarel\w*|mostarda|ouro|dourad\w*|champanhe)\b/,
    { nome: "champanhe dourado", fundo: "#F3EAD7", tom: "#B08A3E", titulo: "#5C4320", destaque: "#8A6526", texto: "#5A4A33" }],
  [/\b(laranj\w*|terracota|coral|pessego|tijolo|cobre)\b/,
    { nome: "terracota", fundo: "#7A3B25", tom: "#B5643F", titulo: "#FAF0E6", destaque: "#EBC9A8", texto: "#F2E1D2" }],
  [/\b(marrom|chocolate|cafe|caramelo|mocha|canela)\b/,
    { nome: "chocolate", fundo: "#3B261C", tom: "#7A5238", titulo: "#F4E8DA", destaque: "#D9B48A", texto: "#E9DCCD" }],
  [/\b(beg[ea]|nude|areia|creme|off ?white|marfim)\b/,
    { nome: "nude areia", fundo: "#F1E6DA", tom: "#9C7A5F", titulo: "#4A3628", destaque: "#7A5A40", texto: "#5A4636" }],
  [/\b(pret\w*|black|preto fosco)\b/,
    { nome: "preto elegante", fundo: "#141414", tom: "#3A3A3A", titulo: "#F3ECE3", destaque: "#C9A45C", texto: "#E2DCD3" }],
  [/\b(branc\w*|white)\b/,
    { nome: "off-white", fundo: "#FAF7F2", tom: "#6B6259", titulo: "#2A2420", destaque: "#8C6A4A", texto: "#4A423B" }],
  [/\b(cinza\w*|grafite|chumbo|prata)\b/,
    { nome: "grafite", fundo: "#2B2D31", tom: "#5E6168", titulo: "#F1ECE6", destaque: "#C8B9A6", texto: "#DCD8D2" }],
];

/** Cor citada POR NOME no pedido (sem hex digitado). A última citada vence ("tira o verde, põe azul"). */
export function corEditorialCitada(pedido: string): CorEditorial | null {
  if (/#[0-9a-f]{3,6}\b/i.test(pedido)) return null;
  const t = normalizar(pedido);
  let melhor: { pos: number; cor: CorEditorial } | null = null;
  for (const [re, cor] of TABELA) {
    const g = new RegExp(re.source, "g");
    for (let m = g.exec(t); m; m = g.exec(t)) {
      // "tira o vermelho" / "sem verde": a cor citada é a que SAI, não a nova.
      const antes = t.slice(Math.max(0, m.index - 14), m.index);
      if (/\b(tira|tirar|sem|remove|menos)\b[^,.]*$/.test(antes)) continue;
      if (!melhor || m.index > melhor.pos) melhor = { pos: m.index, cor };
    }
  }
  return melhor?.cor ?? null;
}

/** O pedido digitou um hex ("#7A1E2E"): a cor fica como ela escreveu. */
export function temHexDigitado(pedido: string): boolean {
  return /#[0-9a-f]{6}\b/i.test(pedido);
}

/**
 * Hex do GPT sem a cliente ter digitado um hex: cores puras/neon viram tons de estúdio, mantendo a
 * matiz. Fundo saturado de meio-tom desce para um tom profundo (vermelho → bordô); pastel claro
 * fica claro; neutros passam intactos.
 */
export function suavizarCorPedida(hex: string, papel: "fundo" | "texto"): string {
  if (!isHexColor(hex)) return hex;
  const [h, s, l] = hexToHsl(hex);
  if (s < 0.15) return hex.toUpperCase();
  if (papel === "fundo") {
    if (l >= 0.8) return hslToHex(h, Math.min(s, 0.45), Math.max(l, 0.88));
    if (s <= 0.55 && (l <= 0.34 || l >= 0.72)) return hex.toUpperCase();
    return hslToHex(vermelhoParaBordo(h), Math.min(s, 0.6), Math.min(l, 0.3));
  }
  if (s <= 0.62) return hex.toUpperCase();
  return hslToHex(h, 0.55, Math.min(Math.max(l, 0.3), 0.7));
}

/** Vermelho puro (matiz 0°) puxa para o bordô/carmim (352°), o vermelho de revista. */
function vermelhoParaBordo(h: number): number {
  return h <= 12 || h >= 345 ? 352 : h;
}

/** O pedido é "harmoniza o tom" (com os typos de voz/teclado: "armoniza", "hamoniza"). */
export function pedidoHarmonizar(pedido: string): boolean {
  const t = normalizar(pedido);
  return /\b(h?armoni[sz]\w*|hamoni[sz]\w*|harmon\w*)\b/.test(t) ||
    /\b(menos (berrante|gritante|chamativ\w*|saturad\w*|forte|vibrante)|tom mais (sofisticad\w*|elegante|chique|fechado)|deixa (a cor|o tom|o fundo) mais (sofisticad\w*|elegante|chique))\b/.test(t);
}

/**
 * "Harmoniza o tom": a MESMA matiz com saturação e luz de estúdio. Vermelho berrante → carmim/
 * bordô profundo; pastel estourado → pastel suave; neutro fica neutro (nunca vira cinza #E0E0E0).
 */
export function harmonizarCor(hex: string): string {
  if (!isHexColor(hex)) return hex;
  const [h0, s, l] = hexToHsl(hex);
  if (s < 0.08) return hex.toUpperCase();
  const h = vermelhoParaBordo(h0);
  if (l >= 0.7) return hslToHex(h, Math.min(Math.max(s, 0.3), 0.42), Math.min(Math.max(l, 0.86), 0.92));
  // Tom profundo de revista: saturação até 0.58 e luz 0.22–0.3. Um tom que já é de estúdio
  // (rubi #7A1E2E) praticamente não muda; o berrante (#FF0000) desce para o carmim/bordô.
  const sat = Math.min(s, 0.58); // nunca satura mais um tom que já é sóbrio (grafite continua grafite)
  const luz = l > 0.3 ? Math.min(Math.max(l * 0.6, 0.26), 0.3) : Math.max(l, 0.2);
  return hslToHex(h, sat, luz);
}

/** Textos que conversam com um fundo qualquer: creme/champanhe no escuro, tinta quente no claro. */
export function textosParaFundo(fundo: string): Pick<CorEditorial, "titulo" | "destaque" | "texto"> {
  const escuro = contrastRatio("#FAF3EC", fundo) >= contrastRatio("#2A1E1A", fundo);
  const [h, s] = hexToHsl(fundo);
  // Fundo neutro (cinza/off-white): tinta quente neutra, sem inventar uma matiz.
  const [hue, sat] = s < 0.08 ? [25, 0.18] : [h, 0.45];
  const base = escuro
    ? { titulo: "#FAF3EC", destaque: "#EBD2B4", texto: "#F1E4D8" }
    : { titulo: hslToHex(hue, sat, 0.25), destaque: hslToHex(hue, sat, 0.32), texto: hslToHex(hue, Math.min(sat, 0.2), 0.28) };
  const ok = (c: string) => contrastRatio(c, fundo) >= MIN_CONTRAST;
  return {
    titulo: ok(base.titulo) ? base.titulo : escuro ? "#FFFFFF" : "#1E1416",
    destaque: ok(base.destaque) ? base.destaque : escuro ? "#F3E6D8" : "#2A1E1A",
    texto: ok(base.texto) ? base.texto : escuro ? "#F7F1EA" : "#2A1E1A",
  };
}
