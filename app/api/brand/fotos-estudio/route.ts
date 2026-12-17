import { revalidateTag } from "next/cache";
import { requireStudioApi } from "@/lib/auth/session";
import { VITRINE_TAG } from "@/lib/data/public/vitrine";
import {
  adicionarFotoEstudio,
  atualizarFotoEstudio,
  carregarFotosEstudio,
  FotoEstudioError,
  FOTO_ENVIO_MAX_BYTES,
  girarFotoEstudio,
  removerFotoEstudio,
  substituirArquivoFotoEstudio,
} from "@/lib/data/studio-photos";
import { MAX_FOTOS_ESTUDIO } from "@/lib/design/studio-photos";

// Fotos do estúdio (aba "Fotos do estúdio" do painel). Exige a sessão de administradora (401 sem login).
// GET    /api/brand/fotos-estudio                         -> { fotos, max }
// POST   /api/brand/fotos-estudio   (multipart: file[], tags[]) -> envia 1+ fotos (sharp: EXIF, 1600 px, JPEG 88;
//                                    PNG com transparência real fica PNG, marcado semFundo)
// POST   /api/brand/fotos-estudio   (multipart: file, substituir=<id>) -> troca o arquivo (ex.: fundo recortado no navegador)
// PATCH  /api/brand/fotos-estudio   (json: { id, tags?, nota?, girar? }) -> etiquetas / nota / girar 90° de vez
// DELETE /api/brand/fotos-estudio?id=<id>                 -> remove do catálogo e apaga o arquivo do Storage
// Todas devolvem o catálogo atualizado em { fotos, max }.

const resposta = (fotos: unknown, extra: Record<string, unknown> = {}) => Response.json({ fotos, max: MAX_FOTOS_ESTUDIO, ...extra });

/** Resposta depois de mudar o catálogo: a vitrine pública guarda as fotos em cache e precisa reler. */
function alterada(fotos: unknown, extra: Record<string, unknown> = {}): Response {
  revalidateTag(VITRINE_TAG, { expire: 0 });
  return resposta(fotos, extra);
}

function falha(error: unknown, acao: string): Response {
  if (error instanceof FotoEstudioError) return Response.json({ error: error.message }, { status: 400 });
  console.error(`[brand/fotos-estudio] falha ao ${acao}:`, error);
  return Response.json({ error: `Não foi possível ${acao}. Tente de novo.` }, { status: 500 });
}

export async function GET(): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  try {
    return resposta(await carregarFotosEstudio(auth.brandId));
  } catch (error) {
    return falha(error, "carregar as fotos");
  }
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Envie as fotos como formulário (multipart)." }, { status: 400 });
  }
  const arquivos = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!arquivos.length) return Response.json({ error: "Escolha pelo menos uma foto." }, { status: 400 });
  const tags = form.getAll("tags").filter((t): t is string => typeof t === "string");
  const substituir = form.get("substituir");
  if (typeof substituir === "string" && substituir) {
    const arquivo = arquivos[0];
    if (arquivo.size > FOTO_ENVIO_MAX_BYTES) return Response.json({ error: "A foto passa de 9 MB." }, { status: 400 });
    try {
      return alterada(await substituirArquivoFotoEstudio(auth.brandId, substituir, Buffer.from(await arquivo.arrayBuffer())));
    } catch (error) {
      return falha(error, "salvar a foto recortada");
    }
  }

  let fotos = await carregarFotosEstudio(auth.brandId).catch(() => null);
  const erros: string[] = [];
  for (const arquivo of arquivos) {
    if (arquivo.size > FOTO_ENVIO_MAX_BYTES) {
      erros.push(`${arquivo.name}: passa de 9 MB.`);
      continue;
    }
    try {
      fotos = (await adicionarFotoEstudio(auth.brandId, Buffer.from(await arquivo.arrayBuffer()), tags)).fotos;
    } catch (error) {
      if (!(error instanceof FotoEstudioError)) return falha(error, "enviar a foto");
      erros.push(`${arquivo.name}: ${error.message}`);
      if (/limite/.test(error.message)) break;
    }
  }
  if (erros.length && erros.length === arquivos.length) return Response.json({ error: erros.join(" "), fotos, max: MAX_FOTOS_ESTUDIO }, { status: 400 });
  return alterada(fotos, erros.length ? { avisos: erros } : {});
}

export async function PATCH(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  try {
    const corpo = (await request.json().catch(() => null)) as { id?: unknown; tags?: unknown; nota?: unknown; girar?: unknown } | null;
    if (!corpo || typeof corpo.id !== "string") return Response.json({ error: "Foto não informada." }, { status: 400 });
    if (corpo.girar !== undefined) {
      const graus = corpo.girar === 180 || corpo.girar === 270 ? corpo.girar : 90;
      return alterada(await girarFotoEstudio(auth.brandId, corpo.id, graus));
    }
    const tags = Array.isArray(corpo.tags) ? corpo.tags : undefined;
    const nota = typeof corpo.nota === "string" ? corpo.nota : undefined;
    return alterada(await atualizarFotoEstudio(auth.brandId, corpo.id, { tags, nota }));
  } catch (error) {
    return falha(error, "salvar a alteração");
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Foto não informada." }, { status: 400 });
  try {
    return alterada(await removerFotoEstudio(auth.brandId, id));
  } catch (error) {
    return falha(error, "remover a foto");
  }
}
