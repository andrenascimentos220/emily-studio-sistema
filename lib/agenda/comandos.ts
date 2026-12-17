import "server-only";
import { conteudo } from "@/lib/whatsapp/registro";
import { classificarAgendaGPT } from "@/lib/ai/agenda";
import { bloqueiosEntre, BloqueiosIndisponiveis, comoOcupados, criarBloqueio, listarBloqueios, removerBloqueios, type Bloqueio } from "@/lib/agenda/bloqueios";
import { cancelarPeloBot, contexto, itensDoDia, mesmoNumero, type Contexto } from "@/lib/agenda/bot";
import {
  classificarAgenda,
  encontrarClientes,
  escolhaNumerada,
  encontrarServico,
  faixaDoPeriodo,
  lerComandoAgenda,
  lerHora,
  maisProximos,
  mesclarResposta,
  nomeBonito,
  nomeComoFalado,
  nomeNoPedido,
  normAgenda,
  pistasDeAgenda,
  respostaSimNao,
  sinalDePost,
  semPalavras,
  sobrepoe,
  type ComandoAgenda,
} from "@/lib/agenda/intencao";
import {
  BOTOES_AGENDA,
  BOTOES_PENDENTE,
  dataCurta,
  linkParaCliente,
  listaDoDia,
  mensagemParaCliente,
  PENDENTE_TTL_MS,
  STATUS_ROTULO,
  type AgendaPendente,
  type BotaoAgenda,
} from "@/lib/agenda/texto";
import { finalizarDaMarca } from "@/lib/data/studio/agenda";
import { comEncaixe, HORARIO_OCUPADO_SQL, studioDb } from "@/lib/data/studio/db";
import { formatBRL, formatData, hojeISO, intervaloDoDia, paraTimestamp, partesLocais, primeiroNome, somarDias } from "@/lib/studio/format";
import { diaDaSemana, expedienteDo, horariosLivres, resumoHorarios } from "@/lib/studio/horarios";
import type { AgendamentoStatus } from "@/lib/studio/types";
import { recentTurns, type Conversation } from "@/lib/storage/conversation";
import { normalizarWhatsApp } from "@/lib/studio/whatsapp";

// Agenda conversando com o bot (texto ou áudio já transcrito): consulta, horários livres, marcar,
// concluir, cancelar e bloquear. Regras:
//  - só o WhatsApp do estúdio opera (mesma regra dos botões do aviso da vitrine);
//  - nada é gravado sem confirmação em 1 toque (exceto concluir, que é idempotente no banco);
//  - nunca toca no post em andamento: a resposta é só da agenda (o rascunho fica como estava);
//  - horários livres = mesma regra da vitrine (horariosLivres + bloqueios).

export interface RespostaBot {
  texto: string;
  botoes?: { id: string; title: string }[];
}

export interface EntradaAgenda {
  /** Texto (ou transcrição do áudio) da mensagem; ausente quando é um botão. */
  texto?: string;
  botao?: BotaoAgenda;
  /** wa_id de quem mandou. */
  de: string;
  conv: Conversation;
  /** Há arte/legenda aguardando aprovação ou briefing aberto? (a resposta lembra que ele segue salvo) */
  postEmAndamento: boolean;
  /** Pode usar o classificador GPT nos casos de dúvida (desligado com post em andamento). */
  permitirGPT?: boolean;
  hoje?: string;
  agora?: Date;
}

const AVISO_POST = "\n\n📝 Seu post em andamento continua salvo — é só seguir de onde parou.";
const NAO_AUTORIZADO = "A agenda do estúdio só pode ser consultada ou alterada pelo WhatsApp do estúdio. 🙂";
const ATIVOS: AgendamentoStatus[] = ["agendado", "confirmado"];
const SELECT = "id, inicio, duracao_min, valor, status, cliente:clientes(id, nome, telefone, whatsapp), servico:servicos(id, nome)";

interface Linha {
  id: string;
  inicio: string;
  duracao_min: number;
  valor: number;
  status: AgendamentoStatus;
  cliente: { id: string; nome: string; telefone: string | null; whatsapp: string | null } | null;
  servico: { id: string; nome: string } | null;
}

interface Servico {
  id: string;
  nome: string;
  preco: number;
  duracao: number;
}

const fimDe = (l: Pick<Linha, "inicio" | "duracao_min">) => Date.parse(l.inicio) + (Number(l.duracao_min) || 60) * 60_000;
const hora = (ts: string | number) => partesLocais(new Date(ts).toISOString()).hora;
const quando = (dia: string, hoje: string) => (dia === hoje ? "hoje" : dia === somarDias(hoje, 1) ? "amanhã" : dataCurta(dia));
const nomeCurto = (l: Linha) => primeiroNome(nomeBonito(l.cliente?.nome ?? "")) || "Cliente";
const nomeDe = (l: Linha) => nomeBonito(l.cliente?.nome ?? "") || "Cliente";
const rotuloLinha = (l: Linha) => `${hora(l.inicio)} ${nomeCurto(l)}`;

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------

async function servicosAgendaveis(brandId: string): Promise<Servico[]> {
  const { data, error } = await studioDb()
    .from("servicos")
    .select("id, nome, preco, duracao_min")
    .eq("brand_id", brandId)
    .eq("ativo", true)
    .in("tipo", ["servico", "campanha"])
    .order("nome");
  if (error) throw new Error(`agenda: ${error.message}`);
  return (data ?? []).map((s) => ({ id: s.id, nome: s.nome, preco: Number(s.preco) || 0, duracao: Number(s.duracao_min) || 60 }));
}

async function clientesAtivas(brandId: string) {
  const { data, error } = await studioDb().from("clientes").select("id, nome, telefone, whatsapp").eq("brand_id", brandId).is("arquivado_em", null);
  if (error) throw new Error(`agenda: ${error.message}`);
  return (data ?? []) as { id: string; nome: string; telefone: string | null; whatsapp: string | null }[];
}

/** Atendimentos entre dois instantes (opcionalmente só alguns status). */
async function atendimentosEntre(brandId: string, de: string, ate: string, status?: AgendamentoStatus[]): Promise<Linha[]> {
  let q = studioDb().from("agendamentos").select(SELECT).eq("brand_id", brandId).gte("inicio", de).lt("inicio", ate).order("inicio");
  if (status) q = q.in("status", status);
  const { data, error } = await q;
  if (error) throw new Error(`agenda: ${error.message}`);
  return (data ?? []) as unknown as Linha[];
}

/** Horários livres de um dia para uma duração — a MESMA regra da vitrine (expediente, almoço, antecedência, janela, ocupados e bloqueios). */
async function livresDoDia(c: Contexto, dia: string, duracao: number, agora?: Date): Promise<string[]> {
  const de = intervaloDoDia(somarDias(dia, -1)).de;
  const ate = intervaloDoDia(dia).ate;
  const ocupados = (await atendimentosEntre(c.brandId, de, ate, ATIVOS)).map((l) => ({ inicio: l.inicio, duracao_min: Number(l.duracao_min) || 60 }));
  const bloqueios = comoOcupados(await bloqueiosEntre(c.brandId, de, ate));
  return horariosLivres({ dia, duracaoMin: duracao, cfg: c.cfg.horarios, ocupados: [...ocupados, ...bloqueios], agora });
}

/** O que ocupa [inicio, fim): atendimento ativo (menos `ignorarId`, o que está sendo remarcado) ou bloqueio. */
async function conflitoEm(c: Contexto, inicio: number, fim: number, ignorarId?: string): Promise<{ atendimento?: Linha; bloqueio?: Bloqueio } | null> {
  const de = new Date(inicio - 24 * 3_600_000).toISOString();
  const ate = new Date(fim).toISOString();
  const alvo = { inicio, fim };
  const atendimento = (await atendimentosEntre(c.brandId, de, ate, ATIVOS)).find((l) => l.id !== ignorarId && sobrepoe({ inicio: Date.parse(l.inicio), fim: fimDe(l) }, alvo));
  if (atendimento) return { atendimento };
  const bloqueio = (await bloqueiosEntre(c.brandId, new Date(inicio).toISOString(), ate))[0];
  return bloqueio ? { bloqueio } : null;
}

const faixaDoBloqueio = (b: Bloqueio) => {
  const ini = partesLocais(b.inicio);
  const fim = partesLocais(b.fim);
  return ini.hora === "00:00" && (fim.hora === "00:00" || fim.hora === "23:59") ? "dia inteiro" : `${ini.hora}–${fim.hora === "23:59" ? "fim do dia" : fim.hora}`;
};

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

const fresco = (p: AgendaPendente | undefined, agora: number) => (p && agora - Date.parse(p.em) < PENDENTE_TTL_MS ? p : undefined);

/**
 * Atende a mensagem se ela for da agenda. null = não é agenda (o pipeline segue para posts).
 * Nunca lê nem grava o estado do post; só ctx.conv.agendaPendente.
 */
export async function responderAgenda(e: EntradaAgenda): Promise<RespostaBot[] | null> {
  const antes = e.conv.agendaPendente;
  const r = await responder(e).catch((err: unknown): RespostaBot[] => {
    // Sem saber das folgas, nada é marcado; a confirmação pendente continua valendo para tentar de novo.
    if (!(err instanceof BloqueiosIndisponiveis)) throw err;
    e.conv.agendaPendente = antes;
    return [{ texto: "Não consegui conferir as folgas e os bloqueios da agenda agora 😕 Por segurança, não alterei nada. Tente de novo em instantes." }];
  });
  // Marca o turno de agenda: a mensagem seguinte ganha esse contexto no classificador.
  if (r) e.conv.agendaEm = new Date().toISOString();
  // "Seu post continua salvo" só quando a ação termina (nada pendente): nas etapas intermediárias
  // (pergunta, confirmação, desempate) o lembrete repetido só poluía a conversa.
  return r && e.postEmAndamento && !e.conv.agendaPendente ? comAviso(r) : r;
}

/** Turno de agenda há menos de 10 min (ex.: "📅 Agenda do dia" ou uma confirmação)? */
const agendaRecente = (conv: Conversation, agora: Date) => Boolean(conv.agendaEm && agora.getTime() - Date.parse(conv.agendaEm) < 10 * 60_000);

async function responder(e: EntradaAgenda): Promise<RespostaBot[] | null> {
  const agora = e.agora ?? new Date();
  const hoje = e.hoje ?? hojeISO(agora);
  const pend = fresco(e.conv.agendaPendente, agora.getTime());
  if (!pend) e.conv.agendaPendente = undefined;

  if (e.botao) return responderBotao(e, e.botao, pend, hoje, agora);
  const texto = (e.texto ?? "").trim();
  if (!texto) return null;

  // Pergunta "agendamento ou post?" em aberto e chegou outra mensagem: ela vale por si.
  if (pend?.tipo === "desempate") e.conv.agendaPendente = undefined;

  // 1) Confirmação pendente: "sim"/"não", ou o WhatsApp da cliente nova antes de confirmar.
  if (pend && pend.tipo !== "pergunta" && pend.tipo !== "desempate") {
    const sn = respostaSimNao(texto, pend.tipo);
    const fone = pend.tipo === "agendar" && !sn ? telefoneNaMensagem(texto) : null;
    if (sn || fone) {
      const c = await autorizado(e.de);
      if (!c) return [{ texto: NAO_AUTORIZADO }];
      if (fone && pend.tipo === "agendar") return anotarTelefone(c, pend, fone, e, hoje);
      return sn === "sim" ? executarPendente(c, pend, e, hoje) : desistir(e, pend);
    }
  }

  // 2) Comando determinístico; 3) resposta à pergunta do bot (número, nome ou áudio); 4) classificador.
  let cmd = lerComandoAgenda(texto, hoje);
  let servicos: Servico[] | null = null;
  // "remarca para amanhã às 15h" respondendo ao 🔄 Remarcar: continua sendo AQUELE agendamento.
  if (cmd?.tipo === "remarcar" && !cmd.id && pend?.tipo === "pergunta" && pend.comando.tipo === "remarcar" && pend.comando.id && !nomeNoPedido(cmd.resto)) {
    cmd = { ...cmd, id: pend.comando.id };
  }
  if (!cmd && pend?.tipo === "pergunta") {
    // Desistir da etapa ("deixa", "esquece", "não") vem antes: nunca vira nome de cliente.
    if (/^(cancela|cancelar|deixa|deixa pra la|deixa quieto|esquece|nao|nao precisa|para|desiste|deixa pra depois)$/.test(normAgenda(texto))) {
      e.conv.agendaPendente = undefined;
      return [{ texto: "Tudo bem, deixei esse agendamento pra lá. 🙂" }];
    }
    if (pend.opcoes) {
      // Pergunta do catálogo: vale o número ("1", "o segundo") ou o nome de um procedimento listado.
      const c = await contexto();
      const lista = c ? (await servicosAgendaveis(c.brandId)).filter((x) => pend.opcoes!.includes(x.id)).sort((a, b) => pend.opcoes!.indexOf(a.id) - pend.opcoes!.indexOf(b.id)) : [];
      const i = escolhaNumerada(texto, lista.length);
      const achado = i === null ? encontrarServico(texto, lista) : null;
      const s = i !== null ? lista[i] : achado?.tipo === "um" ? achado.item : null;
      if (s) cmd = { ...pend.comando, resto: `${s.nome} ${"resto" in pend.comando ? pend.comando.resto : ""}`.trim() } as ComandoAgenda;
      else if (/\d{1,2}:\d{2}|\b(hoje|amanha)\b/.test(normAgenda(texto)) || lerHora(normAgenda(texto))) cmd = mesclarResposta(pend.comando, texto, hoje);
    } else cmd = mesclarResposta(pend.comando, texto, hoje);
    // Resposta da etapa que não deu para ler: repete a pergunta — nunca cai em criação de post.
    if (!cmd && !sinalDePost(texto) && texto.split(/\s+/).length <= 8) {
      return [{ texto: `Não entendi 🙈 ${pend.pergunta ?? "Pode repetir?"}`.trim() }];
    }
  }
  if (!cmd) {
    const cls = classificarAgenda(texto, hoje);
    const recente = agendaRecente(e.conv, agora);
    if (cls === "post" || (cls === "nenhum" && !recente)) return null;
    const pistas = pistasDeAgenda(texto, hoje);
    const c = await contexto();
    if (!c) return null;
    servicos = await servicosAgendaveis(c.brandId);
    cmd = lerComandoAgenda(texto, hoje, { servicos: servicos.map((s) => s.nome) });
    if (!cmd) {
      // Classificador semântico só com pistas (pessoa/data/hora/verbo de agenda) ou logo depois de
      // um turno de agenda; palavra solta de agenda com post em andamento segue para o post.
      if (!pistas && !recente && e.postEmAndamento) return null;
      const gpt = e.permitirGPT ? await classificarAgendaGPT(texto, hoje, { historico: recentTurns(e.conv, 6), postEmAndamento: e.postEmAndamento }) : null;
      if (gpt?.comando && gpt.confianca === "alta") cmd = gpt.comando;
      else if (gpt?.comando || (pistas && (!gpt || gpt.confianca !== "alta"))) {
        // Ambíguo e sem sinal de post: pergunta em 1 linha em vez de gerar arte no escuro.
        if (!(await autorizado(e.de))) return null;
        e.conv.agendaPendente = { tipo: "desempate", texto, comando: gpt?.comando ?? null, em: new Date().toISOString() };
        return [{ texto: "Isso é um agendamento na agenda ou um post para o Instagram? 🤔", botoes: [BOTOES_PENDENTE.ehAgenda, BOTOES_PENDENTE.ehPost] }];
      }
    }
    if (!cmd) return null;
  }

  const c = await autorizado(e.de);
  if (!c) return [{ texto: NAO_AUTORIZADO }];
  return executar(c, cmd, e, hoje, agora, servicos);
}

/** WhatsApp na mensagem ("73 99999-0000", "(73) 9 9999-0000", "5573999990000") → só dígitos com 55. */
function telefoneNaMensagem(texto: string): string | null {
  if (/[a-z]{4,}/i.test(texto.replace(/\b(whats|whatsapp|zap|numero|telefone|fone|dela|dele|e|o|é)\b/gi, ""))) return null;
  return normalizarWhatsApp(texto);
}

function comAviso(r: RespostaBot[]): RespostaBot[] {
  if (!r.length) return r;
  const ultimo = r[r.length - 1];
  return [...r.slice(0, -1), { ...ultimo, texto: ultimo.texto + AVISO_POST }];
}

async function autorizado(de: string): Promise<Contexto | null> {
  const c = await contexto();
  return c && c.autorizados.some((n) => mesmoNumero(n, de)) ? c : null;
}

function perguntar(e: EntradaAgenda, comando: ComandoAgenda, texto: string, botoes?: RespostaBot["botoes"], extra: { pergunta?: string; opcoes?: string[] } = {}): RespostaBot[] {
  e.conv.agendaPendente = { tipo: "pergunta", comando, pergunta: extra.pergunta ?? texto.split("\n")[0], opcoes: extra.opcoes, em: new Date().toISOString() };
  return [{ texto, botoes }];
}

async function executar(c: Contexto, cmd: ComandoAgenda, e: EntradaAgenda, hoje: string, agora: Date, servicosJa: Servico[] | null): Promise<RespostaBot[]> {
  console.log(`[agenda] comando ${cmd.tipo} ${conteudo(cmd)}`);
  const servicos = async () => servicosJa ?? (servicosJa = await servicosAgendaveis(c.brandId));
  // Comando novo de ação substitui a pergunta/confirmação anterior; consultas não.
  if (["agendar", "remarcar", "concluir", "cancelar", "bloquear", "desbloquear"].includes(cmd.tipo)) e.conv.agendaPendente = undefined;
  switch (cmd.tipo) {
    case "consultar":
      return [{ texto: await textoDoDia(c, cmd.dia, hoje, agora, await servicos()) }];
    case "semana":
      return [{ texto: await textoDaSemana(c, cmd.dia, hoje) }];
    case "livres":
      return [{ texto: await textoLivres(c, cmd.dia, cmd.resto, hoje, agora, await servicos()) }];
    case "agendar":
      return prepararAgendamento(c, cmd, e, hoje, agora, await servicos());
    case "remarcar":
      return prepararRemarcacao(c, cmd, e, hoje, agora);
    case "concluir":
      return prepararConclusao(c, cmd, e, hoje);
    case "cancelar":
      return prepararCancelamento(c, cmd, e, hoje, agora);
    case "bloquear":
      return prepararBloqueio(c, cmd, e, hoje);
    case "desbloquear":
      return [{ texto: await desbloquear(c, cmd.dia, hoje) }];
  }
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

async function textoDoDia(c: Contexto, dia: string, hoje: string, agora: Date, servicos: Servico[]): Promise<string> {
  const { de, ate } = intervaloDoDia(dia);
  const [itens, bloqueios] = await Promise.all([itensDoDia(dia, c.brandId), bloqueiosEntre(c.brandId, de, ate)]);
  const partes = [listaDoDia(dia, itens, hoje)];
  if (bloqueios.length) partes.push(`🔒 Bloqueado: ${bloqueios.map(faixaDoBloqueio).join(" · ")}`);
  if (dia >= hoje) {
    if (!c.cfg.horarios.dias.includes(diaDaSemana(dia))) partes.push("🚪 O estúdio não atende neste dia.");
    else {
      const menor = Math.min(...servicos.map((s) => s.duracao), 60);
      const livres = await livresDoDia(c, dia, menor, agora);
      partes.push(livres.length ? `🕐 Livres (${menor} min): ${compactar(livres)}` : "🕐 Sem horários livres neste dia.");
    }
  }
  return partes.join("\n\n");
}

/** "09:00 · 09:30 · 10:00 · 14:00" → "09:00–10:00 · 14:00" (início dos horários livres, em blocos). */
function compactar(livres: string[]): string {
  if (livres.length <= 6) return livres.join(" · ");
  const min = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  const passo = livres.length > 1 ? Math.min(...livres.slice(1).map((x, i) => min(x) - min(livres[i]))) : 30;
  const blocos: string[][] = [];
  for (const h of livres) {
    const b = blocos[blocos.length - 1];
    if (b && min(h) - min(b[b.length - 1]) === passo) b.push(h);
    else blocos.push([h]);
  }
  return blocos.map((b) => (b.length > 2 ? `${b[0]} até ${b[b.length - 1]}` : b.join(" · "))).join(" · ");
}

async function textoDaSemana(c: Contexto, inicio: string, hoje: string): Promise<string> {
  const fim = somarDias(inicio, 7);
  const [linhas, bloqueios] = await Promise.all([
    atendimentosEntre(c.brandId, intervaloDoDia(inicio).de, intervaloDoDia(fim).de),
    bloqueiosEntre(c.brandId, intervaloDoDia(inicio).de, intervaloDoDia(fim).de),
  ]);
  let total = 0;
  let qtd = 0;
  const dias: string[] = [];
  for (let i = 0; i < 7; i++) {
    const dia = somarDias(inicio, i);
    const doDia = linhas.filter((l) => partesLocais(l.inicio).dia === dia && l.status !== "cancelado" && l.status !== "faltou");
    const bl = bloqueios.filter((b) => partesLocais(b.inicio).dia === dia || (Date.parse(b.inicio) < Date.parse(intervaloDoDia(dia).ate) && Date.parse(b.fim) > Date.parse(intervaloDoDia(dia).de)));
    const rotulo = `*${formatData(dia, { weekday: "short" }).replace(".", "")} ${formatData(dia, { day: "2-digit", month: "2-digit" })}*${dia === hoje ? " (hoje)" : ""}`;
    const aberto = c.cfg.horarios.dias.includes(diaDaSemana(dia));
    const soma = doDia.reduce((s, l) => s + (Number(l.valor) || 0), 0);
    total += soma;
    qtd += doDia.length;
    const cab = doDia.length ? `${rotulo} — ${doDia.length} atendimento${doDia.length === 1 ? "" : "s"} · ${formatBRL(soma)}` : `${rotulo} — ${aberto ? "livre ✨" : "fechado"}`;
    const det = doDia.map((l) => `${hora(l.inicio)} ${nomeCurto(l)}${l.servico?.nome ? ` (${l.servico.nome})` : ""}`).join(" · ");
    dias.push([cab, det ? `   ${det}` : null, bl.length ? `   🔒 ${bl.map(faixaDoBloqueio).join(" · ")}` : null].filter(Boolean).join("\n"));
  }
  return [`🗓️ *Agenda da semana* (${formatData(inicio, { day: "2-digit", month: "2-digit" })} a ${formatData(somarDias(inicio, 6), { day: "2-digit", month: "2-digit" })})`, "", ...dias, "", `${qtd} atendimento${qtd === 1 ? "" : "s"} · total previsto ${formatBRL(total)}`].join("\n");
}

async function textoLivres(c: Contexto, dia: string, resto: string, hoje: string, agora: Date, servicos: Servico[]): Promise<string> {
  const achado = encontrarServico(resto, servicos);
  const servico = achado?.tipo === "um" ? achado.item : null;
  const duracao = servico?.duracao ?? Math.min(...servicos.map((s) => s.duracao), 60);
  const para = servico ? `para ${servico.nome} (${servico.duracao} min)` : `para atendimentos de ${duracao} min`;
  if (dia < hoje) return "Essa data já passou 🙂 Me diga um dia a partir de hoje.";
  if (!c.cfg.horarios.dias.includes(diaDaSemana(dia))) {
    return `O estúdio não atende ${quando(dia, hoje)} (${resumoHorarios(c.cfg.horarios)}).`;
  }
  const livres = await livresDoDia(c, dia, duracao, agora);
  if (livres.length) return `🕐 *Horários livres ${quando(dia, hoje)}*${dia === hoje || dia === somarDias(hoje, 1) ? ` (${dataCurta(dia)})` : ""} — ${para}:\n\n${compactar(livres)}`;
  // Sem horário no dia: o próximo dia com vaga.
  for (let i = 1; i <= 14; i++) {
    const d = somarDias(dia, i);
    const l = await livresDoDia(c, d, duracao, agora);
    if (l.length) return `Não há horários livres ${quando(dia, hoje)} ${para}. 😕\nO próximo dia com vaga é *${dataCurta(d)}*: ${compactar(l)}`;
  }
  return `Não há horários livres ${quando(dia, hoje)} nem nos próximos dias ${para}.`;
}

// ---------------------------------------------------------------------------
// Agendar
// ---------------------------------------------------------------------------

async function prepararAgendamento(c: Contexto, cmd: Extract<ComandoAgenda, { tipo: "agendar" }>, e: EntradaAgenda, hoje: string, agora: Date, servicos: Servico[]): Promise<RespostaBot[]> {
  const achado = encontrarServico(cmd.resto, servicos);
  if (!achado || achado.tipo === "varios") {
    // Falta o procedimento: pergunta SÓ isso, com o que já foi dito e o catálogo numerado
    // ("1", o nome ou um áudio respondem). Cliente, dia e hora ficam guardados no rascunho.
    const lista = achado?.tipo === "varios" ? achado.lista : servicos;
    const nomeJa = nomeComoFalado(nomeNoPedido(cmd.resto), cmd.texto);
    const quandoJa = [cmd.dia ? quando(cmd.dia, hoje) : null, cmd.hora ? `às ${cmd.hora}` : null].filter(Boolean).join(" ");
    const pergunta = `Qual procedimento${nomeJa ? ` para ${nomeJa}` : ""}${quandoJa ? ` ${quandoJa}` : ""}? 💆`;
    const numerada = lista.map((s, i) => `${i + 1}. ${s.nome} — ${formatBRL(s.preco)} (${s.duracao} min)`).join("\n");
    return perguntar(e, cmd, `${pergunta}\n\n${numerada}\n\nResponda com o número ou o nome.`, undefined, { pergunta: "Responda com o número ou o nome do procedimento.", opcoes: lista.map((s) => s.id) });
  }
  const servico = achado.item;
  const nome = nomeComoFalado(nomeNoPedido(semPalavras(cmd.resto, achado.tokens)), cmd.texto);
  if (!nome) return perguntar(e, cmd, `Para qual cliente é o ${servico.nome}? 👤`, undefined, { pergunta: "Qual o nome da cliente?" });
  const clientes = encontrarClientes(nome, await clientesAtivas(c.brandId));
  if (clientes.length > 1) {
    return perguntar(e, { ...cmd, resto: semPalavras(cmd.resto, nome.toLowerCase().split(" ")) }, `Achei ${clientes.length} clientes com esse nome: ${clientes.slice(0, 4).map((x) => `*${x.nome}*`).join(", ")}. Qual delas? (manda o nome completo)`);
  }
  const cliente = clientes[0] ?? null;
  if (!cmd.dia) return perguntar(e, cmd, `Para qual dia? 📅 (ex.: amanhã, quinta, 27/11)`);
  if (cmd.dia < hoje) return perguntar(e, { ...cmd, dia: undefined }, "Essa data já passou 🙂 Para qual dia?");
  if (!cmd.hora) {
    const livres = await livresDoDia(c, cmd.dia, servico.duracao, agora);
    return perguntar(e, cmd, `Que horário ${quando(cmd.dia, hoje)}? 🕐${livres.length ? `\nLivres para ${servico.nome}: ${compactar(livres)}` : ""}`);
  }
  const inicio = paraTimestamp(cmd.dia, cmd.hora);
  const ini = Date.parse(inicio);
  const fim = ini + servico.duracao * 60_000;
  if (ini < agora.getTime()) return perguntar(e, { ...cmd, hora: undefined }, `${cmd.hora} ${quando(cmd.dia, hoje)} já passou 🙂 Qual horário?`);

  const conflito = await conflitoEm(c, ini, fim);
  if (conflito) {
    const ocupante = conflito.atendimento
      ? `já tem *${conflito.atendimento.cliente?.nome ?? "uma cliente"}* — ${conflito.atendimento.servico?.nome ?? "atendimento"} (${hora(conflito.atendimento.inicio)}–${hora(fimDe(conflito.atendimento))})`
      : `o horário está bloqueado (${faixaDoBloqueio(conflito.bloqueio!)})`;
    const livres = await livresDoDia(c, cmd.dia, servico.duracao, agora);
    let sugestao = livres.length ? `Horários livres mais próximos ${quando(cmd.dia, hoje)}: ${maisProximos(livres, cmd.hora).join(" · ")}` : "";
    if (!sugestao) {
      for (let i = 1; i <= 7 && !sugestao; i++) {
        const d = somarDias(cmd.dia, i);
        const l = await livresDoDia(c, d, servico.duracao, agora);
        if (l.length) sugestao = `${quando(cmd.dia, hoje)} não tem mais vaga para ${servico.nome}. Próximo dia livre: *${dataCurta(d)}* — ${maisProximos(l, cmd.hora).join(" · ")}`;
      }
    }
    return perguntar(e, { ...cmd, hora: undefined }, `⚠️ Às ${cmd.hora} ${quando(cmd.dia, hoje)} ${ocupante}.${sugestao ? `\n${sugestao}` : ""}\n\nQual horário prefere?`);
  }

  const h = c.cfg.horarios;
  const horaFim = hora(fim);
  const exp = expedienteDo(h, cmd.dia); // horário próprio do dia (ex.: sábado até 14:00)
  const foraDoExpediente =
    !h.dias.includes(diaDaSemana(cmd.dia)) || cmd.hora < exp.inicio || horaFim > exp.fim || partesLocais(new Date(fim).toISOString()).dia !== cmd.dia ||
    (h.almoco_inicio && h.almoco_fim && cmd.hora < h.almoco_fim && horaFim > h.almoco_inicio);
  const p: Extract<AgendaPendente, { tipo: "agendar" }> = {
    tipo: "agendar",
    em: new Date().toISOString(),
    clienteId: cliente?.id ?? null,
    clienteNome: cliente ? nomeBonito(cliente.nome) : nome,
    semTelefone: !cliente || !(cliente.whatsapp || cliente.telefone),
    servicoId: servico.id,
    servicoNome: servico.nome,
    inicio,
    duracao: servico.duracao,
    valor: servico.preco,
  };
  e.conv.agendaPendente = p;
  return [resumoParaConfirmar(c, p, Boolean(foraDoExpediente))];
}

/** Resumo do rascunho com ✅ Confirmar / ❌ Cancelar (cliente nova ou sem telefone: aceita o WhatsApp antes). */
function resumoParaConfirmar(c: Contexto, p: Extract<AgendaPendente, { tipo: "agendar" }>, foraDoExpediente = false): RespostaBot {
  const h = c.cfg.horarios;
  const { dia, hora: ini } = partesLocais(p.inicio);
  const fim = hora(Date.parse(p.inicio) + p.duracao * 60_000);
  const fone = p.telefone ? `📱 WhatsApp: +${p.telefone}` : null;
  const texto = [
    "📝 *Confirma o agendamento?*",
    "",
    `👤 ${p.clienteNome}`,
    `💆 ${p.servicoNome} — ${formatBRL(p.valor)} (${p.duracao} min)`,
    `📅 ${dataCurta(dia)}, das ${ini} às ${fim}`,
    fone,
    p.clienteId ? null : `\n🆕 Cliente nova: vou criar o cadastro *${p.clienteNome}* em Clientes.`,
    p.semTelefone && !p.telefone ? `${p.clienteId ? "\n📱 Ela está sem WhatsApp no cadastro." : "📱"} Se quiser, mande o número dela (ex.: 73 99999-0000) ou confirme direto.` : null,
    foraDoExpediente ? `\n⚠️ Fora do horário da vitrine (${resumoHorarios(h)}${h.almoco_inicio ? `, almoço ${h.almoco_inicio}–${h.almoco_fim}` : ""}) — marco mesmo assim se você confirmar.` : null,
  ].filter((l) => l !== null).join("\n");
  return { texto, botoes: [BOTOES_PENDENTE.confirmar, BOTOES_PENDENTE.cancelar] };
}

/** WhatsApp da cliente informado antes de confirmar: guarda no rascunho e reenvia o resumo. */
async function anotarTelefone(c: Contexto, p: Extract<AgendaPendente, { tipo: "agendar" }>, fone: string, e: EntradaAgenda, hoje: string): Promise<RespostaBot[]> {
  void hoje;
  const { data: dona } = await studioDb().from("clientes").select("id, nome").eq("brand_id", c.brandId).eq("whatsapp", fone).maybeSingle();
  if (dona && dona.id !== p.clienteId) {
    // O número já é de outra cliente cadastrada: o agendamento passa a ser dela (sem duplicar cadastro).
    const nova = { ...p, clienteId: dona.id as string, clienteNome: nomeBonito(dona.nome as string), semTelefone: false, telefone: undefined, em: new Date().toISOString() };
    e.conv.agendaPendente = nova;
    return [{ texto: `Esse WhatsApp já é de *${nomeBonito(dona.nome as string)}* no cadastro — marquei para ela. Confere:` }, resumoParaConfirmar(c, nova)];
  }
  const nova = { ...p, telefone: fone, em: new Date().toISOString() };
  e.conv.agendaPendente = nova;
  return [resumoParaConfirmar(c, nova)];
}

async function gravarAgendamento(c: Contexto, p: Extract<AgendaPendente, { tipo: "agendar" }>, hoje: string): Promise<RespostaBot[]> {
  const ini = Date.parse(p.inicio);
  const conflito = await conflitoEm(c, ini, ini + p.duracao * 60_000);
  const { dia, hora: h } = partesLocais(p.inicio);
  if (conflito) {
    return [{ texto: `⚠️ Esse horário acabou de ser ocupado (${conflito.atendimento ? `${conflito.atendimento.cliente?.nome ?? "outra cliente"}` : "bloqueio"}). Não gravei nada — me diga outro horário para ${primeiroNome(p.clienteNome)}.` }];
  }
  const db = studioDb();
  let clienteId = p.clienteId;
  // "5573999990000" → "(73) 99999-0000" (o mesmo formato dos cadastros do painel).
  const telefone = p.telefone ? `(${p.telefone.slice(2, 4)}) ${p.telefone.slice(4, -4)}-${p.telefone.slice(-4)}` : null;
  if (!clienteId) {
    const nova = await db.from("clientes").insert({ brand_id: c.brandId, nome: p.clienteNome, telefone }).select("id").single();
    if (nova.error) throw new Error(`agenda: ${nova.error.message}`);
    clienteId = nova.data.id as string;
  } else if (telefone) {
    // Cliente já cadastrada sem telefone: completa só o que estava vazio.
    await db.from("clientes").update({ telefone }).eq("brand_id", c.brandId).eq("id", clienteId).is("telefone", null);
  }
  const ag = await db
    .from("agendamentos")
    .insert({ brand_id: c.brandId, cliente_id: clienteId, servico_id: p.servicoId, inicio: p.inicio, duracao_min: p.duracao, valor: p.valor, status: "confirmado", observacoes: "" })
    .select("id")
    .single();
  if (ag.error?.code === HORARIO_OCUPADO_SQL) return [{ texto: `⚠️ Esse horário acabou de ser ocupado. Não marquei nada — me diga outro horário para ${primeiroNome(p.clienteNome)}.` }];
  if (ag.error) throw new Error(`agenda: ${ag.error.message}`);
  const { data: cli } = await db.from("clientes").select("telefone, whatsapp").eq("id", clienteId).maybeSingle();
  const msg = mensagemParaCliente(c.cfg.msg_confirmacao, { nome: p.clienteNome, servico: p.servicoNome, dia, hora: h, preco: p.valor }, hoje);
  const link = linkParaCliente(cli?.whatsapp || cli?.telefone, msg);
  return [
    {
      texto: `✅ Agendado e confirmado: *${p.clienteNome}* · ${p.servicoNome} · ${dataCurta(dia)} às ${h} (${formatBRL(p.valor)}).${
        link ? `\n\nAvise a cliente com 1 toque (mensagem pronta):\n${link}` : p.clienteId ? "\n\nA cliente não tem WhatsApp no cadastro." : "\n\nCadastro novo criado em Clientes — complete o telefone no painel para mandar a confirmação."
      }`,
      botoes: [BOTOES_AGENDA.dia(dia)],
    },
  ];
}

// ---------------------------------------------------------------------------
// Concluir e cancelar
// ---------------------------------------------------------------------------

function filtrar(linhas: Linha[], cmd: { hora?: string; resto: string }): Linha[] {
  const nome = nomeNoPedido(cmd.resto);
  return linhas.filter((l) => (!cmd.hora || hora(l.inicio) === cmd.hora) && (!nome || encontrarClientes(nome, [{ nome: l.cliente?.nome ?? "" }]).length > 0));
}

async function prepararConclusao(c: Contexto, cmd: Extract<ComandoAgenda, { tipo: "concluir" }>, e: EntradaAgenda, hoje: string): Promise<RespostaBot[]> {
  const dia = cmd.dia ?? hoje;
  const { de, ate } = intervaloDoDia(dia);
  const linhas = filtrar(await atendimentosEntre(c.brandId, de, ate, ["agendado", "confirmado", "concluido"]), cmd);
  if (!linhas.length) {
    const nome = nomeNoPedido(cmd.resto);
    return [{ texto: `Não achei atendimento${nome ? ` de *${nome}*` : ""}${cmd.hora ? ` às ${cmd.hora}` : ""} ${quando(dia, hoje)} para concluir. 🤔\n\n${listaDoDia(dia, await itensDoDia(dia, c.brandId), hoje)}` }];
  }
  const abertos = linhas.filter((l) => l.status !== "concluido");
  if (linhas.length > 1 && abertos.length !== 1) {
    const lista = (abertos.length ? abertos : linhas);
    return perguntar(
      e,
      cmd,
      `Tenho ${lista.length} atendimentos ${quando(dia, hoje)} que combinam — qual concluir?\n\n${lista.map((l) => `• ${hora(l.inicio)} *${l.cliente?.nome ?? "Cliente"}* — ${l.servico?.nome ?? "Atendimento"} (${STATUS_ROTULO[l.status]})`).join("\n")}${lista.length > 3 ? "\n\nMe diga o horário (ex.: \"conclui o das 14h\")." : ""}`,
      lista.length <= 3 ? lista.map((l) => BOTOES_PENDENTE.escolher("concluir", l.id, `✔️ ${rotuloLinha(l)}`)) : undefined,
    );
  }
  return [{ texto: await concluir(c, (abertos[0] ?? linhas[0]).id) }];
}

/** Conclui pela MESMA função do painel (/dashboard/agenda): status + receita no Financeiro, sem duplicar. */
async function concluir(c: Contexto, id: string): Promise<string> {
  const antes = (await studioDb().from("agendamentos").select(SELECT).eq("brand_id", c.brandId).eq("id", id).maybeSingle()).data as unknown as Linha | null;
  if (!antes) return "Não encontrei esse atendimento — ele pode ter sido excluído no painel.";
  const rot = `*${antes.cliente?.nome ?? "Cliente"}* · ${antes.servico?.nome ?? "Atendimento"} · ${dataCurta(partesLocais(antes.inicio).dia)} às ${hora(antes.inicio)}`;
  if (antes.status === "concluido") return `Esse atendimento já estava concluído ✔️ (${rot}). A receita já está no Financeiro — não lancei de novo.`;
  if (!ATIVOS.includes(antes.status)) return `Esse atendimento está *${STATUS_ROTULO[antes.status]}* — não concluí. Se precisar, ajuste no painel.`;
  await finalizarDaMarca(c.brandId, id);
  return `✔️ Concluído: ${rot}.\n💰 ${formatBRL(antes.valor)} lançado no Financeiro.`;
}

async function prepararCancelamento(c: Contexto, cmd: Extract<ComandoAgenda, { tipo: "cancelar" }>, e: EntradaAgenda, hoje: string, agora: Date): Promise<RespostaBot[]> {
  // Com dia: só aquele dia. Sem dia: os próximos atendimentos (a partir de agora).
  const de = cmd.dia ? intervaloDoDia(cmd.dia).de : agora.toISOString();
  const ate = cmd.dia ? intervaloDoDia(cmd.dia).ate : intervaloDoDia(somarDias(hoje, 60)).ate;
  const linhas = filtrar(await atendimentosEntre(c.brandId, de, ate, ATIVOS), cmd);
  if (!linhas.length) {
    const nome = nomeNoPedido(cmd.resto);
    return [{ texto: `Não achei atendimento marcado${nome ? ` de *${nome}*` : ""}${cmd.hora ? ` às ${cmd.hora}` : ""}${cmd.dia ? ` ${quando(cmd.dia, hoje)}` : " nos próximos dias"} para cancelar. 🤔` }];
  }
  if (linhas.length > 1) {
    return perguntar(
      e,
      cmd,
      `Achei ${linhas.length} atendimentos — qual cancelar?\n\n${linhas.slice(0, 8).map((l) => `• ${dataCurta(partesLocais(l.inicio).dia)} ${hora(l.inicio)} *${l.cliente?.nome ?? "Cliente"}* — ${l.servico?.nome ?? "Atendimento"}`).join("\n")}${linhas.length > 3 ? "\n\nMe diga o dia e o horário (ex.: \"cancela o das 14h de amanhã\")." : ""}`,
      linhas.length <= 3 ? linhas.map((l) => BOTOES_PENDENTE.escolher("cancelar", l.id, `❌ ${partesLocais(l.inicio).dia === hoje ? "" : `${formatData(partesLocais(l.inicio).dia, { day: "2-digit", month: "2-digit" })} `}${rotuloLinha(l)}`)) : undefined,
    );
  }
  return pedirConfirmacaoCancelar(e, linhas[0], hoje);
}

function pedirConfirmacaoCancelar(e: EntradaAgenda, l: Linha, hoje: string): RespostaBot[] {
  e.conv.agendaPendente = { tipo: "cancelar", id: l.id, em: new Date().toISOString() };
  const dia = partesLocais(l.inicio).dia;
  return [
    {
      texto: `Cancelar este atendimento? 🤔\n\n👤 ${l.cliente?.nome ?? "Cliente"}\n💆 ${l.servico?.nome ?? "Atendimento"} — ${formatBRL(l.valor)}\n📅 ${quando(dia, hoje) === "hoje" ? "hoje" : dataCurta(dia)}, às ${hora(l.inicio)}\n\nO horário volta a ficar livre na vitrine.`,
      botoes: [BOTOES_PENDENTE.simCancelar, BOTOES_PENDENTE.manter],
    },
  ];
}

// ---------------------------------------------------------------------------
// Remarcar
// ---------------------------------------------------------------------------

async function prepararRemarcacao(c: Contexto, cmd: Extract<ComandoAgenda, { tipo: "remarcar" }>, e: EntradaAgenda, hoje: string, agora: Date): Promise<RespostaBot[]> {
  let atual: Linha | null = null;
  if (cmd.id) {
    // Botão 🔄 Remarcar do aviso da vitrine: o agendamento exato (sem procurar pelo nome).
    atual = (await studioDb().from("agendamentos").select(SELECT).eq("brand_id", c.brandId).eq("id", cmd.id).maybeSingle()).data as unknown as Linha | null;
    if (!atual) return [{ texto: "Não encontrei esse agendamento — ele pode ter sido excluído no painel." }];
    if (!ATIVOS.includes(atual.status)) return [{ texto: `Esse atendimento está *${STATUS_ROTULO[atual.status]}* — não dá para remarcar. Se precisar, ajuste no painel.` }];
  } else {
    const nome = nomeNoPedido(cmd.resto);
    if (!nome) return perguntar(e, cmd, "Remarcar o atendimento de qual cliente? 👤", undefined, { pergunta: "Qual o nome da cliente?" });
    const proximos = filtrar(await atendimentosEntre(c.brandId, agora.toISOString(), intervaloDoDia(somarDias(hoje, 60)).ate, ATIVOS), { resto: cmd.resto });
    if (!proximos.length) return [{ texto: `Não achei atendimento marcado de *${nomeComoFalado(nome, cmd.texto)}* nos próximos dias. 🤔` }];
    atual = proximos[0];
  }
  if (!cmd.dia || !cmd.hora) {
    const texto = cmd.id
      ? `Para qual dia e horário você quer remarcar *${nomeDe(atual)}* (${atual.servico?.nome ?? "atendimento"})? Pode responder por texto ou áudio. 📅\nHoje está ${quando(partesLocais(atual.inicio).dia, hoje)} às ${hora(atual.inicio)}.`
      : `${nomeDe(atual)} está marcada ${quando(partesLocais(atual.inicio).dia, hoje)} às ${hora(atual.inicio)} (${atual.servico?.nome ?? "atendimento"}). Para qual dia e horário remarco? 📅`;
    return perguntar(e, cmd, texto, undefined, { pergunta: "Para qual dia e horário? (ex.: amanhã às 15h)" });
  }
  const inicio = paraTimestamp(cmd.dia, cmd.hora);
  const ini = Date.parse(inicio);
  if (ini < agora.getTime()) return perguntar(e, { ...cmd, hora: undefined }, `${cmd.hora} ${quando(cmd.dia, hoje)} já passou 🙂 Qual horário?`);
  const fim = ini + (Number(atual.duracao_min) || 60) * 60_000;
  const de = new Date(ini - 86_400_000).toISOString();
  const outro = (await atendimentosEntre(c.brandId, de, new Date(fim).toISOString(), ATIVOS)).find((l) => l.id !== atual.id && sobrepoe({ inicio: Date.parse(l.inicio), fim: fimDe(l) }, { inicio: ini, fim }));
  const bloqueio = outro ? null : (await bloqueiosEntre(c.brandId, inicio, new Date(fim).toISOString()))[0];
  if (outro || bloqueio) {
    const livres = (await livresDoDia(c, cmd.dia, Number(atual.duracao_min) || 60, agora)).filter((x) => x !== hora(atual.inicio));
    return perguntar(e, { ...cmd, hora: undefined }, `⚠️ Às ${cmd.hora} ${quando(cmd.dia, hoje)} ${outro ? `já tem *${nomeDe(outro)}*` : "o horário está bloqueado"}.${livres.length ? `\nLivres mais próximos: ${maisProximos(livres, cmd.hora).join(" · ")}` : ""}\n\nQual horário prefere?`);
  }
  // Expediente do dia (o horário próprio do dia, ex.: sábado até 14:00): avisa e deixa confirmar.
  const h = c.cfg.horarios;
  const exp = expedienteDo(h, cmd.dia);
  const horaFim = hora(fim);
  const foraDoExpediente =
    !h.dias.includes(diaDaSemana(cmd.dia)) || cmd.hora < exp.inicio || horaFim > exp.fim ||
    Boolean(h.almoco_inicio && h.almoco_fim && cmd.hora < h.almoco_fim && horaFim > h.almoco_inicio);
  e.conv.agendaPendente = { tipo: "remarcar", id: atual.id, inicio, em: new Date().toISOString() };
  return [
    {
      texto: `🔁 *Remarcar?*\n\n👤 ${nomeDe(atual)} · ${atual.servico?.nome ?? "Atendimento"}\nDe: ${dataCurta(partesLocais(atual.inicio).dia)} às ${hora(atual.inicio)}\nPara: *${dataCurta(cmd.dia)} às ${cmd.hora}*${
        foraDoExpediente ? `\n\n⚠️ Fora do horário de atendimento (${resumoHorarios(h)}) — remarco mesmo assim se você confirmar.` : ""
      }`,
      botoes: [BOTOES_PENDENTE.confirmar, BOTOES_PENDENTE.cancelar],
    },
  ];
}

async function gravarRemarcacao(c: Contexto, p: Extract<AgendaPendente, { tipo: "remarcar" }>, e: EntradaAgenda, hoje: string): Promise<RespostaBot[]> {
  const NAO_MARCADO = "Esse atendimento não está mais marcado (foi concluído, cancelado ou excluído) — não mudei nada.";
  const lido = await studioDb().from("agendamentos").select(SELECT).eq("brand_id", c.brandId).eq("id", p.id).in("status", ATIVOS).maybeSingle();
  if (lido.error) throw new Error(`agenda: ${lido.error.message}`);
  const atual = lido.data as unknown as Linha | null;
  if (!atual) return [{ texto: NAO_MARCADO }];

  // A confirmação vale por 30 min: nesse meio-tempo a vitrine ou o painel podem ter ocupado o horário.
  const ini = Date.parse(p.inicio);
  const duracao = Number(atual.duracao_min) || 60;
  const conflito = await conflitoEm(c, ini, ini + duracao * 60_000, p.id);
  if (conflito) {
    const { dia, hora: h } = partesLocais(p.inicio);
    const livres = await livresDoDia(c, dia, duracao, e.agora);
    return perguntar(
      e,
      { tipo: "remarcar", resto: "", id: p.id, dia },
      `⚠️ O horário das ${h} ${quando(dia, hoje)} acabou de ser ${conflito.atendimento ? `ocupado por *${nomeDe(conflito.atendimento)}*` : "bloqueado"}. Não remarquei: *${nomeDe(atual)}* continua ${quando(partesLocais(atual.inicio).dia, hoje)} às ${hora(atual.inicio)}.${livres.length ? `\nLivres mais próximos: ${maisProximos(livres, h).join(" · ")}` : ""}\n\nQual horário prefere?`,
      undefined,
      { pergunta: "Para qual horário remarco? (ex.: 15h)" },
    );
  }

  const { data, error } = await comEncaixe(false, (extra) => studioDb().from("agendamentos").update({ inicio: p.inicio, ...extra }).eq("brand_id", c.brandId).eq("id", p.id).in("status", ATIVOS).select(SELECT));
  if (error?.code === HORARIO_OCUPADO_SQL) return [{ texto: "⚠️ Esse horário acabou de ser ocupado. Não remarquei: o atendimento continua como estava. Peça de novo com outro horário." }];
  if (error) throw new Error(`agenda: ${error.message}`);
  const l = (data?.[0] ?? null) as unknown as Linha | null;
  if (!l) return [{ texto: NAO_MARCADO }];
  const { dia, hora: h } = partesLocais(l.inicio);
  const msg = mensagemParaCliente(c.cfg.msg_confirmacao, { nome: nomeDe(l), servico: l.servico?.nome ?? "seu atendimento", dia, hora: h, preco: Number(l.valor) || 0 }, hoje);
  const link = linkParaCliente(l.cliente?.whatsapp || l.cliente?.telefone, msg);
  return [{ texto: `🔁 Remarcado: *${nomeDe(l)}* · ${l.servico?.nome ?? "Atendimento"} · ${dataCurta(dia)} às ${h}.${link ? `\n\nAvise a cliente com 1 toque (mensagem pronta):\n${link}` : ""}`, botoes: [BOTOES_AGENDA.dia(dia)] }];
}

// ---------------------------------------------------------------------------
// Bloquear
// ---------------------------------------------------------------------------

async function prepararBloqueio(c: Contexto, cmd: Extract<ComandoAgenda, { tipo: "bloquear" }>, e: EntradaAgenda, hoje: string): Promise<RespostaBot[]> {
  if (!cmd.dia) return perguntar(e, cmd, "Qual dia quer bloquear? 🔒 (ex.: sexta de tarde, amanhã das 14h às 18h)");
  if (cmd.dia < hoje) return perguntar(e, { ...cmd, dia: undefined }, "Essa data já passou 🙂 Qual dia quer bloquear?");
  let de: string;
  let ate: string;
  if (cmd.de && cmd.ate) [de, ate] = [cmd.de, cmd.ate];
  else if (cmd.de) {
    de = cmd.de;
    const m = Number(de.slice(0, 2)) * 60 + Number(de.slice(3)) + 60;
    ate = `${String(Math.min(23, Math.floor(m / 60))).padStart(2, "0")}:${m >= 24 * 60 ? "59" : String(m % 60).padStart(2, "0")}`;
  } else ({ de, ate } = faixaDoPeriodo(cmd.periodo ?? "dia", { ...c.cfg.horarios, ...expedienteDo(c.cfg.horarios, cmd.dia) }));
  const diaInteiro = (cmd.periodo ?? (cmd.de ? null : "dia")) === "dia";
  const inicio = paraTimestamp(cmd.dia, diaInteiro ? "00:00" : de);
  const fim = diaInteiro ? paraTimestamp(somarDias(cmd.dia, 1), "00:00") : paraTimestamp(cmd.dia, ate);
  const ocupados = (await atendimentosEntre(c.brandId, new Date(Date.parse(inicio) - 86_400_000).toISOString(), fim, ATIVOS)).filter((l) =>
    sobrepoe({ inicio: Date.parse(l.inicio), fim: fimDe(l) }, { inicio: Date.parse(inicio), fim: Date.parse(fim) }),
  );
  e.conv.agendaPendente = { tipo: "bloquear", inicio, fim, em: new Date().toISOString() };
  const faixa = diaInteiro ? "o dia inteiro" : `das ${de} às ${ate === "23:59" ? "fim do dia" : ate}`;
  return [
    {
      texto: [
        `🔒 Bloquear *${dataCurta(cmd.dia)}*, ${faixa}?`,
        "A vitrine deixa de oferecer esses horários.",
        ocupados.length
          ? `\n⚠️ Nesse período já ${ocupados.length === 1 ? "tem 1 atendimento" : `tem ${ocupados.length} atendimentos`}: ${ocupados.map(rotuloLinha).join(" · ")}. Ele${ocupados.length === 1 ? " continua marcado" : "s continuam marcados"} — cancele à parte se precisar.`
          : null,
      ].filter(Boolean).join("\n"),
      botoes: [BOTOES_PENDENTE.bloquear, BOTOES_PENDENTE.naoBloquear],
    },
  ];
}

async function desbloquear(c: Contexto, dia: string | undefined, hoje: string): Promise<string> {
  const futuros = (await listarBloqueios(c.brandId)).filter((b) => Date.parse(b.fim) > Date.now());
  const alvo = dia ? futuros.filter((b) => Date.parse(b.inicio) < Date.parse(intervaloDoDia(dia).ate) && Date.parse(b.fim) > Date.parse(intervaloDoDia(dia).de)) : [];
  if (!dia) {
    return futuros.length
      ? `Bloqueios ativos: ${futuros.slice(0, 6).map((b) => `${dataCurta(partesLocais(b.inicio).dia)} (${faixaDoBloqueio(b)})`).join(" · ")}.\nQual dia quer liberar?`
      : "Não há nenhum bloqueio ativo na agenda. 🙂";
  }
  if (!alvo.length) return `Não há bloqueio ${quando(dia, hoje)}. 🙂`;
  await removerBloqueios(c.brandId, alvo.map((b) => b.id));
  return `🔓 Liberado: ${dataCurta(dia)} (${alvo.map(faixaDoBloqueio).join(" · ")}). A vitrine volta a oferecer esses horários.`;
}

// ---------------------------------------------------------------------------
// Confirmações (texto "sim"/"não" ou botões)
// ---------------------------------------------------------------------------

async function executarPendente(c: Contexto, p: AgendaPendente, e: EntradaAgenda, hoje: string): Promise<RespostaBot[]> {
  e.conv.agendaPendente = undefined;
  if (p.tipo === "agendar") return gravarAgendamento(c, p, hoje);
  if (p.tipo === "cancelar") {
    const r = await cancelarPeloBot(p.id, e.de);
    return [{ texto: r.texto, botoes: r.dia ? [BOTOES_AGENDA.dia(r.dia)] : undefined }];
  }
  if (p.tipo === "bloquear") {
    const conflito = await bloqueiosEntre(c.brandId, p.inicio, p.fim);
    const igual = conflito.find((b) => b.inicio === new Date(p.inicio).toISOString() && b.fim === new Date(p.fim).toISOString());
    if (!igual) await criarBloqueio(c.brandId, { inicio: p.inicio, fim: p.fim, motivo: "WhatsApp" });
    const dia = partesLocais(p.inicio).dia;
    const b = { id: "", inicio: p.inicio, fim: p.fim, motivo: "", criado_em: "" };
    return [{ texto: `🔒 Bloqueado: ${dataCurta(dia)} (${faixaDoBloqueio(b)}). A vitrine não oferece mais esses horários.\nPara liberar: "desbloqueia ${formatData(dia, { day: "2-digit", month: "2-digit" })}".`, botoes: [BOTOES_AGENDA.dia(dia)] }];
  }
  if (p.tipo === "remarcar") return gravarRemarcacao(c, p, e, hoje);
  return [];
}

function desistir(e: EntradaAgenda, p: AgendaPendente): RespostaBot[] {
  e.conv.agendaPendente = undefined;
  if (p.tipo === "agendar") return [{ texto: "Tudo bem, não marquei nada. 🙂" }];
  if (p.tipo === "cancelar" || p.tipo === "remarcar") return [{ texto: "Combinado, o atendimento continua como estava. ↩️" }];
  return [{ texto: "Ok, deixei a agenda livre. ↩️" }];
}

async function responderBotao(e: EntradaAgenda, b: BotaoAgenda, pend: AgendaPendente | undefined, hoje: string, agora: Date): Promise<RespostaBot[] | null> {
  if (b.acao === "eh_post") return null; // o pipeline segue com o post guardado
  if (b.acao !== "sim" && b.acao !== "nao" && b.acao !== "escolher_concluir" && b.acao !== "escolher_cancelar" && b.acao !== "eh_agenda" && b.acao !== "remarcar") return null;
  const c = await autorizado(e.de);
  if (!c) return [{ texto: NAO_AUTORIZADO }];
  if (b.acao === "remarcar") {
    // 🔄 Remarcar do aviso da vitrine: confere se está ativo e pergunta o novo dia/horário (TTL 30 min).
    e.conv.agendaPendente = undefined;
    return prepararRemarcacao(c, { tipo: "remarcar", resto: "", id: b.id }, e, hoje, agora);
  }
  if (b.acao === "eh_agenda") {
    if (pend?.tipo !== "desempate") return [{ texto: "Essa pergunta expirou ⏱️ — me diga de novo o que precisa na agenda." }];
    e.conv.agendaPendente = undefined;
    // Sem leitura do GPT: monta o agendamento com o que dá para ler (data, hora, nome) e pergunta o resto.
    const cmd = pend.comando ?? lerComandoAgenda(`marca ${pend.texto}`, hoje) ?? { tipo: "agendar" as const, resto: normAgenda(pend.texto), texto: pend.texto };
    return executar(c, cmd, e, hoje, agora, null);
  }
  if (b.acao === "escolher_concluir") {
    e.conv.agendaPendente = undefined;
    return [{ texto: await concluir(c, b.id) }];
  }
  if (b.acao === "escolher_cancelar") {
    const l = (await studioDb().from("agendamentos").select(SELECT).eq("brand_id", c.brandId).eq("id", b.id).maybeSingle()).data as unknown as Linha | null;
    if (!l) return [{ texto: "Não encontrei esse atendimento — ele pode ter sido excluído no painel." }];
    if (!ATIVOS.includes(l.status)) return [{ texto: `Esse atendimento já está *${STATUS_ROTULO[l.status]}* — não mudei nada.` }];
    return pedirConfirmacaoCancelar(e, l, hoje);
  }
  if (!pend || pend.tipo === "pergunta" || pend.tipo === "desempate") return [{ texto: "Essa confirmação expirou (30 min) ⏱️ — me peça de novo e eu refaço." }];
  return b.acao === "sim" ? executarPendente(c, pend, e, hoje) : desistir(e, pend);
}
