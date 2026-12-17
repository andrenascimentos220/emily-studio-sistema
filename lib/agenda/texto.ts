// Textos da agenda no WhatsApp (funções puras, testáveis sem Supabase): resumo do novo
// agendamento da vitrine, ids dos botões de 1 toque, lista do dia e a mensagem de confirmação
// pronta para a cliente (modelo de Clientes → Ajustes).

import { formatBRL, formatData, formatDiaLongo, primeiroNome } from "@/lib/studio/format";
import { nomeBonito, type ComandoAgenda } from "@/lib/agenda/intencao";
import type { AgendamentoStatus } from "@/lib/studio/types";
import { linkWhatsApp, preencherMensagem } from "@/lib/studio/whatsapp";

/** Botões do aviso de novo agendamento (títulos ≤ 20 caracteres, limite da Meta). */
export const BOTOES_AGENDA = {
  confirmar: (id: string) => ({ id: `ag_confirmar:${id}`, title: "✅ Confirmar" }),
  cancelar: (id: string) => ({ id: `ag_cancelar:${id}`, title: "❌ Cancelar" }),
  dia: (dia: string) => ({ id: `ag_dia:${dia}`, title: "📅 Agenda do dia" }),
  remarcar: (id: string) => ({ id: `ag_remarcar:${id}`, title: "🔄 Remarcar" }),
} as const;

/** Botões das ações pedidas por texto/áudio (confirmação em 1 toque e escolha entre atendimentos). */
export const BOTOES_PENDENTE = {
  confirmar: { id: "agp_sim", title: "✅ Confirmar" },
  cancelar: { id: "agp_nao", title: "❌ Cancelar" },
  simCancelar: { id: "agp_sim", title: "❌ Sim, cancelar" },
  manter: { id: "agp_nao", title: "↩️ Manter" },
  bloquear: { id: "agp_sim", title: "🔒 Bloquear" },
  naoBloquear: { id: "agp_nao", title: "↩️ Deixar livre" },
  ehAgenda: { id: "agd_agenda", title: "📅 É agendamento" },
  ehPost: { id: "agd_post", title: "🎨 É post" },
  escolher: (acao: "concluir" | "cancelar", id: string, rotulo: string) => ({ id: `ags_${acao}:${id}`, title: [...rotulo].slice(0, 20).join("") }),
} as const;

export type BotaoAgenda =
  | { acao: "confirmar" | "cancelar" | "remarcar"; id: string }
  | { acao: "dia"; dia: string }
  | { acao: "sim" | "nao" | "eh_agenda" | "eh_post" }
  | { acao: "escolher_concluir" | "escolher_cancelar"; id: string };

/** Ação de agenda à espera de confirmação (ou de 1 resposta curta), guardada na conversa por 30 min. */
export type AgendaPendente = { em: string } & (
  | {
      tipo: "agendar";
      clienteId: string | null;
      clienteNome: string;
      /** A cliente (nova ou já cadastrada) não tem telefone: aceita um WhatsApp antes de confirmar. */
      semTelefone?: boolean;
      /** WhatsApp informado na conversa (só dígitos, com 55), gravado na confirmação. */
      telefone?: string;
      servicoId: string;
      servicoNome: string;
      inicio: string;
      duracao: number;
      valor: number;
    }
  | { tipo: "remarcar"; id: string; inicio: string }
  | { tipo: "desempate"; texto: string; comando: ComandoAgenda | null }
  | { tipo: "cancelar"; id: string }
  | { tipo: "bloquear"; inicio: string; fim: string }
  | { tipo: "pergunta"; comando: ComandoAgenda; pergunta?: string; /** ids dos procedimentos listados em ordem ("1" = o primeiro) */ opcoes?: string[] }
);

export const PENDENTE_TTL_MS = 30 * 60_000;

/** Lê o id de um botão da agenda ("ag_confirmar:<uuid>"); null = não é da agenda. */
export function botaoDaAgenda(id: string): BotaoAgenda | null {
  if (id === "agp_sim" || id === "agp_nao") return { acao: id === "agp_sim" ? "sim" : "nao" };
  if (id === "agd_agenda" || id === "agd_post") return { acao: id === "agd_agenda" ? "eh_agenda" : "eh_post" };
  const e = /^ags_(concluir|cancelar):([0-9a-f-]{36})$/i.exec(id.trim());
  if (e) return { acao: e[1] === "concluir" ? "escolher_concluir" : "escolher_cancelar", id: e[2] };
  const m = /^ag_(confirmar|cancelar|dia|remarcar):(.+)$/.exec(id.trim());
  if (!m) return null;
  if (m[1] === "dia") return /^\d{4}-\d{2}-\d{2}$/.test(m[2]) ? { acao: "dia", dia: m[2] } : null;
  return /^[0-9a-f-]{36}$/i.test(m[2]) ? { acao: m[1] as "confirmar" | "cancelar" | "remarcar", id: m[2] } : null;
}

/** "quinta-feira, 27/11" */
export function dataCurta(dia: string): string {
  return `${formatData(dia, { weekday: "long" })}, ${formatData(dia, { day: "2-digit", month: "2-digit" })}`;
}

export const STATUS_ROTULO: Record<AgendamentoStatus, string> = {
  agendado: "⏳ a confirmar",
  confirmado: "✅ confirmado",
  concluido: "✔️ concluído",
  cancelado: "❌ cancelado",
  faltou: "🚫 faltou",
};

/** Modelo usado quando Clientes → Ajustes não tem mensagem de confirmação salva. */
export const CONFIRMACAO_PADRAO = "Olá [NOME]! ✨ Confirmamos seu horário de [SERVICO] [DATA] às [HORA]. Até logo!";
export const CANCELAMENTO_PADRAO = "Olá [NOME]! Precisamos cancelar seu horário de [SERVICO] [DATA] às [HORA]. Me chama aqui para remarcarmos? 💕";

export interface DadosDoHorario {
  nome: string;
  servico: string;
  dia: string;
  hora: string;
  preco?: number | null;
}

/**
 * Mensagem pronta para a cliente a partir do modelo do painel: preenche [NOME], [SERVICO],
 * [HORA], [PRECO] e [DATA]. O modelo padrão diz "hoje às [HORA]": num horário de outro dia o
 * "hoje" vira a data ("quinta-feira, 27/11 às 14:00"), para nunca mandar a data errada.
 */
export function mensagemParaCliente(modelo: string | null | undefined, d: DadosDoHorario, hoje: string, padrao = CONFIRMACAO_PADRAO): string {
  let m = modelo?.trim() || padrao;
  const quando = d.dia === hoje ? "hoje" : `${dataCurta(d.dia)}`;
  if (/\[DATA\]/.test(m)) m = m.replace(/\[DATA\]/g, quando);
  else if (d.dia !== hoje) m = m.replace(/\bhoje\b/i, quando);
  return preencherMensagem(m, { nome: d.nome, hora: d.hora, servico: d.servico, preco: d.preco ?? null });
}

/** Link wa.me para a cliente com a mensagem pronta (null = cliente sem telefone válido). */
export function linkParaCliente(telefone: string | null | undefined, mensagem: string): string | null {
  return linkWhatsApp(telefone, mensagem);
}

/** Limite do corpo de uma mensagem interativa (botões) da Meta. */
export const MAX_CORPO_INTERATIVO = 1024;

/**
 * Aviso do novo agendamento da vitrine (já CONFIRMADO): vai junto dos botões 📅 Agenda do dia,
 * 🔄 Remarcar e ❌ Cancelar. `linkCliente` = wa.me com a mensagem de Clientes → Ajustes pronta.
 * Observações longas são encurtadas para caber no corpo interativo (1024 caracteres).
 */
export function resumoNovoAgendamento(a: {
  cliente: string;
  telefone: string;
  whatsapp: string;
  servico: string;
  valor: number;
  dia: string;
  hora: string;
  horaFim: string;
  alergias?: string | null;
  observacoes?: string | null;
  painelUrl?: string | null;
  linkCliente?: string | null;
}): string {
  const montar = (obs: string | null | undefined, comLink: boolean) =>
    [
      "🔔 *Novo agendamento confirmado pela vitrine*",
      "",
      `👤 ${nomeBonito(a.cliente)}`,
      `📱 ${a.telefone} · wa.me/${a.whatsapp}`,
      `💆 ${a.servico} — ${formatBRL(a.valor)}`,
      `📅 ${formatDiaLongo(a.dia)}, das ${a.hora} às ${a.horaFim}`,
      a.alergias ? `⚠️ *ALERGIA/SENSIBILIDADE:* ${a.alergias}` : "✅ Sem alergias informadas",
      obs ? `📝 ${obs}` : null,
      "",
      a.painelUrl ? `Agenda no painel: ${a.painelUrl}/dashboard/agenda?dia=${a.dia}` : null,
      comLink && a.linkCliente ? `\nMandar um oi para a cliente (mensagem pronta):\n${a.linkCliente}` : null,
      "",
      "Toque para ver o dia, remarcar ou cancelar 👇",
    ]
      .filter((l) => l !== null)
      .join("\n");
  let texto = montar(a.observacoes, true);
  if (texto.length > MAX_CORPO_INTERATIVO && a.observacoes) texto = montar(`${a.observacoes.slice(0, 120)}…`, true);
  if (texto.length > MAX_CORPO_INTERATIVO) texto = montar(a.observacoes ? `${a.observacoes.slice(0, 120)}…` : null, false);
  return texto.slice(0, MAX_CORPO_INTERATIVO);
}

export interface ItemDaAgenda {
  hora: string;
  horaFim?: string;
  cliente: string;
  servico: string;
  status: AgendamentoStatus;
  valor: number;
}

/** Agenda de um dia em texto de WhatsApp: horário, cliente, serviço, status e total previsto. */
export function listaDoDia(dia: string, itens: ItemDaAgenda[], hoje: string): string {
  const titulo = `📅 *Agenda de ${dia === hoje ? "hoje" : dataCurta(dia)}*${dia === hoje ? ` (${formatData(dia, { day: "2-digit", month: "2-digit" })})` : ""}`;
  if (!itens.length) return `${titulo}\n\nNenhum atendimento marcado. Dia livre ✨`;
  const ativos = itens.filter((i) => i.status !== "cancelado" && i.status !== "faltou");
  const linhas = [...itens].sort((a, b) => a.hora.localeCompare(b.hora)).map((i) =>
    `${i.hora}${i.horaFim ? `–${i.horaFim}` : ""} · *${primeiroNome(nomeBonito(i.cliente)) || i.cliente}* — ${i.servico || "Atendimento"} (${STATUS_ROTULO[i.status]})`);
  const total = ativos.reduce((s, i) => s + (Number(i.valor) || 0), 0);
  return [
    titulo,
    "",
    ...linhas,
    "",
    `${ativos.length} atendimento${ativos.length === 1 ? "" : "s"} · total previsto ${formatBRL(total)}`,
  ].join("\n");
}
