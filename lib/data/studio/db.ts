import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Acesso ao banco para os dados do ESTÚDIO (service_role: ignora o RLS, por isso só é
// chamado depois de requireStudio() — ver lib/auth/session.ts). Todas as consultas
// filtram por brand_id da sessão: nunca por um id vindo do navegador.

let db: SupabaseClient | null = null;

export function studioDb(): SupabaseClient {
  if (db) return db;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar configuradas");
  db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return db;
}

/** Lança um erro legível (o detalhe técnico vai para o log do servidor). */
export function check<T>(res: { data: T; error: { message: string; code?: string } | null }, contexto: string): T {
  if (res.error) {
    // Só código e mensagem: o `details` do Postgres pode trazer a linha inteira (nome, telefone, alergias).
    console.error(`[studio] ${contexto}:`, res.error.code ?? "sem código", res.error.message);
    throw new StudioError(contexto, res.error.code);
  }
  return res.data;
}

/** Código que o banco devolve quando a trava da agenda recusa um horário já ocupado. */
export const HORARIO_OCUPADO_SQL = "AG001";

/**
 * Grava um agendamento informando se é encaixe. Enquanto a coluna "encaixe" não existir no banco
 * (antes da Parte A da migration da agenda), a API recusa sem gravar nada: repete sem o campo.
 */
export async function comEncaixe<T extends { error: { code?: string } | null }>(encaixe: boolean, gravar: (extra: { encaixe?: boolean }) => PromiseLike<T>): Promise<T> {
  const r = await gravar({ encaixe });
  return r.error?.code === "PGRST204" || r.error?.code === "42703" ? gravar({}) : r;
}

export type Linha = { id: string } & Record<string, unknown>;

/** Como check(), para .single(): a linha precisa existir. */
export function checkOne(res: { data: unknown; error: { message: string; code?: string } | null }, contexto: string): Linha {
  const data = check(res, contexto);
  if (data == null || typeof data !== "object") throw new StudioError(contexto);
  return data as Linha;
}

/** Erro com mensagem escrita para a usuária: o painel mostra o texto como está. */
export class AvisoError extends Error {}

/** Falha técnica: o painel mostra só "Não foi possível <contexto>". */
export class StudioError extends Error {
  // Campos declarados à parte (sem "parameter properties"): os scripts de teste em Node importam
  // este arquivo direto, e o Node só remove tipos — não transforma sintaxe do TypeScript.
  contexto: string;
  code?: string;
  constructor(contexto: string, code?: string) {
    super(`Falha ao ${contexto}`);
    this.contexto = contexto;
    this.code = code;
  }
}

/** numeric do Postgres → number. */
export const num = (v: unknown): number => (v == null ? 0 : Number(v));
