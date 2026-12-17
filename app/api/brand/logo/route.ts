import { randomBytes } from "node:crypto";
import { requireStudioApi } from "@/lib/auth/session";
import { dominantColors, palettesFromColors } from "@/lib/brand/colors";
import { detectLogoKind, LOGO_MAX_BYTES, normalizeLogo, type LogoKind } from "@/lib/brand/logo-file";
import { imagemDoNossoStorage } from "@/lib/net/imagem-permitida";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// POST /api/brand/logo   (multipart: file)  -> envia o logo para o Storage (bucket "logos")
// POST /api/brand/logo?extrair=1 (json: {url}) -> só extrai as cores de um logo já salvo
// Aceita PNG (transparência preservada), PDF (1ª página renderizada), JPG, WEBP e SVG; o
// formato é conferido pelos bytes. Tudo é guardado como PNG.
// Devolve { url, formato, cores, paletas: { escura, clara } }.
// Exige a sessão de administrador do estúdio (401 sem login).

const FORMATOS = "PNG (de preferência com fundo transparente), PDF, JPG, WEBP ou SVG";
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

class LogoError extends Error {}

async function analyze(imagem: Buffer) {
  const cores = await dominantColors(imagem, 5, { logo: true });
  return { cores, paletas: palettesFromColors(cores) };
}

/** Confere formato e tamanho e devolve o PNG normalizado (+ a imagem inteira para análise). */
async function prepare(buf: Buffer): Promise<{ kind: LogoKind; png: Buffer; analise: Buffer }> {
  const kind = detectLogoKind(buf);
  if (!kind) throw new LogoError(`Formato não reconhecido. Use ${FORMATOS}.`);
  if (buf.length > LOGO_MAX_BYTES[kind]) throw new LogoError(`O arquivo ${kind.toUpperCase()} passa de ${mb(LOGO_MAX_BYTES[kind])}.`);
  try {
    return { kind, ...(await normalizeLogo(buf, kind)) };
  } catch (error) {
    console.error(`[brand/logo] falha ao ler ${kind}:`, error);
    throw new LogoError(
      kind === "pdf"
        ? "Não consegui ler esse PDF. Confira se ele não está protegido por senha ou exporte o logo em PNG."
        : "Não consegui ler essa imagem. Tente exportar o logo de novo em PNG.",
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  try {
    if (new URL(request.url).searchParams.has("extrair")) {
      const { url } = ((await request.json().catch(() => null)) ?? {}) as { url?: string };
      if (!imagemDoNossoStorage(url)) return Response.json({ error: "Envie a logo pelo painel antes de puxar as cores." }, { status: 400 });
      const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return Response.json({ error: `Não consegui baixar o logo (HTTP ${r.status})` }, { status: 400 });
      const { kind, analise } = await prepare(Buffer.from(await r.arrayBuffer()));
      return Response.json({ url, formato: kind, ...(await analyze(analise)) });
    }

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Envie o arquivo do logo" }, { status: 400 });
    const { kind, png, analise } = await prepare(Buffer.from(await file.arrayBuffer()));

    await ensureBucket(BUCKETS.logos);
    const path = `logo-${Date.now()}-${randomBytes(3).toString("hex")}.png`;
    const storage = getSupabaseAdmin().storage.from(BUCKETS.logos.name);
    const { error } = await storage.upload(path, png, { contentType: "image/png", upsert: false });
    if (error) throw new Error(error.message);
    const url = storage.getPublicUrl(path).data.publicUrl;
    return Response.json({ url, formato: kind, ...(await analyze(analise)) });
  } catch (error) {
    if (error instanceof LogoError) return Response.json({ error: error.message }, { status: 400 });
    console.error("[brand/logo] falha:", error);
    return Response.json({ error: "Não foi possível processar o logo" }, { status: 500 });
  }
}
