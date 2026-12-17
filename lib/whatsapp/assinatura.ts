import { createHmac, timingSafeEqual } from "node:crypto";

// Autenticidade do webhook da Meta: X-Hub-Signature-256 (HMAC do corpo cru com o App Secret) no POST
// e o token de verificação no GET. Puro: testado sem servidor em scripts/test-pente-fino.mjs.

/** Comparação em tempo constante (não revela quantos caracteres bateram). */
export function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type ResultadoAssinatura = "ok" | "sem-segredo-dev" | "sem-segredo-producao" | "cabecalho-invalido" | "nao-confere";

/**
 * Sem App Secret: em desenvolvimento a validação é dispensada; em produção o payload é recusado,
 * para um ambiente mal configurado nunca aceitar mensagem forjada.
 */
export function conferirAssinatura(corpo: string, assinatura: string | null, env: { segredo: string | undefined; producao: boolean }): ResultadoAssinatura {
  if (!env.segredo) return env.producao ? "sem-segredo-producao" : "sem-segredo-dev";
  if (!assinatura?.startsWith("sha256=")) return "cabecalho-invalido";
  const esperado = `sha256=${createHmac("sha256", env.segredo).update(corpo).digest("hex")}`;
  return iguais(esperado, assinatura) ? "ok" : "nao-confere";
}
