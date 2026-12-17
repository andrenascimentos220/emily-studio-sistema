import { z } from "zod";
import { requireStudioApi } from "@/lib/auth/session";
import { removerInscricao } from "@/lib/push/servidor";

// POST /api/push/unsubscribe — para de enviar avisos para ESTE aparelho. Corpo: { endpoint }.

const schema = z.object({ endpoint: z.url().max(1000) });

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;

  const corpo = schema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) return Response.json({ error: "Aparelho inválido" }, { status: 400 });
  try {
    await removerInscricao(auth.brandId, corpo.data.endpoint);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[push/unsubscribe]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível desativar os avisos" }, { status: 500 });
  }
}
