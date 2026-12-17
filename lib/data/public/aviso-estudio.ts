import "server-only";
import { alergiasParaAviso } from "@/lib/studio/alergias";
import { studioDb } from "@/lib/data/studio/db";
import { BOTOES_AGENDA } from "@/lib/agenda/texto";
import { partesLocais } from "@/lib/studio/format";
import { sendWhatsAppButtons, sendWhatsAppTemplate, type ReplyButton } from "@/lib/whatsapp/send";
import {
  lerStatusDaMeta,
  parametrosNovoAgendamento,
  statusAvanca,
  templateNovoAgendamento,
  type StatusAviso,
} from "@/lib/whatsapp/aviso-template";
import type { WhatsAppStatus } from "@/lib/whatsapp/types";

// Aviso de novo agendamento da vitrine para a dona do estúdio, com o estado REAL da entrega:
//  1. com WHATSAPP_TEMPLATE_NOVO_AGENDAMENTO configurado, vai como Template de Utilidade
//     (entrega 24/7); se a Meta recusar o template na hora, cai para a mensagem com botões;
//  2. sem template, vai a mensagem com botões (só ENTREGA dentro da janela de 24 h);
//  3. o webhook casa o wamid e grava entregue/lido/falhou; um 131047 numa mensagem livre
//     é reenviado na hora como template (se houver), senão o painel mostra "aviso não entregue".

const LOG = "[aviso-estudio]";
/** Migração 20261210000000 ainda não aplicada nesta instância: não consulta a cada status. */
let colunasAusentes = false;

export interface DadosAviso {
  cliente: string;
  telefone: string;
  servico: string;
  valor: number;
  dia: string;
  hora: string;
  horaFim: string;
  alergias?: string | null;
  observacoes?: string | null;
}

export interface ResultadoAviso {
  wamid: string;
  via: "template" | "interativo";
}

function payloadsDosBotoes(botoes: ReplyButton[]): string[] {
  return botoes.map((b) => b.id);
}

/** Envia o aviso. Lança erro só se NENHUM caminho foi aceito pela Meta. */
export async function enviarAvisoNovoAgendamento(destino: string, resumo: string, botoes: ReplyButton[], dados: DadosAviso): Promise<ResultadoAviso> {
  const tpl = templateNovoAgendamento();
  if (tpl) {
    try {
      const wamid = await sendWhatsAppTemplate(destino, tpl, parametrosNovoAgendamento(dados), { quickReplyPayloads: payloadsDosBotoes(botoes) });
      return { wamid, via: "template" };
    } catch (e) {
      console.error(`${LOG} template "${tpl.nome}" recusado — tentando a mensagem com botões:`, e instanceof Error ? e.message.slice(0, 400) : e);
    }
  }
  const wamid = await sendWhatsAppButtons(destino, resumo, botoes);
  return { wamid, via: "interativo" };
}

/** Grava no agendamento o resultado do envio (aceito pela Meta ≠ entregue). */
export async function registrarEnvioDoAviso(agendamentoId: string, r: { ok: true; envio: ResultadoAviso } | { ok: false; erro: string }) {
  const db = studioDb().from("agendamentos");
  const campos = r.ok
    ? { notificado_em: new Date().toISOString(), notificacao_erro: null, notificacao_wamid: r.envio.wamid, notificacao_status: "aceito", notificacao_via: r.envio.via }
    : { notificacao_erro: r.erro, notificacao_status: "falhou" };
  const { error } = await db.update(campos).eq("id", agendamentoId);
  if (!error) return;
  // Migração ainda não aplicada neste ambiente: grava ao menos as colunas antigas.
  console.error(`${LOG} não gravei o estado completo do aviso (${error.message}) — gravando o básico`);
  const basico = r.ok ? { notificado_em: new Date().toISOString(), notificacao_erro: null } : { notificacao_erro: r.erro };
  const { error: e2 } = await studioDb().from("agendamentos").update(basico).eq("id", agendamentoId);
  if (e2) console.error(`${LOG} falha ao gravar o aviso do agendamento ${agendamentoId}:`, e2.message);
}

interface LinhaAviso {
  id: string;
  inicio: string;
  duracao_min: number;
  valor: number;
  alergias: string | null;
  observacoes: string | null;
  notificacao_status: StatusAviso | null;
  notificacao_via: "template" | "interativo" | null;
  cliente: { nome: string; telefone: string | null; whatsapp: string | null; alergias: string | null } | null;
  servico: { nome: string } | null;
}

/**
 * Callback `statuses` do webhook: se o wamid for de um aviso de agendamento, grava o estado real.
 * Devolve true quando o status era de um aviso (para o log do webhook).
 */
export async function registrarStatusDoAviso(st: WhatsAppStatus): Promise<boolean> {
  if (!st.id || colunasAusentes) return false;
  const { data, error } = await studioDb()
    .from("agendamentos")
    .select("id, inicio, duracao_min, valor, alergias, observacoes, notificacao_status, notificacao_via, cliente:clientes(nome, telefone, whatsapp, alergias), servico:servicos(nome)")
    .eq("notificacao_wamid", st.id)
    .maybeSingle();
  if (error) {
    if (/notificacao_(wamid|status|via)/.test(error.message)) colunasAusentes = true;
    // Coluna ausente (migração pendente) ou falha de rede: só registra, nunca derruba o webhook.
    console.warn(`${LOG} não consegui casar o status ${st.status} com um aviso:`, error.message);
    return false;
  }
  if (!data) return false;
  const ag = data as unknown as LinhaAviso;
  const lido = lerStatusDaMeta(st);
  if (!statusAvanca(ag.notificacao_status, lido.status)) return true;

  if (lido.status === "falhou") {
    console.error(`${LOG} aviso do agendamento ${ag.id} NÃO entregue (via ${ag.notificacao_via ?? "?"}): ${lido.erro}`);
    const tpl = templateNovoAgendamento();
    if (lido.foraDaJanela && tpl && ag.notificacao_via !== "template" && st.recipient_id) {
      try {
        const envio = await reenviarComoTemplate(st.recipient_id, ag, tpl);
        await registrarEnvioDoAviso(ag.id, { ok: true, envio });
        console.log(`${LOG} aviso do agendamento ${ag.id} reenviado como template (${envio.wamid})`);
        return true;
      } catch (e) {
        console.error(`${LOG} reenvio por template falhou:`, e instanceof Error ? e.message.slice(0, 400) : e);
      }
    }
  }
  const campos: Record<string, unknown> = { notificacao_status: lido.status };
  if (lido.status === "falhou") campos.notificacao_erro = lido.erro;
  const { error: e2 } = await studioDb().from("agendamentos").update(campos).eq("id", ag.id);
  if (e2) console.error(`${LOG} falha ao gravar o status ${lido.status} do aviso ${ag.id}:`, e2.message);
  return true;
}

async function reenviarComoTemplate(destino: string, ag: LinhaAviso, tpl: { nome: string; idioma: string }): Promise<ResultadoAviso> {
  const { dia, hora } = partesLocais(ag.inicio);
  const horaFim = partesLocais(new Date(Date.parse(ag.inicio) + ag.duracao_min * 60_000).toISOString()).hora;
  const botoes = [BOTOES_AGENDA.dia(dia), BOTOES_AGENDA.remarcar(ag.id), BOTOES_AGENDA.cancelar(ag.id)];
  const params = parametrosNovoAgendamento({
    cliente: ag.cliente?.nome ?? "Cliente",
    telefone: ag.cliente?.telefone ?? ag.cliente?.whatsapp ?? "",
    servico: ag.servico?.nome ?? "Atendimento",
    valor: Number(ag.valor) || 0,
    dia,
    hora,
    horaFim,
    alergias: alergiasParaAviso(ag.alergias, ag.cliente?.alergias),
    observacoes: ag.observacoes,
  });
  const wamid = await sendWhatsAppTemplate(destino, tpl, params, { quickReplyPayloads: payloadsDosBotoes(botoes) });
  return { wamid, via: "template" };
}
