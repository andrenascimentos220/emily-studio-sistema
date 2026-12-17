import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { aplicarHorariosPorDia, comHorariosPorDia, envelope, salvarHorariosPorDia, type HorariosPorDia } from "@/lib/agenda/horarios-dia";
import { check, checkOne, num, studioDb } from "@/lib/data/studio/db";
import { salvarLanding } from "@/lib/data/studio/vitrine-landing";
import { lerConfig } from "@/lib/storage/json-config";
import { VITRINE_TEMAS, type StudioConfig, type VitrineTema } from "@/lib/studio/types";
import type { StudioConfigInput, VitrineConfigInput } from "@/lib/validations/studio";

const hhmm = (v: unknown): string | null => (typeof v === "string" && v.length >= 5 ? v.slice(0, 5) : null);

/** Linha de studio_config → objeto do app (também usado pela vitrine pública, sem sessão). */
export function normalizarConfig(r: Record<string, unknown>): StudioConfig {
  const tema = VITRINE_TEMAS.includes(r.vitrine_tema as VitrineTema) ? (r.vitrine_tema as VitrineTema) : "grafite-rosa";
  return {
    brand_id: String(r.brand_id),
    vip_limite: num(r.vip_limite),
    msg_aniversario: String(r.msg_aniversario ?? ""),
    msg_confirmacao: String(r.msg_confirmacao ?? ""),
    dizimo_percentual: num(r.dizimo_percentual),
    fuso_horario: String(r.fuso_horario ?? "America/Sao_Paulo"),
    moeda: "BRL",
    vitrine: {
      topo_titulo: String(r.vitrine_topo_titulo ?? "Beleza & bem-estar"),
      topo_texto: String(r.vitrine_topo_texto ?? ""),
      rodape: String(r.vitrine_rodape ?? ""),
      foto: String(r.vitrine_foto ?? "/images/studio/emily-retrato.jpeg"),
      tema,
    },
    horarios: {
      dias: Array.isArray(r.dias_atendimento) ? (r.dias_atendimento as number[]).map(Number) : [1, 2, 3, 4, 5, 6],
      inicio: hhmm(r.hora_inicio) ?? "09:00",
      fim: hhmm(r.hora_fim) ?? "18:00",
      almoco_inicio: hhmm(r.almoco_inicio),
      almoco_fim: hhmm(r.almoco_fim),
      antecedencia_min_horas: r.antecedencia_min_horas == null ? 2 : num(r.antecedencia_min_horas),
      intervalo_min: r.intervalo_horarios_min == null ? 30 : num(r.intervalo_horarios_min),
      janela_dias: r.janela_dias == null ? 30 : num(r.janela_dias),
    },
    whatsapp_notificacao: (r.whatsapp_notificacao as string) || null,
  };
}

async function configDoBanco(): Promise<StudioConfig> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  let row = check(await db.from("studio_config").select("*").eq("brand_id", brandId).maybeSingle(), "ler as configurações");
  if (!row) {
    row = checkOne(await db.from("studio_config").insert({ brand_id: brandId }).select("*").single(), "criar as configurações");
  }
  return normalizarConfig(row as Record<string, unknown>);
}

/** Configuração do estúdio (cria a linha padrão se ainda não existir). */
export async function getStudioConfig(): Promise<StudioConfig> {
  const cfg = await configDoBanco();
  return { ...cfg, horarios: await comHorariosPorDia(cfg.brand_id, cfg.horarios) };
}

/**
 * Para a tela que EDITA os horários: falha ao ler os horários por dia LANÇA. Com a leitura
 * tolerante, o formulário abriria sem eles e salvar apagaria o que estava guardado.
 */
export async function getStudioConfigParaEditar(): Promise<StudioConfig> {
  const cfg = await configDoBanco();
  return { ...cfg, horarios: aplicarHorariosPorDia(cfg.horarios, await horariosSalvos(cfg.brand_id)) };
}

async function horariosSalvos(brandId: string): Promise<HorariosPorDia | null> {
  // Mesmo arquivo de lib/agenda/horarios-dia.ts (que só tem a leitura tolerante).
  const texto = await lerConfig(`agenda/horarios-${brandId}.json`);
  if (!texto) return null;
  try {
    const v = JSON.parse(texto) as HorariosPorDia | null;
    return v?.padrao && v.porDia ? v : null;
  } catch {
    return null; // arquivo corrompido
  }
}

export async function saveStudioConfig(input: StudioConfigInput): Promise<StudioConfig> {
  const { brandId } = await requireStudio();
  const row = checkOne(
    await studioDb().from("studio_config").upsert({ brand_id: brandId, ...input }, { onConflict: "brand_id" }).select("*").single(),
    "salvar as configurações",
  );
  return normalizarConfig(row);
}

/** Vitrine (textos, foto, tema) e horários de atendimento. */
export async function saveVitrineConfig(v: VitrineConfigInput): Promise<StudioConfig> {
  const { brandId } = await requireStudio();
  const digitos = v.whatsapp_notificacao.replace(/\D/g, "");
  // Horário por dia: o JSON guarda o padrão e os dias próprios; as colunas guardam o envelope.
  const dias = [...new Set(v.dias)].sort();
  const porDia = Object.fromEntries(
    Object.entries(v.por_dia ?? {}).filter(([d, f]) => dias.includes(Number(d)) && f && (f.inicio !== v.inicio || f.fim !== v.fim)),
  ) as Record<number, { inicio: string; fim: string }>;
  const env = envelope({ inicio: v.inicio, fim: v.fim }, porDia);
  const row = checkOne(
    await studioDb()
      .from("studio_config")
      .upsert(
        {
          brand_id: brandId,
          vitrine_topo_titulo: v.topo_titulo,
          vitrine_topo_texto: v.topo_texto,
          vitrine_rodape: v.rodape,
          vitrine_foto: v.foto,
          vitrine_tema: v.tema,
          dias_atendimento: dias,
          hora_inicio: env.inicio,
          hora_fim: env.fim,
          almoco_inicio: v.almoco ? v.almoco_inicio : null,
          almoco_fim: v.almoco ? v.almoco_fim : null,
          antecedencia_min_horas: v.antecedencia_min_horas,
          intervalo_horarios_min: v.intervalo_min,
          janela_dias: v.janela_dias,
          whatsapp_notificacao: digitos ? (/^55\d{10,11}$/.test(digitos) ? digitos : `55${digitos}`) : null,
        },
        { onConflict: "brand_id" },
      )
      .select("*")
      .single(),
    "salvar a vitrine e os horários",
  );
  await salvarHorariosPorDia(brandId, Object.keys(porDia).length ? { padrao: { inicio: v.inicio, fim: v.fim }, porDia } : null);
  if (v.landing) await salvarLanding(brandId, v.landing);
  const cfg = normalizarConfig(row);
  return { ...cfg, horarios: await comHorariosPorDia(brandId, cfg.horarios) };
}
