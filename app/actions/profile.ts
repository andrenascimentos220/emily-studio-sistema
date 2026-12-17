"use server";

import { refresh, updateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireStudio } from "@/lib/auth/session";
import { VITRINE_TAG } from "@/lib/data/public/vitrine";
import { getBrandProfile, saveBrandProfile } from "@/lib/data/brand-profile";
import { getProfileInsights, saveProfileInsights, saveWeeklyPlan } from "@/lib/data/profile-insights";
import { buildWeeklyPlan, mondayOf, weeklyPlanSchema, type WeeklyPlan } from "@/lib/planning/weekly";
import { profileInsightsSchema, type ProfileInsights, type SavedProfileInsights } from "@/lib/profile/insights";

// Actions da aba "Analisar Perfil": salvar a base revisada, aplicar a paleta à marca e
// gerar/salvar a grade da semana.
// Todas exigem a sessão de administrador do estúdio (requireStudio) antes de tocar o banco.

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

async function brandOrError() {
  const { brandId } = await requireStudio();
  const marca = await getBrandProfile();
  if (!marca?.id || marca.id !== brandId) throw new Error("SEM_MARCA");
  return marca;
}

function fail(error: unknown, contexto: string): { ok: false; message: string } {
  unstable_rethrow(error); // deixa passar o redirect do login
  if (error instanceof Error && error.message === "SEM_MARCA") {
    return { ok: false, message: "Salve o Kit da marca primeiro (aba ao lado)." };
  }
  console.error(`[profile] falha ao ${contexto}:`, error);
  return { ok: false, message: `Não foi possível ${contexto}. Tente novamente.` };
}

export async function saveProfileInsightsAction(
  input: ProfileInsights,
  meta: { quantidadePrints: number; analisadoEm?: string },
): Promise<Result<SavedProfileInsights>> {
  await requireStudio();
  const parsed = profileInsightsSchema.safeParse(input);
  if (!parsed.success) {
    const primeiro = parsed.error.issues[0];
    return { ok: false, message: `Revise o campo "${primeiro?.path.join(".")}": ${primeiro?.message}` };
  }
  try {
    const marca = await brandOrError();
    const salvo = await saveProfileInsights(marca.id!, parsed.data, meta);
    refresh();
    return { ok: true, data: salvo };
  } catch (error) {
    return fail(error, "salvar a base do perfil");
  }
}

/** Copia a paleta recomendada pela análise para o Kit da marca (usada nas artes). */
export async function applyInsightsPaletteAction(): Promise<Result<null>> {
  try {
    const marca = await brandOrError();
    const insights = await getProfileInsights(marca.id!);
    if (!insights) return { ok: false, message: "Salve a base do perfil antes de aplicar a paleta." };
    await saveBrandProfile({ ...marca, paleta: insights.paleta, presetId: null });
    updateTag(VITRINE_TAG);
    refresh();
    return { ok: true, data: null };
  } catch (error) {
    return fail(error, "aplicar a paleta");
  }
}

/** Gera (sem salvar) a grade da semana a partir da base salva e dos serviços da marca. */
export async function generateWeeklyPlanAction(postsPorSemana: number, semana?: string): Promise<Result<WeeklyPlan>> {
  try {
    const marca = await brandOrError();
    const insights = await getProfileInsights(marca.id!);
    const plan = buildWeeklyPlan({
      semana: semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? mondayOf(new Date(`${semana}T12:00:00`)) : mondayOf(new Date()),
      postsPorSemana,
      insights,
      servicos: marca.servicos,
    });
    return { ok: true, data: plan };
  } catch (error) {
    return fail(error, "gerar a grade da semana");
  }
}

export async function saveWeeklyPlanAction(plan: WeeklyPlan): Promise<Result<WeeklyPlan>> {
  await requireStudio();
  const parsed = weeklyPlanSchema.safeParse(plan);
  if (!parsed.success) {
    const primeiro = parsed.error.issues[0];
    return { ok: false, message: `Revise a grade: ${primeiro?.message}` };
  }
  try {
    const marca = await brandOrError();
    await saveWeeklyPlan(marca.id!, parsed.data);
    refresh();
    return { ok: true, data: parsed.data };
  } catch (error) {
    return fail(error, "salvar a grade da semana");
  }
}
