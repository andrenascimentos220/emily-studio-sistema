// Novas tentativas para falhas passageiras de rede/Storage (HTTP 5xx, 520 da Cloudflare, timeout).
// Motivo real: na campanha de Ano Novo, o upload da opção 2 recebeu "HTTP 520" do Supabase e o
// post saiu com uma arte só, mesmo com as 2 opções ligadas e o estilo em Automático.

/** Erro que vale tentar de novo (5xx, 520/522/524, 429, timeout, conexão). Erro de regra (4xx) não. */
export function falhaPassageira(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/\b(400|401|403|404|409|413|415|422)\b|duplicate|already exists|invalid|mime|payload too large/i.test(msg)) return false;
  return /\b(5\d\d|429)\b|timeout|timed out|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|network|socket|gateway|unavailable|AbortError/i.test(msg);
}

/** Executa `fn` com até `tentativas` tentativas (espera crescente entre elas) para falhas passageiras. */
export async function comNovasTentativas<T>(
  fn: () => Promise<T>,
  opcoes: { tentativas?: number; esperaMs?: number; aoFalhar?: (e: unknown, tentativa: number) => void } = {},
): Promise<T> {
  const tentativas = Math.max(1, opcoes.tentativas ?? 3);
  const espera = opcoes.esperaMs ?? 700;
  let ultimo: unknown;
  for (let i = 1; i <= tentativas; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      if (i === tentativas || !falhaPassageira(e)) throw e;
      opcoes.aoFalhar?.(e, i);
      await new Promise((r) => setTimeout(r, espera * i));
    }
  }
  throw ultimo;
}
