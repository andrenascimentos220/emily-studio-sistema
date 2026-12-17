import sharp from "sharp";
import { requireStudioApi } from "@/lib/auth/session";
import { analyzeProfileScreenshots } from "@/lib/ai/vision";
import { getBrandProfile } from "@/lib/data/brand-profile";

// POST /api/brand/analyze  (multipart: prints[] — até 8 imagens)
// Analisa prints do Instagram da marca com visão e devolve a base extraída PARA REVISÃO
// (não salva nada: o painel confirma e salva pela action saveProfileInsightsAction).
// Exige a sessão de administrador do estúdio (401 sem login).

export const maxDuration = 90;

const MAX_PRINTS = 8;
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  let files: File[];
  try {
    files = (await request.formData()).getAll("prints").filter((f): f is File => f instanceof File);
  } catch {
    return Response.json({ error: "Envie os prints como formulário (multipart)" }, { status: 400 });
  }
  if (!files.length) return Response.json({ error: "Envie ao menos um print" }, { status: 400 });
  if (files.length > MAX_PRINTS) return Response.json({ error: `Envie no máximo ${MAX_PRINTS} prints por análise` }, { status: 400 });
  const invalido = files.find((f) => !TYPES.has(f.type) || f.size > MAX_BYTES);
  if (invalido) {
    return Response.json(
      { error: `"${invalido.name}": use PNG, JPG ou WEBP de até 10 MB` },
      { status: 400 },
    );
  }

  try {
    // Reduz cada print (lado maior 1280 px): mantém a leitura e corta custo/latência da visão.
    const prints = await Promise.all(
      files.map(async (f) => {
        const jpeg = await sharp(Buffer.from(await f.arrayBuffer()))
          .rotate()
          .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 82 })
          .toBuffer();
        return { dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}` };
      }),
    );
    const marca = await getBrandProfile().catch(() => null);
    const t = Date.now();
    const insights = await analyzeProfileScreenshots(prints, {
      nomeMarca: marca?.nomeMarca,
      nicho: marca?.nicho,
      cidade: marca?.cidade,
      servicos: marca?.servicos,
    });
    console.log(`[brand/analyze] ${files.length} print(s) analisados em ${Date.now() - t}ms`);
    return Response.json({ insights, quantidadePrints: files.length, analisadoEm: new Date().toISOString() });
  } catch (error) {
    console.error("[brand/analyze] falha:", error);
    return Response.json({ error: "Não foi possível analisar os prints agora. Tente novamente." }, { status: 500 });
  }
}
