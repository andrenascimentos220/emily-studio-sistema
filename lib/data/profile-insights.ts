import "server-only";
import type { WeeklyPlan } from "@/lib/planning/weekly";
import type { ProfileInsights, SavedProfileInsights } from "@/lib/profile/insights";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Base do perfil e grades semanais da marca, no Storage privado "config":
//   marca/<brandId>-perfil.json              base de referência revisada no painel
//   planejamento/<brandId>/<segunda>.json    grade da semana

const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);
const perfilPath = (brandId: string) => `marca/${brandId}-perfil.json`;
const planoPath = (brandId: string, semana: string) => `planejamento/${brandId}/${semana}.json`;

async function readJson<T>(path: string): Promise<T | null> {
  const texto = await lerConfig(path);
  if (!texto) return null;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return null;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await ensureBucket(BUCKETS.config);
  const { error } = await storage().upload(path, JSON.stringify(value, null, 1), {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error(`Supabase Storage (${path}): ${error.message}`);
}

export function getProfileInsights(brandId: string): Promise<SavedProfileInsights | null> {
  return readJson<SavedProfileInsights>(perfilPath(brandId));
}

export async function saveProfileInsights(
  brandId: string,
  insights: ProfileInsights,
  meta: { quantidadePrints: number; analisadoEm?: string },
): Promise<SavedProfileInsights> {
  const anterior = await getProfileInsights(brandId);
  const agora = new Date().toISOString();
  const salvo: SavedProfileInsights = {
    ...insights,
    analisadoEm: meta.analisadoEm ?? anterior?.analisadoEm ?? agora,
    atualizadoEm: agora,
    quantidadePrints: meta.quantidadePrints || anterior?.quantidadePrints || 0,
  };
  await writeJson(perfilPath(brandId), salvo);
  return salvo;
}

export function getWeeklyPlan(brandId: string, semana: string): Promise<WeeklyPlan | null> {
  return readJson<WeeklyPlan>(planoPath(brandId, semana));
}

export async function saveWeeklyPlan(brandId: string, plan: WeeklyPlan): Promise<void> {
  await writeJson(planoPath(brandId, plan.semana), plan);
}
