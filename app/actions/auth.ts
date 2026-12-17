"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { STUDIO_ROLE } from "@/lib/auth/session";
import { createAuthClient } from "@/lib/supabase/auth";

export type LoginState = { erro: string | null; email: string };

const loginSchema = z.object({
  email: z.email("Informe um e-mail válido").trim().toLowerCase(),
  senha: z.string().min(6, "A senha tem pelo menos 6 caracteres"),
});

/** Só aceita voltar para rotas internas do painel (evita redirecionamento aberto). */
function destinoSeguro(next: FormDataEntryValue | null): string {
  const v = typeof next === "string" ? next : "";
  return /^\/dashboard(\/[\w\-/?=&%.]*)?$/.test(v) ? v : "/dashboard";
}

export async function entrar(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const parsed = loginSchema.safeParse({ email, senha: form.get("senha") });
  if (!parsed.success) return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos", email };

  const supabase = await createAuthClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.senha });
  if (error || !data.user) {
    // Mensagem única: não revela se o e-mail existe.
    return { erro: "E-mail ou senha incorretos.", email };
  }
  if (data.user.app_metadata?.role !== STUDIO_ROLE) {
    await supabase.auth.signOut();
    return { erro: "Esta conta não tem acesso ao painel do estúdio.", email };
  }
  redirect(destinoSeguro(form.get("next")));
}

export async function sair(): Promise<void> {
  const supabase = await createAuthClient();
  await supabase.auth.signOut();
  redirect("/login");
}
