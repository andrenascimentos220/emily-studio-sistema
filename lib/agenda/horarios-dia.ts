import "server-only";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import type { HorariosConfig } from "@/lib/studio/types";

// Horário diferente por dia da semana (ex.: sábado 09:00–14:00). Retrocompatível: as colunas de
// studio_config continuam valendo (dias, abertura/fechamento, almoço…); este JSON por marca no
// bucket privado "config" só acrescenta o horário próprio de alguns dias. Sem arquivo = tudo
// igual ao que já estava salvo. Lido pela vitrine (/studio), pelo painel e pelo bot.

export interface HorariosPorDia {
  /** Horário padrão escolhido no painel (as colunas do banco guardam o envelope). */
  padrao: { inicio: string; fim: string };
  porDia: Partial<Record<number, { inicio: string; fim: string }>>;
}

const caminho = (brandId: string) => `agenda/horarios-${brandId}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function valido(v: unknown): v is HorariosPorDia {
  if (!v || typeof v !== "object") return false;
  const x = v as HorariosPorDia;
  const faixa = (f: unknown) => Boolean(f && typeof f === "object" && HHMM.test((f as { inicio: string }).inicio) && HHMM.test((f as { fim: string }).fim) && (f as { fim: string }).fim > (f as { inicio: string }).inicio);
  return faixa(x.padrao) && Boolean(x.porDia) && Object.entries(x.porDia).every(([d, f]) => /^[0-6]$/.test(d) && faixa(f));
}

/** Horários por dia salvos (null = nenhum: vale só o horário padrão do banco). Falha de leitura = null. */
export async function lerHorariosPorDia(brandId: string): Promise<HorariosPorDia | null> {
  try {
    await ensureBucket(BUCKETS.config);
    const { data } = await storage().download(caminho(brandId));
    if (!data) return null;
    const v = JSON.parse(await data.text()) as unknown;
    return valido(v) ? v : null;
  } catch {
    return null;
  }
}

/** Grava (ou apaga, com null / sem dias próprios) os horários por dia. */
export async function salvarHorariosPorDia(brandId: string, v: HorariosPorDia | null): Promise<void> {
  await ensureBucket(BUCKETS.config);
  if (!v || !Object.keys(v.porDia).length) {
    await storage().remove([caminho(brandId)]);
    return;
  }
  if (!valido(v)) throw new Error("Horário por dia inválido");
  const { error } = await storage().upload(caminho(brandId), JSON.stringify(v, null, 1), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`horários por dia: ${error.message}`);
}

/** Configuração de horários com os horários por dia aplicados (só dos dias de atendimento). */
export function aplicarHorariosPorDia(h: HorariosConfig, v: HorariosPorDia | null): HorariosConfig {
  if (!v) return h;
  const porDia = Object.fromEntries(Object.entries(v.porDia).filter(([d]) => h.dias.includes(Number(d))));
  return Object.keys(porDia).length ? { ...h, porDia, padrao: v.padrao } : { ...h, padrao: v.padrao };
}

export async function comHorariosPorDia(brandId: string, h: HorariosConfig): Promise<HorariosConfig> {
  return aplicarHorariosPorDia(h, await lerHorariosPorDia(brandId));
}

/** Menor abertura e maior fechamento entre o padrão e os dias próprios (o que o banco revalida). */
export function envelope(padrao: { inicio: string; fim: string }, porDia: HorariosPorDia["porDia"]): { inicio: string; fim: string } {
  const faixas = [padrao, ...Object.values(porDia).filter((f): f is { inicio: string; fim: string } => Boolean(f))];
  return { inicio: faixas.map((f) => f.inicio).sort()[0], fim: faixas.map((f) => f.fim).sort().at(-1)! };
}
