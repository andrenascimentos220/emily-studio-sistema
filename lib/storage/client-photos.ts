import { getSupabaseAdmin } from "@/lib/supabase/client";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { referenciaDaFoto } from "@/lib/storage/foto-privada";

// Fotos próprias enviadas pelo cliente no WhatsApp (bucket privado "fotos-clientes").
// As funções devolvem a referência da foto, lida por lerImagem() em lib/storage/foto-privada.ts.
//   <telefone>/pendente.<ext>   foto recebida sem pedido; usada no próximo post (validade 24h)
//   <telefone>/<id>.<ext>       foto já associada a um post

const BUCKET = BUCKETS.fotosClientes;
/** Validade da foto pendente: depois disso o próximo pedido usa o banco de fotos do nicho. */
export const PENDING_PHOTO_TTL_MS = 24 * 60 * 60 * 1000;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function extensionFor(mimeType: string): string {
  const ext = EXTENSIONS[mimeType.split(";")[0].trim().toLowerCase()];
  if (!ext) throw new Error(`Formato de imagem não suportado: ${mimeType}`);
  return ext;
}

function storage() {
  return getSupabaseAdmin().storage.from(BUCKET.name);
}

async function upload(path: string, data: ArrayBuffer, mimeType: string): Promise<string> {
  await ensureBucket(BUCKET);
  const { error } = await storage().upload(path, data, {
    contentType: mimeType.split(";")[0].trim(),
    upsert: true,
  });
  if (error) throw new Error(`Supabase Storage (enviar foto da cliente): ${error.message}`);
  return referenciaDaFoto(path);
}

/** Salva a foto enviada para um post específico e devolve a referência dela. */
export function saveClientPhoto(
  telefone: string,
  nome: string,
  data: ArrayBuffer,
  mimeType: string,
): Promise<string> {
  return upload(`${telefone}/${nome}.${extensionFor(mimeType)}`, data, mimeType);
}

/** Guarda a foto como "pendente": será usada no próximo pedido do cliente. */
export async function savePendingPhoto(
  telefone: string,
  data: ArrayBuffer,
  mimeType: string,
): Promise<string> {
  await removePendingPhotos(telefone);
  return upload(`${telefone}/pendente.${extensionFor(mimeType)}`, data, mimeType);
}

async function listPending(telefone: string) {
  await ensureBucket(BUCKET);
  const { data, error } = await storage().list(telefone, { search: "pendente" });
  if (error) throw new Error(`Supabase Storage (listar fotos pendentes): ${error.message}`);
  return (data ?? []).filter((f) => f.name.startsWith("pendente."));
}

async function removePendingPhotos(telefone: string): Promise<void> {
  const files = await listPending(telefone);
  if (files.length) await storage().remove(files.map((f) => `${telefone}/${f.name}`));
}

/**
 * Se o cliente tem uma foto pendente com menos de 24h, associa-a ao post (move o arquivo)
 * e devolve a referência; senão devolve null (e apaga fotos pendentes vencidas).
 */
export async function consumePendingPhoto(
  telefone: string,
  postId: string,
): Promise<string | null> {
  const files = await listPending(telefone);
  const file = files[0];
  if (!file) return null;

  const from = `${telefone}/${file.name}`;
  const enviadaEm = Date.parse(file.updated_at ?? file.created_at ?? "");
  if (!Number.isFinite(enviadaEm) || Date.now() - enviadaEm > PENDING_PHOTO_TTL_MS) {
    await storage().remove([from]);
    return null;
  }

  const to = `${telefone}/${postId}.${file.name.split(".").pop()}`;
  const { error } = await storage().move(from, to);
  if (error) throw new Error(`Supabase Storage (associar foto ao post): ${error.message}`);
  return referenciaDaFoto(to);
}

/**
 * Foto pendente com menos de 24h (sem movê-la), para usar como REFERÊNCIA de estilo; ao ler, a
 * pendente é descartada (uma referência nunca vira a foto do próximo post).
 */
export async function takePendingAsReference(telefone: string): Promise<{ data: ArrayBuffer; mimeType: string } | null> {
  const files = await listPending(telefone);
  const file = files[0];
  if (!file) return null;
  const path = `${telefone}/${file.name}`;
  const enviadaEm = Date.parse(file.updated_at ?? file.created_at ?? "");
  const valida = Number.isFinite(enviadaEm) && Date.now() - enviadaEm <= PENDING_PHOTO_TTL_MS;
  const { data } = valida ? await storage().download(path) : { data: null };
  await storage().remove([path]);
  return data ? { data: await data.arrayBuffer(), mimeType: data.type || "image/jpeg" } : null;
}

/** Apaga todas as fotos de um telefone (usado na limpeza de testes). */
export async function removeAllClientPhotos(telefone: string): Promise<number> {
  await ensureBucket(BUCKET);
  const { data } = await storage().list(telefone);
  const paths = (data ?? []).map((f) => `${telefone}/${f.name}`);
  if (paths.length) await storage().remove(paths);
  return paths.length;
}
