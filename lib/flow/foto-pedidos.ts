// Pedidos sobre o ESPAÇO da foto na arte (sem GPT, testáveis):
//  - divisão foto × degradê/fundo: "desce o degradê", "mais foto", "menos texto", "meio a meio";
//  - foto inteira na largura: "mostra as duas sobrancelhas", "a foto inteira", "não corta dos lados".
// Nenhum deles troca o estilo da arte (o GPT às vezes respondia mudando para "Revista").

import { normalizeText } from "@/lib/design/copy";
import { DIVISAO_FOTO } from "@/lib/design/kit";

const limpar = (t: string) => normalizeText(t).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export type PedidoDivisao = "mais_foto" | "menos_foto" | "meio";

/** A área de texto/cor da arte: "degradê", "gradiente", "fundo rosa", "sombra", "faixa", "bloco". */
const AREA = "(degrade|degrades|gradiente|gradient|fundo|sombra|faixa|bloco|parte (de|do) (texto|baixo)|area (de|do) texto|caixa de texto)";

/**
 * "desça mais esse fundo rosa gradiente", "mais foto", "menos texto", "meio a meio ou mais da foto do que
 * da sombra" → mais_foto / meio; "sobe o degradê", "mais espaço pro texto" → menos_foto. Null = outro pedido.
 */
export function pedidoDeDivisao(text: string): PedidoDivisao | null {
  const t = limpar(text);
  if (!t) return null;
  // Cor do fundo ("muda o fundo para rosa", "fundo mais claro") é outra ação.
  if (/\b(cor|claro|clara|escuro|escura|clareia|escurece|tom|rosa claro|nude|vinho)\b/.test(t) && !/\b(desc\w*|abaix\w*|sob\w*|sub\w*|meio a meio|metade|mais (da |de )?foto|menos)\b/.test(t)) return null;
  const maisFoto =
    new RegExp(`\\b(desc\\w*|desca|abaix\\w*|diminu\\w*|reduz\\w*|encolh\\w*|menor)\\b.{0,30}\\b${AREA}\\b`).test(t) ||
    new RegExp(`\\b${AREA}\\b.{0,20}\\b(mais (pra|para) baixo|menor|menos alto|mais baixo|desc\\w*)\\b`).test(t) ||
    /\b(mais|maior) (da |de )?(foto|imagem)\b|\b(foto|imagem) (maior|mais alta|aparecendo mais|com mais espaco)\b|\baument\w* (a )?(foto|imagem)\b/.test(t) ||
    new RegExp(`\\bmenos (de |do |da )?(texto|${AREA})\\b`).test(t);
  const meio = /\b(meio a meio|metade metade|metade (da arte|foto)|50 ?(%|por cento)?( a | e | )50)\b/.test(t);
  const menosFoto =
    new RegExp(`\\b(sob\\w*|sub\\w*|levant\\w*|aument\\w*|maior)\\b.{0,30}\\b${AREA}\\b`).test(t) ||
    /\bmenos (da |de )?(foto|imagem)\b|\b(foto|imagem) menor\b|\bmais (espaco )?(pro|para o|pra) texto\b/.test(t);
  // "meio a meio OU mais da foto": ela aceita mais foto — vale o meio a meio puxado para a foto.
  if (meio) return maisFoto ? "mais_foto" : "meio";
  if (maisFoto && !menosFoto) return "mais_foto";
  if (menosFoto && !maisFoto) return "menos_foto";
  return null;
}

/** Próxima divisão (fração da altura para a foto) a partir da atual. */
export function proximaDivisao(atual: number | undefined, formato: "feed" | "story", pedido: PedidoDivisao): number {
  const padrao = formato === "story" ? DIVISAO_FOTO.story : DIVISAO_FOTO.feed;
  const base = atual ?? padrao;
  // "Mais foto" nunca deixa a foto abaixo da metade da arte.
  const v = pedido === "meio" ? 0.5 : pedido === "mais_foto" ? Math.max(base + DIVISAO_FOTO.passo, 0.5) : base - DIVISAO_FOTO.passo;
  return Math.round(Math.min(DIVISAO_FOTO.max, Math.max(DIVISAO_FOTO.min, v)) * 100) / 100;
}

/**
 * "mostra as duas sobrancelhas", "mostre a foto inteira", "não corta dos lados", "aparece as pontas",
 * "a sobrancelha tá cortada": a foto entra inteira na LARGURA (sem cortar as laterais).
 */
export function pedidoFotoInteira(text: string): boolean {
  const t = limpar(text);
  return /\b(mostr\w*|aparec\w*|ver|caber|cabe|enquadr\w*|coloc\w*)\b.{0,20}\b(as duas|ambas|as 2|os dois|os 2)\b.{0,12}\b(sobrancelh\w*|olhos?|lados?|pontas?)\b/.test(t) ||
    /\b(foto|imagem) (toda|inteira|completa)\b|\b(toda|inteira) a (foto|imagem)\b/.test(t) ||
    /\b(nao|sem) (cort\w*|corta)\b.{0,20}\b(lados?|laterais|pontas?|sobrancelh\w*|cantos?)\b/.test(t) ||
    /\b(sobrancelh\w*|pontas?|lados?|laterais)\b.{0,15}\b(cortad\w*|cortando)\b/.test(t) ||
    /\b(cortad\w*|cortando)\b.{0,15}\b(as )?(pontas|laterais|lados|sobrancelh\w*)\b/.test(t);
}
