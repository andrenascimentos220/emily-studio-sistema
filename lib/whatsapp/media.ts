// Download de mídias recebidas pela WhatsApp Cloud API.
// Fluxo da Meta: GET /{media-id} -> URL temporária (~5 min) -> GET na URL com o mesmo token.

const DEFAULT_GRAPH_API_VERSION = "v24.0";

interface MediaInfo {
  url: string;
  mime_type: string;
  file_size?: number;
  id: string;
}

export interface DownloadedMedia {
  data: ArrayBuffer;
  mimeType: string;
}

function isMediaInfo(value: unknown): value is MediaInfo {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.url === "string" && typeof v.mime_type === "string";
}

function getAccessToken(): string {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error("WHATSAPP_ACCESS_TOKEN não configurado");
  return token;
}

export async function downloadWhatsAppMedia(
  mediaId: string,
): Promise<DownloadedMedia> {
  const token = getAccessToken();
  const version =
    process.env.WHATSAPP_GRAPH_API_VERSION ?? DEFAULT_GRAPH_API_VERSION;
  const headers = { Authorization: `Bearer ${token}` };

  console.log(
    `[whatsapp:media] GET graph.facebook.com/${version}/${mediaId} (obter URL temporária)…`,
  );
  const infoResponse = await fetch(
    `https://graph.facebook.com/${version}/${encodeURIComponent(mediaId)}`,
    { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) },
  );
  console.log(`[whatsapp:media] resposta info: HTTP ${infoResponse.status}`);
  if (!infoResponse.ok) {
    throw new Error(
      `Falha ao obter mídia ${mediaId}: HTTP ${infoResponse.status} ${await infoResponse.text()}`,
    );
  }
  const info: unknown = await infoResponse.json();
  if (!isMediaInfo(info)) {
    throw new Error(`Resposta inesperada da Meta para a mídia ${mediaId}`);
  }

  console.log(
    `[whatsapp:media] URL obtida (mime=${info.mime_type}, file_size=${info.file_size ?? "?"}) — baixando ficheiro…`,
  );
  const fileResponse = await fetch(info.url, { headers, cache: "no-store", signal: AbortSignal.timeout(25_000) });
  console.log(`[whatsapp:media] resposta download: HTTP ${fileResponse.status}`);
  if (!fileResponse.ok) {
    throw new Error(
      `Falha ao baixar mídia ${mediaId}: HTTP ${fileResponse.status}`,
    );
  }

  return { data: await fileResponse.arrayBuffer(), mimeType: info.mime_type };
}
