// Formatação e datas da gestão do estúdio. Sempre R$ e o fuso do Brasil (Teixeira de
// Freitas/BA segue o horário de Brasília, UTC−3, sem horário de verão).

export const STUDIO_TZ = "America/Sao_Paulo";
const OFFSET = "-03:00";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const formatBRL = (v: number | string | null | undefined) => brl.format(Number(v) || 0);

/** "2026-11-19" de hoje no fuso do estúdio. */
export function hojeISO(ref = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STUDIO_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(ref);
}

export function isDataISO(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  // O JavaScript aceita 31/02 e rola para março; aqui a data precisa existir.
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Soma dias a uma data YYYY-MM-DD (sem depender do fuso da máquina). */
export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Intervalo [início, fim) do dia no fuso do estúdio, para filtrar timestamptz. */
export function intervaloDoDia(dia: string): { de: string; ate: string } {
  return { de: `${dia}T00:00:00${OFFSET}`, ate: `${somarDias(dia, 1)}T00:00:00${OFFSET}` };
}

/** Data e hora locais ("2026-11-19", "14:30") → timestamptz com o fuso do estúdio. */
export function paraTimestamp(dia: string, hora: string): string {
  return `${dia}T${hora}:00${OFFSET}`;
}

/** timestamptz → { dia, hora } no fuso do estúdio. */
export function partesLocais(ts: string): { dia: string; hora: string } {
  const d = new Date(ts);
  const dia = hojeISO(d);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: STUDIO_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return { dia, hora };
}

export const formatHora = (ts: string) => partesLocais(ts).hora;

export function formatData(dia: string, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }): string {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", ...opts });
}

/** "Quinta-feira, 19 de novembro" (só a primeira letra em maiúscula). */
export function formatDiaLongo(dia: string): string {
  const s = formatData(dia, { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Primeiro e último dia do mês (YYYY-MM-DD) de uma data. */
export function limitesDoMes(dia: string): { inicio: string; fim: string } {
  const [y, m] = dia.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { inicio: `${y}-${mm}-01`, fim: `${y}-${mm}-${String(ultimo).padStart(2, "0")}` };
}

export function nomeDoMes(dia: string): string {
  const s = formatData(dia, { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;

/** Dia do aniversário ("15/11") a partir de YYYY-MM-DD. */
export const formatAniversario = (data: string) => formatData(data, { day: "2-digit", month: "2-digit" });
