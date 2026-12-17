import "server-only";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { normalizarConfig } from "@/lib/data/studio/config";
import { studioDb } from "@/lib/data/studio/db";
import { hojeISO, intervaloDoDia, isDataISO, paraTimestamp, partesLocais, somarDias } from "@/lib/studio/format";
import { expedienteDo, horariosLivres } from "@/lib/studio/horarios";
import { nomeBonito } from "@/lib/studio/texto-pt";
import type { AgendamentoVitrineInput } from "@/lib/validations/studio";
import { agendamentoVitrineSchema } from "@/lib/validations/studio";
import { BOTOES_AGENDA, linkParaCliente, mensagemParaCliente, resumoNovoAgendamento } from "@/lib/agenda/texto";
import { alergiasParaAviso } from "@/lib/studio/alergias";
import { urlPublica } from "@/lib/site-url";
import { bloqueiosEntre, BloqueiosIndisponiveis, comoOcupados } from "@/lib/agenda/bloqueios";
import { comHorariosPorDia } from "@/lib/agenda/horarios-dia";
import { enviarAvisoNovoAgendamento, registrarEnvioDoAviso, type ResultadoAviso } from "@/lib/data/public/aviso-estudio";
import { mesmoTelefone, normalizarWhatsApp } from "@/lib/studio/whatsapp";
import { avisarNovoAgendamentoPorPush } from "@/lib/push/servidor";

// Agendamento pela vitrine PÚBLICA. Sem login, então:
//  - horários livres: lê só início/duração dos atendimentos (nada de nomes ou telefones);
//  - reserva: tudo validado (zod) e gravado pela função atômica agendar_pela_vitrine()
//    (trava por estúdio, sem overbooking, cliente reaproveitada pelo WhatsApp);
//  - aviso para a dona do estúdio pelo WhatsApp com o resultado registrado no agendamento.

export class AgendamentoErro extends Error {}

const MENSAGENS: Record<string, string> = {
  SERVICO_INDISPONIVEL: "Este procedimento não está disponível para agendamento online.",
  DADOS_INVALIDOS: "Confira seu nome e a data de nascimento.",
  TELEFONE_INVALIDO: "Informe seu WhatsApp com DDD (ex.: 73 99999-0000).",
  DIA_FECHADO: "O estúdio não atende neste dia. Escolha outra data.",
  FORA_DO_EXPEDIENTE: "Este horário está fora do expediente. Escolha outro.",
  HORARIO_ALMOCO: "Este horário cai no intervalo de almoço. Escolha outro.",
  ANTECEDENCIA: "Este horário está muito próximo. Escolha um horário mais à frente.",
  FORA_DA_JANELA: "Ainda não abrimos a agenda para esta data.",
  HORARIO_BLOQUEADO: "Este horário não está disponível. Escolha outro, por favor.",
  HORARIO_OCUPADO: "Poxa, alguém acabou de reservar este horário. Escolha outro, por favor.",
  LIMITE_AGENDAMENTOS: "Você já tem horários reservados. Para marcar mais, fale com o estúdio pelo WhatsApp.",
  CONFIG_AUSENTE: "A agenda online ainda não está disponível.",
  AGENDA_INDISPONIVEL: "Não conseguimos conferir a agenda do estúdio agora, por isso nada foi reservado. Tente de novo em instantes ou fale com o estúdio pelo WhatsApp.",
};

/** Folgas e bloqueios do período. Sem conseguir ler, recusa: nunca oferece nem reserva um dia de folga. */
async function folgasEntre(brandId: string, de: string, ate: string) {
  try {
    return await bloqueiosEntre(brandId, de, ate);
  } catch (e) {
    if (e instanceof BloqueiosIndisponiveis) throw new AgendamentoErro(MENSAGENS.AGENDA_INDISPONIVEL);
    throw e;
  }
}

async function contexto() {
  const marca = await getBrandProfile();
  if (!marca?.id) throw new AgendamentoErro(MENSAGENS.CONFIG_AUSENTE);
  const { data: cfgRow } = await studioDb().from("studio_config").select("*").eq("brand_id", marca.id).maybeSingle();
  if (!cfgRow) throw new AgendamentoErro(MENSAGENS.CONFIG_AUSENTE);
  const cfg = normalizarConfig(cfgRow);
  return { marca, brandId: marca.id, cfg: { ...cfg, horarios: await comHorariosPorDia(marca.id, cfg.horarios) } };
}

async function servicoAgendavel(brandId: string, servicoId: string) {
  const { data } = await studioDb()
    .from("servicos")
    .select("id, nome, preco, duracao_min, tipo")
    .eq("brand_id", brandId)
    .eq("id", servicoId)
    .eq("ativo", true)
    .in("tipo", ["servico", "campanha"])
    .maybeSingle();
  if (!data) throw new AgendamentoErro(MENSAGENS.SERVICO_INDISPONIVEL);
  return { ...data, duracao: Number(data.duracao_min) || 60, preco: Number(data.preco) || 0 };
}

/** Horários livres de um procedimento num dia (lista "HH:MM"). */
export async function horariosDoDia(servicoId: string, dia: string): Promise<string[]> {
  if (!isDataISO(dia) || dia < hojeISO()) return [];
  const { brandId, cfg } = await contexto();
  const servico = await servicoAgendavel(brandId, servicoId);
  // Atendimentos que podem sobrepor o dia (inclusive os que começam na véspera).
  const { de } = intervaloDoDia(somarDias(dia, -1));
  const { ate } = intervaloDoDia(dia);
  const { data, error } = await studioDb()
    .from("agendamentos")
    .select("inicio, duracao_min")
    .eq("brand_id", brandId)
    .not("status", "in", "(cancelado,faltou)")
    .gte("inicio", de)
    .lt("inicio", ate);
  if (error) throw new AgendamentoErro("Não foi possível carregar os horários agora.");
  // Bloqueios do estúdio ("bloqueia sexta de tarde", pelo WhatsApp) também ocupam o horário.
  const bloqueios = comoOcupados(await folgasEntre(brandId, de, ate));
  return horariosLivres({ dia, duracaoMin: servico.duracao, cfg: cfg.horarios, ocupados: [...(data ?? []), ...bloqueios] });
}

export interface Comprovante {
  codigo: string;
  nome: string;
  servico: string;
  valor: number;
  dia: string;
  hora: string;
  horaFim: string;
  alergias: string;
  /** O aviso para o estúdio saiu pelo WhatsApp? */
  estudioAvisado: boolean;
  /** Link para a cliente falar com o estúdio. */
  whatsappEstudio: string | null;
}

/** Reserva o horário (atômico no banco) e avisa o estúdio pelo WhatsApp. */
export async function agendarPelaVitrine(input: AgendamentoVitrineInput, opts: { painelUrl?: string } = {}): Promise<Comprovante> {
  const v = agendamentoVitrineSchema.parse(input);
  const { marca, brandId, cfg } = await contexto();
  const servico = await servicoAgendavel(brandId, v.servico_id);
  const inicio = paraTimestamp(v.dia, v.hora);
  const fim = new Date(Date.parse(inicio) + servico.duracao * 60_000).toISOString();
  if ((await folgasEntre(brandId, inicio, fim)).length) throw new AgendamentoErro(MENSAGENS.HORARIO_BLOQUEADO);
  // Horário próprio do dia (ex.: sábado até 14:00): o banco só revalida o expediente geral.
  const exp = expedienteDo(cfg.horarios, v.dia);
  if (v.hora < exp.inicio || partesLocais(fim).hora > exp.fim || partesLocais(fim).dia !== v.dia) throw new AgendamentoErro(MENSAGENS.FORA_DO_EXPEDIENTE);

  const reservar = (extra: { p_chave?: string }) =>
    studioDb().rpc("agendar_pela_vitrine", {
      p_brand: brandId,
      p_servico: servico.id,
      p_inicio: inicio,
      p_nome: nomeBonito(v.nome),
      p_telefone: v.telefone,
      p_nascimento: v.nascimento || null,
      p_alergias: v.alergias,
      p_observacoes: v.observacoes,
      ...extra,
    });
  let { data, error } = await reservar(v.chave ? { p_chave: v.chave } : {});
  // Antes da Parte A da migration da agenda, a função ainda não conhece p_chave: a API recusa sem
  // executar nada, então repetir sem a chave não duplica a reserva.
  if (error?.code === "PGRST202" && v.chave) ({ data, error } = await reservar({}));
  if (error) {
    const codigo = Object.keys(MENSAGENS).find((k) => error.message.includes(k));
    if (codigo) throw new AgendamentoErro(MENSAGENS[codigo]);
    console.error("[vitrine] falha ao agendar:", error);
    throw new AgendamentoErro("Não foi possível concluir o agendamento. Tente novamente.");
  }
  const r = data as { agendamento_id: string; cliente_nome: string; whatsapp: string; inicio: string; fim: string; alergias: string; repetida?: boolean; ja_avisado?: boolean };
  const { dia, hora } = partesLocais(r.inicio);
  const horaFim = partesLocais(r.fim).hora;
  const alergiasAgora = alergiasParaAviso(v.alergias, r.alergias); // só para o aviso do estúdio

  // Rota sem login: saber o WhatsApp de alguém não pode revelar a ficha dela. O comprovante só
  // repete o que veio NESTA requisição; nome e alergias do cadastro vão apenas para o estúdio.
  const contato = normalizarWhatsApp(marca.telefone);
  const comprovante = (estudioAvisado: boolean): Comprovante => ({
    codigo: r.agendamento_id.slice(0, 8).toUpperCase(),
    nome: nomeBonito(v.nome),
    servico: servico.nome,
    valor: servico.preco,
    dia,
    hora,
    horaFim,
    alergias: v.alergias,
    estudioAvisado,
    whatsappEstudio: contato ? `https://wa.me/${contato}` : null,
  });

  // A reserva da vitrine já nasce CONFIRMADA (é o que o comprovante diz à cliente). A função atômica
  // do banco grava "agendado" (trava o horário); promove na sequência, só se ainda estiver assim.
  const { error: erroConfirmar } = await studioDb().from("agendamentos").update({ status: "confirmado" }).eq("id", r.agendamento_id).eq("status", "agendado");
  if (erroConfirmar) console.error("[vitrine] reserva gravada, mas não consegui marcar como confirmada:", erroConfirmar.message);

  // Reenvio de uma reserva que o estúdio já recebeu: só devolve o comprovante.
  if (r.repetida && r.ja_avisado) return comprovante(true);

  // Push nativo nos aparelhos do painel, EM PARALELO e isolado do WhatsApp: nunca lança, e uma falha
  // de um canal não segura o outro nem o agendamento. Aguardado antes de responder (serverless).
  const push = avisarNovoAgendamentoPorPush(brandId, { cliente: r.cliente_nome, servico: servico.nome, dia, hora }).catch((e) => {
    console.error("[vitrine] push do novo agendamento falhou:", e instanceof Error ? e.message : e);
  });

  // Aviso para a dona do estúdio (WhatsApp de aviso do painel ou telefone do Kit — nunca o próprio número do bot).
  const destino = cfg.whatsapp_notificacao ?? normalizarWhatsApp(marca.telefone);
  const bot = (process.env.WHATSAPP_DISPLAY_PHONE_NUMBER ?? "").replace(/\D/g, "");
  let avisado = false;
  let erroAviso: string | null = null;
  let envio: ResultadoAviso | null = null;
  if (!destino) erroAviso = "Sem WhatsApp de aviso configurado (Kit da marca ou Vitrine e horários).";
  else if (bot && mesmoTelefone(bot, destino)) erroAviso = "O WhatsApp de aviso é o próprio número do bot.";
  else {
    // Aviso do agendamento já confirmado + link wa.me pronto para a cliente (modelo de Clientes → Ajustes)
    // + 3 botões de 1 toque tratados pelo bot: 📅 Agenda do dia, 🔄 Remarcar, ❌ Cancelar.
    const linkCliente = linkParaCliente(r.whatsapp, mensagemParaCliente(cfg.msg_confirmacao, { nome: r.cliente_nome, servico: servico.nome, dia, hora, preco: servico.preco }, hojeISO()));
    const resumo = resumoNovoAgendamento({
      cliente: r.cliente_nome, telefone: v.telefone, whatsapp: r.whatsapp, servico: servico.nome, valor: servico.preco,
      dia, hora, horaFim, alergias: alergiasAgora, observacoes: v.observacoes, painelUrl: urlPublica(opts.painelUrl), linkCliente,
    });
    // Aguardado aqui (nada de fire-and-forget: a função serverless não corta o envio). "Aceito"
    // pela Meta ainda não é "entregue": o webhook (statuses) grava entregue/lido/falhou depois.
    try {
      envio = await enviarAvisoNovoAgendamento(destino, resumo, botoesDoAviso(r.agendamento_id, dia), {
        cliente: r.cliente_nome, telefone: v.telefone, servico: servico.nome, valor: servico.preco,
        dia, hora, horaFim, alergias: alergiasAgora, observacoes: v.observacoes,
      });
      avisado = true;
      console.log(`[vitrine] aviso ao estúdio aceito pela Meta (via ${envio.via}) — agendamento ${r.agendamento_id}, wamid ${envio.wamid}`);
    } catch (e) {
      erroAviso = e instanceof Error ? e.message.slice(0, 300) : "Falha ao enviar pelo WhatsApp";
      console.error(`[vitrine] aviso ao estúdio NÃO enviado — agendamento ${r.agendamento_id}:`, erroAviso);
    }
  }
  await registrarEnvioDoAviso(r.agendamento_id, envio ? { ok: true, envio } : { ok: false, erro: erroAviso ?? "Falha ao enviar pelo WhatsApp" });
  await push;
  return comprovante(avisado);
}

/** Botões do aviso de nova reserva (≤ 20 caracteres): 📅 Agenda do dia · 🔄 Remarcar · ❌ Cancelar. */
export function botoesDoAviso(agendamentoId: string, dia: string) {
  return [BOTOES_AGENDA.dia(dia), BOTOES_AGENDA.remarcar(agendamentoId), BOTOES_AGENDA.cancelar(agendamentoId)];
}
