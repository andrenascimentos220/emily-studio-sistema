import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

// ATENÇÃO: este cliente usa a service_role key e IGNORA o RLS.
// Use apenas no servidor (route handlers, server actions) — nunca em
// componentes client nem com variáveis NEXT_PUBLIC_ para a chave.

let adminClient: SupabaseClient<Database> | null = null;

/**
 * O banco do servidor está configurado? Falso no build de Preview Deploy, que não recebe a
 * service role de produção: as páginas públicas pré-renderizadas caem nos fallbacks neutros
 * em vez de derrubar o build. Em produção (variáveis presentes) é sempre verdadeiro.
 */
export function bancoConfigurado(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabaseAdmin(): SupabaseClient<Database> {
  if (typeof window !== "undefined") {
    throw new Error("getSupabaseAdmin só pode ser usado no servidor");
  }
  if (adminClient) return adminClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar configuradas",
    );
  }

  adminClient = createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  return adminClient;
}
