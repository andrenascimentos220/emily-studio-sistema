import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { listAgendaDoDia } from "@/lib/data/studio/agenda";
import { aniversariantesDoMes } from "@/lib/data/studio/clientes";
import { check, studioDb } from "@/lib/data/studio/db";
import { receitaDoMes } from "@/lib/data/studio/financeiro";
import { hojeISO, limitesDoMes } from "@/lib/studio/format";

export interface PostPendente {
  id: string;
  texto_destaque: string;
  image_url: string | null;
  created_at: string;
}

/** Posts do WhatsApp aguardando aprovação (fluxo do bot). */
export async function postsPendentes(): Promise<PostPendente[]> {
  await requireStudio();
  const rows = check(
    await studioDb()
      .from("posts")
      .select("id, texto_destaque, image_url, created_at")
      .eq("status", "aguardando_aprovacao")
      .order("created_at", { ascending: false })
      .limit(6),
    "listar posts pendentes",
  );
  return rows ?? [];
}

/** Tudo o que a página inicial do painel mostra, em paralelo. */
export async function resumoDoDia() {
  await requireStudio();
  const hoje = hojeISO();
  const { inicio, fim } = limitesDoMes(hoje);
  const [agenda, aniversariantes, financeiro, posts] = await Promise.all([
    listAgendaDoDia(hoje),
    aniversariantesDoMes(),
    receitaDoMes(inicio, fim),
    postsPendentes(),
  ]);
  return { hoje, agenda, aniversariantes, financeiro, posts };
}
