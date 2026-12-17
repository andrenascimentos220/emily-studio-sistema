// Horários livres para agendamento pela vitrine (puro: testável e sem acesso ao banco).
// As MESMAS regras são revalidadas no banco por agendar_pela_vitrine() na hora de gravar
// (com trava por estúdio), então esta lista é a vitrine, não a garantia.

import { paraTimestamp, somarDias } from "@/lib/studio/format";
import type { HorariosConfig } from "@/lib/studio/types";

export interface Ocupado {
  inicio: string; // timestamptz
  duracao_min: number;
}

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Dia da semana (0 = domingo) de uma data YYYY-MM-DD, sem depender do fuso da máquina. */
export const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();

/** Abertura e fechamento de um dia: o horário próprio do dia da semana ou o padrão. */
export function expedienteDo(cfg: Pick<HorariosConfig, "inicio" | "fim" | "porDia" | "padrao">, dia: string): { inicio: string; fim: string } {
  return cfg.porDia?.[diaDaSemana(dia)] ?? cfg.padrao ?? { inicio: cfg.inicio, fim: cfg.fim };
}

export function horariosLivres(opts: {
  dia: string;
  duracaoMin: number;
  cfg: HorariosConfig;
  ocupados: Ocupado[];
  agora?: Date;
}): string[] {
  const { dia, duracaoMin, cfg, ocupados } = opts;
  const agora = (opts.agora ?? new Date()).getTime();
  if (!cfg.dias.includes(diaDaSemana(dia)) || duracaoMin <= 0) return [];

  const minimo = agora + cfg.antecedencia_min_horas * 3_600_000;
  const maximo = agora + cfg.janela_dias * 86_400_000;
  const exp = expedienteDo(cfg, dia);
  const ini = minutos(exp.inicio);
  const fim = minutos(exp.fim);
  const almoco = cfg.almoco_inicio && cfg.almoco_fim ? [minutos(cfg.almoco_inicio), minutos(cfg.almoco_fim)] : null;
  const busy = ocupados.map((o) => {
    const s = new Date(o.inicio).getTime();
    return [s, s + o.duracao_min * 60_000] as const;
  });

  const livres: string[] = [];
  for (let t = ini; t + duracaoMin <= fim; t += cfg.intervalo_min) {
    const e = t + duracaoMin;
    if (almoco && t < almoco[1] && e > almoco[0]) continue;
    const s = new Date(paraTimestamp(dia, hhmm(t))).getTime();
    const f = s + duracaoMin * 60_000;
    if (s < minimo || s > maximo) continue;
    if (busy.some(([bs, be]) => bs < f && be > s)) continue;
    livres.push(hhmm(t));
  }
  return livres;
}

/** Próximos dias da janela de agendamento, marcando os de atendimento. */
export function proximosDias(cfg: HorariosConfig, hoje: string): { dia: string; aberto: boolean }[] {
  const n = Math.min(cfg.janela_dias, 45);
  return Array.from({ length: n + 1 }, (_, i) => {
    const dia = somarDias(hoje, i);
    return { dia, aberto: cfg.dias.includes(diaDaSemana(dia)) };
  });
}

export const NOMES_DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const SIGLAS_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

function rotuloDias(dias: number[]): string {
  const seguidos = dias.length > 2 && dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  return seguidos ? `${SIGLAS_DIAS[dias[0]]} a ${SIGLAS_DIAS[dias[dias.length - 1]]}` : dias.map((d) => SIGLAS_DIAS[d]).join(", ");
}

/** "Seg a Sáb · 09:00–18:00" ou, com horário por dia, "Seg a Sex · 09:00–18:00 · Sáb · 09:00–14:00". */
export function resumoHorarios(cfg: HorariosConfig): string {
  return resumoHorariosPartes(cfg).join(" · ");
}

/**
 * Mesmo resumo em grupos ("Seg a Sex · 09:00–18:00", "Sáb · 09:00–14:00"): FONTE ÚNICA do horário
 * exibido na vitrine (topo e rodapé), para quebrar linha entre grupos sem partir um horário.
 */
export function resumoHorariosPartes(cfg: HorariosConfig): string[] {
  const dias = [...cfg.dias].sort();
  const padrao = cfg.padrao ?? { inicio: cfg.inicio, fim: cfg.fim };
  const grupos: { faixa: string; dias: number[] }[] = [];
  for (const d of dias) {
    const e = cfg.porDia?.[d] ?? padrao;
    const faixa = `${e.inicio}–${e.fim}`;
    const g = grupos.find((x) => x.faixa === faixa);
    if (g) g.dias.push(d);
    else grupos.push({ faixa, dias: [d] });
  }
  return grupos.map((g) => `${rotuloDias(g.dias)} · ${g.faixa}`);
}
