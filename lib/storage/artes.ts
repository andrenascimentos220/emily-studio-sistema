import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { comNovasTentativas } from "@/lib/storage/retry";
import { getSupabaseAdmin } from "@/lib/supabase/client";

/**
 * Publica a arte (JPEG) no bucket público "artes" e devolve a URL (WhatsApp/Instagram baixam dela).
 * Falha passageira do Storage (HTTP 520, 5xx, timeout) tenta de novo: sem isso a opção 2 sumia.
 */
export async function uploadArt(path: string, jpeg: Buffer): Promise<string> {
  await ensureBucket(BUCKETS.artes);
  const storage = getSupabaseAdmin().storage.from(BUCKETS.artes.name);
  await comNovasTentativas(
    async () => {
      const { error } = await storage.upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
      if (error) throw new Error(`Supabase Storage (arte ${path}): ${error.message}`);
    },
    { tentativas: 4, aoFalhar: (e, i) => console.warn(`[artes] upload de ${path} falhou (tentativa ${i}) — tentando de novo:`, e instanceof Error ? e.message : e) },
  );
  return storage.getPublicUrl(path).data.publicUrl;
}
