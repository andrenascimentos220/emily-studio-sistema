// Assunto do post na etapa da legenda (puro, sem servidor: usado pelo pipeline e pelos testes).
//
// Teste real: num post de Brow Lamination, "Fala sobre sobrancelhas mais definidas e preenchidas"
// disparou o corretor de assunto, que inventou "Advanced Brow" e vazou "(Assunto correto: …)" na
// resposta. Refinar o ÂNGULO do mesmo procedimento não é trocar de assunto, e um serviço novo só
// entra se existir no catálogo real do estúdio.

import { categoriaDoProcedimento } from "@/lib/design/caption";
import { normalizeText } from "@/lib/design/copy";

const mesmoNome = (a: string, b: string) => {
  const x = normalizeText(a).trim();
  const y = normalizeText(b).trim();
  return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x));
};

/** Serviço do catálogo citado no pedido (palavras inteiras, sem acento nem caixa). */
function citado(pedido: string, servico: string): boolean {
  const s = normalizeText(servico).trim();
  return s.length >= 3 && ` ${normalizeText(pedido)} `.includes(` ${s} `);
}

/** Pedido que diz explicitamente que o assunto está ERRADO ("não é de cílios", "o certo é…"). */
const CORRECAO_EXPLICITA = /\b(nao e (de|sobre|o|a)|errad\w*|corrig\w*|na verdade|o certo e|nao tem (nada )?a ver|troca o (assunto|procedimento|servico)|muda o (assunto|procedimento|servico))\b/;

/**
 * O pedido só refina o ângulo/argumento do MESMO procedimento? ("fala sobre sobrancelhas mais
 * definidas" num post de Brow Lamination). Então o assunto NÃO muda e o corretor nem é chamado.
 */
export function refinaMesmoAssunto(pedido: string, servicos: readonly string[], catalogo: readonly string[] = []): boolean {
  if (!servicos.length) return false;
  const t = normalizeText(pedido);
  if (CORRECAO_EXPLICITA.test(t)) return false;
  // Outro serviço do catálogo citado pelo nome = troca de assunto de verdade.
  if (catalogo.some((c) => citado(pedido, c) && !servicos.some((s) => mesmoNome(s, c)))) return false;
  const doPedido = categoriaDoProcedimento(pedido);
  const doPost = categoriaDoProcedimento(servicos.join(" "));
  return !doPedido || !doPost || doPedido === doPost || doPost === "combo";
}

/**
 * Serviços devolvidos pelo corretor, só os que existem no catálogo real (painel + serviços atuais do
 * post). Nada de "Advanced Brow" inventado: sem nenhum válido, null (o assunto fica como estava).
 */
export function servicosDoCatalogo(
  novos: readonly string[],
  catalogo: readonly string[],
  /** Serviços atuais do post e o pedido: serviço NOVO só entra se o pedido o citou (um curso do painel não vira assunto sozinho). */
  ctx: { atuais?: readonly string[]; pedido?: string } = {},
): string[] | null {
  const palavrasDoPedido = new Set(normalizeText(ctx.pedido ?? "").split(" ").filter((w) => w.length >= 4));
  const pedidoCita = (c: string) => ctx.pedido === undefined || normalizeText(c).split(" ").some((w) => w.length >= 4 && palavrasDoPedido.has(w));
  const validos = novos
    .map((n) => catalogo.find((c) => normalizeText(c).trim() === normalizeText(n).trim()) ?? catalogo.find((c) => mesmoNome(c, n) && normalizeText(n).split(" ").length <= normalizeText(c).split(" ").length))
    .filter((c): c is string => Boolean(c))
    .filter((c) => (ctx.atuais ?? []).some((a) => mesmoNome(a, c)) || pedidoCita(c));
  const unicos = validos.filter((c, i) => validos.indexOf(c) === i);
  return unicos.length ? unicos : null;
}

/** Tira da mensagem para a cliente qualquer anotação interna entre parênteses ("(assunto correto: …)"). */
export function semAnotacoesInternas(texto: string): string {
  return texto
    .replace(/\s*\((?:assunto correto|crie uma nova legenda|instru[cç][aã]o|nota interna|obs\.? interna)[^)]*\)/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
