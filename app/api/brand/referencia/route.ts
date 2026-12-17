import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { requireStudioApi } from "@/lib/auth/session";
import { lerReferenciaDoPainel } from "@/lib/ai/reference";
import { analiseDaReferencia } from "@/lib/design/brand-dna";
import { analisarReferencia } from "@/lib/render/reference";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// POST /api/brand/referencia (multipart: file) -> salva um post de REFERÊNCIA de estilo no
// Storage da marca e devolve { url, analise } (clima, densidade de texto, estilo mais próximo
// entre os 7 layouts, composição e cores). A imagem nunca entra na arte: só orienta o bot.
// A lista de referências é gravada no perfil quando a cliente salva o painel.
// Exige a sessão de administrador do estúdio (401 sem login).

const MAX_BYTES = 8 * 1024 * 1024;
const FORMATOS = new Set(["jpeg", "png", "webp"]);

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Envie a imagem do post" }, { status: 400 });
    if (file.size > MAX_BYTES) return Response.json({ error: "A imagem passa de 8 MB" }, { status: 400 });
    const original = Buffer.from(await file.arrayBuffer());
    const meta = await sharp(original).metadata().catch(() => null);
    if (!meta?.format || !FORMATOS.has(meta.format)) {
      return Response.json({ error: "Formato não reconhecido. Use JPG, PNG ou WEBP." }, { status: 400 });
    }
    // Guarda uma cópia leve (1080 px, JPEG) — basta para a prévia e para a análise.
    const jpeg = await sharp(original).rotate().resize(1080, 1350, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();

    const [leitura, visao] = await Promise.all([
      analisarReferencia(jpeg),
      lerReferenciaDoPainel(jpeg, "image/jpeg").catch((error) => {
        console.warn("[brand/referencia] visão indisponível — análise só por cor e luz:", error);
        return null;
      }),
    ]);
    const analise = analiseDaReferencia(leitura, visao);

    await ensureBucket(BUCKETS.referencias);
    const path = `ref-${Date.now()}-${randomBytes(3).toString("hex")}.jpg`;
    const storage = getSupabaseAdmin().storage.from(BUCKETS.referencias.name);
    const { error } = await storage.upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(error.message);
    return Response.json({ url: storage.getPublicUrl(path).data.publicUrl, analise });
  } catch (error) {
    console.error("[brand/referencia] falha:", error);
    return Response.json({ error: "Não foi possível analisar a imagem" }, { status: 500 });
  }
}
