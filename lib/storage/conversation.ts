import type { ConversationTurn } from "@/lib/ai/openai";
import type { AgendaPendente } from "@/lib/agenda/texto";
import type { AjusteEmAberto } from "@/lib/flow/context";
import type { AgendaAbertaEstado } from "@/lib/flow/agenda-aberta/grade";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Memória da conversa de cada cliente (bucket privado "config", conversas/<telefone>.json):
// últimas mensagens trocadas e IDs de mensagens do WhatsApp já tratadas (a Meta reenvia).

const MAX_TURNOS = 20;
const MAX_IDS = 100;

export interface Conversation {
  telefone: string;
  turnos: (ConversationTurn & { em: string })[];
  processadas: string[];
  /** O cliente já viu as instruções completas (saudação/pedido de aprovação longos). */
  tutorialVisto?: boolean;
  /** O cliente já viu as dicas de ajuste da legenda (etapa final). */
  dicasLegenda?: boolean;
  /** Já recebeu a explicação completa da primeira arte em 2 opções. */
  opcoesVistas?: boolean;
  /** Última foto própria que o cliente mandou (para "usa a minha foto" em mensagens seguintes). */
  ultimaFoto?: { url: string; em: string };
  /** Último pedido de ajuste da arte (respostas curtas como "a cor do título" o complementam). */
  ajusteEmAberto?: AjusteEmAberto;
  /** Fotos da cliente que chegaram deitadas (mais largas que altas): a arte com elas oferece girar. */
  fotosDeitadas?: string[];
  /**
   * Briefing relâmpago em aberto: pedido de Campanha Pro curto guardado enquanto o bot pergunta os
   * detalhes (1 mensagem + botão "⚡ Gerar direto"). A próxima resposta é mesclada a ele.
   */
  briefingPendente?: BriefingPendente;
  /** Agenda pelo WhatsApp: ação à espera de "✅ Confirmar" ou de 1 resposta curta (TTL 30 min). */
  agendaPendente?: AgendaPendente;
  /** Último turno de agenda (ISO): dá contexto ao classificador na mensagem seguinte. */
  agendaEm?: string;
  /** Arte de AGENDA ABERTA em aprovação (horários livres reais; separada do post comum). */
  agendaAberta?: AgendaAbertaEstado;
}

export interface BriefingPendente {
  texto: string;
  messageId: string;
  em: string;
}

const path = (telefone: string) => `conversas/${telefone}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);

/** Conversa salva, ou uma nova se ainda não existe. Falha de leitura LANÇA: começar do zero gravaria o vazio por cima. */
export async function loadConversation(telefone: string): Promise<Conversation> {
  const salvo = await lerConfig(path(telefone)).catch(() => {
    // Sem repassar o erro original: ele traz o caminho do arquivo, que contém o telefone.
    throw new Error(`Supabase Storage (ler a conversa …${telefone.slice(-4)}): indisponível`);
  });
  if (salvo) {
    try {
      const c = JSON.parse(salvo) as Conversation;
      return { telefone, turnos: c.turnos ?? [], processadas: c.processadas ?? [], tutorialVisto: Boolean(c.tutorialVisto) || (c.turnos ?? []).some((t) => t.de === "bot"), dicasLegenda: Boolean(c.dicasLegenda), opcoesVistas: Boolean(c.opcoesVistas), ultimaFoto: c.ultimaFoto, ajusteEmAberto: c.ajusteEmAberto, fotosDeitadas: Array.isArray(c.fotosDeitadas) ? c.fotosDeitadas.slice(-5) : undefined, briefingPendente: c.briefingPendente && typeof c.briefingPendente.texto === "string" ? c.briefingPendente : undefined, agendaPendente: c.agendaPendente && typeof c.agendaPendente.tipo === "string" && typeof c.agendaPendente.em === "string" ? c.agendaPendente : undefined, agendaEm: typeof c.agendaEm === "string" ? c.agendaEm : undefined, agendaAberta: c.agendaAberta && Array.isArray(c.agendaAberta.dias) && typeof c.agendaAberta.em === "string" ? c.agendaAberta : undefined };
    } catch {
      // arquivo corrompido: recomeça
    }
  }
  return { telefone, turnos: [], processadas: [], tutorialVisto: false };
}

export function addTurn(c: Conversation, de: ConversationTurn["de"], texto: string): void {
  c.turnos.push({ de, texto, em: new Date().toISOString() });
  if (c.turnos.length > MAX_TURNOS) c.turnos.splice(0, c.turnos.length - MAX_TURNOS);
}

export function markHandled(c: Conversation, messageId: string): void {
  if (!c.processadas.includes(messageId)) c.processadas.push(messageId);
  if (c.processadas.length > MAX_IDS) c.processadas.splice(0, c.processadas.length - MAX_IDS);
}

/** Últimas mensagens (para o GPT), das últimas `horas`. */
export function recentTurns(c: Conversation, max = 10, horas = 24): ConversationTurn[] {
  const limite = Date.now() - horas * 3600_000;
  return c.turnos
    .filter((t) => Date.parse(t.em) >= limite)
    .slice(-max)
    .map(({ de, texto }) => ({ de, texto }));
}

export async function saveConversation(c: Conversation): Promise<void> {
  await ensureBucket(BUCKETS.config);
  const { error } = await storage().upload(path(c.telefone), JSON.stringify(c, null, 1), {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error(`Supabase Storage (conversa …${c.telefone.slice(-4)}): ${error.message}`);
}

