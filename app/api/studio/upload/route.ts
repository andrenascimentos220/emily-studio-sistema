import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { requireStudioApi } from "@/lib/auth/session";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// POST /api/studio/upload (multipart: file, tipo=portfolio|destaque)
// Foto do portfólio (procedimento/curso) ou de destaque da vitrine. Só para administradora
// logada. A imagem é girada pela orientação EXIF, redimensionada e salva como JPEG.

const MAX_BYTES = 12 * 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;

  let file: File | null = null;
  let tipo = "portfolio";
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
    tipo = form.get("tipo") === "destaque" ? "destaque" : "portfolio";
  } catch {
    return Response.json({ error: "Envie a foto como formulário" }, { status: 400 });
  }
  if (!file) return Response.json({ error: "Escolha uma foto" }, { status: 400 });
  if (!TYPES.has(file.type)) return Response.json({ error: "Use JPG, PNG ou WEBP" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "A foto passa de 12 MB" }, { status: 400 });

  try {
    const lado = tipo === "destaque" ? 1600 : 1200;
    const jpeg = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize({ width: lado, height: lado, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
    await ensureBucket(BUCKETS.vitrine);
    const path = `${auth.brandId}/${tipo}-${Date.now()}-${randomBytes(3).toString("hex")}.jpg`;
    const storage = getSupabaseAdmin().storage.from(BUCKETS.vitrine.name);
    const { error } = await storage.upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(error.message);
    return Response.json({ url: storage.getPublicUrl(path).data.publicUrl });
  } catch (error) {
    console.error("[studio/upload] falha:", error);
    return Response.json({ error: "Não foi possível processar a foto" }, { status: 500 });
  }
}
