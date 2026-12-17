// Publicação oficial no Instagram via Instagram Graph API (Content Publishing).
//   1) POST /{ig-user-id}/media           -> cria o contêiner (imagem + legenda, ou story)
//   2) GET  /{container-id}?fields=status_code  até FINISHED
//   3) POST /{ig-user-id}/media_publish   -> publica e devolve o id da mídia
//   4) GET  /{media-id}?fields=permalink
//
// Requisitos na Meta: conta Instagram profissional (Business/Creator) vinculada a uma Página
// do Facebook e token com instagram_basic + instagram_content_publish (+ pages_read_engagement).
// A imagem precisa ser JPEG em URL pública (as artes do bot já são).
//
// Configuração (.env.local):
//   INSTAGRAM_BUSINESS_ACCOUNT_ID  id da conta IG (ver scripts/instagram-check.mjs)
//   INSTAGRAM_ACCESS_TOKEN         opcional; padrão: WHATSAPP_ACCESS_TOKEN (mesmo usuário do sistema)

const DEFAULT_GRAPH_API_VERSION = "v24.0";
/** Limite da Meta para legendas. */
const MAX_CAPTION = 2200;

export type InstagramFormat = "feed" | "story";

export interface InstagramPublishInput {
  imageUrl: string;
  /** Legenda (ignorada em stories: a API não aceita legenda em story). */
  caption: string;
  formato: InstagramFormat;
}

export interface InstagramPublishResult {
  mediaId: string;
  permalink: string | null;
}

export class InstagramApiError extends Error {
  readonly code: number | undefined;
  constructor(message: string, code?: number) {
    super(message);
    this.name = "InstagramApiError";
    this.code = code;
  }
}

interface InstagramConfig {
  accountId: string;
  token: string;
  version: string;
}

function getConfig(): InstagramConfig | null {
  const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim();
  const token = (process.env.INSTAGRAM_ACCESS_TOKEN ?? process.env.WHATSAPP_ACCESS_TOKEN)?.trim();
  if (!accountId || !token) return null;
  return {
    accountId,
    token,
    version: process.env.WHATSAPP_GRAPH_API_VERSION ?? DEFAULT_GRAPH_API_VERSION,
  };
}

/** true quando a conta do Instagram está configurada para publicação automática. */
export function isInstagramConfigured(): boolean {
  return getConfig() !== null;
}

async function graph<T>(
  cfg: InstagramConfig,
  method: "GET" | "POST",
  path: string,
  params: Record<string, string> = {},
): Promise<T> {
  const url = new URL(`https://graph.facebook.com/${cfg.version}/${path}`);
  const body = new URLSearchParams(params);
  if (method === "GET") body.forEach((v, k) => url.searchParams.set(k, v));
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: { Authorization: `Bearer ${cfg.token}` },
    ...(method === "POST" ? { body } : {}),
  });
  const text = await response.text();
  if (!response.ok) {
    let code: number | undefined;
    let message = text;
    try {
      const err = (JSON.parse(text) as { error?: { code?: number; message?: string } }).error;
      code = err?.code;
      message = err?.message ?? text;
    } catch {
      // corpo não-JSON
    }
    throw new InstagramApiError(`Instagram ${method} /${path}: HTTP ${response.status} ${message}`, code);
  }
  return JSON.parse(text) as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera o contêiner ficar pronto (a Meta baixa e processa a imagem). */
async function waitContainer(cfg: InstagramConfig, containerId: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { status_code, status } = await graph<{ status_code?: string; status?: string }>(
      cfg,
      "GET",
      containerId,
      { fields: "status_code,status" },
    );
    if (status_code === "FINISHED" || status_code === "PUBLISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") {
      throw new InstagramApiError(`Contêiner ${containerId} com status ${status_code}: ${status ?? ""}`);
    }
    if (Date.now() > deadline) {
      throw new InstagramApiError(`Contêiner ${containerId} não ficou pronto em ${timeoutMs}ms (${status_code})`);
    }
    await sleep(2_000);
  }
}

/** Publica a arte aprovada no feed ou nos stories da conta vinculada. */
export async function publishToInstagram(
  input: InstagramPublishInput,
): Promise<InstagramPublishResult> {
  const cfg = getConfig();
  if (!cfg) {
    throw new InstagramApiError(
      "Instagram não configurado: defina INSTAGRAM_BUSINESS_ACCOUNT_ID (ver scripts/instagram-check.mjs)",
    );
  }

  const params: Record<string, string> =
    input.formato === "story"
      ? { image_url: input.imageUrl, media_type: "STORIES" }
      : { image_url: input.imageUrl, caption: input.caption.slice(0, MAX_CAPTION) };

  const { id: containerId } = await graph<{ id: string }>(cfg, "POST", `${cfg.accountId}/media`, params);
  await waitContainer(cfg, containerId);
  const { id: mediaId } = await graph<{ id: string }>(cfg, "POST", `${cfg.accountId}/media_publish`, {
    creation_id: containerId,
  });

  let permalink: string | null = null;
  try {
    ({ permalink = null } = await graph<{ permalink?: string }>(cfg, "GET", mediaId, {
      fields: "permalink",
    }));
  } catch {
    // stories nem sempre devolvem permalink; a publicação já foi feita
  }
  return { mediaId, permalink };
}
