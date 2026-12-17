// Grade da arte de Agenda Aberta (pura): dias + horários livres REAIS já calculados pela regra da
// agenda (horariosLivres + agendamentos ativos + bloqueios), escolhidos para caber na arte,
// editados pela dona ("tira sábado", "tira o das 18h") e transformados em texto/legenda.

import type { EdicaoAgendaAberta, FormatoAgendaAberta } from "@/lib/flow/agenda-aberta/pedido";

export interface DiaDaGrade {
  /** YYYY-MM-DD */
  dia: string;
  /** "HH:MM", em ordem. */
  horarios: string[];
}

/** Estado da arte em aprovação (guardado na conversa). */
export interface AgendaAbertaEstado {
  em: string;
  formato: FormatoAgendaAberta;
  /** Clima do fundo: papel claro da marca ou o tom escuro da marca. */
  tom: "claro" | "escuro";
  /** Foto real no topo (enviada por ela ou do estúdio); null = fundo editorial liso. */
  foto: { url: string; propria: boolean; indice?: number } | null;
  dias: DiaDaGrade[];
  versao: number;
  imageUrl?: string;
}

/** No máximo quantos horários por dia e quantos dias cabem com leitura confortável. */
export const LIMITES = {
  story: { umDia: 12, porDia: 6, dias: 5 },
  feed: { umDia: 9, porDia: 5, dias: 4 },
} as const;

const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/**
 * Horários para a arte: inícios livres que NÃO se sobrepõem (espaço ≥ duração do atendimento e
 * ≥ 1 h, para a lista respirar), cada um uma vaga de verdade. Se sobrar mais do que cabe, escolhe
 * espalhado pelo dia (manhã e tarde) — nunca só os primeiros, o que faria o dia parecer só de manhã.
 */
export function horariosParaArte(livres: readonly string[], duracaoMin: number, max: number): string[] {
  const passo = Math.max(duracaoMin, 60);
  const escolhidos: string[] = [];
  for (const h of [...livres].sort()) {
    const ultimo = escolhidos.at(-1);
    if (!ultimo || min(h) - min(ultimo) >= passo) escolhidos.push(h);
  }
  return espalhar(escolhidos, max);
}

/** Até `max` itens distribuídos do primeiro ao último (mantém a ordem). */
export function espalhar<T>(lista: readonly T[], max: number): T[] {
  if (lista.length <= max) return [...lista];
  if (max <= 1) return lista.slice(0, max);
  const idx = new Set(Array.from({ length: max }, (_, i) => Math.round((i * (lista.length - 1)) / (max - 1))));
  return lista.filter((_, i) => idx.has(i));
}

/** Dias com pelo menos 1 horário, limitados ao que cabe no formato. */
export function montarGrade(dias: readonly DiaDaGrade[], formato: FormatoAgendaAberta): DiaDaGrade[] {
  const lim = LIMITES[formato];
  const comVaga = dias.filter((d) => d.horarios.length > 0).slice(0, lim.dias);
  const porDia = comVaga.length === 1 ? lim.umDia : lim.porDia;
  return comVaga.map((d) => ({ dia: d.dia, horarios: espalhar(d.horarios, porDia) }));
}

/** Aplica "tira sábado" / "tira o das 18h" (só horários e dias; fundo e formato ficam no fluxo). */
export function aplicarEdicoesNaGrade(dias: readonly DiaDaGrade[], edicoes: readonly EdicaoAgendaAberta[]): DiaDaGrade[] {
  let r = dias.map((d) => ({ ...d, horarios: [...d.horarios] }));
  for (const e of edicoes) {
    if (e.tipo === "tirarDia") r = r.filter((d) => d.dia !== e.dia);
    if (e.tipo === "tirarHora") r = r.map((d) => (!e.dia || d.dia === e.dia ? { ...d, horarios: d.horarios.filter((h) => h !== e.hora) } : d));
  }
  return r.filter((d) => d.horarios.length > 0);
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
const SEMANA_LONGA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"] as const;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

const partes = (dia: string) => {
  const d = new Date(`${dia}T12:00:00Z`);
  return { semana: d.getUTCDay(), dia: d.getUTCDate(), mes: d.getUTCMonth() };
};

/** "9h", "14h30". */
export function horaCurta(h: string): string {
  const [hh, mm] = h.split(":");
  return `${Number(hh)}h${mm === "00" ? "" : mm}`;
}

/** Rótulo do dia na grade: { nome: "Sexta", data: "12/12" }. */
export function rotuloDoDia(dia: string): { nome: string; data: string } {
  const p = partes(dia);
  return { nome: SEMANA[p.semana], data: `${String(p.dia).padStart(2, "0")}/${String(p.mes + 1).padStart(2, "0")}` };
}

/** Linha do período: "Sexta-feira, 12 de dezembro" ou "12 a 16 de dezembro" / "29 de dezembro a 2 de janeiro". */
export function periodoDaGrade(dias: readonly DiaDaGrade[]): string {
  if (!dias.length) return "";
  const a = partes(dias[0].dia);
  if (dias.length === 1) {
    const s = SEMANA_LONGA[a.semana];
    return `${s.charAt(0).toUpperCase()}${s.slice(1)}, ${a.dia} de ${MESES[a.mes]}`;
  }
  const b = partes(dias.at(-1)!.dia);
  return a.mes === b.mes ? `${a.dia} a ${b.dia} de ${MESES[b.mes]}` : `${a.dia} de ${MESES[a.mes]} a ${b.dia} de ${MESES[b.mes]}`;
}

/** Mensagem amigável quando não há vaga no período (em vez de uma arte vazia). */
export function textoSemVagas(periodo: { tipo: "dia"; dia: string } | { tipo: "proximos" }, removeuTudo = false): string {
  if (removeuTudo) return "Assim não sobra nenhum horário na arte 😅 Me diz quais dias ou horários quer manter, ou peça um novo story de agenda aberta.";
  if (periodo.tipo === "dia") {
    const r = rotuloDoDia(periodo.dia);
    return `Não encontrei horários livres na ${r.nome.toLowerCase()} (${r.data}) — a agenda já está cheia ou o dia está fechado. 🙌\nSe quiser, peço a arte com os próximos dias: "story de agenda aberta da semana".`;
  }
  return "Não encontrei horários livres nos próximos dias — a agenda está completa! 🙌 Quando abrir uma vaga (cancelamento ou desbloqueio), é só me pedir o story de novo.";
}

/** Resumo para a mensagem que acompanha a arte: "Sexta 12/12: 9h · 11h · 14h". */
export function resumoDaGrade(dias: readonly DiaDaGrade[]): string {
  return dias.map((d) => {
    const r = rotuloDoDia(d.dia);
    return `*${r.nome} ${r.data}:* ${d.horarios.map(horaCurta).join(" · ")}`;
  }).join("\n");
}

const ABERTURAS_UM = [
  "Abri horários para {quando} ✨",
  "Tenho alguns horários livres {quando} 💗",
  "{Quando} ainda tem espaço na agenda ✨",
];
const ABERTURAS_VARIOS = [
  "Agenda aberta para os próximos dias ✨",
  "Separei os horários livres dos próximos dias 💗",
  "Esses são os horários que ainda tenho nos próximos dias ✨",
];
const FECHOS = [
  "Para agendar, toque no link da bio e escolha o horário que fica melhor para você.",
  "O agendamento é pelo link da bio: escolhe o horário e pronto, já fica confirmado.",
  "Quer um desses? O link da bio leva direto para o agendamento.",
];

/**
 * Legenda/texto definitivo, escrito só depois da aprovação da arte. Natural, sem urgência
 * inventada, sem curso e sem "garanta sua vaga". `variante` roda as frases.
 */
export function legendaAgendaAberta(dias: readonly DiaDaGrade[], formato: FormatoAgendaAberta, variante = 0): string {
  const i = (lista: readonly string[]) => lista[((variante % lista.length) + lista.length) % lista.length];
  const um = dias.length === 1;
  const r = um ? rotuloDoDia(dias[0].dia) : null;
  const quando = r ? `${r.nome.toLowerCase()} (${r.data})` : "";
  const abertura = um
    ? i(ABERTURAS_UM).replace("{quando}", quando).replace("{Quando}", `${r!.nome} (${r!.data})`)
    : i(ABERTURAS_VARIOS);
  const lista = dias.map((d) => {
    const x = rotuloDoDia(d.dia);
    return `${x.nome} ${x.data} — ${d.horarios.map(horaCurta).join(", ")}`;
  }).join("\n");
  if (formato === "story") {
    // Story não tem legenda de feed: frase do adesivo de link + texto curto opcional.
    return [`🔗 *Adesivo de link:* ${i(["Agende pelo link 👇", "Escolha seu horário 👇", "Agendar aqui 👇"])}`, "", `💬 *Texto (opcional):* ${abertura}`].join("\n");
  }
  return [abertura, "", lista, "", i(FECHOS)].join("\n");
}
