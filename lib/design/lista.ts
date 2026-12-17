// Listas na arte (posts educativos: "5 benefícios", "3 cuidados", "dicas"). Puro (sem servidor):
// usado pelo motor de design, pelo pipeline do bot e pelos testes.
//  - extrairLista(): lê itens numerados/marcados de uma mensagem (várias linhas ou "1. … 2. …"
//    numa linha só) e separa o título da instrução ("Tem que colocar no título: …");
//  - itensDaArte(): versões curtas e escaneáveis de cada item, SEM cortar frase no meio.

import { fraseQueCabe, normalizeText } from "@/lib/design/copy";

export const LISTA = {
  minItens: 2,
  maxItens: 5,
  /** Cada tópico cabe em até 2 linhas da coluna do layout. */
  itemMaxPalavras: 9,
  itemMaxCaracteres: 58,
  /** O título do Editorial List tem 3 linhas: frases completas um pouco maiores que a capa. */
  tituloMaxPalavras: 12,
  tituloMaxCaracteres: 66,
} as const;

export interface ListaDoPedido {
  /** Título dito junto da lista (sem a instrução), ou null. */
  titulo: string | null;
  itens: string[];
}

/** "1. Texto", "1) Texto", "1 - Texto", "• Texto", "- Texto", "✅ Texto". */
const ITEM = /^\s*(?:(\d{1,2})\s*(?:[.)\-–:]|º|°)\s*|[-•*·▪●◦✓✔✅➡️→]+\s*)(\S.*)$/u;
/** "… 1. Primeiro 2. Segundo 3. Terceiro" numa linha só (números em sequência). */
const ITEM_EM_LINHA = /(?:^|\s)(\d{1,2})\s*[.)]\s+/gu;

const EMOJI = /\p{Extended_Pictographic}|️/gu;

/**
 * Em cada linha, separa "1. a 2. b 3. c" em linhas, se os números vierem em sequência (a lista pode
 * estar toda numa linha, inclusive depois de uma linha de título).
 */
function quebrarListaEmLinha(texto: string): string {
  return texto
    .split(/\r?\n/)
    .map((linha) => {
      const marcas = [...linha.matchAll(ITEM_EM_LINHA)];
      if (marcas.length < 2) return linha;
      const nums = marcas.map((m) => Number(m[1]));
      if (nums.some((n, i) => i > 0 && n !== nums[i - 1] + 1) || nums[0] > 2) return linha;
      let out = "";
      let ultimo = 0;
      for (const m of marcas) {
        const ini = m.index! + (/^\s/.test(m[0]) ? 1 : 0);
        out += `${linha.slice(ultimo, ini).trimEnd()}\n`;
        ultimo = ini;
      }
      return out + linha.slice(ultimo);
    })
    .join("\n");
}

/** Instrução para o bot, não texto da arte ("tem que colocar no título", "o título:", "na arte"). */
const INSTRUCAO =
  /\b(coloca|colocar|coloque|poe|bota|botar|tem que|quero|queria|preciso|adiciona|adicionar|inclui|incluir|escreve|escrever|troca|trocar|muda|mudar|faz|faca|fazer|cria|criar|pesquis\w*|lista|itens|topicos|no titulo|o titulo|titulo|subtitulo|na arte|na imagem|no post|completos?)\b/;

/** Título dito antes da lista, sem a instrução; null se só havia instrução. */
function tituloDoPrefixo(prefixo: string): string | null {
  let p = prefixo.replace(EMOJI, "").replace(/\s+/g, " ").trim();
  if (!p) return null;
  // "O título: Você já pensou…" / "Tem que colocar no título os 5 benefícios completos: …"
  const doisPontos = p.lastIndexOf(":");
  if (doisPontos >= 0) {
    const antes = p.slice(0, doisPontos);
    const depois = p.slice(doisPontos + 1).trim();
    if (INSTRUCAO.test(normalizeText(antes))) p = depois;
  }
  p = p.replace(/^["“”']+|["“”']+$/g, "").trim();
  if (!p || p.split(" ").length < 2) return null;
  // Só instrução ("coloca isso na arte", "pesquisa e coloca no post"): sem título.
  const n = normalizeText(p);
  if (INSTRUCAO.test(n) && n.split(" ").length <= 8 && !/[?!]$/.test(p)) return null;
  return p;
}

/**
 * Lista dentro da mensagem (2 a 5+ itens), ou null. Mantém a ordem; continuação de um item numa
 * linha seguinte (sem marcador, começando em minúscula) junta-se ao item.
 */
export function extrairLista(texto: string): ListaDoPedido | null {
  const linhas = quebrarListaEmLinha(texto ?? "").split(/\r?\n/);
  const itens: string[] = [];
  const prefixo: string[] = [];
  let dentro = false;
  for (const bruta of linhas) {
    const linha = bruta.trim();
    if (!linha) continue;
    const m = ITEM.exec(linha);
    if (m && m[2].replace(EMOJI, "").trim().length >= 3) {
      itens.push(m[2].trim());
      dentro = true;
    } else if (!dentro) {
      prefixo.push(linha);
    } else if (/^\p{Ll}/u.test(linha) && itens.length) {
      itens[itens.length - 1] = `${itens[itens.length - 1]} ${linha}`;
    } else {
      // Texto depois da lista (instrução final, "obrigada"): não é item.
      break;
    }
  }
  if (itens.length < LISTA.minItens) return null;
  return { titulo: tituloDoPrefixo(prefixo.join(" ")), itens };
}

/** Item curto e escaneável: sem emoji/marcador/ponto final, frase completa até o limite. */
export function itemCurto(item: string): string {
  const limpo = item
    .replace(EMOJI, "")
    .replace(/^\s*(?:\d{1,2}\s*[.)\-–:]|[-•*·▪●◦])\s*/u, "")
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;,]+$/u, "");
  if (!limpo) return "";
  const curto = fraseQueCabe(limpo, LISTA.itemMaxPalavras, LISTA.itemMaxCaracteres).replace(/[.;,:]+$/u, "");
  return curto.charAt(0).toLocaleUpperCase("pt-BR") + curto.slice(1);
}

/** Itens que vão para a arte: curtos, sem vazios/repetidos, no máximo 5. */
export function itensDaArte(itens: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const i of itens ?? []) {
    const c = itemCurto(String(i ?? ""));
    if (c && !out.some((o) => normalizeText(o) === normalizeText(c))) out.push(c);
    if (out.length >= LISTA.maxItens) break;
  }
  return out;
}

/** "a | b | c" (parâmetro da ação texto_arte) → itens; "remover" → []. null = manter. */
export function itensDoParametro(valor: unknown): string[] | null {
  const v = typeof valor === "string" ? valor.trim() : "";
  if (!v || v.toLowerCase() === "manter") return null;
  if (/^(remover|tirar|nenhum|sem itens)$/i.test(v)) return [];
  const partes = v.includes("|") ? v.split("|") : v.split(/\r?\n/);
  const lidas = partes.length > 1 ? partes : extrairLista(v)?.itens ?? partes;
  return itensDaArte(lidas);
}

/** Pedido de post em lista ("5 benefícios de…", "3 cuidados", "dicas de…") sem os itens escritos. */
export function pedeListaNaArte(texto: string): boolean {
  const t = normalizeText(texto);
  return /\b([2-9]|dois|duas|tres|quatro|cinco)\s+(beneficios|vantagens|dicas|cuidados|motivos|razoes|mitos|verdades|passos|erros|segredos|sinais|perguntas|duvidas)\b/.test(t) ||
    /\b(lista|topicos|itens)\b.*\b(arte|imagem|post)\b/.test(t);
}
