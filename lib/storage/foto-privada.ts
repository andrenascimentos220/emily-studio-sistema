import { BUCKETS } from "@/lib/storage/buckets";
import { comNovasTentativas } from "@/lib/storage/retry";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Leitura das fotos de clientes (bucket PRIVADO "fotos-clientes"). Os registros guardam a referência
// "fotos-clientes/<telefone>/<arquivo>"; os antigos guardam a URL pública, que deixou de abrir. Os dois
// formatos levam ao mesmo arquivo, lido no servidor com a chave de serviço.
// Nenhum fluxo entrega esta foto ao navegador, à Meta ou à OpenAI por URL, então não há URL assinada.

const BUCKET = BUCKETS.fotosClientes.name;
const TEMPO_MAXIMO_MS = 20_000;

/** Referência que vai para os registros (estado do post, conversa). Não é um endereço. */
export function referenciaDaFoto(caminho: string): string {
  return `${BUCKET}/${caminho}`;
}

/** "<telefone>/<arquivo>" válido, sem sair da pasta; senão null. */
function caminhoValido(caminho: string): string | null {
  const partes = caminho.split("/");
  return partes.length === 2 && /^\d{8,15}$/.test(partes[0]) && /^[^\\/?#\s]+$/.test(partes[1]) && !/^\.+$/.test(partes[1]) ? caminho : null;
}

/**
 * Caminho interno da foto de cliente a partir da referência nova, do caminho puro ou da URL antiga
 * (pública ou assinada) DESTE projeto. null = não é foto de cliente (Pexels, foto do estúdio…).
 */
export function caminhoDaFotoCliente(
  ref: string | null | undefined,
  baseSupabase: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (!ref) return null;
  if (!/^[a-z][a-z\d+.-]*:/i.test(ref)) {
    return caminhoValido(ref.startsWith(`${BUCKET}/`) ? ref.slice(BUCKET.length + 1) : ref);
  }
  if (!baseSupabase) return null;
  try {
    const u = new URL(ref);
    if (u.origin !== new URL(baseSupabase).origin) return null;
    const m = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/.exec(u.pathname);
    return m && decodeURIComponent(m[1]) === BUCKET ? caminhoValido(decodeURIComponent(m[2])) : null;
  } catch {
    return null;
  }
}

export interface ImagemLida {
  data: ArrayBuffer;
  mimeType: string;
}

/**
 * Bytes de uma imagem da arte: foto de cliente pelo SDK (bucket privado), o resto por HTTP.
 * Os erros não citam o caminho: ele contém o telefone.
 */
export async function lerImagem(ref: string): Promise<ImagemLida> {
  const caminho = caminhoDaFotoCliente(ref);
  if (caminho) {
    return comNovasTentativas(async () => {
      const { data, error } = await getSupabaseAdmin().storage.from(BUCKET).download(caminho);
      if (error || !data) throw new Error(`foto da cliente indisponível: ${error?.message ?? "arquivo vazio"}`);
      return { data: await data.arrayBuffer(), mimeType: data.type || "image/jpeg" };
    });
  }
  const r = await fetch(ref, { cache: "no-store", signal: AbortSignal.timeout(TEMPO_MAXIMO_MS) });
  if (!r.ok) throw new Error(`imagem indisponível: HTTP ${r.status}`);
  return { data: await r.arrayBuffer(), mimeType: r.headers.get("content-type") ?? "image/jpeg" };
}
