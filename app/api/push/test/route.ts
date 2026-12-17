import { requireStudioApi } from "@/lib/auth/session";
import { chavesVapid } from "@/lib/push/nucleo";
import { enviarPushParaEstudio } from "@/lib/push/servidor";

// POST /api/push/test — manda um aviso de teste para todos os aparelhos inscritos do estúdio.

export async function POST(): Promise<Response> {
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  if (!chavesVapid()) return Response.json({ error: "Avisos no celular ainda não configurados neste ambiente" }, { status: 503 });

  const r = await enviarPushParaEstudio(auth.brandId, {
    title: "Avisos ativados",
    body: "Tudo certo: você vai receber aqui cada novo agendamento da vitrine.",
    url: "/dashboard",
    tag: "teste",
  });
  if (r.enviados === 0) {
    const error = r.pulado === "sem-inscricoes" || r.removidos ? "Nenhum aparelho ativo. Ative os avisos neste celular." : "O serviço de avisos não respondeu. Tente de novo.";
    return Response.json({ error, ...r }, { status: 409 });
  }
  return Response.json({ ok: true, ...r });
}
