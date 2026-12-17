// Links do WhatsApp (wa.me) com mensagem pronta. Usados no painel (confirmação, aniversário,
// campanhas) e na vitrine pública (agendar um serviço). Não enviam nada sozinhos: abrem a
// conversa no aparelho de quem clica.

import { formatBRL, primeiroNome } from "@/lib/studio/format";

/** Só dígitos, com DDI 55 (aceita "(73) 99999-0000", "+55 73 9…", "5573…"). */
export function normalizarWhatsApp(telefone: string | null | undefined): string | null {
  const d = (telefone ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return /^55\d{10,11}$/.test(d) ? d : `55${d}`;
}

/**
 * Chave de comparação de um celular BR: sem DDI 55 e sem o 9º dígito depois do DDD.
 * A Meta costuma mandar o wa_id sem o 9 ("557399990123"), enquanto o cadastro tem
 * "(73) 99999-0123": os dois viram "7399990123".
 */
export function chaveTelefoneBR(telefone: string | null | undefined): string {
  return (telefone ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").replace(/^(\d{2})9(\d{8})$/, "$1$2");
}

/** Os dois números são o mesmo celular (com ou sem 55, com ou sem o 9º dígito)? */
export function mesmoTelefone(a: string | null | undefined, b: string | null | undefined): boolean {
  const ka = chaveTelefoneBR(a);
  return ka.length >= 10 && ka === chaveTelefoneBR(b);
}

export function linkWhatsApp(telefone: string | null | undefined, mensagem: string): string | null {
  const numero = normalizarWhatsApp(telefone);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}` : null;
}

/** Preenche as tags [NOME], [HORA], [SERVICO] e [PRECO] de um modelo de mensagem. */
export function preencherMensagem(
  modelo: string,
  dados: { nome?: string; hora?: string; servico?: string; preco?: number | null },
): string {
  return modelo
    .replace(/\[NOME\]/g, dados.nome ? primeiroNome(dados.nome) : "")
    .replace(/\[HORA\]/g, dados.hora ?? "")
    .replace(/\[SERVICO\]/g, dados.servico ?? "nossos procedimentos")
    .replace(/\[PRECO\]/g, dados.preco != null ? formatBRL(dados.preco) : "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
