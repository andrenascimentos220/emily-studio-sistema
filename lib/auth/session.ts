import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createAuthClient } from "@/lib/supabase/auth";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Camada central de acesso (Data Access Layer). TODA leitura/escrita de dados privados
// (estúdio, marca, posts) passa por requireStudio(): sessão válida no Supabase Auth
// (validada no servidor do Supabase, não só pelo cookie) + papel de administrador do
// estúdio em app_metadata (que só a service_role consegue gravar).

export const STUDIO_ROLE = "studio_admin";

export interface StudioSession {
  userId: string;
  email: string;
  /** Marca do estúdio (brand_settings.id). */
  brandId: string;
}

/** Marca padrão (MVP: uma marca por instalação) quando o usuário não tem brand_id. */
async function marcaPadrao(): Promise<string | null> {
  const { data } = await getSupabaseAdmin()
    .from("brand_settings")
    .select("id")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

type Verificacao = { ok: true; session: StudioSession } | { ok: false; motivo: "sem-sessao" | "sem-permissao" };

/** Valida a sessão no Supabase e o papel de administrador. Memorizada por requisição. */
const verificar = cache(async (): Promise<Verificacao> => {
  const supabase = await createAuthClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { ok: false, motivo: "sem-sessao" };
  const meta = data.user.app_metadata ?? {};
  if (meta.role !== STUDIO_ROLE) return { ok: false, motivo: "sem-permissao" };
  const brandId = typeof meta.brand_id === "string" ? meta.brand_id : await marcaPadrao();
  if (!brandId) return { ok: false, motivo: "sem-permissao" };
  return { ok: true, session: { userId: data.user.id, email: data.user.email ?? "", brandId } };
});

/** Sessão do estúdio ou null (sem redirecionar). */
export async function getStudioSession(): Promise<StudioSession | null> {
  const v = await verificar();
  return v.ok ? v.session : null;
}

/**
 * Para páginas e Server Actions: sem sessão de administrador → vai para o login.
 * (redirect() interrompe a renderização/ação; nada privado é lido antes disso.)
 */
export async function requireStudio(): Promise<StudioSession> {
  const v = await verificar();
  if (!v.ok) redirect(v.motivo === "sem-permissao" ? "/login?erro=sem-permissao" : "/login");
  return v.session;
}

/** Para Route Handlers: devolve a sessão ou uma resposta 401 pronta. */
export async function requireStudioApi(): Promise<StudioSession | Response> {
  const s = await getStudioSession();
  return s ?? Response.json({ error: "Não autorizado" }, { status: 401 });
}
