import { z } from "zod";
import { requireStudioApi } from "@/lib/auth/session";
import { salvarInscricao } from "@/lib/push/servidor";

// POST /api/push/subscribe — inscreve ESTE aparelho para receber os avisos do painel.
// Corpo: a PushSubscription do navegador ({ endpoint, keys: { p256dh, auth } }).

const schema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});

export async function POST(request: Request): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;

  const corpo = schema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) return Response.json({ error: "Inscrição inválida" }, { status: 400 });
  try {
    await salvarInscricao(auth.brandId, {
      endpoint: corpo.data.endpoint,
      p256dh: corpo.data.keys.p256dh,
      auth: corpo.data.keys.auth,
      userAgent: request.headers.get("user-agent"),
    });
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[push/subscribe]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível ativar os avisos" }, { status: 500 });
  }
}
