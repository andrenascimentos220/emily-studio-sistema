import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Idempotência do webhook do WhatsApp: a Meta reenvia a mesma notificação (mesmo message_id)
// quando a resposta demora ou a rede oscila. Cada message_id é "reivindicado" criando um
// arquivo no bucket privado "config" com upsert desligado: a criação é atômica no Storage,
// então só o primeiro processamento passa — vale entre reinícios do servidor e entre
// instâncias, ao contrário da memória do processo.

const PASTA = "eventos-whatsapp";
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);
const caminho = (messageId: string) => `${PASTA}/${messageId.replace(/[^A-Za-z0-9._-]/g, "_")}.json`;

/**
 * true = primeira vez que este message_id chega (pode processar); false = já reivindicado.
 * Se o Storage falhar por outro motivo, deixa passar (melhor responder do que perder a
 * mensagem); a memória da conversa ainda barra repetições.
 */
export async function claimMessage(messageId: string, info: Record<string, string> = {}): Promise<boolean> {
  try {
    await ensureBucket(BUCKETS.config);
    const { error } = await storage().upload(caminho(messageId), JSON.stringify({ messageId, em: new Date().toISOString(), ...info }), {
      contentType: "application/json",
      upsert: false,
    });
    if (!error) return true;
    const status = String((error as { statusCode?: string | number }).statusCode ?? "");
    if (status === "409" || /exist|duplicate/i.test(error.message)) return false;
    console.warn(`[whatsapp] idempotência indisponível (${error.message}) — processando ${messageId}`);
    return true;
  } catch (e) {
    console.warn(`[whatsapp] idempotência indisponível — processando ${messageId}:`, e);
    return true;
  }
}

/** Remove reivindicações (usado pelos testes para limpar). */
export async function releaseMessages(messageIds: string[]): Promise<void> {
  if (messageIds.length) await storage().remove(messageIds.map(caminho));
}
