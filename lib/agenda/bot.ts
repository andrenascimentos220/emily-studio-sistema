import "server-only";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { comHorariosPorDia } from "@/lib/agenda/horarios-dia";
import { normalizarConfig } from "@/lib/data/studio/config";
import { studioDb } from "@/lib/data/studio/db";
import { CANCELAMENTO_PADRAO, dataCurta, linkParaCliente, listaDoDia, mensagemParaCliente, STATUS_ROTULO, type ItemDaAgenda } from "@/lib/agenda/texto";
import { nomeBonito } from "@/lib/agenda/intencao";
import { hojeISO, intervaloDoDia, partesLocais } from "@/lib/studio/format";
import type { AgendamentoStatus, StudioConfig } from "@/lib/studio/types";
import { mesmoTelefone, normalizarWhatsApp } from "@/lib/studio/whatsapp";
import { telefonesAdmin } from "@/lib/whatsapp/acesso";

// Agenda do estúdio a partir do WhatsApp (bot): os botões de 1 toque do aviso da vitrine
// (confirmar, cancelar, agenda do dia). Usa a mesma tabela e os mesmos status do painel
// (/dashboard/agenda): confirmar = "agendado" → "confirmado"; cancelar = "cancelado" (o horário
// volta a aparecer livre na vitrine, que ignora cancelados). Nunca mexe em atendimento concluído.

export interface Contexto {
  brandId: string;
  cfg: StudioConfig;
  /** Números (só dígitos, com 55) que podem operar a agenda pelo bot: o de aviso, o do Kit da marca e os de admin. */
  autorizados: string[];
}

export async function contexto(): Promise<Contexto | null> {
  const marca = await getBrandProfile();
  if (!marca?.id) return null;
  const { data } = await studioDb().from("studio_config").select("*").eq("brand_id", marca.id).maybeSingle();
  const base = normalizarConfig(data ?? { brand_id: marca.id });
  // Horário próprio de cada dia (ex.: sábado até 14:00), o mesmo da vitrine.
  const cfg = { ...base, horarios: await comHorariosPorDia(marca.id, base.horarios) };
  // + administradores/desenvolvedores do sistema (WHATSAPP_ADMIN_PHONES), para testar os fluxos.
  const autorizados = [cfg.whatsapp_notificacao, normalizarWhatsApp(marca.telefone), ...telefonesAdmin()].filter((n): n is string => Boolean(n));
  return { brandId: marca.id, cfg, autorizados };
}

/** O número que tocou o botão é o do estúdio? (compara sem o 9º dígito, que a Meta às vezes omite) */
export function mesmoNumero(a: string, b: string): boolean {
  return mesmoTelefone(a, b);
}

interface Linha {
  id: string;
  inicio: string;
  duracao_min: number;
  valor: number;
  status: AgendamentoStatus;
  cliente: { nome: string; telefone: string | null; whatsapp: string | null } | null;
  servico: { nome: string } | null;
}

const SELECT = "id, inicio, duracao_min, valor, status, cliente:clientes(nome, telefone, whatsapp), servico:servicos(nome)";

async function buscar(brandId: string, id: string): Promise<Linha | null> {
  const { data, error } = await studioDb().from("agendamentos").select(SELECT).eq("brand_id", brandId).eq("id", id).maybeSingle();
  if (error) throw new Error(`agenda: ${error.message}`);
  return (data as unknown as Linha) ?? null;
}

export interface RespostaAgenda {
  texto: string;
  /** Data do agendamento (para oferecer o botão "Agenda do dia"). */
  dia?: string;
}

function dadosDo(a: Linha) {
  const { dia, hora } = partesLocais(a.inicio);
  return { nome: nomeBonito(a.cliente?.nome ?? ""), servico: a.servico?.nome ?? "seu atendimento", dia, hora, preco: Number(a.valor) || 0 };
}

export const naoAutorizado: RespostaAgenda = { texto: "Esse botão é da agenda do estúdio — só o WhatsApp do estúdio pode usá-lo. 🙂" };

/** "✅ Confirmar": agendado → confirmado (idempotente) + link wa.me com a mensagem de confirmação. */
export async function confirmarPeloBot(id: string, de: string): Promise<RespostaAgenda> {
  const c = await contexto();
  if (!c) return { texto: "A agenda ainda não está configurada no painel." };
  if (!c.autorizados.some((n) => mesmoNumero(n, de))) return naoAutorizado;
  const a = await buscar(c.brandId, id);
  if (!a) return { texto: "Não encontrei esse agendamento — ele pode ter sido excluído no painel." };
  const d = dadosDo(a);
  const nome = d.nome.split(/\s+/)[0] || "a cliente";
  if (a.status === "agendado") {
    // Condicional no banco: dois toques seguidos não confirmam duas vezes nem passam por cima de um cancelamento.
    const { data, error } = await studioDb().from("agendamentos").update({ status: "confirmado" }).eq("brand_id", c.brandId).eq("id", id).eq("status", "agendado").select("id");
    if (error) throw new Error(`agenda: ${error.message}`);
    if (!data?.length) return confirmarPeloBot(id, de);
  } else if (a.status !== "confirmado") {
    return { texto: `Esse horário de ${nome} (${d.hora}) está *${STATUS_ROTULO[a.status]}* — não mudei nada.`, dia: d.dia };
  }
  const mensagem = mensagemParaCliente(c.cfg.msg_confirmacao, d, hojeISO());
  const link = linkParaCliente(a.cliente?.whatsapp || a.cliente?.telefone, mensagem);
  return {
    texto: [
      a.status === "confirmado" ? `Esse horário já estava confirmado ✅ (${nome}, ${d.hora}).` : `✅ Confirmado: ${nome} · ${a.servico?.nome ?? "atendimento"} · ${dataCurta(d.dia)} às ${d.hora}.`,
      link ? `\nAvise a cliente com 1 toque (mensagem pronta):\n${link}` : "\nA cliente não tem WhatsApp válido no cadastro.",
    ].join(""),
    dia: d.dia,
  };
}

/** "❌ Cancelar": cancela (libera o horário na vitrine) + link wa.me para avisar a cliente. */
export async function cancelarPeloBot(id: string, de: string): Promise<RespostaAgenda> {
  const c = await contexto();
  if (!c) return { texto: "A agenda ainda não está configurada no painel." };
  if (!c.autorizados.some((n) => mesmoNumero(n, de))) return naoAutorizado;
  const a = await buscar(c.brandId, id);
  if (!a) return { texto: "Não encontrei esse agendamento — ele pode ter sido excluído no painel." };
  const d = dadosDo(a);
  const nome = d.nome.split(/\s+/)[0] || "a cliente";
  if (a.status === "cancelado") return { texto: `Esse horário de ${nome} (${d.hora}) já estava cancelado ❌.`, dia: d.dia };
  if (a.status === "concluido" || a.status === "faltou") {
    return { texto: `Esse atendimento de ${nome} está *${STATUS_ROTULO[a.status]}* — não cancelei. Se precisar, ajuste no painel.`, dia: d.dia };
  }
  const { data, error } = await studioDb().from("agendamentos").update({ status: "cancelado" }).eq("brand_id", c.brandId).eq("id", id).in("status", ["agendado", "confirmado"]).select("id");
  if (error) throw new Error(`agenda: ${error.message}`);
  if (!data?.length) return cancelarPeloBot(id, de);
  const link = linkParaCliente(a.cliente?.whatsapp || a.cliente?.telefone, mensagemParaCliente(null, d, hojeISO(), CANCELAMENTO_PADRAO));
  return {
    texto: `❌ Cancelado: ${nome} · ${a.servico?.nome ?? "atendimento"} · ${dataCurta(d.dia)} às ${d.hora}. O horário já está livre na vitrine.${link ? `\n\nSe quiser avisar a cliente (mensagem pronta):\n${link}` : ""}`,
    dia: d.dia,
  };
}

/** Itens da agenda de um dia (todos os status, em ordem). */
export async function itensDoDia(dia: string, brandId?: string): Promise<ItemDaAgenda[]> {
  const id = brandId ?? (await contexto())?.brandId;
  if (!id) return [];
  const { de, ate } = intervaloDoDia(dia);
  const { data, error } = await studioDb().from("agendamentos").select(SELECT).eq("brand_id", id).gte("inicio", de).lt("inicio", ate).order("inicio");
  if (error) throw new Error(`agenda: ${error.message}`);
  return ((data ?? []) as unknown as Linha[]).map((a) => {
    const ini = partesLocais(a.inicio);
    const fim = partesLocais(new Date(Date.parse(a.inicio) + (Number(a.duracao_min) || 60) * 60_000).toISOString());
    return { hora: ini.hora, horaFim: fim.hora, cliente: nomeBonito(a.cliente?.nome ?? "") || "Cliente", servico: a.servico?.nome ?? "", status: a.status, valor: Number(a.valor) || 0 };
  });
}

/** "📅 Agenda do dia": lista organizada do dia com status e total previsto. */
export async function agendaDoDiaPeloBot(dia: string, de: string): Promise<RespostaAgenda> {
  const c = await contexto();
  if (!c) return { texto: "A agenda ainda não está configurada no painel." };
  if (!c.autorizados.some((n) => mesmoNumero(n, de))) return naoAutorizado;
  return { texto: listaDoDia(dia, await itensDoDia(dia, c.brandId), hojeISO()), dia };
}
