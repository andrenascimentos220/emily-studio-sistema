// Endereço público do painel para links enviados por WhatsApp (aviso da vitrine etc.).
// Ordem: URL configurada (NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_APP_URL / SITE_URL) → origem da
// requisição se ela for pública → localhost só em último caso (desenvolvimento local).

const LOCAL = /^(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?/i;

export function ehLocal(url: string): boolean {
  return LOCAL.test(url.trim());
}

/** URL sem barra no fim; null se vazia ou inválida. */
function limpa(url: string | null | undefined): string | null {
  const u = url?.trim().replace(/\/+$/, "");
  if (!u) return null;
  const comProto = /^https?:\/\//i.test(u) ? u : `https://${u}`;
  try {
    return new URL(comProto).origin;
  } catch {
    return null;
  }
}

/**
 * URL pública do painel. `origemDaRequisicao` (ex.: "https://x.ngrok-free.dev") só vale se não for
 * localhost — quem agenda pela vitrine aberta em localhost não pode fazer o aviso apontar para lá.
 */
export function urlPublica(origemDaRequisicao?: string | null, env: Record<string, string | undefined> = process.env): string | null {
  const configurada = [env.NEXT_PUBLIC_SITE_URL, env.NEXT_PUBLIC_APP_URL, env.SITE_URL, env.APP_URL].map(limpa).find((u): u is string => Boolean(u) && !ehLocal(u!));
  if (configurada) return configurada;
  const origem = limpa(origemDaRequisicao);
  if (origem && !ehLocal(origem)) return origem;
  // Fallback de desenvolvimento local.
  return origem ?? limpa(env.NEXT_PUBLIC_SITE_URL) ?? null;
}
