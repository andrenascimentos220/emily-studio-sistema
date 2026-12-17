// Pipeline das mensagens do WhatsApp: conversa com memória + aprovação em duas etapas.
//
//   mensagens (texto, áudio → Whisper, foto, toque em botão)
//     -> idempotência por message_id (reenvios da Meta não geram 2ª resposta)
//     -> lote por cliente (mensagens em sequência rápida viram UM pedido; lotes em fila)
//     -> atalhos sem GPT: APROVAR, saudação simples, foto sem legenda, botões
//     -> interpretMessage (GPT, com etapa, estado da arte/legenda e histórico):
//          saudacao / duvida / conversa -> resposta na hora
//          novo_post -> extractPostData -> motor de design -> arte -> só a ARTE para aprovação
//          editar    -> AÇÕES estruturadas (lib/flow/actions) aplicadas por código:
//                       visual/texto da arte -> nova versão (só a arte)
//                       legenda              -> anotada (etapa arte) ou reescrita (etapa legenda)
//                       desfazer             -> volta à versão anterior (sem renderizar)
//                       fora do escopo       -> avisado com transparência
//          aprovar   -> etapa arte: escreve e envia a LEGENDA final; etapa legenda: publica
//          cancelar  -> "cancelado"
//
// A identidade visual (logo, paleta, nome, estilo padrão, tamanho do logo) vem do painel via
// getBrandIdentity(); a arte é renderizada localmente (lib/render), sem custo por versão.

import { assuntoCorrigido, beneficiosDoProcedimento, condensarTextosDaArte, corrigirTextoArte, interpretMessage, novaFraseDaArte, pedeMexerNaArte, type EstadoParaInterpretar, type Etapa, type Interpretacao } from "@/lib/ai/interpret";
import {
  extractPostData,
  transcribeAudio,
  paletaDeTema,
  writeCaption,
  type CaptionMode,
  type PostData,
} from "@/lib/ai/openai";
import { conteudo, semTelefone } from "@/lib/whatsapp/registro";
import { getBrandIdentity } from "@/lib/data/brand-profile";
import { COPY_RULES, normalizeText } from "@/lib/design/copy";
import { extrairLista, itensDaArte, itensDoParametro, LISTA, pedeListaNaArte } from "@/lib/design/lista";
import { buildInstagramCaption, ehPostDeCurso, proximaAbordagem, type AbordagemLegenda } from "@/lib/design/caption";
import { applyDesign, detectFormat, visualSignature, type ArtFormat, type CampanhaSpec, type DesignSpec } from "@/lib/design/engine";
import { clampComposicao, clampFraming, clampLogoScale, COMPOSICOES, FRAMING, isLayoutStyle, LAYOUT_STYLE_INFO, type LayoutStyle } from "@/lib/design/styles";
import { aplicarAcoes, type AcaoPedida } from "@/lib/flow/actions";
import { agendaDoDiaPeloBot, cancelarPeloBot, confirmarPeloBot } from "@/lib/agenda/bot";
import { responderAgenda, type RespostaBot } from "@/lib/agenda/comandos";
import { lerComandoAgenda } from "@/lib/agenda/intencao";
import { edicaoDoPostAntesDaAgenda } from "@/lib/flow/roteador-agenda";
import { refinaMesmoAssunto, semAnotacoesInternas, servicosDoCatalogo } from "@/lib/flow/assunto-legenda";
import { botaoDaAgenda, BOTOES_AGENDA, type BotaoAgenda } from "@/lib/agenda/texto";
import { contrastRatio } from "@/lib/design/color";
import { harmonizarCor, pedidoHarmonizar, textosParaFundo, type CorEditorial } from "@/lib/design/editorial-colors";
import { createBatcher, janelaDaMensagem, JANELAS_LOTE } from "@/lib/flow/batcher";
import { campanhaDoPedido, campanhaPersonalizada, ID_PERSONALIZADA, infoDaCampanha, pedidoSazonal, soPedidoSazonal, type PedidoSazonal, type Sazonal } from "@/lib/design/seasonal";
import {
  acaoCorDaMarca,
  acaoPintaAlvo,
  ajusteRelativoDeCor,
  pedidoDeGiro,
  ultimoAlvoCorApos,
  alvoCitado,
  apontaParaArte,
  arteCitada,
  avisoCorSuave,
  corEscolhidaExata,
  coresExatasApos,
  falaDaLegendaDoPost,
  pedeTextoDaArte,
  resumoDoTextoReal,
  fotoPropriaConhecida,
  registrarArteEnviada,
  resumoComCoresReais,
  snapshotDaVersao,
  visualDaArte,
  acoesDoPedidoSazonal,
  aplicarTextosDoFundo,
  coresEditoriaisNasAcoes,
  pedeNovoPost,
  visualDoHibrido,
  ladosNoLimite,
  pedidoDePosicaoFoto,
  pedidoDeCampanhaPro,
  briefingRelampago,
  mesclarBriefing,
  pulaBriefing,
  pareceCorrecaoDeAssunto,
  pedeTituloNovoSemDitar,
  tituloTrocaDeAssunto,
  pedidoDeRetoqueNaFoto,
  pedidoVoltarFoto,
  tratarPedidoDeFoto,
  fotoDaTroca,
  type PedidoPosicaoFoto,
  completarComAjusteAnterior,
  coresDaMarca,
  comOpcaoEscolhida,
  diaDePostarDo,
  fotoDaOpcao,
  fotoDeitadaPendente,
  fotoRecenteJaNaArte,
  pedidoDeUsarEssaFoto,
  pedidoFotoDaOutraOpcao,
  entradaDeDesign,
  estiloAlternativo,
  opcao2DaCampanha,
  falaDeCor,
  pedeCoresDaMarca,
  SEPARADOR_ALVO,
  temOpcaoAberta,
  type CorDaMarca,
  edicaoDaCampanha,
  pedidoDeTamanhoDoScript,
  corrigirDigitacaoDePosicao,
  estadoDaArteCitada,
  outraFotoPropria,
  pedeOutraFotoPropria,
  pedidoDeBeneficios,
  pedidoTirarBeneficios,
} from "@/lib/flow/context";
import {
  asksForReference,
  asksForReferenceColors,
  asksForStockPhoto,
  escolhaDeOpcao,
  firstName,
  genericBackgroundTone,
  isApprovalCommand,
  isComplaint,
  isGreeting,
  avisosDoQueNaoFoiFeito,
  semFalsosNaoSuportados,
  isRedoRequest,
  isVagueComplaint,
  looksLikeTextCorrection,
  mentionsLayout,
  mentionsPhoto,
  refersToOwnPhoto,
} from "@/lib/flow/commands";
import { MSG } from "@/lib/flow/messages";
import { finalDoTelefone, quemEstaFalando, type Remetente } from "@/lib/whatsapp/acesso";
import { alternarDirecao, aproximacaoPedida, ARQUITETURA_INFO, arquiteturaQueCabe, atmosferaPedida, ATMOSFERA_INFO, AVISO_FOTO_ABERTA, COMPOSICAO_INFO, direcaoEmRetrato, focoPedido, fotoEmRetrato, janelaDaFoto, kitEditorialAtivo, pedidoDeEstilo, VERSAO_ANALISE, type ConteudoDoPost } from "@/lib/design/kit";
import { dirigirArte } from "@/lib/ai/diretor";
import { analisarFotoDaUrl } from "@/lib/ai/analise-foto";
import { garantirAnalisesDoCatalogo } from "@/lib/data/studio-photos";
import { kitDeStory, textoDoKitDeStory } from "@/lib/flow/story-kit";
import { pedidoDeDivisao, pedidoFotoInteira, proximaDivisao } from "@/lib/flow/foto-pedidos";
import {
  CTA_ATENDIMENTO, ctaDeCurso, kickerDoTema, naoESobreCurso, pedeMesmoTemaDoPost, pedeStoryDoPostAprovado, pedidoDeRemoverTexto, semCursoInventado, semTrechoCitado, temaMudou,
} from "@/lib/flow/textos-da-arte";
import { fotosDaPessoa, pedidoDeFotoDaPessoa, type FotoEstudio } from "@/lib/design/studio-photos";
import { normalizeNicheTerms } from "@/lib/flow/normalize";
import { insightsPromptContext } from "@/lib/profile/insights";
import { briefingParaPrompt, variantesIniciais, type DnaReferencias } from "@/lib/design/brand-dna";
import { aprovacaoConta, aprovacaoDoPost, estiloDaMemoria, memoriaParaPrompt } from "@/lib/design/approval-memory";
import { registrarAprovacao } from "@/lib/data/brand-memory";
import { hashSeed } from "@/lib/images/niche-photos";
import { isInstagramConfigured, publishToInstagram } from "@/lib/instagram/publish";
import { renderArt } from "@/lib/render/art";
import { analisarReferencia } from "@/lib/render/reference";
import { fotoPareceDeitada } from "@/lib/render/photo";
import { giroParaFicarEmPe } from "@/lib/ai/orientacao";
import { lerReferenciaVisual } from "@/lib/ai/reference";
import { planoDaReferencia, type LeituraReferencia, type PlanoReferencia } from "@/lib/design/reference";
import { photoBoxFor } from "@/lib/render/layouts";
import { folgaDaFoto } from "@/lib/render/assets";
import { uploadArt } from "@/lib/storage/artes";
import { agendaAbertaAtiva, botaoAgendaAberta, iniciarAgendaAberta, tratarMensagemAgendaAberta, type CanalAgendaAberta } from "@/lib/flow/agenda-aberta/fluxo";
import { lerPedidoAgendaAberta } from "@/lib/flow/agenda-aberta/pedido";
import { hojeISO } from "@/lib/studio/format";
import { consumePendingPhoto, PENDING_PHOTO_TTL_MS, saveClientPhoto, savePendingPhoto, takePendingAsReference } from "@/lib/storage/client-photos";
import { lerImagem } from "@/lib/storage/foto-privada";
import { addTurn, loadConversation, markHandled, recentTurns, saveConversation, type Conversation } from "@/lib/storage/conversation";
import { claimMessage } from "@/lib/storage/message-claim";
import { loadPostState, savePostState, SNAPSHOT_KEYS, type PostSnapshot, type PostState } from "@/lib/storage/post-state";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import type { PostInsert, PostStatus, PostUpdate } from "@/lib/supabase/types";
import { downloadWhatsAppMedia } from "@/lib/whatsapp/media";
import { sendTypingIndicator, sendWhatsAppButtons, sendWhatsAppImage, sendWhatsAppText } from "@/lib/whatsapp/send";
import type { WhatsAppAudioMessage, WhatsAppMessage } from "@/lib/whatsapp/types";

/**
 * Versões guardadas no JSON do post (histórico deslizante para "desfazer"/"pega a versão N"). Não há
 * mais limite de versões: as mais antigas saem do histórico, a conversa continua.
 */
export const MAX_HISTORICO = 15;
/** Janela em que o último post do cliente ainda é o assunto da conversa. */
const LAST_POST_WINDOW_MS = 72 * 60 * 60 * 1000;
/** Espera entre a imagem e o convite, para a arte chegar primeiro no aparelho. */
const IMAGE_DELIVERY_DELAY_MS = 3_000;
/** O "ouvindo seu áudio" só é enviado se a transcrição demorar mais que isto. */
/**
 * Confirmação de andamento ("já estou ajustando…") só sai se o trabalho passar disto: no caso
 * comum a arte chega antes e o cliente vê só o "digitando…" e a resposta, sem aviso colado nela.
 */
const ACK_DELAY_MS = 6_000;
/** O bot falou há menos que isto: uma nova saudação não repete "Oi". */
const CONVERSA_ATIVA_MS = 30 * 60 * 1000;
/** Mensagens com menos que isto de intervalo viram um pedido só (teto: MAX_ESPERA_LOTE_MS). */
export const JANELA_LOTE_MS = JANELAS_LOTE.texto;
const MAX_ESPERA_LOTE_MS = JANELAS_LOTE.teto;
/**
 * Estados em que o último post ainda pode ser ajustado (refeito como nova versão). Aprovado e
 * publicado ficam de fora: um ajuste visual depois disso vira um post novo.
 */
const REVISABLE: PostStatus[] = ["aguardando_aprovacao", "cancelado", "descartado"];

/** Botões enviados pelo bot (o id volta no webhook). */
const BOTAO = {
  aprovarArte: { id: "aprovar_arte", title: "✅ Aprovar arte" },
  ajustar: { id: "ajustar", title: "✏️ Ajustar" },
  aprovarFinal: { id: "aprovar_final", title: "✅ Aprovar" },
  novaLegenda: { id: "nova_legenda", title: "✍️ Outra legenda" },
  opcao1: { id: "opcao_1", title: "1️⃣ Quero a 1" },
  opcao2: { id: "opcao_2", title: "2️⃣ Quero a 2" },
  girarFoto: { id: "girar_foto", title: "🔄 Girar a foto" },
  gerarDireto: { id: "gerar_direto", title: "⚡ Gerar direto" },
} as const;

/** Briefing relâmpago vale por 3 h: depois disso a próxima mensagem é um pedido novo. */
const BRIEFING_TTL_MS = 3 * 60 * 60 * 1000;

type Brand = Awaited<ReturnType<typeof getBrandIdentity>>;

interface Ctx {
  /** Telefone do cliente (wa_id). */
  to: string;
  phoneNumberId: string | undefined;
  /** Como o bot chama quem fala: pelo papel (dona/admin) ou o 1º nome do perfil do WhatsApp (null = sem nome). */
  nome: string | null;
  /** Papel de quem fala (proprietária do estúdio ou administrador/desenvolvedor). */
  remetente: Remetente;
  tag: string;
  conv: Conversation;
  /** Já foi agendada a confirmação de andamento ("recebi", "já estou ajustando")? */
  acked: boolean;
  /** Confirmação agendada (cancelada se a resposta sair antes) ou em envio. */
  ackTimer?: ReturnType<typeof setTimeout>;
  ackEnvio?: Promise<void>;
  brand?: Brand;
  /** A cliente já disse "🎨 É post": este pedido não passa de novo pela agenda. */
  semAgenda?: boolean;
}

interface LatestPost {
  id: string;
  status: PostStatus;
  createdAt: string;
  state: PostState;
}

interface Entrada {
  message: WhatsAppMessage;
  phoneNumberId: string | undefined;
  profileName?: string;
  remetente: Remetente;
}

const elapsed = (start: number) => `${Date.now() - start}ms`;

// ---------------------------------------------------------------------------
// Entrada: idempotência + lote por cliente
// ---------------------------------------------------------------------------

/** IDs recentes já tratados neste processo (a Meta reenvia eventos). */
const recentIds = new Set<string>();
function seenRecently(id: string): boolean {
  if (recentIds.has(id)) return true;
  recentIds.add(id);
  if (recentIds.size > 500) recentIds.delete(recentIds.values().next().value!);
  return false;
}

const SUPORTADOS = new Set(["text", "audio", "image", "interactive", "button"]);
const lotes = createBatcher<Entrada>(processarLote, { janelaMs: JANELA_LOTE_MS, maxEsperaMs: MAX_ESPERA_LOTE_MS });

export async function handleIncomingMessage(
  message: WhatsAppMessage,
  phoneNumberId: string | undefined,
  /** Nome do perfil do WhatsApp (contacts[].profile.name do webhook). */
  profileName?: string,
): Promise<void> {
  const tag = `[whatsapp] ${message.type} ${message.id} de ${finalDoTelefone(message.from)}`;
  console.log(`${tag}: 4) mensagem recebida`);
  if (!SUPORTADOS.has(message.type)) {
    console.log(`${tag}: tipo ainda não suportado — ignorado`);
    return;
  }
  // Lista fechada: só a proprietária (Kit da marca / WhatsApp de aviso) e os admins do ambiente.
  // Número desconhecido não recebe resposta nem tem mídia baixada ou gravada.
  const remetente = await quemEstaFalando(message.from, profileName);
  if (!remetente) {
    console.warn(`[whatsapp] ${message.type} ${message.id} de ${finalDoTelefone(message.from)}: número NÃO autorizado — ignorado`);
    return;
  }
  if (seenRecently(message.id)) {
    console.log(`${tag}: já processada neste processo — ignorada`);
    return;
  }
  // Idempotência durável (vale entre reinícios e instâncias): reenvio da Meta não gera 2ª resposta.
  if (!(await claimMessage(message.id, { de: message.from, tipo: message.type }))) {
    console.log(`${tag}: message_id já recebido antes (reenvio da Meta) — ignorada`);
    return;
  }
  // Foto sem legenda espera ~6 s: o "usa essa foto" / áudio que vem logo depois entra no mesmo turno.
  const { janelaMs, maxEsperaMs } = janelaDaMensagem(message as { type: string; image?: { caption?: string } });
  if (lotes.pendentes(message.from)) console.log(`${tag}: junta-se às mensagens anteriores (mesmo pedido)`);
  else if (janelaMs > JANELA_LOTE_MS) console.log(`${tag}: foto sem legenda — aguardo ${janelaMs / 1000}s por um texto/áudio junto`);
  await lotes.adicionar(message.from, { message, phoneNumberId, profileName, remetente }, janelaMs, maxEsperaMs);
}

/**
 * Foto da cliente que chegou DEITADA de verdade: anota para oferecer girar. Ser mais larga que alta não
 * basta — close das duas sobrancelhas/olhos é tirado na horizontal de propósito. Só com sinal real
 * (a checagem de visão vê o rosto/olho de lado, com confiança alta) a arte oferece o giro.
 */
async function marcarSeDeitada(ctx: Ctx, url: string, data: ArrayBuffer): Promise<void> {
  if (!(await fotoPareceDeitada(data))) return;
  const giro = await giroParaFicarEmPe(Buffer.from(data));
  if (giro === 0) {
    console.log(`${ctx.tag}:    foto na horizontal, mas em pé (paisagem de propósito) — sem aviso de girar; entra inteira na largura`);
    return;
  }
  console.log(`${ctx.tag}:    a foto está deitada (visão: girar ${giro}°) — a arte vai oferecer girar`);
  ctx.conv.fotosDeitadas = [...(ctx.conv.fotosDeitadas ?? []).filter((u) => u !== url), url].slice(-5);
}

/** Id do botão tocado (resposta interativa ou botão de template), ou null. */
function botaoTocado(m: WhatsAppMessage): { id: string; titulo: string } | null {
  if (m.type === "interactive") {
    const r = m.interactive.button_reply ?? m.interactive.list_reply;
    return r ? { id: r.id, titulo: r.title } : null;
  }
  if (m.type === "button") return { id: m.button.payload ?? m.button.text ?? "", titulo: m.button.text ?? "" };
  return null;
}

/** Processa um lote de mensagens do mesmo cliente como um único pedido. */
async function processarLote(telefone: string, itens: Entrada[]): Promise<void> {
  const ultimo = itens[itens.length - 1];
  const tag = `[whatsapp] lote ${itens.map((i) => i.message.id.slice(-6)).join("+")} de ${finalDoTelefone(telefone)}`;
  if (itens.length > 1) console.log(`${tag}: ${itens.length} mensagens em sequência — tratadas como um pedido`);
  // "digitando…" para o cliente enquanto o bot trabalha (não bloqueia).
  void sendTypingIndicator(ultimo.message.id, { phoneNumberId: ultimo.phoneNumberId });

  let ctx: Ctx | null = null;
  try {
    const conv = await loadConversation(telefone);
    const novos = itens.filter((i) => !conv.processadas.includes(i.message.id));
    if (novos.length === 0) {
      console.log(`${tag}: já processado — ignorado`);
      return;
    }
    const perfil = itens.find((i) => i.profileName)?.profileName;
    const { remetente } = ultimo;
    // Nome pelo papel (dona = nome do Kit da marca; admin = WHATSAPP_ADMIN_NAME); perfil do WhatsApp só como reserva.
    ctx = { to: telefone, phoneNumberId: ultimo.phoneNumberId, nome: remetente.nome ?? firstName(perfil), remetente, tag, conv, acked: false };
    console.log(`${tag}: remetente = ${remetente.papel === "admin" ? "administrador/desenvolvedor" : "proprietária"} (${ctx.nome ?? "sem nome"})`);
    for (const i of novos) markHandled(conv, i.message.id);
    const mainId = novos[0].message.id;
    if (await createdPostFor(mainId)) {
      console.log(`${tag}: post já criado para esta mensagem — ignorado`);
      return;
    }

    const latest = await findLatestPost(telefone);
    if (latest) console.log(`${tag}: último post ${latest.id} (${latest.status}, v${latest.state.versao}, etapa ${latest.state.etapa ?? "arte"})`);

    // Monta o pedido: textos e transcrições em ordem, última foto e último botão.
    const textos: string[] = [];
    let foto: { data: ArrayBuffer; mimeType: string; id: string } | null = null;
    let botao: { id: string; titulo: string } | null = null;
    // Áudio não ganha aviso próprio ("ouvindo seu áudio…"): chegava fora de hora ou colado na
    // resposta. O "digitando…" já mostra que o bot está trabalhando.
    {
      for (const { message } of novos) {
        if (message.type === "text") textos.push(message.text.body.trim());
        else if (message.type === "audio") {
          const t = await transcribeIncomingAudio(message, ctx);
          if (t) textos.push(t);
        } else if (message.type === "image") {
          console.log(`${tag}: 5) baixando foto do cliente media_id=${message.image.id}`);
          const media = await downloadWhatsAppMedia(message.image.id);
          foto = { data: media.data, mimeType: media.mimeType, id: message.id };
          if (message.image.caption?.trim()) textos.push(message.image.caption.trim());
        } else {
          botao = botaoTocado(message) ?? botao;
        }
      }
    }

    // Resposta citando uma mensagem do bot (reply): o id da imagem citada identifica a arte.
    const citada = novos.map((i) => i.message.context?.id).filter((x): x is string => Boolean(x)).pop();
    if (citada) console.log(`${tag}: mensagem responde (cita) ${citada}`);

    if (botao && textos.length === 0 && !foto) {
      addTurn(conv, "cliente", `[botão] ${botao.titulo}`);
      return await tratarBotao(botao.id, mainId, latest, ctx);
    }
    if (botao?.id === BOTAO.aprovarArte.id || botao?.id === BOTAO.aprovarFinal.id) textos.unshift("aprovado");

    const text = await normalizeFor(ctx, textos.filter(Boolean).join("\n"));
    // "coloca a MINHA foto nesse estilo" com a foto junto: é a foto dela, não uma referência.
    if (foto && text && asksForReference(text) && !refersToOwnPhoto(text) && !citada) {
      const f: { data: ArrayBuffer; mimeType: string; id: string } = foto;
      addTurn(conv, "cliente", `[imagem de referência] ${text}`);
      console.log(`${tag}: imagem recebida como REFERÊNCIA de estilo — não entra na arte`);
      const leitura = await lerReferencia(f.data, f.mimeType, ctx);
      return await route(text, mainId, latest, ctx, undefined, leitura ? { leitura } : undefined);
    }
    if (foto) {
      const f: { data: ArrayBuffer; mimeType: string; id: string } = foto;
      addTurn(conv, "cliente", text ? `[foto] ${text}` : "[foto]");
      const pendente = latest?.status === "aguardando_aprovacao" ? latest : null;
      if (!text && agendaAbertaAtiva(conv)) {
        const fotoUrl = await saveClientPhoto(ctx.to, f.id, f.data, f.mimeType);
        ctx.conv.ultimaFoto = { url: fotoUrl, em: new Date().toISOString() };
        console.log(`${tag}: foto com a arte de agenda aberta em aprovação — vira o fundo`);
        await tratarAgendaAberta("", ctx, fotoUrl);
        return;
      }
      if (!text && !pendente) {
        const url = await savePendingPhoto(ctx.to, f.data, f.mimeType);
        console.log(`${tag}: foto guardada como pendente para o próximo pedido — ${semTelefone(url)}`);
        await marcarSeDeitada(ctx, url, f.data);
        await reply(ctx, MSG.fotoGuardada);
        return;
      }
      const fotoUrl = await saveClientPhoto(ctx.to, f.id, f.data, f.mimeType);
      console.log(`${tag}: foto salva no Storage — ${semTelefone(fotoUrl)}`);
      ctx.conv.ultimaFoto = { url: fotoUrl, em: new Date().toISOString() };
      await marcarSeDeitada(ctx, fotoUrl, f.data);
      if (!text) {
        // Foto sem legenda com arte em andamento: refaz a arte com ela (sem GPT).
        await ack(ctx, MSG.usandoFoto(ctx.nome));
        return await revisePost(pendente!, semAcoes(), { pedido: "Usar a foto enviada.", messageId: mainId, fotoUrl }, ctx);
      }
      return await route(text, mainId, latest, ctx, fotoUrl, undefined, citada);
    }
    if (!text) {
      console.warn(`${tag}: lote sem conteúdo — ignorado`);
      return;
    }
    console.log(`${tag}: pedido: ${conteudo(text)}`);
    addTurn(conv, "cliente", text);
    await route(text, mainId, latest, ctx, undefined, undefined, citada);
  } catch (error) {
    console.error(`${tag}: falha no processamento:`, error);
    if (ctx) await reply(ctx, MSG.falhaGeracao);
    // Falhou antes de montar o contexto (ex.: Storage fora do ar): sem isto a mensagem sumiria sem resposta.
    else await sendWhatsAppText(ultimo.message.from, MSG.falhaGeracao, { phoneNumberId: ultimo.phoneNumberId }).catch((e) => console.error(`${tag}: falha ao avisar do erro:`, e));
  } finally {
    if (ctx) await calarAck(ctx);
    if (ctx) await saveConversation(ctx.conv).catch((e) => console.error(`${tag}: falha ao salvar a conversa:`, e));
  }
}

/** ✅ Confirmar / ❌ Cancelar / 📅 Agenda do dia do aviso da vitrine (Supabase, idempotente). */
async function tratarBotaoDaAgenda(b: BotaoAgenda, ctx: Ctx, latest: LatestPost | null = null, messageId = ""): Promise<void> {
  console.log(`${ctx.tag}: botão da agenda ${b.acao}`);
  if (b.acao === "eh_post") {
    // "🎨 É post": a mensagem guardada segue para o fluxo de posts (sem passar de novo pela agenda).
    const p = ctx.conv.agendaPendente;
    ctx.conv.agendaPendente = undefined;
    if (p?.tipo !== "desempate") return reply(ctx, MSG.nadaPendente);
    console.log(`${ctx.tag}:    desempate: é POST — ${conteudo(p.texto)}`);
    ctx.semAgenda = true;
    return route(p.texto, messageId, latest, ctx);
  }
  try {
    ctx.conv.agendaEm = new Date().toISOString();
    if (b.acao === "sim" || b.acao === "nao" || b.acao === "escolher_concluir" || b.acao === "escolher_cancelar" || b.acao === "eh_agenda" || b.acao === "remarcar") {
      const r = await responderAgenda({ botao: b, de: ctx.to, conv: ctx.conv, postEmAndamento: postEmAndamento(latest, ctx) });
      return enviarAgenda(ctx, r ?? []);
    }
    const r = b.acao === "confirmar" ? await confirmarPeloBot(b.id, ctx.to)
      : b.acao === "cancelar" ? await cancelarPeloBot(b.id, ctx.to)
      : b.acao === "dia" ? await agendaDoDiaPeloBot(b.dia, ctx.to)
      : { texto: MSG.nadaPendente };
    console.log(`${ctx.tag}:    agenda → ${conteudo(r.texto.split("\n")[0])}`);
    // Depois de confirmar/cancelar, a agenda daquele dia fica a 1 toque.
    if (b.acao !== "dia" && r.dia) {
      await reply(ctx, r.texto);
      return replyButtons(ctx, "Quer ver como ficou o dia?", [BOTOES_AGENDA.dia(r.dia)]);
    }
    return reply(ctx, r.texto);
  } catch (e) {
    console.error(`${ctx.tag}:    falha na agenda:`, e);
    return reply(ctx, "Não consegui acessar a agenda agora 😕 Tente de novo em instantes ou ajuste pelo painel.");
  }
}

/** Há arte/legenda aguardando aprovação ou briefing relâmpago aberto (que a agenda não pode perder)? */
function postEmAndamento(latest: LatestPost | null, ctx: Ctx): boolean {
  const b = ctx.conv.briefingPendente;
  return latest?.status === "aguardando_aprovacao" || Boolean(b && Date.now() - Date.parse(b.em) < BRIEFING_TTL_MS);
}

/** Respostas da agenda (texto, ou texto + botões; corpo interativo até 1024 caracteres). */
async function enviarAgenda(ctx: Ctx, respostas: RespostaBot[]): Promise<void> {
  for (const r of respostas) {
    if (!r.botoes?.length) await reply(ctx, r.texto);
    else if (r.texto.length <= 1000) await replyButtons(ctx, r.texto, r.botoes);
    else {
      await reply(ctx, r.texto);
      await replyButtons(ctx, "Escolha 👇", r.botoes);
    }
  }
}

/**
 * Blindagem Agenda ≠ Post: pedidos de agenda (texto ou áudio) são atendidos AQUI, antes de qualquer
 * criação/edição de post, briefing ou extractPostData — e sem tocar no rascunho em andamento.
 * true = era agenda (já respondido).
 */
async function tentarAgenda(text: string, latest: LatestPost | null, ctx: Ctx): Promise<boolean> {
  try {
    const r = await responderAgenda({ texto: text, de: ctx.to, conv: ctx.conv, postEmAndamento: postEmAndamento(latest, ctx), permitirGPT: true });
    if (!r) return false;
    console.log(`${ctx.tag}: pedido de AGENDA — respondido sem mexer no post (${conteudo(r.map((x) => x.texto.split("\n")[0]).join(" | "))})`);
    await enviarAgenda(ctx, r);
    return true;
  } catch (e) {
    console.error(`${ctx.tag}:    falha na agenda:`, e);
    if (!lerComandoAgenda(text)) return false;
    await reply(ctx, "Não consegui acessar a agenda agora 😕 Tente de novo em instantes ou ajuste pelo painel.");
    return true;
  }
}

/** Ponte do fluxo de agenda aberta com o envio do bot. */
function canalAgendaAberta(ctx: Ctx): CanalAgendaAberta {
  return {
    conv: ctx.conv,
    tag: ctx.tag,
    texto: (msg) => reply(ctx, msg),
    botoes: (msg, botoes) => replyButtons(ctx, msg, botoes),
    imagem: async (url, legenda) => {
      await calarAck(ctx);
      await sendWhatsAppImage(ctx.to, url, { phoneNumberId: ctx.phoneNumberId, caption: legenda });
      addTurn(ctx.conv, "bot", `[arte agenda aberta] ${legenda}`);
      await new Promise((r) => setTimeout(r, IMAGE_DELIVERY_DELAY_MS));
    },
    marca: () => brandFor(ctx),
  };
}

/** Pedido de arte de agenda aberta (novo) ou ajuste/aprovação da que está em aprovação. true = tratado. */
async function tratarAgendaAberta(text: string, ctx: Ctx, fotoUrl?: string): Promise<boolean> {
  const hoje = hojeISO();
  const pedido = text ? lerPedidoAgendaAberta(text, hoje) : null;
  try {
    if (pedido) {
      console.log(`${ctx.tag}: pedido de ARTE de agenda aberta: ${conteudo(pedido)}`);
      await ack(ctx, "Vou olhar seus horários livres e montar a arte ✨");
      await iniciarAgendaAberta(pedido, canalAgendaAberta(ctx), fotoUrl);
      return true;
    }
    return await tratarMensagemAgendaAberta(text, fotoUrl, canalAgendaAberta(ctx), hoje);
  } catch (e) {
    console.error(`${ctx.tag}: falha na arte de agenda aberta:`, e);
    if (!pedido && !agendaAbertaAtiva(ctx.conv)) return false;
    await reply(ctx, "Não consegui montar a arte da agenda agora 😕 Tente de novo em instantes.");
    return true;
  }
}

const semAcoes = (): Interpretacao => ({ intencao: "editar", resposta: "", acoes: [], naoSuportado: [], insatisfeito: false });

async function tratarBotao(id: string, messageId: string, latest: LatestPost | null, ctx: Ctx): Promise<void> {
  // Botões da agenda (aviso de novo agendamento da vitrine): nunca mexem no post em andamento.
  const agenda = botaoDaAgenda(id);
  if (agenda) return tratarBotaoDaAgenda(agenda, ctx, latest, messageId);
  if (id.startsWith("aa_")) return botaoAgendaAberta(id, canalAgendaAberta(ctx));
  const pendente = latest?.status === "aguardando_aprovacao" ? latest : null;
  const etapa = pendente?.state.etapa ?? "arte";
  console.log(`${ctx.tag}: botão "${id}" (etapa ${pendente ? etapa : "sem arte pendente"})`);
  switch (id) {
    case BOTAO.aprovarArte.id:
      if (!pendente) return reply(ctx, MSG.nadaPendente);
      if (etapa === "legenda") return reply(ctx, MSG.arteJaAprovada);
      return finalizarArte(pendente, messageId, ctx);
    case BOTAO.aprovarFinal.id:
      if (!pendente) return reply(ctx, MSG.nadaPendente);
      if (etapa === "arte") return finalizarArte(pendente, messageId, ctx);
      return approvePost(pendente, messageId, ctx);
    case BOTAO.novaLegenda.id:
      addTurn(ctx.conv, "cliente", "escreve outra legenda, com outra abordagem");
      return route("escreve outra legenda, com outra abordagem", messageId, latest, ctx);
    case BOTAO.opcao1.id:
    case BOTAO.opcao2.id:
      if (!pendente) return reply(ctx, MSG.nadaPendente);
      if (etapa === "legenda") return reply(ctx, MSG.arteJaAprovada);
      return escolherOpcao(pendente, id === BOTAO.opcao2.id ? 2 : 1, messageId, ctx);
    case BOTAO.gerarDireto.id: {
      const b = ctx.conv.briefingPendente;
      if (!b) return reply(ctx, MSG.nadaPendente);
      ctx.conv.briefingPendente = undefined;
      console.log(`${ctx.tag}: briefing relâmpago pulado (⚡ Gerar direto) — gerando com o pedido inicial`);
      return startNewPost(b.texto, messageId, latest, ctx, undefined, undefined, { semBriefing: true });
    }
    case BOTAO.girarFoto.id:
      addTurn(ctx.conv, "cliente", "gira a foto");
      return route("gira a foto", messageId, latest, ctx);
    case BOTAO.ajustar.id:
    default:
      return reply(ctx, MSG.comoAjustar);
  }
}

/**
 * Torna a opção escolhida a versão atual do post (a 2 assume o estilo e a imagem dela). Sem a
 * opção 2 em aberto (já ajustada ou aprovada), fica a versão atual.
 */
async function aplicarOpcao(pendente: LatestPost, opcao: 1 | 2, ctx: Ctx): Promise<void> {
  const valida = temOpcaoAberta(pendente.state);
  const st = comOpcaoEscolhida(pendente.state, valida ? opcao : 1);
  console.log(`${ctx.tag}: opção ${opcao} escolhida${valida ? "" : " (opção 2 não está mais em aberto — fica a versão atual)"} — estilo ${st.layoutStyle}`);
  pendente.state = st;
  await savePostState(st);
  if (valida && opcao === 2 && st.imageUrl) await updatePost(st.postId, { image_url: st.imageUrl });
}

/** Escolha sem ajuste: a opção vira a arte e já está aprovada (segue para a legenda). */
async function escolherOpcao(pendente: LatestPost, opcao: 1 | 2, messageId: string, ctx: Ctx): Promise<void> {
  await aplicarOpcao(pendente, opcao, ctx);
  return finalizarArte(pendente, messageId, ctx);
}

// ---------------------------------------------------------------------------
// Roteamento
// ---------------------------------------------------------------------------

/** Decide o que fazer com um pedido (texto, transcrição ou legenda de foto). */
async function route(
  text: string,
  messageId: string,
  latest: LatestPost | null,
  ctx: Ctx,
  fotoUrl?: string,
  referencia?: ReferenciaRecebida,
  /** wamid da mensagem que a cliente citou (reply), se citou. */
  citada?: string,
): Promise<void> {
  // Agenda primeiro (consulta, marcar, concluir, cancelar, bloquear): nunca vira post, e o briefing
  // ou a arte em andamento ficam exatamente como estavam.
  // Exceção: com arte/legenda em aprovação, frase de EDIÇÃO de texto ("coloque que os horários da semana
  // estão disponíveis no link da bio") é do editor do post — só comando inequívoco de agenda interrompe.
  // Story/post de AGENDA ABERTA (arte com os horários livres reais) e os ajustes dele: antes da
  // agenda em texto, que continua respondendo as consultas puras ("quais meus horários de amanhã?").
  if (!referencia && (await tratarAgendaAberta(text, ctx, fotoUrl))) return;
  const edicaoDoPost = edicaoDoPostAntesDaAgenda(text, postEmAndamento(latest, ctx));
  if (edicaoDoPost) console.log(`${ctx.tag}: edição do post em andamento → editor (a agenda não lê esta frase)`);
  if (!ctx.semAgenda && !edicaoDoPost && !fotoUrl && !referencia && (await tentarAgenda(text, latest, ctx))) return;
  // Briefing relâmpago em aberto: esta mensagem é a resposta (ou "pode gerar assim").
  const briefing = ctx.conv.briefingPendente;
  if (briefing) {
    ctx.conv.briefingPendente = undefined;
    if (Date.now() - Date.parse(briefing.em) < BRIEFING_TTL_MS && !referencia) {
      if (pulaBriefing(text) || isApprovalCommand(text)) {
        console.log(`${ctx.tag}: briefing relâmpago pulado (${conteudo(text)}) — gerando com o pedido inicial`);
        return startNewPost(briefing.texto, messageId, latest, ctx, fotoUrl, undefined, { semBriefing: true });
      }
      const mesclado = mesclarBriefing(briefing.texto, text, (await brandFor(ctx)).endereco);
      console.log(`${ctx.tag}: resposta do briefing relâmpago mesclada ao pedido: ${conteudo(mesclado)}`);
      return startNewPost(mesclado, messageId, latest, ctx, fotoUrl, undefined, { semBriefing: true });
    }
  }
  const pendente = latest?.status === "aguardando_aprovacao" ? latest : null;
  // Citou uma arte do próprio bot (opção 1/2 ou uma versão): ela aponta para AQUELA arte.
  const arte = latest ? arteCitada(latest.state, citada) : null;
  if (arte) console.log(`${ctx.tag}: citou a arte v${arte.versao}${arte.opcao ? ` (opção ${arte.opcao})` : ""} — estilo ${arte.snapshot.layoutStyle}`);
  // Citou uma das 2 opções ainda em aberto: "essa", "quero essa", "aprovado" = escolher ESSA.
  if (arte?.opcao && pendente && !fotoUrl && temOpcaoAberta(pendente.state)) {
    if (isApprovalCommand(text) || /^(quero|gostei|amei|prefiro|fico com|pode ser|vou de)?\s*(d?ess[ae]|d?est[ae])(\s+(aqui|mesmo|mesma|ai))?$/.test(normalizeText(text))) {
      return escolherOpcao(pendente, arte.opcao, messageId, ctx);
    }
    await aplicarOpcao(pendente, arte.opcao, ctx);
  }
  // Reply citando uma versão ANTERIOR ("refaça esse no formato stories" citando a v4): o pedido é
  // aplicado sobre o snapshot COMPLETO daquela versão (foto, giro, enquadramento, direção, estilo,
  // textos e benefícios) — nunca sobre a versão mais recente.
  const citouAnterior = arte && latest && REVISABLE.includes(latest.status) && arte.versao !== latest.state.versao ? arte : null;
  const restaurarVersao = citouAnterior ? { versao: citouAnterior.versao, campos: estadoDaArteCitada(citouAnterior.snapshot) } : undefined;
  if (restaurarVersao) console.log(`${ctx.tag}:    o pedido parte da versão ${restaurarVersao.versao} citada (snapshot completo)`);
  // Arte do bot citada + "nesse estilo" / "com a minha foto": restaura o visual DELA (estilo,
  // disposição, paleta, cores) — nunca é imagem de referência externa nem descarta a foto dela.
  const restaurar = !restaurarVersao && arte && (apontaParaArte(text) || refersToOwnPhoto(text)) ? visualDaArte(arte.snapshot) : undefined;
  if (arte && !fotoUrl && refersToOwnPhoto(text) && latest) {
    fotoUrl = fotoPropriaConhecida(latest.state, fotoRecente(ctx)) ?? undefined;
    if (fotoUrl) console.log(`${ctx.tag}:    usando a foto da cliente já conhecida — ${semTelefone(fotoUrl)}`);
  }
  // Foto + "usa essa foto" no mesmo lote, ou o texto chegando depois de a arte já ter saído com a
  // foto recém-enviada: nunca "não entendi" nem uma troca de foto redundante.
  const usarEssa = pendente && !arte ? pedidoDeUsarEssaFoto(text) : null;
  if (usarEssa && pendente) {
    if (fotoUrl) {
      if (!usarEssa.resto) {
        console.log(`${ctx.tag}: foto + "usa essa foto" no mesmo turno — aplicando a foto`);
        return revisePost(pendente, semAcoes(), { pedido: text, messageId, fotoUrl }, ctx);
      }
      text = usarEssa.resto;
    } else if (fotoRecenteJaNaArte(pendente.state, ctx.conv.ultimaFoto)) {
      if (!usarEssa.resto) {
        console.log(`${ctx.tag}: "usa essa foto" depois de a foto já estar na arte (v${pendente.state.versao}) — só confirmo`);
        await savePostState(markProcessed(pendente.state, messageId));
        return reply(ctx, MSG.fotoJaAplicada(pendente.state.versao));
      }
      console.log(`${ctx.tag}: "usa essa foto" redundante (a foto já está na arte) — sigo só com: ${conteudo(usarEssa.resto)}`);
      text = usarEssa.resto;
    }
  }

  // "usa a foto da opção 2 na opção 1": a foto (e o recorte) daquela opção — nunca sortear do banco.
  let trazerFoto: TrazerFoto | undefined;
  const daOutra = pendente && !fotoUrl && !referencia ? pedidoFotoDaOutraOpcao(text) : null;
  if (daOutra && pendente) {
    const origem = fotoDaOpcao(pendente.state, daOutra.de);
    if (origem) {
      if (temOpcaoAberta(pendente.state)) await aplicarOpcao(pendente, daOutra.para, ctx);
      const st = pendente.state;
      const mesma = origem.fotoUrl === st.fotoUrl && origem.fotoPropria === st.fotoPropria;
      trazerFoto = {
        de: daOutra.de,
        mesma,
        campos: mesma
          ? { enquadramento: origem.enquadramento }
          : { fotoUrl: origem.fotoUrl, fotoPropria: origem.fotoPropria, fotoSeed: origem.fotoSeed, enquadramento: origem.enquadramento },
      };
      console.log(`${ctx.tag}: foto da opção ${daOutra.de} na opção ${daOutra.para}${mesma ? " (já é a mesma foto — trago o enquadramento)" : ` — ${semTelefone(origem.fotoUrl)}`}`);
    }
  }

  // Tema da data comemorativa: "tema natalino", "usa as cores de Natal", "pode mudar tudo" (depois
  // de falar das cores da data) e "volta para as cores da marca" — a paleta inteira de uma vez.
  const anteriores = recentTurns(ctx.conv).filter((t) => t.de === "cliente").slice(0, -1).slice(-3).map((t) => t.texto);
  // Pedido de post novo nesse estilo ("faz um post de Natal nesse estilo") é referência, não ajuste do tema.
  const sazonal = pendente && !referencia && !asksForReference(text) ? pedidoSazonal(text, anteriores, pendente.state.sazonal) : null;
  if (sazonal && pendente) {
    console.log(`${ctx.tag}: tema sazonal: ${JSON.stringify(sazonal)}`);
    if (soPedidoSazonal(text) && !fotoUrl && !trazerFoto) return revisePost(pendente, semAcoes(), { pedido: text, messageId, sazonal }, ctx);
  }

  // "faz nesse estilo" depois de mandar a imagem sozinha: a imagem guardada é a referência.
  // Não vale quando ela citou uma arte do bot ou fala da PRÓPRIA foto ("coloca a minha foto nesse estilo").
  if (!fotoUrl && !referencia && !arte && !refersToOwnPhoto(text) && asksForReference(text)) {
    referencia = await referenciaGuardada(latest, ctx);
    if (!referencia) console.log(`${ctx.tag}: pedido de referência sem imagem recente`);
  }

  // Primeira arte em 2 opções: "1", "a segunda", "fico com a 2, mas com fundo claro".
  if (pendente && !fotoUrl && !referencia && temOpcaoAberta(pendente.state)) {
    const escolha = escolhaDeOpcao(text);
    if (escolha && !escolha.resto) return escolherOpcao(pendente, escolha.opcao, messageId, ctx);
    if (escolha) {
      console.log(`${ctx.tag}: opção ${escolha.opcao} escolhida com ajuste junto: ${conteudo(escolha.resto)}`);
      await aplicarOpcao(pendente, escolha.opcao, ctx);
      await ack(ctx, MSG.opcaoEscolhida(escolha.opcao));
      text = escolha.resto;
    }
  }

  // "Aprovado"/"essa" citando uma versão anterior: volta àquela versão inteira (para aprovar a certa).
  if (restaurarVersao && latest && !fotoUrl && isApprovalCommand(text)) {
    return revisePost(latest, semAcoes(), { pedido: text, messageId, restaurarVersao }, ctx);
  }
  // Atalhos sem GPT: respostas instantâneas para os casos inequívocos.
  if (!fotoUrl && isApprovalCommand(text)) return aprovar(pendente, messageId, ctx);
  if (!fotoUrl && isGreeting(text)) return saudar(pendente, ctx);

  // Resposta curta ao ajuste anterior ("A cor do título" depois de "usa as cores da logo"):
  // vira o pedido completo, para não cair em "não entendi".
  const completo = pendente && !fotoUrl && !referencia ? completarComAjusteAnterior(text, ctx.conv.ajusteEmAberto, pendente.id) : null;
  if (completo) {
    console.log(`${ctx.tag}: resposta curta completada com o ajuste anterior: ${conteudo(text)} → ${conteudo(completo)}`);
    text = completo;
  }
  // Digitação rápida logo depois de um ajuste de posição ("sua só mais um pouquinho" depois de
  // "suba a foto"; "mais um pouquinho"): lido pelo contexto imediato, nunca "não entendi".
  const digitado = pendente?.state.fotoUrl && !fotoUrl ? corrigirDigitacaoDePosicao(text, anteriores[anteriores.length - 1]) : null;
  if (digitado) {
    console.log(`${ctx.tag}: digitação lida pelo contexto do ajuste anterior: ${conteudo(text)} → ${conteudo(digitado)}`);
    text = digitado;
  }

  // "Agora cria um para storie" logo depois de aprovar um post: o story HERDA o post aprovado (tema,
  // foto, procedimento, benefícios e CTA) — nunca um tema sorteado (curso inventado, foto de cílios).
  const arteAprovada = latest && (latest.status === "aprovado" || latest.status === "publicado" ||
    (latest.status === "aguardando_aprovacao" && latest.state.etapa === "legenda" && latest.state.formato !== "story"));
  if (!fotoUrl && !referencia && latest && arteAprovada && pedeStoryDoPostAprovado(text)) {
    console.log(`${ctx.tag}: story do post recém-aprovado ${latest.id} — herdando o tema`);
    return startNewPost(text, messageId, latest, ctx, undefined, undefined, { semBriefing: true, base: latest.state });
  }
  // Story em ajuste + "no mesmo tema do brow lamination que você fez o post": refaz a partir do aprovado.
  if (!fotoUrl && !referencia && pendente?.state.formato === "story" && pedeMesmoTemaDoPost(text)) {
    const aprovado = await findLatestApprovedPost(ctx.to, pendente.id);
    if (aprovado) {
      console.log(`${ctx.tag}: "mesmo tema do post" — refazendo o story a partir do aprovado ${aprovado.id}`);
      return startNewPost(text, messageId, latest, ctx, undefined, undefined, { semBriefing: true, base: aprovado.state });
    }
  }

  console.log(`${ctx.tag}: 7) interpretando com GPT-4o-mini…`);
  const t = Date.now();
  const interp = await interpretMessage({
    mensagem: text,
    historico: recentTurns(ctx.conv).slice(0, -1), // a última fala é a própria mensagem
    estado: latest ? { ...estadoPara(latest, designFor(latest.state, await brandFor(ctx)), coresDaMarca(await brandFor(ctx))), versoes: resumoDasVersoes(latest.state, await brandFor(ctx)), versaoAtual: latest.state.versao } : null,
    enviouFoto: Boolean(fotoUrl),
    remetente: { ...ctx.remetente, nome: ctx.nome },
  });
  let { intencao } = interp;
  // Referência de estilo é sempre um pedido de arte: ajuste do post em andamento ou post novo.
  if (referencia && intencao !== "editar" && intencao !== "novo_post") intencao = pendente ? "editar" : "novo_post";
  // "Aprovar" com pedido de mudança junto é ajuste: aprovar descartaria o pedido (e mandaria a
  // legenda antes da hora). Só "aprova e deixa a legenda curta" na etapa da arte segue aprovando,
  // com o pedido de legenda anotado para a legenda final.
  if (intencao === "aprovar" && interp.acoes.length) {
    const soLegenda = interp.acoes.every((a) => a.tipo === "legenda");
    const aprovouDeFato = /\b(aprov|pode (postar|publicar|seguir|mandar)|manda a legenda|ficou (otimo|perfeito|lindo))/.test(
      text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""),
    );
    if (!(soLegenda && aprovouDeFato)) intencao = "editar";
    else if (pendente && (pendente.state.etapa ?? "arte") === "arte") {
      const draft = { ...pendente.state, instrucoesLegenda: [...(pendente.state.instrucoesLegenda ?? [])] };
      const marca = await brandFor(ctx);
      aplicarAcoes(interp.acoes, { draft, atual: pendente.state, marca: { logoScale: marca.logoScale, variantes: marca.variantesPaleta, fotosDoEstudio: contarFotosComFundo(marca) } });
      pendente.state = draft;
    }
  }
  // Pedido completado com o ajuste anterior, ou cores da logo num elemento da arte: é ajuste.
  const conversaSolta = intencao === "conversa" || intencao === "duvida" || intencao === "saudacao";
  if (pendente && ((completo && (conversaSolta || intencao === "novo_post")) || (conversaSolta && pedeCoresDaMarca(text) && alvoCitado(text)))) {
    intencao = "editar";
  }
  // Correção/complemento do texto da arte confundida com conversa: é ajuste da arte.
  if ((intencao === "conversa" || intencao === "duvida") && pendente && !interp.naoSuportado.length &&
      looksLikeTextCorrection(text, pendente.state.dados.texto_destaque, pendente.state.dados.subtitulo)) {
    intencao = "editar";
  }
  // Citou uma arte do bot pedindo aquele visual (ou a foto dela nele), ou citou uma versão anterior:
  // é ajuste do post (a partir dela), não post novo nem conversa.
  if ((restaurar || restaurarVersao || (arte && fotoUrl)) && latest && REVISABLE.includes(latest.status) && intencao !== "aprovar" && intencao !== "cancelar") intencao = "editar";
  // "Tire os benefícios" / "coloque os benefícios" com uma arte em aprovação: sempre ajuste da arte.
  if (pendente && !fotoUrl && (pedidoTirarBeneficios(text) || pedidoDeBeneficios(text)) && intencao !== "aprovar" && intencao !== "cancelar" &&
      !(intencao === "novo_post" && pedeNovoPost(text))) intencao = "editar";
  // "faz de novo" / "outra versão" sobre um post recente é ajuste, mesmo se ele foi cancelado.
  if (intencao === "novo_post" && latest && REVISABLE.includes(latest.status) && isRedoRequest(text)) intencao = "editar";
  // "muda o estilo"/"o estilo" com arte em aprovação (Kit): é ajuste, nunca conversa/dúvida/não entendi.
  if (pendente && kitEditorialAtivo() && pedidoDeEstilo(text) && intencao !== "editar" && intencao !== "aprovar" && intencao !== "cancelar") {
    console.log(`${ctx.tag}: pedido genérico de outro visual → ajuste (era ${intencao})`);
    intencao = "editar";
  }
  // Lista numerada / várias linhas sobre a arte em aprovação ("O título: 1. … 5. …"): é ajuste do texto
  // da arte — nunca conversa, "não entendi" nem post novo (a não ser que ela peça um post novo).
  if (pendente && extrairLista(text) && (conversaSolta || (intencao === "novo_post" && !/\b(novo|outro|outra)\s+(post|arte)\b/i.test(text)))) {
    console.log(`${ctx.tag}: lista na mensagem com arte em aprovação → ajuste do texto da arte (era ${intencao})`);
    intencao = "editar";
  }
  // Foto da outra opção / tema da data sobre a arte em aprovação: é ajuste, nunca conversa.
  // Só "faz um post de Natal…" (pedido EXPLÍCITO de post novo) segue como post novo: "coloca as
  // cores do Dia dos Namorados" que o GPT leu como post novo é ajuste da arte em andamento.
  if ((trazerFoto || (sazonal && !(intencao === "novo_post" && pedeNovoPost(text)))) && pendente && intencao !== "aprovar" && intencao !== "cancelar") intencao = "editar";
  // "Mais para direita" / "sobe mais" com uma arte em aprovação: é enquadramento da foto, nunca conversa.
  if (pendente?.state.fotoUrl && !fotoUrl && pedidoDePosicaoFoto(text) && intencao !== "aprovar" && intencao !== "cancelar" && !(intencao === "novo_post" && pedeNovoPost(text))) intencao = "editar";
  // "Desce o degradê", "mais foto", "mostra as duas sobrancelhas", "tira o nome X", "não é sobre curso": ajuste da arte em andamento.
  if (pendente && !fotoUrl && (pedidoDeDivisao(text) || pedidoFotoInteira(text) || pedidoDeRemoverTexto(text, { kicker: pendente.state.direcao?.kicker, titulo: pendente.state.dados.texto_destaque })?.campo || naoESobreCurso(text)) &&
      intencao !== "aprovar" && intencao !== "cancelar" && !(intencao === "novo_post" && pedeNovoPost(text))) intencao = "editar";
  // "Deixa os cílios mais cheios" / "volta a imagem que tava" com uma arte em aprovação: o ajuste
  // responde com o aviso honesto (e devolve a foto anterior), nunca a conversa genérica.
  if (pendente && !fotoUrl && (pedidoVoltarFoto(text) || pedidoDeRetoqueNaFoto(text).length) && intencao !== "aprovar" && intencao !== "cancelar" &&
      !(intencao === "novo_post" && pedeNovoPost(text))) intencao = "editar";
  console.log(
    `${ctx.tag}: intenção=${interp.intencao}${intencao !== interp.intencao ? ` → ${intencao}` : ""} (${elapsed(t)}) ` +
      `ações=${JSON.stringify(interp.acoes)}${interp.naoSuportado.length ? ` não suportado=${JSON.stringify(interp.naoSuportado)}` : ""}`,
  );

  switch (intencao) {
    case "saudacao":
      if (fotoUrl) return keepPhotoForLater(fotoUrl, latest, messageId, ctx);
      return saudar(pendente, ctx);
    case "duvida":
    case "conversa":
      // Pediu algo que ainda não existe: resposta objetiva sobre o que dá e o que não dá.
      if (interp.naoSuportado.length) await reply(ctx, MSG.naoSuportado(interp.naoSuportado, false));
      else await reply(ctx, intencao === "duvida" ? MSG.duvida(interp.resposta) : interp.resposta || "😊");
      if (fotoUrl) await keepPhotoForLater(fotoUrl, latest, messageId, ctx, false);
      return;
    case "aprovar":
      return aprovar(pendente, messageId, ctx);
    case "cancelar":
      if (!pendente) return reply(ctx, MSG.nadaParaCancelar);
      await updatePost(pendente.id, { status: "cancelado" });
      await savePostState(markProcessed(pendente.state, messageId));
      return reply(ctx, MSG.cancelado);
    case "editar":
      if (latest && REVISABLE.includes(latest.status)) return revisePost(latest, interp, { pedido: text, messageId, fotoUrl, referencia, restaurar, restaurarVersao, trazerFoto, sazonal: sazonal ?? undefined }, ctx);
      // Post já aprovado: legenda ainda pode ser reescrita; mudança visual vira um post novo.
      if (latest && interp.acoes.length && interp.acoes.every((a) => a.tipo === "legenda")) {
        return reescreverLegendaAprovada(latest, interp.acoes, messageId, ctx);
      }
      return startNewPost(text, messageId, latest, ctx, fotoUrl, referencia);
    case "novo_post":
      return startNewPost(text, messageId, latest, ctx, fotoUrl, referencia);
  }
}

async function saudar(pendente: LatestPost | null, ctx: Ctx): Promise<void> {
  await reply(
    ctx,
    MSG.saudacao(ctx.nome, pendente ? captionCase(pendente.state.dados.texto_destaque) : null, !ctx.conv.tutorialVisto, botFalouHaPouco(ctx)),
  );
  ctx.conv.tutorialVisto = true;
}

async function aprovar(pendente: LatestPost | null, messageId: string, ctx: Ctx): Promise<void> {
  if (!pendente) return reply(ctx, MSG.nadaPendente);
  return (pendente.state.etapa ?? "arte") === "arte" ? finalizarArte(pendente, messageId, ctx) : approvePost(pendente, messageId, ctx);
}

async function startNewPost(
  text: string,
  messageId: string,
  latest: LatestPost | null,
  ctx: Ctx,
  fotoUrl?: string,
  referencia?: ReferenciaRecebida,
  opts: { semBriefing?: boolean; base?: PostState } = {},
): Promise<void> {
  // Post novo: a arte de agenda aberta em aprovação (se houver) deixa de valer.
  ctx.conv.agendaAberta = undefined;
  // Campanha Pro com pedido curto ("vamos fazer uma black friday do curso"): 1 mensagem leve com o que
  // falta + "⚡ Gerar direto". Post comum, pedido completo, foto ou referência: gera direto.
  if (!opts.semBriefing && !fotoUrl && !referencia) {
    const brand = await brandFor(ctx);
    const b = briefingRelampago(text, { cursos: brand.cursos, endereco: brand.endereco });
    if (b) {
      ctx.conv.briefingPendente = { texto: text, messageId, em: new Date().toISOString() };
      console.log(`${ctx.tag}: briefing relâmpago — pedido de campanha curto, perguntando: ${b.faltam.join(", ")}`);
      return replyButtons(ctx, MSG.briefingRelampago(b, brand.endereco), [BOTAO.gerarDireto]);
    }
  }
  // O post-base do story derivado (arte aprovada, legenda em aberto) não é descartado.
  if (latest?.status === "aguardando_aprovacao" && latest.id !== opts.base?.postId) {
    console.log(`${ctx.tag}: novo pedido — post ${latest.id} descartado`);
    await updatePost(latest.id, { status: "descartado" });
    await savePostState(markProcessed(latest.state, messageId));
  }
  await ack(ctx, MSG.recebido(ctx.nome));
  if (!fotoUrl && !referencia && refersToOwnPhoto(text)) fotoUrl = fotoRecente(ctx) ?? undefined;
  await createPost(
    { text, messageId, fotoUrl, referencia, base: opts.base, varianteAnterior: latest?.state.variantePaleta, composicaoAnterior: latest?.state.composicao, estiloAnterior: latest?.state.layoutStyle, ofertaAnterior: latest?.state.dados.acao_promocional ?? null, abordagemAnterior: latest?.state.abordagemLegenda },
    ctx,
  );
}

async function transcribeIncomingAudio(message: WhatsAppAudioMessage, ctx: Ctx): Promise<string | null> {
  const { tag } = ctx;
  console.log(`${tag}: 5) baixando áudio media_id=${message.audio.id} mime=${message.audio.mime_type}`);
  let t = Date.now();
  const [media, brand] = await Promise.all([downloadWhatsAppMedia(message.audio.id), brandFor(ctx)]);
  console.log(`${tag}: áudio baixado — ${media.data.byteLength} bytes, ${media.mimeType}, ${elapsed(t)}`);
  console.log(`${tag}: 6) transcrevendo com Whisper…`);
  t = Date.now();
  const transcript = await transcribeAudio(media.data, { mimeType: media.mimeType, vocabulario: brand.servicos });
  console.log(`${tag}: transcrição (${elapsed(t)}): ${conteudo(transcript)}`);
  return transcript.trim() || null;
}

/** Corrige termos do nicho ("sios" → "cílios") usando os serviços da marca. */
async function normalizeFor(ctx: Ctx, text: string): Promise<string> {
  if (!text) return text;
  const fixed = normalizeNicheTerms(text, (await brandFor(ctx)).servicos);
  if (fixed !== text) console.log(`${ctx.tag}: termos normalizados: ${conteudo(text)} → ${conteudo(fixed)}`);
  return fixed;
}

/** Foto que veio com uma mensagem que não é pedido: refaz a arte em andamento ou guarda para depois. */
async function keepPhotoForLater(fotoUrl: string, latest: LatestPost | null, messageId: string, ctx: Ctx, avisar = true): Promise<void> {
  if (latest && REVISABLE.includes(latest.status)) {
    await ack(ctx, MSG.usandoFoto(ctx.nome));
    return revisePost(latest, semAcoes(), { pedido: "Usar a foto enviada.", messageId, fotoUrl }, ctx);
  }
  const foto = await lerImagem(fotoUrl);
  await savePendingPhoto(ctx.to, foto.data, foto.mimeType);
  if (avisar) await reply(ctx, MSG.fotoGuardada);
}

// ---------------------------------------------------------------------------
// Novo post
// ---------------------------------------------------------------------------

async function createPost(
  input: {
    text: string;
    messageId: string;
    fotoUrl?: string;
    referencia?: ReferenciaRecebida;
    varianteAnterior?: number;
    /** Estilo do post anterior (a memória não repete o mesmo estilo em posts seguidos, se houver outro aprovado). */
    estiloAnterior?: string;
    composicaoAnterior?: number;
    ofertaAnterior: string | null;
    abordagemAnterior?: string;
    /**
     * Post RECÉM-APROVADO de que este deriva ("agora cria um para story"): herda tema, foto,
     * procedimento, benefícios, CTA e direção de arte — nada de extração nova (que inventava curso).
     */
    base?: PostState;
  },
  ctx: Ctx,
): Promise<void> {
  const brand = await brandFor(ctx);
  const base = input.base;
  const plano = input.referencia && !base ? planoPara(input.referencia, input.text, brand) : null;
  let t = Date.now();
  // Cada post nasce com uma estrutura de legenda diferente da anterior (sem molde fixo).
  const abordagem = proximaAbordagem(input.abordagemAnterior);
  // Tudo o que ela disse sobre este post (no derivado, também as mensagens do post aprovado).
  const mensagensDela = base ? [...base.mensagens, input.text] : [input.text];
  let dados: PostData;
  if (base) {
    dados = { ...base.dados };
    console.log(`${ctx.tag}: 7b) derivado do post aprovado ${base.postId} — herdando tema, foto, benefícios e CTA (sem nova extração)`);
  } else {
    console.log(`${ctx.tag}: 7b) extraindo dados do post com GPT-4o-mini…`);
    // A ocasião/clima da referência orienta o texto (ex.: post de Natal), sem copiar o texto dela.
    const pedidoGpt = plano?.contexto ? `${input.text}\n(Imagem de referência enviada pela cliente: ${plano.contexto}.)` : input.text;
    const extraidos = await extractPostData(pedidoGpt, {
      marca: { servicos: brand.servicos, cursos: brand.cursos, endereco: brand.endereco },
      perfil: contextoDaMarca(brand),
      ofertaAnterior: input.ofertaAnterior,
      abordagem,
    });
    // A categoria do nicho escolhida no painel é explícita e vale mais que o palpite do GPT.
    dados = brand.nichoCategoria ? { ...extraidos, categoria_imagem: brand.nichoCategoria } : extraidos;
  }
  // Curso só quando ELA fala de curso/turma/alunas/vagas (ou cita um curso da marca pelo nome).
  const semCurso = semCursoInventado(dados, mensagensDela, { cursos: brand.cursos });
  if (semCurso.mudou) {
    console.log(`${ctx.tag}:    curso inventado removido (ela não falou de curso): ${conteudo(dados.texto_destaque)} ${conteudo(dados.servicos)}`);
    dados = semCurso.dados;
  }
  console.log(`${ctx.tag}: dados do post (${elapsed(t)}): ${conteudo(dados)}`);
  const diaDePostar = diaDePostarDo({ dados, mensagens: [input.text] });
  if (diaDePostar) console.log(`${ctx.tag}:    dia de postar: "${diaDePostar}" (fica fora da arte)`);

  const insert: PostInsert = {
    telefone_cliente: ctx.to,
    nicho: dados.nicho,
    acao_promocional: dados.acao_promocional,
    texto_destaque: dados.texto_destaque,
    whatsapp_message_id: input.messageId,
    status: "gerando",
  };
  console.log(`${ctx.tag}: 8) inserindo post no Supabase…`);
  t = Date.now();
  const { data, error } = await getSupabaseAdmin().from("posts").insert(insert).select("id").single();
  if (error) {
    if (error.code === "23505") {
      console.log(`${ctx.tag}: post já existente — ignorado`);
      return;
    }
    throw new Error(`Supabase (insert): ${error.message}`);
  }
  const postId = data.id;
  console.log(`${ctx.tag}: post ${postId} criado (${elapsed(t)})`);

  // Derivado: a MESMA foto do aprovado (a dela, ou a do catálogo pela mesma semente e direção).
  let fotoUrl = input.fotoUrl ?? (base?.fotoUrl || undefined);
  if (!fotoUrl && !input.referencia && !base) {
    try {
      fotoUrl = (await consumePendingPhoto(ctx.to, postId)) ?? undefined;
      if (fotoUrl) console.log(`${ctx.tag}: usando a foto pendente do cliente — ${semTelefone(fotoUrl)}`);
    } catch (e) {
      console.warn(`${ctx.tag}: falha ao buscar foto pendente — usando o banco do nicho:`, e);
    }
  }

  const state: PostState = {
    postId,
    telefone: ctx.to,
    mensagens: mensagensDela,
    dados,
    formato: plano?.formato ?? (base && !/\b(feed|quadrad\w*)\b/i.test(input.text) ? "story" : detectFormat(input.text)),
    fotoUrl: fotoUrl ?? "",
    fotoPropria: base && !input.fotoUrl ? Boolean(base.fotoPropria) : Boolean(fotoUrl),
    fotoSeed: base?.fotoSeed ?? await photoSeedFor(ctx.to, ctx.tag),
    // Do aprovado: CTA, textos editados, elementos escondidos, data/campanha e giro/luz da foto
    // (o recorte recomeça do automático: o formato mudou).
    ...(base ? {
      fotoFonte: base.fotoFonte, cta: base.cta, textoEditado: base.textoEditado, ocultar: base.ocultar, sazonal: base.sazonal,
      campanhaEditada: base.campanhaEditada, enquadramento: base.enquadramento ? { ...base.enquadramento, x: null, y: null, zoom: 1 } : undefined,
    } : {}),
    legenda: "",
    abordagemLegenda: abordagem,
    etapa: "arte",
    instrucoesLegenda: [],
    historico: [],
    imageUrl: null,
    versao: 1,
    mensagensProcessadas: [input.messageId],
    atualizadoEm: new Date().toISOString(),
  };

  // Cada post nasce com a composição seguinte à do anterior (o estilo também roda): sem molde
  // repetido. Com a foto da cliente, a primeira composição (nessa ordem) que lhe dá palco.
  // A paleta também alterna entre as variações oficiais da marca (claro, escuro, rosado).
  // O clima visual do painel (claro, escuro ou alternar) e as referências salvas escolhem a
  // variação da opção 1 e a da opção 2 (que mostra o outro clima quando ela alterna).
  const variantes = variantesIniciais(brand.variantesPaleta, brand.climaVisual ?? "alternar", input.varianteAnterior, dnaComMemoria(brand));
  // Derivado: a mesma paleta do post aprovado (o story conversa com o feed).
  state.variantePaleta = base?.variantePaleta ?? variantes.opcao1;
  // Memória de aprovações: a opção 1 já nasce no estilo que ela mais aprova (dentro do rodízio); a
  // opção 2 segue variando. Estilo fixo no painel e referência citada continuam valendo mais.
  // Kit Editorial ligado: o Diretor de Arte decide (os estilos antigos e a memória deles ficam de fora).
  const kit = kitEditorialAtivo();
  const estiloAprendido = !kit && !plano && (!brand.layoutPadrao || brand.layoutPadrao === "auto") ? estiloDaMemoria(brand.memoria, brand.layoutsPreferidos, input.estiloAnterior) : null;
  if (estiloAprendido) {
    state.layoutStyle = estiloAprendido;
    console.log(`${ctx.tag}:    opção 1 no estilo mais aprovado pela cliente (memória): ${estiloAprendido}`);
  }
  // Campanha de impacto (Black Friday, lançamento de formação, 2 ofertas, "estilo campanha"): opção 1
  // no Campanha Pro; a opção 2 segue o rodízio de sempre. Estilo fixo no painel só cede a pedido explícito.
  const campanhaPro = plano ? null : pedidoDeCampanhaPro(input.text, dados);
  const estiloFixo = Boolean(brand.layoutPadrao && brand.layoutPadrao !== "auto");
  if (!kit && campanhaPro && (campanhaPro.explicito || !estiloFixo)) {
    state.layoutStyle = "campanha";
    console.log(`${ctx.tag}:    opção 1 no Campanha Pro (${campanhaPro.motivo})`);
  }
  // Campanha comemorativa ("promoção de Natal", "Dia das Mães", ou fora dos presets: "Halloween",
  // "Primavera" — paleta gerada pelo GPT e validada): opção 1 com a paleta da data; a opção 2
  // equilibra o tema com a identidade da marca. A logo e os serviços continuam os mesmos.
  let campanha = plano ? null : campanhaDoPedido(input.text, dados.tema_comemorativo) ?? campanhaDoPedido(dados.acao_promocional);
  // Tema livre: a paleta vem de uma chamada dedicada à data (mais fiel que as cores da extração,
  // que ficam de reserva junto da heurística) — sempre validada no contraste.
  if (campanha?.id === ID_PERSONALIZADA && campanha.tema) {
    const bruta = await paletaDeTema(campanha.tema.nome).catch((e) => {
      console.warn(`${ctx.tag}:    falha ao gerar a paleta do tema (fica a de partida):`, e);
      return null;
    });
    if (bruta) campanha = campanhaPersonalizada(campanha.tema.nome, bruta);
  }
  if (campanha) {
    state.sazonal = campanha;
    console.log(`${ctx.tag}:    campanha sazonal: ${infoDaCampanha(campanha).nome}${campanha.tema ? ` (paleta gerada ${JSON.stringify(campanha.tema.paleta)})` : ""} — paleta da data na opção 1`);
  }
  if (plano) aplicarPlano(state, plano);
  else state.composicao = composicaoInicial(state, brand, input.composicaoAnterior);
  // Post educativo/lista ("5 benefícios de…", itens numerados na mensagem): TODOS os tópicos vão para a
  // arte no Editorial List. Os itens escritos pela cliente valem mais que os do GPT.
  const listaEscrita = extrairLista(input.text);
  const itens = itensDaArte(listaEscrita && listaEscrita.itens.length >= (dados.itens?.length ?? 0) ? listaEscrita.itens : dados.itens);
  if (itens.length >= LISTA.minItens && !campanhaPro && !plano) {
    state.dados = { ...state.dados, itens, ...(listaEscrita?.titulo ? { texto_destaque: listaEscrita.titulo } : {}) };
    if (listaEscrita?.titulo) state.textoEditado = true;
    if (!kit) {
      state.layoutStyle = "lista";
      state.composicao = (input.composicaoAnterior ?? 1) % 2 === 0 ? 1 : 0;
    }
    console.log(`${ctx.tag}:    post em lista: ${itens.length} tópicos → Editorial List`);
  } else if (pedeListaNaArte(input.text)) {
    console.log(`${ctx.tag}:    pedido de lista sem tópicos extraídos — segue o rodízio de estilos`);
  }
  if (state.layoutStyle === "lista") await caberNaArte(state, ctx);
  // Derivado: a direção de arte do aprovado (manchete, etiqueta e benefícios), adaptada ao 9:16.
  if (kit && base?.direcao) {
    state.direcao = base.direcao;
    if (state.fotoPropria) await analisarFotoDaCliente(state, ctx);
  } else if (kit) await dirigirPostNovo(state, base ? mensagensDela.join("\n") : input.text, ctx);
  // "Com os benefícios" logo na 1ª mensagem: 3–4 benefícios reais do procedimento na arte (nunca omitidos em silêncio).
  if (kit && pedidoDeBeneficios(input.text) && itensDaArte(state.dados.itens).length < 2 && (state.direcao?.pilulas?.length ?? 0) < 2) {
    const novos = await beneficiosDoProcedimento({ mensagem: input.text, titulo: state.dados.texto_destaque, servicos: state.dados.servicos ?? [] })
      .catch((e) => {
        console.warn(`${ctx.tag}:    falha ao escrever os benefícios:`, e);
        return [] as string[];
      });
    if (novos.length >= 2) {
      state.dados = { ...state.dados, itens: itensDaArte(novos) };
      console.log(`${ctx.tag}:    benefícios pedidos na 1ª mensagem: ${conteudo(novos)}`);
    }
  }
  if (kit && state.direcao) {
    const arq = arquiteturaQueCabe(state.direcao.arquitetura, conteudoDoPost(state, brand));
    if (arq !== state.direcao.arquitetura) state.direcao = { ...state.direcao, arquitetura: arq };
  }
  const result = await renderVersion(state, ctx);
  if (!result) {
    await updatePost(postId, { status: "erro" }).catch(() => {});
    await reply(ctx, MSG.falhaGeracao);
    return;
  }
  // Primeira arte em 2 estilos (rodízio automático): escolher uma já aprova — menos idas e vindas.
  // Referência de estilo já define a disposição: nesse caso vai uma arte só.
  const alternativa = plano ? null : await renderAlternativa(result.state, brand, input.composicaoAnterior, ctx, variantes.opcao2);
  const dataCampanha = campanha ? infoDaCampanha(campanha) : null;
  const intro = [
    MSG.artePronta(result.state.formato),
    plano ? MSG.referenciaUsada(plano.aproveitado, plano.fora) : "",
    dataCampanha ? MSG.campanhaSazonal(dataCampanha.nome, dataCampanha.nomePaleta, Boolean(alternativa)) : "",
    result.state.layoutStyle === "campanha"
      ? MSG.campanhaPro(alternativa?.alternativa?.layoutStyle === "campanha"
        ? [nomeDaComposicao("campanha", result.state.composicao), nomeDaComposicao("campanha", alternativa.alternativa.composicao)]
        : null, Boolean(alternativa))
      : "",
  ].filter(Boolean).join("\n");
  if (alternativa) return sendOpcoes(alternativa, intro, ctx);
  await sendArt(result.state, intro, ctx);
}

/** Renderiza a opção 2 (outro estilo do rodízio) e guarda no estado; null = arte única. */
async function renderAlternativa(
  state: PostState,
  brand: Brand,
  composicaoAnterior: number | undefined,
  ctx: Ctx,
  variantePaleta?: number,
): Promise<PostState | null> {
  // Campanha Pro: a opção 2 é o mesmo pôster de impacto em outra composição, com a paleta da marca.
  // Kit Editorial: a opção 2 é OUTRA arquitetura (que cabe no conteúdo) e/ou outra atmosfera.
  if (state.direcao && kitEditorialAtivo()) return renderAlternativaDoKit(state, brand, ctx);
  const pro = opcao2DaCampanha(state, brand);
  // Post em lista: a opção 2 é o mesmo Editorial List espelhado (os outros estilos perderiam os tópicos).
  const lista = state.layoutStyle === "lista" ? { layoutStyle: "lista" as const, composicao: (state.composicao ?? 0) === 0 ? 1 : 0 } : null;
  const estilo = pro ? pro.layoutStyle : lista ? lista.layoutStyle : state.layoutStyle ? estiloAlternativo(state.layoutStyle, brand) : null;
  if (!estilo) return null;
  // Campanha sazonal: a opção 2 equilibra o tema (acento da data) com o fundo da marca — no Campanha
  // Pro, a opção 2 fica com a paleta oficial (a manchete da data continua vindo do pedido).
  const sazonal = pro ? undefined : state.sazonal ? { ...state.sazonal, modo: "equilibrio" as const } : undefined;
  const base: PostState = { ...state, layoutStyle: estilo, composicao: undefined, variantePaleta: variantePaleta ?? state.variantePaleta, sazonal };
  const alt: PostState = { ...base, composicao: pro ? pro.composicao : lista ? lista.composicao : composicaoInicial(base, brand, composicaoAnterior) };
  try {
    const t = Date.now();
    const spec = designFor(alt, brand);
    const jpeg = await renderArt(spec, { format: "jpeg" });
    const imageUrl = await uploadArt(`${state.postId}/v${state.versao}-opcao2-${Date.now()}.jpg`, jpeg);
    console.log(`${ctx.tag}:    opção 2 (estilo ${spec.layoutStyle}, composição ${spec.composicao}) gerada (${elapsed(t)}) — ${imageUrl}`);
    const next: PostState = {
      ...state,
      alternativa: {
        layoutStyle: spec.layoutStyle,
        composicao: spec.composicao,
        imageUrl,
        enquadramento: spec.enquadramento,
        assinatura: visualSignature(spec),
        variantePaleta: alt.variantePaleta,
        sazonal: alt.sazonal ?? null,
        versao: state.versao,
      },
    };
    await savePostState(next);
    return next;
  } catch (error) {
    console.warn(`${ctx.tag}:    falha ao gerar a opção 2 — segue com uma arte só:`, error);
    return null;
  }
}

async function renderAlternativaDoKit(state: PostState, brand: Brand, ctx: Ctx): Promise<PostState | null> {
  // Opção 2 = outra COMPOSIÇÃO (esqueleto diferente) e outro clima — nunca a opção 1 em outra cor.
  const direcao = alternarDirecao(state.direcao!, conteudoDoPost(state, brand), [], { clima: true });
  const alt: PostState = { ...state, direcao };
  try {
    const t = Date.now();
    const spec = designFor(alt, brand);
    const jpeg = await renderArt(spec, { format: "jpeg" });
    const imageUrl = await uploadArt(`${state.postId}/v${state.versao}-opcao2-${Date.now()}.jpg`, jpeg);
    console.log(`${ctx.tag}:    opção 2 (${nomeDoVisual(spec)}) gerada (${elapsed(t)}) — ${imageUrl}`);
    const next: PostState = {
      ...state,
      alternativa: {
        layoutStyle: spec.layoutStyle,
        composicao: spec.composicao,
        imageUrl,
        enquadramento: spec.enquadramento,
        assinatura: visualSignature(spec),
        versao: state.versao,
        direcao,
      },
    };
    await savePostState(next);
    return next;
  } catch (error) {
    console.warn(`${ctx.tag}:    falha ao gerar a opção 2 — segue com uma arte só:`, error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Ajuste de um post (ações estruturadas)
// ---------------------------------------------------------------------------

async function revisePost(
  latest: LatestPost,
  interp: Interpretacao,
  input: {
    pedido: string;
    messageId: string;
    fotoUrl?: string;
    referencia?: ReferenciaRecebida;
    /** Visual de uma arte anterior citada pela cliente (estilo, paleta, cores) a restaurar. */
    restaurar?: Partial<PostState>;
    /** Reply citando uma versão anterior: o snapshot COMPLETO dela é a base do ajuste. */
    restaurarVersao?: { versao: number; campos: Partial<PostState> };
    /** "usa a foto da opção 2 na opção 1": a foto/recorte daquela opção. */
    trazerFoto?: TrazerFoto;
    /** Tema da data comemorativa (aplicar a paleta da data ou voltar às cores da marca). */
    sazonal?: PedidoSazonal;
  },
  ctx: Ctx,
): Promise<void> {
  const atual = latest.state;
  const etapa = atual.etapa ?? "arte";
  const brand = await brandFor(ctx);
  // Arte já aprovada (etapa da legenda): só um pedido EXPLÍCITO de arte/foto/cor/layout volta para a
  // arte. Correção de assunto ("o advanced brow é sobre brow lamination, não cílios") mexe só na
  // legenda e no contexto do post (serviços/oferta) — a arte aprovada fica como está.
  if (etapa === "legenda" && latest.status === "aguardando_aprovacao" && !input.fotoUrl && !input.referencia && !input.restaurar && !input.restaurarVersao &&
      !input.trazerFoto && !input.sazonal && !pedeMexerNaArte(input.pedido)) {
    return legendaSemMexerNaArte(latest, interp, input.pedido, input.messageId, ctx);
  }
  let acoes: AcaoPedida[] = interp.acoes;
  const avisosFoto: string[] = [];

  // Benefícios: "tire os benefícios" limpa os tópicos (arte limpa); "coloque os benefícios" garante
  // 3–4 benefícios reais desenhados (completados depois do aplicarAcoes, se o GPT não mandou).
  const tirarBeneficios = pedidoTirarBeneficios(input.pedido);
  const colocarBeneficios = !tirarBeneficios && pedidoDeBeneficios(input.pedido);
  if (tirarBeneficios) {
    const doGpt = acoes.find((a) => a.tipo === "texto_arte");
    acoes = [
      ...acoes.filter((a) => a.tipo !== "texto_arte" && !(!mentionsLayout(input.pedido) && (a.tipo === "estilo" || a.tipo === "composicao" || a.tipo === "trocar_foto"))),
      { tipo: "texto_arte", titulo: String(doGpt?.titulo ?? ""), subtitulo: String(doGpt?.subtitulo ?? ""), itens: "remover" },
    ];
    interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/benef|t[óo]pico|frase|lista|item|p[íi]lula/i.test(s)) };
    console.log(`${ctx.tag}:    tirar os benefícios da arte`);
  }
  if (colocarBeneficios) {
    interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/benef|t[óo]pico|lista|item|vantag/i.test(s)) };
  }

  // "Usa outra foto" / "troca a foto" com a foto DA CLIENTE na arte (sem dizer "do banco"): troca de
  // fato por outra foto dela já conhecida; sem outra, resposta objetiva — nunca uma versão idêntica.
  if (atual.fotoPropria && atual.fotoUrl && !input.fotoUrl && !input.restaurarVersao && pedeOutraFotoPropria(input.pedido) && !asksForStockPhoto(input.pedido)) {
    const outra = outraFotoPropria(atual, fotoRecente(ctx));
    acoes = acoes.filter((a) => a.tipo !== "trocar_foto" && a.tipo !== "usar_foto_cliente" && !(!mentionsLayout(input.pedido) && (a.tipo === "estilo" || a.tipo === "composicao")));
    interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/foto|imagem/i.test(s)) };
    if (outra) {
      console.log(`${ctx.tag}:    "outra foto": uso a outra foto da cliente já conhecida — ${outra}`);
      input = { ...input, fotoUrl: outra };
    } else if (!acoes.length && !tirarBeneficios && !colocarBeneficios) {
      console.log(`${ctx.tag}:    "outra foto" sem outra foto da cliente — peço a foto (sem gastar versão)`);
      await savePostState(markProcessed(atual, input.messageId));
      return reply(ctx, MSG.semOutraFoto);
    } else {
      avisosFoto.push(MSG.semOutraFoto);
    }
  }

  // "Mais pra direita" / "a foto mais para direita" / "centraliza o olho": lido sem depender do GPT
  // (que às vezes não devolve nada quando a direção já foi aplicada uma vez) — insistir no mesmo
  // lado avança o recorte até a borda real da foto.
  const posicaoPedida = atual.fotoUrl && !input.fotoUrl ? pedidoDePosicaoFoto(input.pedido) : null;
  if (posicaoPedida) {
    acoes = [...acoes.filter((a) => a.tipo !== "posicao_foto"), { tipo: "posicao_foto", ...posicaoPedida }];
    interp = { ...interp, naoSuportado: interp.naoSuportado.filter((s) => !/mov|posi|lugar|lado|esquerd|direit|foto/i.test(s)) };
    console.log(`${ctx.tag}:    enquadramento da foto: ${JSON.stringify(posicaoPedida)}`);
  }

  // Espaço da foto na arte, sem trocar o estilo: "desce o degradê"/"mais foto"/"meio a meio" (divisão
  // foto × área de texto) e "mostra as duas sobrancelhas"/"foto inteira"/"afasta mais" (foto inteira
  // na largura, sem cortar as pontas). Nunca "Só não consegui" nem mudança para outra composição.
  const divisaoPedida = atual.fotoUrl || designFor(atual, brand).editorial ? pedidoDeDivisao(input.pedido) : null;
  const afastaNoLimite = Boolean(designFor(atual, brand).editorial) && !atual.fotoInteira &&
    acoes.some((a) => a.tipo === "zoom_foto" && a.direcao === "afastar") && clampFraming(atual.enquadramento).zoom <= 1;
  const inteiraPedida = !input.fotoUrl && (pedidoFotoInteira(input.pedido) || afastaNoLimite);
  if (divisaoPedida || inteiraPedida) {
    const fora = new Set(["posicao_foto", "zoom_foto", "foco_foto", ...(mentionsLayout(input.pedido) ? [] : ["estilo", "composicao"]), ...(divisaoPedida ? ["cor_fundo"] : [])]);
    acoes = acoes.filter((a) => !fora.has(a.tipo));
    interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/fundo|degrad|gradiente|sombra|mov|desc|foto|sobrancel|lado|corta|inteira|afast/i.test(s)) };
    console.log(`${ctx.tag}:    espaço da foto: ${JSON.stringify({ divisaoPedida, inteiraPedida })}`);
  }

  // "Tira o nome ali advanced brow pq não é sobre curso", "retire o Curso Advanced Brow", "remove X":
  // casa o texto citado com a etiqueta, o título, o subtítulo ou o botão e remove DE VERDADE.
  const specAntes = designFor(atual, brand);
  const remover = !input.fotoUrl ? pedidoDeRemoverTexto(input.pedido, {
    kicker: specAntes.editorial?.kicker ?? null,
    titulo: atual.dados.texto_destaque,
    subtitulo: specAntes.editorial?.subtitulo ?? atual.dados.subtitulo,
    cta: specAntes.editorial?.cta ?? null,
  }) : null;
  if (remover) {
    const novas: AcaoPedida[] = [];
    if (remover.campo === "kicker") novas.push({ tipo: "etiqueta", texto: "remover" });
    if (remover.campo === "cta") {
      novas.push(remover.naoECurso || ctaDeCurso(specAntes.editorial?.cta) ? { tipo: "botao", texto: CTA_ATENDIMENTO } : { tipo: "mostrar_elemento", elemento: "botao", visivel: false });
    }
    if (remover.campo === "titulo") {
      const novo = semTrechoCitado(atual.dados.texto_destaque, remover.citado);
      if (novo.split(" ").length >= 2) novas.push({ tipo: "texto_arte", titulo: novo, subtitulo: "", itens: "" });
    }
    const tipos = new Set(novas.map((a) => a.tipo));
    acoes = [...acoes.filter((a) => !tipos.has(a.tipo) && !(remover.campo && a.tipo === "estilo" && !mentionsLayout(input.pedido))), ...novas];
    interp = { ...interp, insatisfeito: false, naoSuportado: remover.campo || remover.naoECurso ? interp.naoSuportado.filter((s) => !/nome|texto|curso|advanced|etiqueta|tira|retir|remov|escrit/i.test(s)) : interp.naoSuportado };
    console.log(`${ctx.tag}:    remover texto da arte: ${JSON.stringify(remover)}`);
  }

  // Campanha Pro: tirar/trocar um bloco do pôster ("tira o até dia 01/10", "remova o dia de
  // encerramento", "muda o bônus para …") e "aumenta o nome do curso" são lidos sem depender do GPT —
  // nunca viram edição do subtítulo (que nem aparece no pôster) nem "o que você quer mudar?".
  const campanhaAtual = atual.layoutStyle === "campanha" && !input.fotoUrl ? designFor(atual, brand).campanha : null;
  if (campanhaAtual) {
    const edicoes = edicaoDaCampanha(input.pedido, campanhaAtual);
    if (edicoes.length) {
      const campos = new Set(edicoes.map((e) => e.campo));
      acoes = [
        ...acoes.filter((a) => !(a.tipo === "editar_campanha" && campos.has(a.campo as never)) &&
          // texto_arte do GPT que só mexia no subtítulo/título por causa do bloco: sai.
          !(a.tipo === "texto_arte" && (!String(a.titulo ?? "").trim() || campos.has("titulo_script"))) &&
          !(a.tipo === "oferta" && campos.has("urgencia"))),
        ...edicoes,
      ];
      interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/tira|remov|bloco|data|prazo|encerr|vip|bonus|bônus|curso|texto/i.test(s)) };
      console.log(`${ctx.tag}:    blocos do Campanha Pro: ${JSON.stringify(edicoes)}`);
    }
    const tamScript = pedidoDeTamanhoDoScript(input.pedido, campanhaAtual.tituloScript);
    if (tamScript) {
      acoes = [...acoes.filter((a) => a.tipo !== "tamanho_texto" && a.tipo !== "texto_arte"), { tipo: "tamanho_texto", direcao: tamScript, alvo: "nome_curso" }];
      interp = { ...interp, insatisfeito: false, naoSuportado: [] };
      console.log(`${ctx.tag}:    nome do curso (script) ${tamScript}`);
    }
  }
  // tamanho_texto sem alvo (resposta antiga do GPT) = o texto todo.
  acoes = acoes.map((a) => (a.tipo === "tamanho_texto" && a.alvo !== "nome_curso" ? { ...a, alvo: "texto" } : a));

  // Lista numerada / várias linhas ("O título: … 1. … 5. …"): lida sem depender do GPT — TODOS os
  // tópicos vão para a arte (layout Editorial List) e a frase antes deles vira o título. Nunca
  // "não entendi" e nunca só o item 1 no subtítulo.
  const listaDoPedido = !campanhaAtual && !input.fotoUrl ? extrairLista(input.pedido) : null;
  if (listaDoPedido) {
    const itens = itensDaArte(listaDoPedido.itens);
    const doGpt = acoes.find((a) => a.tipo === "texto_arte");
    const itensDoGpt = doGpt ? itensDoParametro(doGpt.itens) : null;
    // O GPT pode ter condensado melhor os tópicos: vale a versão dele se tiver TODOS os itens.
    const itensFinais = itensDoGpt && itensDoGpt.length >= itens.length ? itensDoGpt : itens;
    // Título: o do GPT (já sem a instrução), senão a frase antes da lista; um tópico nunca é título/subtítulo.
    const ehTopico = (t: unknown) => typeof t === "string" && itens.some((i) => normalizeText(t).includes(normalizeText(i).slice(0, 24)));
    const titulo = doGpt && String(doGpt.titulo ?? "").trim() && !ehTopico(doGpt.titulo) ? String(doGpt.titulo) : listaDoPedido.titulo ?? "";
    const subtitulo = doGpt && !ehTopico(doGpt.subtitulo) ? String(doGpt.subtitulo ?? "") : "";
    acoes = [...acoes.filter((a) => a.tipo !== "texto_arte"), { tipo: "texto_arte", titulo, subtitulo, itens: itensFinais.join(" | ") }];
    interp = { ...interp, insatisfeito: false, naoSuportado: semFalsosNaoSuportados(interp.naoSuportado).filter((s) => !/texto|t[ií]tulo|frase/i.test(s)) };
    console.log(`${ctx.tag}:    lista na mensagem: ${itensFinais.length} tópicos${titulo ? ` + título ${conteudo(titulo)}` : ""} → Editorial List`);
  }

  // Kit Editorial: atmosfera ("mais escuro/luxo", "mais claro", "usa a cor da marca", "muda o clima") e
  // foco ("centraliza no olho") lidos sem depender do GPT — mudam a direção de arte de verdade, no lugar
  // das ações de cor/zoom antigas que o GPT às vezes escolhe para esses pedidos.
  if (kitEditorialAtivo() && atual.direcao) {
    const atm = atmosferaPedida(input.pedido, atual.direcao.atmosfera);
    // "muda o estilo", "muda o estilo completo", "outro layout", "muda tudo", "só mudou a cor": troca de
    // ARQUITETURA VISUAL (a próxima composição ainda não mostrada) — nunca só a cor, nunca "não consegui".
    const estiloPedido = pedidoDeEstilo(input.pedido);
    if (estiloPedido) {
      const semEstilo = acoes.filter((a) => a.tipo !== "cor_fundo" && a.tipo !== "paleta_marca" && a.tipo !== "estilo" && a.tipo !== "composicao" && a.tipo !== "atmosfera");
      acoes = [...semEstilo, { tipo: "estilo", estilo: "outro" }];
      interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/estilo|visual|layout|modelo|tudo|complet|esqueleto|estrutura|cor|entend|qual/i.test(s)) };
      console.log(`${ctx.tag}:    pedido de outro estilo → próxima composição do Kit`);
    }
    // Clima pedido explicitamente ("mais escuro", "claro", "rosé") — junto com o estilo, vem DEPOIS dele.
    if (atm && !acoes.some((a) => a.tipo === "atmosfera")) {
      acoes = [...acoes.filter((a) => a.tipo !== "cor_fundo" && a.tipo !== "paleta_marca" && (estiloPedido || a.tipo !== "estilo")), { tipo: "atmosfera", atmosfera: atm }];
      interp = { ...interp, insatisfeito: false };
      console.log(`${ctx.tag}:    atmosfera pedida → ${atm}`);
    }
    // "mais próximo", "aproxima", "destaque nas sobrancelhas": zoom IN progressivo no olhar — nunca a
    // resposta "a foto já está no mais aberto" (que é do afastar). Afastar continua no zoom_foto.
    const aproximacao = aproximacaoPedida(input.pedido);
    if (aproximacao === "afastar" && !acoes.some((a) => a.tipo === "zoom_foto" || a.tipo === "foco_foto")) {
      acoes = [...acoes.filter((a) => a.tipo !== "posicao_foto"), { tipo: "zoom_foto", direcao: "afastar" }];
      console.log(`${ctx.tag}:    afastar pedido → zoom out`);
    }
    const foco = focoPedido(input.pedido);
    if (aproximacao === "aproximar") {
      acoes = [...acoes.filter((a) => a.tipo !== "zoom_foto" && a.tipo !== "posicao_foto" && a.tipo !== "foco_foto"), { tipo: "foco_foto", alvo: "olho" }];
      interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/foto|olho|centr|foc|zoom|proxim|perto|sobrancel/i.test(s)) };
      console.log(`${ctx.tag}:    aproximar pedido → zoom progressivo no olhar`);
    } else if (foco && !acoes.some((a) => a.tipo === "foco_foto")) {
      acoes = [...acoes.filter((a) => a.tipo !== "zoom_foto" && a.tipo !== "posicao_foto"), { tipo: "foco_foto", alvo: foco }];
      interp = { ...interp, insatisfeito: false, naoSuportado: interp.naoSuportado.filter((s) => !/foto|olho|centr|foc/i.test(s)) };
      console.log(`${ctx.tag}:    foco pedido → ${foco}`);
    }
  }

  // Correção/complemento de texto que o interpretador não converteu em ação: segunda leitura focada.
  if (!acoes.length && !input.fotoUrl && !interp.naoSuportado.length &&
      looksLikeTextCorrection(input.pedido, atual.dados.texto_destaque, atual.dados.subtitulo)) {
    try {
      const corr = await corrigirTextoArte({
        mensagem: input.pedido,
        historico: recentTurns(ctx.conv).slice(0, -1),
        titulo: atual.dados.texto_destaque,
        subtitulo: atual.dados.subtitulo,
      });
      if (corr) {
        console.log(`${ctx.tag}:    correção de texto: ${conteudo(corr)}`);
        acoes = [{ tipo: "texto_arte", titulo: corr.titulo, subtitulo: corr.subtitulo }];
      }
    } catch (e) {
      console.warn(`${ctx.tag}:    falha na leitura de correção de texto:`, e);
    }
  }

  // Texto DA ARTE na etapa da arte ("muda o texto", "outra frase mais chamativa", "a legenda da arte"):
  // muda título/subtítulo desenhados — a legenda do Instagram só entra se ela falou dela de fato.
  if (etapa === "arte" && pedeTextoDaArte(input.pedido)) {
    if (!falaDaLegendaDoPost(input.pedido)) acoes = acoes.filter((a) => a.tipo !== "legenda");
    const texto = acoes.find((a) => a.tipo === "texto_arte");
    const mudaTexto = texto && ((typeof texto.titulo === "string" && texto.titulo.trim() && texto.titulo.trim() !== atual.dados.texto_destaque) ||
      (typeof texto.subtitulo === "string" && texto.subtitulo.trim() && texto.subtitulo.trim() !== atual.dados.subtitulo));
    if (!mudaTexto) {
      const nova = await novaFraseDaArte({
        mensagem: input.pedido, titulo: atual.dados.texto_destaque, subtitulo: atual.dados.subtitulo,
        oferta: atual.dados.acao_promocional, servicos: atual.dados.servicos ?? [],
      }).catch((e) => {
        console.warn(`${ctx.tag}:    falha ao escrever frase nova para a arte:`, e);
        return null;
      });
      if (nova) {
        console.log(`${ctx.tag}:    frase nova para a arte: ${conteudo(nova)}`);
        acoes = [...acoes.filter((a) => a.tipo !== "texto_arte"), { tipo: "texto_arte", titulo: nova.titulo, subtitulo: nova.subtitulo }];
      }
    }
  }
  // "Troca o título por algo mais chamativo" (sem ditar o texto): o título novo é DIFERENTE de verdade
  // do atual — se o interpretador repetiu o mesmo (ou não mandou), uma frase nova é escrita.
  if (etapa === "arte" && pedeTituloNovoSemDitar(input.pedido)) {
    const texto = acoes.find((a) => a.tipo === "texto_arte");
    const mesmo = !texto || typeof texto.titulo !== "string" || !texto.titulo.trim() || normalizeText(texto.titulo) === normalizeText(atual.dados.texto_destaque);
    if (mesmo) {
      const nova = await novaFraseDaArte({
        mensagem: input.pedido, titulo: atual.dados.texto_destaque, subtitulo: atual.dados.subtitulo,
        oferta: atual.dados.acao_promocional, servicos: atual.dados.servicos ?? [], curso: ehPostDeCurso(atual.dados),
      }).catch(() => null);
      if (nova?.titulo && normalizeText(nova.titulo) !== normalizeText(atual.dados.texto_destaque)) {
        console.log(`${ctx.tag}:    título novo de verdade (o pedido não ditou o texto): ${conteudo(nova.titulo)}`);
        acoes = [...acoes.filter((a) => a.tipo !== "texto_arte"), { tipo: "texto_arte", titulo: nova.titulo, subtitulo: typeof texto?.subtitulo === "string" ? texto.subtitulo : "" }];
      }
    }
  }
  // "a cor da fonte do texto" / "cor do texto" sem dizer "subtítulo" = título E textos.
  if (alvoCitado(input.pedido.split(SEPARADOR_ALVO).pop() ?? input.pedido) === "todos") {
    acoes = acoes.map((a) => (a.tipo === "cor_texto" && a.alvo === "textos" ? { ...a, alvo: "todos" } : a));
  }

  // Retoque DENTRO da foto ("deixa os cílios mais cheios", "tira a olheira"): o bot não edita a
  // pessoa na imagem — avisa com honestidade e nunca sorteia outra foto (nem outro estilo) por isso.
  // "Volta a imagem que tava": a foto da versão anterior com o recorte dela — nunca uma foto sorteada.
  const pedidoFoto = tratarPedidoDeFoto(input.pedido, acoes, interp.naoSuportado, atual, Boolean(input.fotoUrl));
  acoes = pedidoFoto.acoes;
  const fotoDeVolta = pedidoFoto.fotoDeVolta;
  if (pedidoFoto.retoque.length) {
    interp = { ...interp, insatisfeito: false, naoSuportado: pedidoFoto.naoSuportado };
    avisosFoto.push(MSG.retoqueNaFoto(pedidoFoto.retoque));
    console.log(`${ctx.tag}:    retoque dentro da foto não suportado: ${conteudo(pedidoFoto.retoque)}${pedidoFoto.descartouTroca ? " (troca de foto/estilo do GPT descartada)" : ""}`);
  }
  if (pedidoFoto.semFotoAnterior) avisosFoto.push(MSG.semFotoAnterior);
  if (fotoDeVolta || pedidoFoto.semFotoAnterior) {
    console.log(`${ctx.tag}:    voltar a foto anterior: ${fotoDeVolta ? fotoDeVolta.fotoUrl || `banco (semente ${fotoDeVolta.fotoSeed})` : "não há outra foto no histórico"}`);
  }
  // "Usa a foto da Emily" / "coloca foto da proprietária" / "usa uma foto minha": procura nas fotos
  // do estúdio (nota com o nome ou etiqueta Profissional / Retrato) antes de pedir uma foto. A foto
  // que ela acabou de mandar no WhatsApp ("a foto que te mandei", "minha foto" logo depois de
  // enviar) continua valendo mais.
  let fotoDaPessoa: FotoEstudio | null = null;
  const pessoa = !input.fotoUrl && !input.referencia && !input.trazerFoto ? pedidoDeFotoDaPessoa(input.pedido, brand.nomeMarca) : null;
  if (pessoa) {
    const doZap = refersToOwnPhoto(input.pedido) && (/\b(mandei|enviei|passei|essa foto|esta foto)\b/.test(normalizeText(input.pedido)) || Boolean(fotoRecente(ctx)));
    const candidatas = doZap && !pessoa.termos.length ? [] : fotosDaPessoa(brand.fotosEstudio, pessoa);
    fotoDaPessoa = candidatas.find((f) => f.url !== atual.fotoUrl) ?? candidatas[0] ?? null;
    if (fotoDaPessoa) {
      acoes = acoes.filter((a) => a.tipo !== "usar_foto_cliente" && a.tipo !== "trocar_foto");
      console.log(`${ctx.tag}:    foto de pessoa pedida (${conteudo(pessoa)}) → foto do estúdio ${fotoDaPessoa.id}${fotoDaPessoa.nota ? ` (nota: ${conteudo(fotoDaPessoa.nota)})` : ""}`);
    } else {
      console.log(`${ctx.tag}:    foto de pessoa pedida (${conteudo(pessoa)}) — nenhuma foto do estúdio com essa nota/etiqueta${doZap ? " (vale a foto do WhatsApp)" : ""}`);
    }
  }
  // Foto: "usa a minha foto" busca a última foto da cliente; a foto dela nunca é trocada pelo
  // banco sem pedido explícito de foto do banco.
  if (!input.fotoUrl && refersToOwnPhoto(input.pedido) && acoes.some((a) => a.tipo === "trocar_foto")) {
    acoes = acoes.map((a) => (a.tipo === "trocar_foto" ? { tipo: "usar_foto_cliente" } : a));
  }
  if (acoes.some((a) => a.tipo === "usar_foto_cliente")) {
    acoes = acoes.filter((a) => a.tipo !== "usar_foto_cliente" && a.tipo !== "trocar_foto");
    // A foto dela já conhecida (última enviada, a da arte ou a de uma versão anterior) vem antes de pedir de novo.
    const url = input.fotoUrl ?? fotoPropriaConhecida(atual, fotoRecente(ctx)) ?? (await consumePendingPhoto(ctx.to, latest.id).catch(() => null));
    if (url && !(atual.fotoPropria && atual.fotoUrl === url)) input = { ...input, fotoUrl: url };
    else if (!url && !(atual.fotoPropria && atual.fotoUrl)) avisosFoto.push(MSG.pedirFoto);
  }
  if (atual.fotoPropria && !input.fotoUrl && acoes.some((a) => a.tipo === "trocar_foto") && !asksForStockPhoto(input.pedido)) {
    console.log(`${ctx.tag}:    trocar_foto ignorado (a arte usa a foto da cliente e ela não pediu foto do banco)`);
    acoes = acoes.filter((a) => a.tipo !== "trocar_foto");
    avisosFoto.push(MSG.trocarFotoPropria);
  }
  if (input.fotoUrl) acoes = acoes.filter((a) => a.tipo !== "trocar_foto");
  // Foto da outra opção: a foto vem dela (nada de sortear do banco), e o estilo da opção fica.
  if (input.trazerFoto) {
    acoes = acoes.filter((a) => a.tipo !== "trocar_foto" && a.tipo !== "usar_foto_cliente" && !(!mentionsLayout(input.pedido) && (a.tipo === "estilo" || a.tipo === "composicao")));
  }
  // Tema da data: a paleta inteira vem da data (ou volta à da marca) — sem cores soltas do GPT, e
  // o estilo/composição da arte ficam como estão (a cliente pediu cores, não outro layout).
  if (input.sazonal) acoes = acoesDoPedidoSazonal(acoes, input.pedido);
  // Referência de estilo: nada de trocar a foto por ela (nem pela do banco por causa dela).
  if (input.referencia) acoes = acoes.filter((a) => a.tipo !== "trocar_foto" && a.tipo !== "usar_foto_cliente");
  // Fundo genérico ("rosinha", "fundo claro") com a paleta oficial em variações: a variação da
  // marca, não um hex solto fora da identidade.
  const tomGenerico = brand.variantesPaleta?.length ? genericBackgroundTone(input.pedido) : null;
  if (tomGenerico && acoes.some((a) => a.tipo === "cor_fundo")) {
    console.log(`${ctx.tag}:    cor_fundo genérica → paleta_marca ${tomGenerico}`);
    acoes = [...acoes.filter((a) => a.tipo !== "cor_fundo" && a.tipo !== "paleta_marca"), { tipo: "paleta_marca", variante: tomGenerico }];
  }

  // Cor pedida por NOME ("fundo vermelho"): o tom editorial da tabela (rubi #7A1E2E com textos em
  // creme), nunca o #FF0000 do GPT; hex do GPT sem hex digitado pela cliente é suavizado.
  const editoriais = coresEditoriaisNasAcoes(acoes, input.pedido);
  if (JSON.stringify(editoriais.acoes) !== JSON.stringify(acoes)) console.log(`${ctx.tag}:    cores editoriais: ${JSON.stringify(editoriais.acoes.filter((a) => typeof a.cor === "string"))}${editoriais.corEditorial ? ` (${editoriais.corEditorial.nome})` : ""}`);
  acoes = editoriais.acoes;
  let corEditorial: CorEditorial | null = editoriais.corEditorial;

  // Cores da logo/marca num elemento ("usa a cor da logo no título", ou "a cor do texto" em
  // resposta a esse pedido): cor OFICIAL em hex, com contraste, mesmo se o GPT errou o alvo,
  // devolveu "marca" (que só volta ao padrão) ou inventou um tom fora da identidade.
  if (pedeCoresDaMarca(input.pedido)) {
    const alvo = alvoCitado(input.pedido.split(SEPARADOR_ALVO).pop() ?? input.pedido);
    if (alvo) {
      const specAtual = designFor(atual, brand);
      const oficiais = coresDaMarca(brand);
      const cores = oficiais.length ? oficiais : coresDaMarca({ paleta: specAtual.paleta });
      const fundoPedido = acoes.find((a) => a.tipo === "cor_fundo" && typeof a.cor === "string" && /^#[0-9a-f]{6}$/i.test(a.cor))?.cor as string | undefined;
      const fundo = fundoPedido ?? specAtual.paleta.fundo;
      // Cor oficial E legível sobre o fundo (se a marca tiver alguma legível): o motor não precisa
      // desbotar o tom da logo para dar contraste.
      const temLegivel = cores.some((o) => o.papel !== "fundo" && contrastRatio(o.hex, fundo) >= 3);
      const serve = (c: unknown) =>
        typeof c === "string" && cores.some((o) => o.hex === c.toUpperCase()) && (!temLegivel || contrastRatio(c, fundo) >= 3);
      if (!acoes.some((a) => acaoPintaAlvo(a, alvo) && (alvo === "fundo" || serve(a.cor)))) {
        const evitar = alvo === "titulo" ? [atual.corTitulo] : alvo === "textos" ? [atual.corTexto] : alvo === "todos" ? [atual.corTitulo, atual.corTexto] : alvo === "destaque" ? [atual.corDestaque] : [];
        const acao = acaoCorDaMarca(alvo, fundo, cores, evitar.filter((c): c is string => Boolean(c)));
        if (acao) {
          console.log(`${ctx.tag}:    cores da marca → ${JSON.stringify(acao)}`);
          const tiposCor = alvo === "destaque" ? ["cor_destaque"] : alvo === "fundo" ? ["cor_fundo", "paleta_marca"] : ["cor_texto"];
          // Na resposta curta ("— aplicar em: o título") a cliente restringiu o pedido ao elemento:
          // a troca de variação da paleta que o pedido amplo sugeria não vale mais.
          const restrito = input.pedido.includes(SEPARADOR_ALVO);
          acoes = [...acoes.filter((a) => !tiposCor.includes(a.tipo) && !(restrito && alvo !== "fundo" && a.tipo === "paleta_marca")), acao];
        }
      }
    }
  }

  // "gira a foto" / "coloca a foto em pé" / "vira 90 graus": sempre a rotação da foto (o
  // interpretador às vezes devolvia outro estilo, trocar a foto ou nada).
  const giro = pedidoDeGiro(input.pedido);
  if (giro && !acoes.some((a) => a.tipo === "girar_foto")) {
    console.log(`${ctx.tag}:    pedido de girar a foto → girar_foto ${giro}`);
    acoes = [
      ...acoes.filter((a) => !(a.tipo === "estilo" && a.estilo === "outro") && a.tipo !== "composicao" && a.tipo !== "trocar_foto"),
      { tipo: "girar_foto", sentido: giro },
    ];
  }

  // Pedido relativo de tom logo depois de mudar a cor de um elemento ("muda o tom do rosa para um
  // tom mais claro" depois do título rosa): ajusta ESSE elemento, não a paleta inteira do post.
  const relativo = ajusteRelativoDeCor(input.pedido, atual.ultimoAlvoCor, designFor(atual, brand).paleta);
  if (relativo) {
    console.log(`${ctx.tag}:    tom relativo no último elemento pintado (${atual.ultimoAlvoCor}) → ${JSON.stringify(relativo)}`);
    acoes = [...acoes.filter((a) => !["cor_fundo", "paleta_marca", "cor_texto", "cor_destaque"].includes(a.tipo)), relativo];
  }

  // "Harmoniza (armoniza) o tom do vermelho": a MESMA matiz do fundo atual com saturação e luz de
  // estúdio (berrante → bordô), textos claros que conversam com ele — nunca um cinza da marca.
  let harmonizado: string | null = null;
  if (pedidoHarmonizar(input.pedido)) {
    const fundoAtual = designFor(atual, brand).paleta.fundo;
    harmonizado = harmonizarCor(fundoAtual);
    console.log(`${ctx.tag}:    harmonizar o tom: ${fundoAtual} → ${harmonizado}`);
    acoes = [...acoes.filter((a) => !["cor_fundo", "paleta_marca", "cor_texto", "cor_destaque", "estilo", "composicao"].includes(a.tipo)), { tipo: "cor_fundo", cor: harmonizado }];
    corEditorial = null;
  }

  // Reclamação vaga sem ação concreta: versão com outro estilo (nunca a mesma arte de novo).
  if (!acoes.length && !input.fotoUrl && !interp.naoSuportado.length && !avisosFoto.length && (interp.insatisfeito || isVagueComplaint(input.pedido))) {
    acoes = [{ tipo: "estilo", estilo: "outro" }];
  }
  // Pedido fora do alcance (margem, fonte…) não vira "outro estilo"/"outra disposição" por
  // conta própria: só se a cliente falou de estilo/layout/disposição.
  if (interp.naoSuportado.length && !mentionsLayout(input.pedido)) {
    const antes = acoes.length;
    acoes = acoes.filter((a) => !(a.tipo === "estilo" && a.estilo === "outro") && a.tipo !== "composicao");
    if (acoes.length < antes) console.log(`${ctx.tag}:    troca de estilo/composição ignorada (substituía um pedido não suportado)`);
  }
  // Rede de segurança: trocar a foto descarta a atual — só quando o pedido fala de foto/imagem.
  if (acoes.some((a) => a.tipo === "trocar_foto") && !mentionsPhoto(input.pedido)) {
    console.log(`${ctx.tag}:    trocar_foto ignorado (o pedido não fala da foto)`);
    acoes = acoes.filter((a) => a.tipo !== "trocar_foto");
  }
  // Arte citada ("nesse estilo"): o visual vem DELA — um "outro estilo"/paleta do GPT não o sobrepõe.
  if (input.restaurar) acoes = acoes.filter((a) => a.tipo !== "estilo" && a.tipo !== "composicao" && a.tipo !== "paleta_marca");
  // "pega a versão 7" / "volta pra primeira": restaura aquela versão INTEIRA como uma versão nova
  // (o histórico fica), e os outros pedidos (ex.: legenda) seguem valendo.
  // "Usa essas mesmas cores na versão 2" (paleta atual + layout da v2) / "as cores da versão 2
  // nessa aqui" (layout atual + paleta da v2): só os campos daquele lado vêm da versão citada.
  let restauradaDe: number | null = null;
  let restauradoVisual: Partial<PostState> | undefined = input.restaurar;
  let restauradoCompleto: Partial<PostState> | undefined;
  const hibrido = visualDoHibrido(atual, input.pedido, acoes);
  let hibridoResumo: string | null = null;
  if (hibrido) {
    const { versao, traz } = hibrido.hibrido;
    acoes = hibrido.acoes;
    restauradoVisual = { ...(restauradoVisual ?? {}), ...hibrido.campos };
    hibridoResumo = traz === "layout"
      ? `com estas cores no layout da versão ${versao} (${LAYOUT_STYLE_INFO[(hibrido.estiloDaVersao ?? "editorial") as keyof typeof LAYOUT_STYLE_INFO]?.nome ?? "anterior"})`
      : `com as cores da versão ${versao} neste layout`;
    console.log(`${ctx.tag}:    pedido híbrido: ${traz} da versão ${versao}`);
  }
  const voltar = acoes.find((a) => a.tipo === "voltar_versao");
  // "desfaz" / "como estava antes" (sem citar número) que o GPT mandou como voltar_versao para a
  // anterior = desfazer (a mesma imagem, sem renderizar). "pega a versão 2" com número continua
  // restaurando como versão nova, sem apagar o histórico.
  const anteriorVersao = atual.historico?.[atual.historico.length - 1]?.versao;
  const citouNumero = /\d/.test(input.pedido);
  if (voltar && !citouNumero && Number(voltar.versao) === anteriorVersao && acoes.every((a) => a.tipo === "voltar_versao" || a.tipo === "desfazer")) {
    return desfazer(latest, input.messageId, ctx);
  }
  if (voltar) {
    acoes = acoes.filter((a) => a.tipo !== "voltar_versao" && a.tipo !== "desfazer");
    const n = Number(voltar.versao);
    const snap = snapshotDaVersao(atual, n);
    if (snap) {
      restauradaDe = n;
      // Campo por campo (como no desfazer): um campo vazio naquela versão some do JSON salvo, e um
      // spread manteria o valor da versão atual (ex.: a cor de título pedida depois).
      const campos = {} as Record<string, unknown>;
      for (const k of SNAPSHOT_KEYS) if (k !== "versao") campos[k] = (snap as Record<string, unknown>)[k];
      restauradoCompleto = campos as Partial<PostState>;
      restauradoVisual = undefined;
      console.log(`${ctx.tag}:    voltar à versão ${n} (estilo ${snap.layoutStyle})`);
    } else {
      avisosFoto.push(MSG.versaoNaoEncontrada(n, atual.versao));
    }
  }
  if (acoes.some((a) => a.tipo === "desfazer")) return desfazer(latest, input.messageId, ctx);
  // Reply citando uma versão anterior: ela inteira é a base (e o "voltar à versão" do GPT, se veio, já é ela).
  let citadaDe: number | null = null;
  if (input.restaurarVersao && !restauradoCompleto) {
    restauradoCompleto = input.restaurarVersao.campos;
    restauradoVisual = undefined;
    citadaDe = input.restaurarVersao.versao;
  }

  const draft: PostState = {
    ...markProcessed(atual, input.messageId),
    // Versão pedida inteira (inclui foto e textos), ou só o visual da arte citada.
    ...(restauradoCompleto ?? {}),
    ...(restauradoVisual ?? {}),
    dados: { ...(restauradoCompleto?.dados ?? atual.dados) },
    mensagens: [...atual.mensagens, input.pedido],
    instrucoesLegenda: [...(atual.instrucoesLegenda ?? [])],
  };
  const res = aplicarAcoes(acoes, { draft, atual, marca: { logoScale: brand.logoScale, variantes: brand.variantesPaleta, fotosDoEstudio: contarFotosComFundo(brand) }, campanha: campanhaAtual ?? (atual.layoutStyle === "campanha" ? designFor(atual, brand).campanha : null) });
  // "Tire os benefícios": os da direção do Diretor também saem (a arte volta limpa).
  if (tirarBeneficios && draft.direcao?.pilulas?.length) {
    draft.direcao = { ...draft.direcao, pilulas: [] };
    res.porGrupo.conteudo = [...(res.porGrupo.conteudo ?? []).filter((r) => !/t[óo]picos/.test(r)), "sem a lista de tópicos"];
    res.grupos.add("conteudo");
  }
  // "Tira o X" do subtítulo: sai o trecho citado (ou o subtítulo inteiro).
  if (remover?.campo === "subtitulo") {
    draft.dados = { ...draft.dados, subtitulo: semTrechoCitado(specAntes.editorial?.subtitulo ?? atual.dados.subtitulo ?? "", remover.citado) };
    draft.textoEditado = true;
    res.porGrupo.conteudo = [...(res.porGrupo.conteudo ?? []), draft.dados.subtitulo ? `subtítulo "${draft.dados.subtitulo}"` : "sem o subtítulo"];
    res.grupos.add("conteudo");
  }
  // "Não é sobre curso": o post é de ATENDIMENTO — tira o curso dos dados (serviços, oferta, título).
  if (remover?.naoECurso) {
    const limpo = semCursoInventado(draft.dados, [], { forcar: true });
    if (limpo.mudou) draft.dados = limpo.dados;
    if (ctaDeCurso(draft.cta)) draft.cta = CTA_ATENDIMENTO;
  }
  // Tema mudou (curso → Brow Lamination, cílios → sobrancelhas): etiqueta, botão e foto do catálogo
  // acompanham — nada de "• CURSO ADVANCED BROW", "GARANTA SUA VAGA" ou foto de cílios grudados.
  if (temaMudou(atual.dados, draft.dados) || remover?.naoECurso) {
    const ajustes: string[] = [];
    const ehCursoAgora = ehPostDeCurso(draft.dados);
    if (!ehCursoAgora && ctaDeCurso(draft.cta)) {
      draft.cta = CTA_ATENDIMENTO;
      ajustes.push(`botão "${CTA_ATENDIMENTO}"`);
    }
    if (draft.direcao && !acoes.some((a) => a.tipo === "etiqueta") && !draft.ocultar?.includes("kicker")) {
      const k = kickerDoTema(draft.dados);
      if (k && k !== draft.direcao.kicker) {
        draft.direcao = { ...draft.direcao, kicker: k };
        ajustes.push(`etiqueta "${k.toLocaleUpperCase("pt-BR")}"`);
      }
    }
    if (!draft.fotoPropria && draft.fotoUrl && !input.fotoUrl && !acoes.some((a) => a.tipo === "trocar_foto")) {
      draft.fotoUrl = "";
      draft.fotoFonte = undefined;
      ajustes.push("foto do novo tema");
    }
    if (ajustes.length) {
      res.porGrupo.conteudo = [...(res.porGrupo.conteudo ?? []), ...ajustes];
      res.grupos.add("conteudo");
      console.log(`${ctx.tag}:    tema mudou — ${ajustes.join(", ")}`);
    }
  }
  if (divisaoPedida) {
    const antes = atual.divisaoFoto;
    draft.divisaoFoto = proximaDivisao(antes, draft.formato, divisaoPedida);
    const pct = Math.round(draft.divisaoFoto * 100);
    const txt = draft.divisaoFoto === antes
      ? `a foto já está no ${divisaoPedida === "menos_foto" ? "mínimo" : "máximo"} (${pct}% da arte)`
      : divisaoPedida === "menos_foto" ? `mais espaço para o texto (foto em ~${pct}% da arte)` : `foto maior, degradê mais baixo (foto em ~${pct}% da arte)`;
    res.porGrupo.visual = [...(res.porGrupo.visual ?? []), txt];
    res.grupos.add("visual");
  }
  if (inteiraPedida) {
    draft.fotoInteira = true;
    draft.enquadramento = clampFraming({ ...clampFraming(draft.enquadramento), zoom: 1, x: null, y: null });
    res.porGrupo.visual = [...(res.porGrupo.visual ?? []), "foto inteira na largura (as duas sobrancelhas sem cortar as pontas)"];
    res.grupos.add("visual");
  } else if (acoes.some((a) => (a.tipo === "zoom_foto" && a.direcao === "aproximar") || a.tipo === "foco_foto") && draft.fotoInteira) {
    // Pediu para aproximar: volta ao recorte (a foto inteira deixaria o zoom sem efeito).
    draft.fotoInteira = false;
  }
  // "Coloque os benefícios" sem tópicos vindos do pedido/GPT: os da direção ou 3–4 benefícios reais do procedimento.
  if (colocarBeneficios && itensDaArte(draft.dados.itens).length < 2) {
    const daDirecao = itensDaArte((draft.direcao?.pilulas ?? []).map((p) => p.replace(/\*/g, "")));
    const novos = daDirecao.length >= 2 ? daDirecao : await beneficiosDoProcedimento({
      mensagem: input.pedido, titulo: draft.dados.texto_destaque, servicos: draft.dados.servicos ?? [],
    }).catch((e) => {
      console.warn(`${ctx.tag}:    falha ao escrever os benefícios:`, e);
      return [] as string[];
    });
    if (novos.length >= 2) {
      draft.dados = { ...draft.dados, itens: itensDaArte(novos) };
      res.porGrupo.conteudo = [...(res.porGrupo.conteudo ?? []).filter((r) => !/t[óo]picos/.test(r)), `${novos.length} tópicos na arte`];
      res.grupos.add("conteudo");
      console.log(`${ctx.tag}:    benefícios na arte: ${JSON.stringify(novos)}`);
    } else {
      avisosFoto.push(MSG.semBeneficios);
    }
  }
  // Título trocado para OUTRO procedimento/curso ("Advanced Brow" num post de extensão de cílios):
  // serviços e oferta acompanham, para a legenda, o "Outra legenda" e as hashtags falarem do assunto certo.
  const tituloNovo = acoes.find((a) => a.tipo === "texto_arte" && typeof a.titulo === "string" && a.titulo.trim())?.titulo as string | undefined;
  if (tituloNovo && tituloTrocaDeAssunto(tituloNovo, atual.dados.servicos ?? [], atual.dados.texto_destaque)) {
    const assunto = await assuntoCorrigido({
      mensagem: input.pedido, tituloNovo, servicos: atual.dados.servicos ?? [], acao_promocional: atual.dados.acao_promocional,
      titulo: atual.dados.texto_destaque, cursos: brand.cursos,
    }).catch((e) => {
      console.warn(`${ctx.tag}:    falha ao ler o assunto novo (mantém os serviços):`, e);
      return null;
    });
    if (assunto) {
      draft.dados = { ...draft.dados, ...assunto };
      console.log(`${ctx.tag}:    assunto do post atualizado pelo título novo: ${JSON.stringify(assunto)}`);
    }
  }
  // "Troca a foto" com fotos do estúdio no painel: a próxima foto REAL compatível com o tema que
  // ainda não apareceu neste post; acabaram → banco do nicho (semente seguinte).
  if (acoes.some((a) => a.tipo === "trocar_foto") && !draft.fotoPropria && brand.fotosEstudio?.length) {
    const troca = fotoDaTroca(atual, brand.fotosEstudio, designFor(atual, brand).fotoUrl);
    draft.fotoUrl = troca.fotoUrl;
    draft.fotoFonte = troca.fotoFonte;
    if (troca.fotoFonte === "estudio" && res.porGrupo.visual) {
      res.porGrupo.visual = res.porGrupo.visual.map((r) => (r === "outra foto do banco profissional" ? "outra foto do seu estúdio" : r));
    }
    console.log(`${ctx.tag}:    trocar foto: ${troca.fotoFonte === "estudio" ? `foto do estúdio ${semTelefone(troca.fotoUrl)}` : "fotos do estúdio compatíveis já usadas → banco do nicho"}`);
  }
  // Cor escolhida explicitamente (hex dito, "mais claro") fica como ela pediu; pedido comum volta ao ajuste automático.
  const exatas = coresExatasApos(atual.coresExatas, acoes, input.pedido);
  draft.coresExatas = exatas.length ? exatas : undefined;
  draft.ultimoAlvoCor = ultimoAlvoCorApos(atual.ultimoAlvoCor, acoes);
  // Foto já na borda daquele lado (eixo em ±1, ou a janela já mostra a foto inteira nesse eixo):
  // nunca "não entendi" — avisa que chegou no limite e sugere afastar.
  const posAcao = acoes.find((a) => a.tipo === "posicao_foto") as (AcaoPedida & PedidoPosicaoFoto) | undefined;
  if (posAcao && draft.fotoUrl) {
    const antes = clampFraming(atual.enquadramento);
    const depois = clampFraming(draft.enquadramento);
    // Kit Editorial: a janela real da foto da arquitetura e o zoom efetivo do Kit (não a caixa dos layouts antigos).
    const specDraft = designFor(draft, brand);
    const box = specDraft.editorial ? janelaDaFoto(specDraft.editorial) : photoBoxFor(specDraft);
    // Composições do retrato: a foto COBRE a janela da composição (largura toda), então há sobra vertical
    // mesmo sem zoom — a folga é medida como num recorte comum, nunca pela proporção da própria foto.
    const zoomEfetivo = specDraft.editorial ? specDraft.editorial.foto.zoom ?? 1 : depois.zoom;
    const jaAberta = specDraft.editorial ? zoomEfetivo <= 1 : depois.zoom <= FRAMING.zoomMin;
    const folga = await folgaDaFoto(draft.fotoUrl, box.w, box.h, specDraft.editorial ? { ...depois, zoom: zoomEfetivo } : depois);
    const lados = ladosNoLimite(posAcao, antes, depois, folga);
    const pedidos = [posAcao.horizontal, posAcao.vertical].filter((l) => l !== "manter" && l !== "centro").length;
    if (lados.length) {
      if (lados.length >= pedidos) {
        // Nada andou: o recorte fica como estava (a arte não é refeita igual).
        draft.enquadramento = atual.enquadramento;
        if (res.porGrupo.visual) res.porGrupo.visual = res.porGrupo.visual.filter((r) => !/^(rosto\/foto movido|mostrando mais|foto centralizada|centralizada na horizontal)/.test(r));
        if (!res.porGrupo.visual?.length) res.grupos.delete("visual");
      }
      // Sem sobra no eixo (a janela já mostra a foto de ponta a ponta) ≠ já foi até a borda.
      const eixos = [posAcao.horizontal !== "manter" && posAcao.horizontal !== "centro" ? "x" : "", posAcao.vertical !== "manter" && posAcao.vertical !== "centro" ? "y" : ""].filter(Boolean) as ("x" | "y")[];
      const semSobra = folga !== null && eixos.length > 0 && eixos.every((e) => folga[e] < 8);
      avisosFoto.push(MSG.fotoNoLimite(lados, semSobra, jaAberta));
      console.log(`${ctx.tag}:    foto no limite (${lados.join(", ")}) — folga ${JSON.stringify(folga)}`);
    } else if ((posAcao.horizontal === "centro" || posAcao.vertical === "centro") && antes.x === depois.x && antes.y === depois.y) {
      avisosFoto.push(MSG.fotoJaCentralizada);
    }
  }
  // Fundo editorial por nome / harmonizado: título, destaque e textos que conversam com ele
  // (creme e champanhe no rubi), salvo se ela pediu a cor de algum deles no mesmo pedido.
  const fundoNovo = corEditorial ?? (harmonizado ? textosParaFundo(harmonizado) : null);
  if (fundoNovo) aplicarTextosDoFundo(draft, fundoNovo, acoes);
  if (restauradaDe) {
    res.porGrupo.visual = [`de volta à versão ${restauradaDe}`, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  } else if (citadaDe) {
    res.porGrupo.visual = [`a partir da versão ${citadaDe} que você marcou (mesma foto, giro e estilo)`, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  } else if (hibridoResumo) {
    res.porGrupo.visual = [hibridoResumo, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  } else if (restauradoVisual) {
    res.porGrupo.visual = [`no estilo da arte que você marcou (${LAYOUT_STYLE_INFO[restauradoVisual.layoutStyle ?? "editorial"]?.nome ?? "anterior"})`, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  }
  if (input.trazerFoto) {
    const { campos, de, mesma } = input.trazerFoto;
    Object.assign(draft, campos);
    const mudouRecorte = JSON.stringify(clampFraming(campos.enquadramento)) !== JSON.stringify(clampFraming(atual.enquadramento));
    if (mesma) avisosFoto.push(mudouRecorte ? MSG.mesmaFotoNasOpcoes(de) : MSG.mesmaFotoSemMudanca);
    else {
      res.porGrupo.visual = [`com a foto da opção ${de}`, ...(res.porGrupo.visual ?? [])];
      res.grupos.add("visual");
    }
  }
  if (input.sazonal?.tipo === "aplicar") {
    // A paleta COMPLETA da data de uma vez (as cores soltas pedidas antes saem). Tema fora dos
    // presets: paleta gerada pelo GPT para a data (ou a heurística), validada no contraste.
    const pedido = input.sazonal;
    const nova: Sazonal =
      pedido.id !== ID_PERSONALIZADA
        ? { id: pedido.id, modo: "tema" }
        : atual.sazonal?.tema && atual.sazonal.tema.nome === pedido.nome
          ? { ...atual.sazonal, modo: "tema" }
          : campanhaPersonalizada(pedido.nome ?? "a data", await paletaDeTema(pedido.nome ?? "").catch((e) => {
              console.warn(`${ctx.tag}:    falha ao gerar a paleta do tema (uso a de partida):`, e);
              return null;
            }));
    const data = infoDaCampanha(nova);
    draft.sazonal = nova;
    draft.corFundo = draft.corTitulo = draft.corTexto = draft.corDestaque = undefined;
    draft.coresExatas = undefined;
    res.porGrupo.visual = [`com as cores de ${data.nome} (${data.nomePaleta})`, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
    avisosFoto.push(MSG.comoVoltarCoresDaMarca);
  } else if (input.sazonal?.tipo === "voltar_marca") {
    draft.sazonal = undefined;
    draft.corFundo = draft.corTitulo = draft.corTexto = draft.corDestaque = undefined;
    draft.coresExatas = undefined;
    res.porGrupo.visual = ["de volta às cores da marca", ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  }
  if (fotoDeVolta) {
    Object.assign(draft, fotoDeVolta);
    res.porGrupo.visual = ["com a foto anterior de volta", ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  }
  if (fotoDaPessoa && !input.fotoUrl) {
    draft.fotoUrl = fotoDaPessoa.url;
    draft.fotoPropria = false;
    draft.fotoFonte = "estudio";
    draft.enquadramento = clampFraming({ zoom: 1 });
    res.porGrupo.visual = [`com a sua foto do estúdio${fotoDaPessoa.nota ? ` (${fotoDaPessoa.nota})` : ""}`, ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  }
  if (input.fotoUrl) {
    draft.fotoUrl = input.fotoUrl;
    draft.fotoPropria = true;
    draft.fotoFonte = undefined;
    draft.enquadramento = clampFraming({ zoom: 1 }); // rotação/brilho eram da foto anterior
    res.porGrupo.visual = ["com a sua foto", ...(res.porGrupo.visual ?? [])];
    res.grupos.add("visual");
  }
  if (input.referencia) {
    const plano = planoPara(input.referencia, input.pedido, brand);
    aplicarPlano(draft, plano);
    // A imagem de referência tinha entrado como foto da arte: sai, e volta a foto anterior.
    if (input.referencia.url && atual.fotoPropria && atual.fotoUrl === input.referencia.url) {
      const anterior = [...(atual.historico ?? [])].reverse().find((h) => h.fotoUrl !== input.referencia!.url);
      draft.fotoPropria = Boolean(anterior?.fotoPropria);
      draft.fotoUrl = draft.fotoPropria ? anterior!.fotoUrl : "";
      draft.fotoFonte = undefined;
      draft.enquadramento = clampFraming({ zoom: 1 });
      plano.aproveitado.unshift("tirei a imagem de dentro da arte e");
    }
    res.porGrupo.visual = [...(res.porGrupo.visual ?? []), "no estilo da referência"];
    res.grupos.add("visual");
    avisosFoto.push(MSG.referenciaUsada(plano.aproveitado, plano.fora));
  }
  if (brand.nichoCategoria) draft.dados = { ...draft.dados, categoria_imagem: brand.nichoCategoria };

  // Kit: a arquitetura acompanha o conteúdo (benefícios ativos = uma que os desenha; foto da cliente =
  // nunca o trio do catálogo) e fica gravada, para o "troca o estilo" seguinte partir da arte real.
  if (kitEditorialAtivo() && draft.direcao) {
    const arq = arquiteturaQueCabe(draft.direcao.arquitetura, conteudoDoPost(draft, brand));
    if (arq !== draft.direcao.arquitetura) {
      console.log(`${ctx.tag}:    arquitetura ${draft.direcao.arquitetura} → ${arq} (o conteúdo pede outra)`);
      draft.direcao = { ...draft.direcao, arquitetura: arq };
    }
  }
  // Kit Editorial: foto nova da cliente ganha a análise de visão (foco e alvos das setas).
  if (kitEditorialAtivo()) await analisarFotoDaCliente(draft, ctx);

  // "Só não consegui: trocar a imagem" quando a foto TROCOU (ou o título quando ele mudou): o aviso só
  // fica para o que de fato não foi aplicado.
  const fotoTrocou = draft.fotoUrl !== atual.fotoUrl || draft.fotoSeed !== atual.fotoSeed || draft.fotoFonte !== atual.fotoFonte || draft.fotoPropria !== atual.fotoPropria;
  const textoMudou = draft.dados.texto_destaque !== atual.dados.texto_destaque || draft.dados.subtitulo !== atual.dados.subtitulo ||
    JSON.stringify(draft.dados.itens ?? []) !== JSON.stringify(atual.dados.itens ?? []);
  const naoFeitos = avisosDoQueNaoFoiFeito(interp.naoSuportado, { fotoTrocou, textoMudou });
  if (naoFeitos.length !== interp.naoSuportado.length) {
    console.log(`${ctx.tag}:    avisos já atendidos neste ajuste saem: ${JSON.stringify(interp.naoSuportado.filter((s) => !naoFeitos.includes(s)))}`);
    interp = { ...interp, naoSuportado: naoFeitos };
  }
  // Título/tópicos que não cabem no layout: reescritos em frase completa (nunca cortados no meio) + 1 frase explicando.
  if (textoMudou || draft.layoutStyle !== atual.layoutStyle) avisosFoto.push(...(await caberNaArte(draft, ctx, atual)));

  const spec = designFor(draft, brand);
  const mudouArte =atual.assinatura ? visualSignature(spec) !== atual.assinatura : res.grupos.has("visual") || res.grupos.has("conteudo");
  const pedidosLegenda = res.porGrupo.legenda ?? [];
  const extras = (aplicouAlgo: boolean) =>
    [
      interp.naoSuportado.length ? MSG.naoSuportado(interp.naoSuportado, aplicouAlgo) : "",
      // Zoom no limite (Kit): resposta honesta própria, não o "Não deu para aplicar" genérico.
      res.avisos.includes(AVISO_FOTO_ABERTA) ? MSG.fotoJaAberta : "",
      res.avisos.some((a) => a !== AVISO_FOTO_ABERTA) ? MSG.avisos(res.avisos.filter((a) => a !== AVISO_FOTO_ABERTA)) : "",
      ...avisosFoto,
    ]
      .filter(Boolean)
      .join("\n");

  // Nada muda na arte nem na legenda.
  if (!mudouArte && !pedidosLegenda.length) {
    // Post cancelado/descartado + "faz de novo" (com ou sem ações que repetem o que já está lá): volta para aprovação.
    // "faz de novo" explícito reativa mesmo se o GPT pôs ruído em nao_suportado ("não posso criar…").
    const pediuDeNovo = !acoes.length && isRedoRequest(input.pedido);
    if ((pediuDeNovo || !interp.naoSuportado.length) && !avisosFoto.length && latest.status !== "aguardando_aprovacao") return reativar(latest, input.messageId, ctx);
    await savePostState(draft.dados === atual.dados ? markProcessed(atual, input.messageId) : { ...draft, assinatura: atual.assinatura });
    const msg = extras(false);
    console.log(`${ctx.tag}:    nada a mudar na arte${msg ? " — avisando o que não é suportado" : " — pedindo detalhes"}`);
    // Fica em aberto: a próxima resposta curta ("a cor do título") completa este pedido.
    lembrarAjuste(ctx, latest.id, input.pedido, true);
    if (restauradaDe ?? citadaDe) return reply(ctx, MSG.jaEhEssaVersao((restauradaDe ?? citadaDe)!));
    if (msg) return reply(ctx, msg);
    return reply(ctx, falaDeCor(input.pedido) && !alvoCitado(input.pedido) ? MSG.qualElementoCor(pedeCoresDaMarca(input.pedido)) : MSG.naoEntendiAjuste());
  }

  // Algo vai mudar: o pedido deixa de estar em aberto (mas segue como contexto de um ajuste de cor).
  lembrarAjuste(ctx, latest.id, input.pedido, false);

  // Só a legenda: na etapa da arte fica anotada; na etapa da legenda, reescreve agora.
  if (!mudouArte) {
    const st: PostState = { ...draft, assinatura: atual.assinatura, imageUrl: atual.imageUrl };
    if (etapa === "legenda" && latest.status === "aguardando_aprovacao") {
      return ajustarLegenda(latest, st, acoes, ctx, extras(true));
    }
    await savePostState(st);
    const msg = MSG.legendaAnotada(pedidosLegenda.join(", "), false);
    return reply(ctx, [msg, extras(true)].filter(Boolean).join("\n"));
  }

  await ack(
    ctx,
    input.fotoUrl ? MSG.usandoFoto(ctx.nome)
    : isVagueComplaint(input.pedido) ? MSG.desculpasRefazendo(ctx.nome)
    : isComplaint(input.pedido) ? MSG.desculpasAjustando(ctx.nome)
    : MSG.ajustandoAgora(ctx.nome),
  );
  draft.historico = [...(atual.historico ?? []), snapshot(atual)].slice(-MAX_HISTORICO);
  draft.versao = atual.versao + 1;
  draft.etapa = "arte"; // mudou a arte: a legenda final é escrita de novo na próxima aprovação
  const result = await renderVersion(draft, ctx);
  if (!result) return reply(ctx, MSG.falhaAjuste);

  // Cores informadas = cores desenhadas: um rosa claro fechado para dar leitura no branco aparece
  // com o hex real, e uma frase curta explica o ajuste.
  const p = result.spec.paleta;
  const cores = resumoComCoresReais([...(res.porGrupo.visual ?? []), ...(res.porGrupo.conteudo ?? [])].join(", "), [
    [result.state.corTitulo, p.titulo], [result.state.corTexto, p.texto], [result.state.corDestaque, p.destaque], [result.state.corFundo, p.fundo],
  ]);
  if (cores.ajustou) console.log(`${ctx.tag}:    cor pedida ajustada para leitura — informada a cor real: ${cores.resumo}`);
  // Texto anunciado = texto desenhado (título/subtítulo do spec), nunca só o que foi pedido.
  const resumoArte = resumoDoTextoReal(cores.resumo, result.spec);
  const suave = corEscolhidaExata(input.pedido) ? avisoCorSuave(result.spec) : null;
  const intro = [
    MSG.versaoAjustada(result.state.versao, result.state.formato, resumoArte, nomeDoVisual(result.spec)),
    cores.ajustou ? MSG.corAjustadaLeitura : "",
    suave ?? "",
    pedidosLegenda.length ? MSG.legendaAnotada(pedidosLegenda.join(", "), true) : "",
    extras(true),
  ].filter(Boolean).join("\n\n");
  await sendArt(result.state, intro, ctx);
}

/** Guarda o último pedido de ajuste da arte na memória da conversa. */
function lembrarAjuste(ctx: Ctx, postId: string, pedido: string, pendente: boolean): void {
  // Guarda o pedido original (sem o complemento "— aplicar em: …"), para não encadear complementos.
  ctx.conv.ajusteEmAberto = { postId, pedido: pedido.split(SEPARADOR_ALVO)[0], em: new Date().toISOString(), pendente };
}

/** Volta à versão anterior guardada no histórico (sem renderizar de novo). */
async function desfazer(latest: LatestPost, messageId: string, ctx: Ctx): Promise<void> {
  const atual = latest.state;
  const historico = atual.historico ?? [];
  const anterior = historico[historico.length - 1];
  if (!anterior?.imageUrl) {
    await savePostState(markProcessed(atual, messageId));
    return reply(ctx, MSG.nadaParaDesfazer);
  }
  // Campo por campo: no JSON salvo, um campo que era undefined (ex.: sem cor de título) some do
  // snapshot, e um simples spread manteria o valor da versão desfeita.
  const restaurado = {} as Record<string, unknown>;
  for (const k of SNAPSHOT_KEYS) restaurado[k] = (anterior as Record<string, unknown>)[k];
  const next: PostState = {
    ...markProcessed(atual, messageId),
    ...(restaurado as PostSnapshot),
    historico: historico.slice(0, -1),
    versao: atual.versao + 1,
    etapa: "arte",
    legenda: "",
  };
  console.log(`${ctx.tag}:    desfazer — volta à v${anterior.versao} (agora v${next.versao})`);
  await savePostState(next);
  await updatePost(next.postId, { status: "aguardando_aprovacao", image_url: next.imageUrl, texto_destaque: next.dados.texto_destaque });
  await sendArt(next, MSG.desfeito(next.versao), ctx);
}

/** Post cancelado/descartado + "faz de novo" sem mudanças: volta a mesma arte para aprovação. */
async function reativar(latest: LatestPost, messageId: string, ctx: Ctx): Promise<void> {
  const next: PostState = { ...markProcessed(latest.state, messageId), versao: latest.state.versao + 1, etapa: "arte" };
  console.log(`${ctx.tag}:    post ${latest.id} reativado como v${next.versao}`);
  if (!next.imageUrl) {
    const result = await renderVersion(next, ctx);
    if (!result) return reply(ctx, MSG.falhaAjuste);
    return sendArt(result.state, MSG.reativado(result.state.versao), ctx);
  }
  await savePostState(next);
  await updatePost(next.postId, { status: "aguardando_aprovacao" });
  await sendArt(next, MSG.reativado(next.versao), ctx);
}

// ---------------------------------------------------------------------------
// Legenda (só depois da aprovação da arte)
// ---------------------------------------------------------------------------

/** Arte aprovada: escreve a legenda final (com os pedidos anotados) e pede a aprovação final. */
async function finalizarArte(pendente: LatestPost, messageId: string, ctx: Ctx): Promise<void> {
  const st = markProcessed(pendente.state, messageId);
  // Story (9:16) não tem legenda de feed nem hashtags: vai o kit rápido (adesivo + enquete/caixinha).
  if (st.formato === "story") return enviarKitDeStory(st, 0, MSG.kitStoryIntro(ctx.nome), ctx);
  const brand = await brandFor(ctx);
  const abordagem: AbordagemLegenda = (st.abordagemLegenda as AbordagemLegenda | undefined) ?? proximaAbordagem();
  console.log(`${ctx.tag}: 13) arte v${st.versao} APROVADA — escrevendo a legenda final (abordagem ${abordagem})…`);
  const t = Date.now();
  let dados = st.dados;
  try {
    const cap = await writeCaption({
      dados: st.dados,
      modo: "nova",
      abordagem,
      instrucoes: st.instrucoesLegenda,
      historico: recentTurns(ctx.conv).slice(0, -1),
      marca: { nome: brand.nomeMarca, cidade: brand.cidade },
      perfil: contextoDaMarca(brand),
      diaDePostar: diaDePostarDo(st),
      campanha: campanhaDo(st),
      pessoa: brand.pessoaLegenda,
      exemplos: brand.memoria?.exemplosLegenda,
    });
    dados = { ...st.dados, legenda: cap.legenda, hashtags: cap.hashtags.length ? cap.hashtags : st.dados.hashtags };
    console.log(`${ctx.tag}:    legenda escrita (${elapsed(t)})`);
  } catch (e) {
    console.warn(`${ctx.tag}:    falha ao escrever a legenda — usando o rascunho da criação:`, e);
  }
  const next: PostState = {
    ...st,
    dados,
    etapa: "legenda",
    alternativa: undefined,
    abordagemLegenda: abordagem,
    legenda: buildInstagramCaption(designFor({ ...st, dados }, brand), dados, { pessoa: brand.pessoaLegenda }),
  };
  await savePostState(next);
  await sendCaption(next, MSG.legendaFinalIntro(ctx.nome), ctx);
}

/** Pedido de ajuste da legenda na etapa da legenda: reescreve/edita e reenvia. */
async function ajustarLegenda(latest: LatestPost, st: PostState, acoes: AcaoPedida[], ctx: Ctx, extras: string): Promise<void> {
  // Story: "outra legenda" = outra frase do kit rápido (nunca o textão de feed).
  if (st.formato === "story") return enviarKitDeStory(st, (st.kitStory ?? 0) + 1, [MSG.kitStoryNovo, extras].filter(Boolean).join("\n"), ctx);
  const brand = await brandFor(ctx);
  const ultima = [...acoes].reverse().find((a) => a.tipo === "legenda");
  const modo = (typeof ultima?.modo === "string" ? ultima.modo : "reescrever") as CaptionMode;
  const instrucao = typeof ultima?.instrucao === "string" ? ultima.instrucao : "";
  const novaAbordagem = modo === "reescrever" || modo === "angulo";
  const abordagem: AbordagemLegenda = novaAbordagem
    ? proximaAbordagem(st.abordagemLegenda)
    : ((st.abordagemLegenda as AbordagemLegenda | undefined) ?? proximaAbordagem());
  console.log(`${ctx.tag}: 12b) ajustando a legenda (${modo}${novaAbordagem ? `, abordagem ${abordagem}` : ""})…`);
  try {
    const cap = await writeCaption({
      dados: st.dados,
      modo,
      abordagem,
      legendaAtual: latest.state.dados.legenda,
      instrucoes: [instrucao || modo],
      historico: recentTurns(ctx.conv).slice(0, -1),
      marca: { nome: brand.nomeMarca, cidade: brand.cidade },
      perfil: contextoDaMarca(brand),
      diaDePostar: diaDePostarDo(st),
      campanha: campanhaDo(st),
      pessoa: brand.pessoaLegenda,
      exemplos: brand.memoria?.exemplosLegenda,
    });
    const dados = { ...st.dados, legenda: cap.legenda, hashtags: cap.hashtags.length ? cap.hashtags : st.dados.hashtags };
    const next: PostState = { ...st, dados, abordagemLegenda: abordagem, etapa: "legenda", pedidosLegenda: [...(st.pedidosLegenda ?? []), instrucao || modo].slice(-10), legenda: buildInstagramCaption(designFor({ ...st, dados }, brand), dados, { pessoa: brand.pessoaLegenda }) };
    await savePostState(next);
    // A instrução é texto interno (do interpretador): nunca vai para a cliente.
    await sendCaption(next, [MSG.legendaAjustada(""), extras].filter(Boolean).map(semAnotacoesInternas).join("\n"), ctx);
  } catch (e) {
    console.error(`${ctx.tag}: falha ao ajustar a legenda:`, e);
    await reply(ctx, "😕 Não consegui ajustar a legenda agora. A anterior continua valendo — tente de novo em instantes.");
  }
}

/**
 * Etapa da legenda sem pedido de arte: reescreve SÓ a legenda. Se a mensagem corrige o assunto, os
 * serviços e a oferta do post são atualizados antes (sem vazar o serviço do pedido original).
 */
async function legendaSemMexerNaArte(latest: LatestPost, interp: Interpretacao, pedido: string, messageId: string, ctx: Ctx): Promise<void> {
  const st0 = markProcessed(latest.state, messageId);
  const brand = await brandFor(ctx);
  const descartadas = interp.acoes.filter((a) => a.tipo !== "legenda");
  let acoes = interp.acoes.filter((a) => a.tipo === "legenda");
  let dados = st0.dados;
  let aviso = "";
  // Catálogo real do estúdio: o corretor nunca troca o assunto por um serviço inventado.
  const catalogo = [...(brand.servicos ?? []), ...(brand.cursos ?? []), ...(dados.servicos ?? [])];
  const mesmoAssunto = refinaMesmoAssunto(pedido, dados.servicos ?? [], catalogo);
  if (mesmoAssunto && pareceCorrecaoDeAssunto(pedido)) console.log(`${ctx.tag}:    etapa da legenda: pedido refina o MESMO procedimento — assunto mantido`);
  if ((descartadas.length || pareceCorrecaoDeAssunto(pedido)) && !mesmoAssunto) {
    const assunto = await assuntoCorrigido({
      mensagem: pedido, servicos: dados.servicos ?? [], acao_promocional: dados.acao_promocional, titulo: dados.texto_destaque, cursos: brand.cursos,
    }).catch((e) => {
      console.warn(`${ctx.tag}:    falha ao ler a correção de assunto:`, e);
      return null;
    });
    const servicos = assunto ? servicosDoCatalogo(assunto.servicos, catalogo, { atuais: dados.servicos ?? [], pedido }) : null;
    if (assunto && !servicos) console.log(`${ctx.tag}:    etapa da legenda: corretor sugeriu serviço fora do catálogo ${JSON.stringify(assunto.servicos)} — ignorado`);
    const igualAoAtual = Boolean(servicos) && servicos!.join("|").toLowerCase() === (dados.servicos ?? []).join("|").toLowerCase();
    if (assunto && servicos && !igualAoAtual) {
      dados = { ...dados, ...assunto, servicos };
      aviso = MSG.assuntoCorrigido(servicos);
      console.log(`${ctx.tag}:    etapa da legenda: assunto corrigido ${JSON.stringify({ ...assunto, servicos })} (a arte aprovada fica)`);
    }
  }
  if (!acoes.length) acoes = [{ tipo: "legenda", modo: "reescrever", instrucao: pedido }];
  // O assunto novo já está nos dados do post (fonte da verdade do GPT): nada de anotação na instrução.
  if (descartadas.length) console.log(`${ctx.tag}:    etapa da legenda: ações de arte ignoradas sem pedido explícito de arte ${JSON.stringify(descartadas.map((a) => a.tipo))}`);
  // Avisos de "não dá" sobre a arte não fazem sentido aqui: a cliente não pediu nada na arte.
  return ajustarLegenda(latest, { ...st0, dados }, acoes, ctx, aviso);
}

/** Kit rápido do story (adesivo de link + enquete/caixinha) no lugar da legenda; pede a aprovação final. */
async function enviarKitDeStory(st: PostState, variante: number, intro: string, ctx: Ctx): Promise<void> {
  const kit = kitDeStory(st.dados, variante);
  const texto = textoDoKitDeStory(kit);
  console.log(`${ctx.tag}: 13) story v${st.versao} — kit rápido (sem legenda de feed nem hashtags): ${JSON.stringify(kit)}`);
  const next: PostState = {
    ...st,
    dados: { ...st.dados, legenda: texto, hashtags: [] },
    etapa: "legenda",
    alternativa: undefined,
    kitStory: variante,
    legenda: texto,
  };
  await savePostState(next);
  await sendCaption(next, intro, ctx);
}

/** Post já aprovado (não publicado ainda, ou para copiar): reescreve só a legenda. */
async function reescreverLegendaAprovada(latest: LatestPost, acoes: AcaoPedida[], messageId: string, ctx: Ctx): Promise<void> {
  const st = markProcessed(latest.state, messageId);
  if (latest.status === "publicado") {
    await savePostState(st);
    return reply(ctx, "Esse post já foi publicado no Instagram, então a legenda dele não muda mais por aqui 😉 Quer que eu crie um post novo?");
  }
  await ajustarLegenda(latest, st, acoes, ctx, "");
}

// ---------------------------------------------------------------------------
// Aprovação final e publicação
// ---------------------------------------------------------------------------

async function approvePost(pending: LatestPost, messageId: string, ctx: Ctx): Promise<void> {
  const state = markProcessed(pending.state, messageId);
  console.log(`${ctx.tag}: 14) post ${pending.id} APROVADO (v${state.versao}, arte + legenda)`);
  await updatePost(pending.id, { status: "aprovado" });
  await savePostState(state);
  await lembrarAprovacao(state, ctx);

  if (!isInstagramConfigured() || !state.imageUrl) {
    console.log(`${ctx.tag}: Instagram não configurado — publicação automática ignorada`);
    await reply(ctx, MSG.aprovadaSemInstagram);
    return;
  }

  await reply(ctx, MSG.publicando);
  try {
    console.log(`${ctx.tag}: 15) publicando no Instagram (${state.formato})…`);
    const t = Date.now();
    const res = await publishToInstagram({ imageUrl: state.imageUrl, caption: state.legenda, formato: state.formato });
    console.log(`${ctx.tag}: publicado no Instagram (${elapsed(t)}) — media ${res.mediaId} ${res.permalink ?? ""} ✅`);
    await updatePost(pending.id, { status: "publicado" });
    await savePostState({ ...state, instagram: { ...res, publicadoEm: new Date().toISOString() } });
    await reply(ctx, MSG.publicado(state.formato, res.permalink));
  } catch (error) {
    console.error(`${ctx.tag}: falha ao publicar no Instagram (post fica "aprovado"):`, error);
    await reply(ctx, MSG.falhaPublicacao);
  }
}

/**
 * Memória de Aprovações: guarda o resumo do post aprovado (estilo, composição, clima, cores
 * mantidas, textos e preferências pedidas antes de aprovar). Falha nunca bloqueia a aprovação.
 */
async function lembrarAprovacao(state: PostState, ctx: Ctx): Promise<void> {
  if (!aprovacaoConta(state.telefone ?? ctx.to)) {
    console.log(`${ctx.tag}:    telefone de teste — aprovação fora da memória da marca`);
    return;
  }
  try {
    const brand = await brandFor(ctx);
    const total = await registrarAprovacao(aprovacaoDoPost(state, designFor(state, brand)), brand.brandId);
    console.log(`${ctx.tag}:    memória de aprovações atualizada (${total} post(s) na janela)`);
  } catch (e) {
    console.warn(`${ctx.tag}:    falha ao gravar a memória de aprovações (a aprovação vale mesmo assim):`, e);
  }
}

// ---------------------------------------------------------------------------
// Geração de uma versão da arte
// ---------------------------------------------------------------------------

/** Spec da arte para um estado (mesma entrada usada na renderização). */
/**
 * Título e tópicos que passam do espaço do layout viram frases completas que cabem (GPT), em vez do
 * corte cego por palavras. Devolve as frases para a resposta (o que foi adaptado, em 1 frase cada).
 */
async function caberNaArte(draft: PostState, ctx: Ctx, atual?: PostState): Promise<string[]> {
  const notas: string[] = [];
  const itensAtuais = itensDaArte(draft.dados.itens);
  const ehLista = draft.layoutStyle === "lista" || (!draft.layoutStyle && itensAtuais.length >= LISTA.minItens);
  const limiteTitulo = ehLista
    ? { palavras: LISTA.tituloMaxPalavras, caracteres: LISTA.tituloMaxCaracteres }
    : { palavras: COPY_RULES.tituloMaxPalavras, caracteres: COPY_RULES.tituloMaxCaracteres };
  const limiteItem = { palavras: LISTA.itemMaxPalavras, caracteres: LISTA.itemMaxCaracteres };
  const semEnfeite = (t: string) => t.replace(/\p{Extended_Pictographic}|️/gu, "").replace(/^\s*\d{1,2}\s*[.)\-–]\s*/, "").replace(/[.;]+$/, "").replace(/\s+/g, " ").trim();
  const passa = (t: string, l: { palavras: number; caracteres: number }) => t.split(" ").filter(Boolean).length > l.palavras || t.length > l.caracteres;
  const titulo = semEnfeite(draft.dados.texto_destaque ?? "");
  const brutos = ehLista ? (draft.dados.itens ?? []).map(semEnfeite).filter(Boolean) : [];
  const tituloPassa = passa(titulo, limiteTitulo);
  const itensPassam = brutos.some((i) => passa(i, limiteItem));
  if (tituloPassa || itensPassam) {
    try {
      const r = await condensarTextosDaArte({ titulo, itens: brutos, limiteTitulo, limiteItem });
      if (tituloPassa && !passa(semEnfeite(r.titulo), limiteTitulo)) {
        draft.dados = { ...draft.dados, texto_destaque: r.titulo };
        notas.push(`✂️ O título não cabia inteiro na arte: deixei "${r.titulo}" (frase completa, sem cortar no meio).`);
      }
      if (itensPassam) draft.dados = { ...draft.dados, itens: r.itens };
      console.log(`${ctx.tag}:    textos condensados para caber: título ${conteudo(r.titulo)}, ${r.itens.length} tópicos`);
    } catch (e) {
      // Sem a IA, o motor ainda encurta sem cortar frase (lib/design/copy fraseQueCabe).
      console.warn(`${ctx.tag}:    falha ao condensar os textos da arte (fica o encurtamento automático):`, e);
    }
  }
  // Kit Editorial: não existe "Editorial List" antigo — a arquitetura que desenha os benefícios é
  // escolhida pelo motor e o resumo diz quantos foram DESENHADOS (resumoDoTextoReal).
  if (atual && ehLista && atual.layoutStyle !== "lista" && itensAtuais.length >= LISTA.minItens && !kitEditorialAtivo()) {
    notas.push(`📋 Para caber os ${itensAtuais.length} tópicos, passei a arte para o layout de lista (Editorial List).`);
  }
  return notas;
}

// ---------------------------------------------------------------------------
// Kit Editorial: Diretor de Arte (direção de cada post) e análises de foto em cache
// ---------------------------------------------------------------------------

/** Completa as análises de visão do catálogo (1 vez por foto) e atualiza a marca em memória. */
async function fotosAnalisadas(ctx: Ctx): Promise<Brand> {
  const brand = await brandFor(ctx);
  if (!brand.brandId || !brand.fotosEstudio?.some((f) => !f.analise || f.analise.v < VERSAO_ANALISE)) return brand;
  try {
    const fotosEstudio = await garantirAnalisesDoCatalogo(brand.brandId, 4);
    ctx.brand = { ...brand, fotosEstudio };
    console.log(`${ctx.tag}:    análises de foto do catálogo completadas (${fotosEstudio.filter((f) => f.analise).length}/${fotosEstudio.length})`);
  } catch (e) {
    console.warn(`${ctx.tag}:    falha ao analisar as fotos do catálogo (a arte usa o foco automático):`, e);
  }
  return ctx.brand ?? brand;
}

function conteudoDoPost(state: PostState, brand: Brand): ConteudoDoPost {
  return {
    itens: itensDaArte(state.dados.itens).length || (state.direcao?.pilulas?.length ?? 0),
    temOferta: Boolean(state.dados.selo?.trim() || state.dados.urgencia?.trim()),
    fotosDoEstudio: (brand.fotosEstudio ?? []).filter((f) => !f.semFundo && f.analise?.tipo !== "recorte").length,
    mensagem: `${state.mensagens[0] ?? ""} ${state.dados.texto_destaque}`,
    fotoPropria: Boolean(state.fotoPropria && state.fotoUrl),
  };
}

/** Foto enviada pela cliente: análise de visão (foco e alvos das setas) guardada na direção. */
async function analisarFotoDaCliente(state: PostState, ctx: Ctx): Promise<void> {
  if (!state.fotoPropria || !state.fotoUrl || !state.direcao || state.direcao.fotoAnalisada?.url === state.fotoUrl) return;
  const analise = await analisarFotoDaUrl(state.fotoUrl);
  if (analise) {
    state.direcao = { ...state.direcao, fotoAnalisada: { url: state.fotoUrl, analise } };
    console.log(`${ctx.tag}:    foto da cliente analisada: ${analise.tipo}`);
  }
}

/** Agente Diretor de Arte do post novo: arquitetura, atmosfera, cursiva + serifa, destaque e textos curtos. */
async function dirigirPostNovo(state: PostState, mensagem: string, ctx: Ctx): Promise<void> {
  const brand = await fotosAnalisadas(ctx);
  const t = Date.now();
  state.direcao = await dirigirArte({
    mensagem,
    titulo: state.dados.texto_destaque,
    subtitulo: state.dados.subtitulo,
    servicos: state.dados.servicos,
    selo: state.dados.selo,
    oferta: state.dados.acao_promocional,
    itens: itensDaArte(state.dados.itens),
    conteudo: conteudoDoPost(state, brand),
    seed: state.fotoSeed,
  });
  await analisarFotoDaCliente(state, ctx);
  const d = state.direcao;
  console.log(`${ctx.tag}:    Diretor de Arte (${elapsed(t)}): ${d.arquitetura} · ${d.atmosfera} · "${d.cursiva}" + "${d.serifa}"`);
}

const contarFotosComFundo = (b: Brand) => (b.fotosEstudio ?? []).filter((f) => !f.semFundo && f.analise?.tipo !== "recorte").length;

/** Nome do visual da arte para as mensagens (Kit: arquitetura · atmosfera; antigo: estilo). */
function nomeDoVisual(spec: DesignSpec): string {
  // Paleta sazonal ativa (Natal: "Pinheiro & Dourado") sobrepõe as cores da atmosfera: o rótulo mostra o tema.
  return spec.editorial
    ? `${fotoEmRetrato(spec.editorial) ? COMPOSICAO_INFO[spec.editorial.composicao ?? "degrade_imersivo"].nome : ARQUITETURA_INFO[spec.editorial.arquitetura].nome} · ${spec.temaPaleta ?? ATMOSFERA_INFO[spec.editorial.atmosfera].nome}`
    : LAYOUT_STYLE_INFO[spec.layoutStyle].nome;
}

function designFor(state: PostState, brand: Brand): DesignSpec {
  // O dia de postar ("post pra segunda-feira") sai da mensagem da oferta e nunca vai para a arte.
  return applyDesign(entradaDeDesign(state, hashSeed(state.postId)), brand);
}

/**
 * Aplica o motor de design com a identidade do painel, renderiza a arte localmente,
 * publica no Storage e grava a versão como "aguardando_aprovacao". Devolve null se falhar.
 */
async function renderVersion(state: PostState, ctx: Ctx): Promise<{ state: PostState; spec: DesignSpec } | null> {
  const spec = designFor(state, await brandFor(ctx));
  console.log(
    `${ctx.tag}: 8b) design v${state.versao} — ${spec.formato} ${spec.width}x${spec.height} estilo=${spec.layoutStyle} ` +
      `logo=${spec.logoScale} fundo=${spec.paleta.fundo} destaque=${spec.paleta.destaque} enquadramento=${JSON.stringify(spec.enquadramento)} ` +
      `categoria=${spec.categoria} título="${spec.titulo}" subtítulo="${spec.subtitulo}" cta="${spec.cta}"`,
  );
  console.log(`${ctx.tag}:    foto (${spec.fotoPropria ? "do cliente" : `banco, seed ${state.fotoSeed}`}): ${semTelefone(spec.fotoUrl)}`);
  for (const ajuste of spec.ajustes) console.log(`${ctx.tag}:    ajuste: ${ajuste}`);

  let imageUrl: string;
  try {
    console.log(`${ctx.tag}: 9) renderizando a arte…`);
    const t = Date.now();
    const jpeg = await renderArt(spec, { format: "jpeg" });
    imageUrl = await uploadArt(`${state.postId}/v${state.versao}-${Date.now()}.jpg`, jpeg);
    console.log(`${ctx.tag}: arte gerada (${elapsed(t)}, ${(jpeg.length / 1024).toFixed(0)} KB) — ${imageUrl}`);
  } catch (error) {
    console.error(`${ctx.tag}: falha ao gerar a arte do post ${state.postId}:`, error);
    return null;
  }

  const next: PostState = {
    ...state,
    fotoUrl: spec.fotoUrl,
    layoutStyle: spec.layoutStyle,
    logoScale: spec.logoScale,
    enquadramento: spec.enquadramento,
    assinatura: visualSignature(spec),
    imageUrl,
    // Nova versão: a opção 2 da primeira arte deixa de valer (createPost a oferece de novo).
    alternativa: undefined,
    // A legenda final só é escrita na aprovação da arte.
    legenda: "",
  };
  await savePostState(next);
  await updatePost(state.postId, {
    nicho: state.dados.nicho,
    acao_promocional: state.dados.acao_promocional,
    texto_destaque: spec.titulo,
    paleta_cores_sugerida: [spec.paleta.fundo, spec.paleta.texto, spec.paleta.destaque],
    image_url: imageUrl,
    status: "aguardando_aprovacao",
  });
  console.log(`${ctx.tag}: 10) post ${state.postId} v${state.versao} aguardando aprovação da arte ✅`);
  return { state: next, spec };
}

// ---------------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------------

/** Envia a arte e o convite (aprovar / ajustar). Sem legenda: ela vem depois da aprovação. */
async function sendArt(state: PostState, intro: string, ctx: Ctx): Promise<void> {
  await calarAck(ctx);
  try {
    console.log(`${ctx.tag}: 11) enviando arte v${state.versao} para aprovação…`);
    const id = await sendWhatsAppImage(ctx.to, state.imageUrl!, { phoneNumberId: ctx.phoneNumberId, caption: intro });
    addTurn(ctx.conv, "bot", `[arte v${state.versao}] ${intro}`);
    console.log(`${ctx.tag}: arte enviada — ${id} ✅`);
    await lembrarArteEnviada(state, [[id]], ctx);
  } catch (error) {
    addTurn(ctx.conv, "bot", `[arte v${state.versao}] ${intro}`);
    console.error(`${ctx.tag}: falha ao enviar a arte:`, error);
  }
  // A mídia demora mais a chegar ao aparelho que o texto: o atraso garante a ordem arte → convite.
  await new Promise((r) => setTimeout(r, IMAGE_DELIVERY_DELAY_MS));
  // Foto da cliente que chegou deitada e ainda não foi girada: oferece girar com 1 toque.
  const deitada = fotoDeitadaPendente(state, ctx.conv.fotosDeitadas);
  // Uma vez por foto: o botão/lembrete não se repete em toda versão.
  if (deitada) ctx.conv.fotosDeitadas = (ctx.conv.fotosDeitadas ?? []).filter((u) => u !== state.fotoUrl);
  await replyButtons(
    ctx,
    [MSG.pedidoAprovacaoArte(!ctx.conv.tutorialVisto, state.versao), deitada ? MSG.fotoDeitada : ""].filter(Boolean).join("\n\n"),
    deitada ? [BOTAO.aprovarArte, BOTAO.girarFoto, BOTAO.ajustar] : [BOTAO.aprovarArte, BOTAO.ajustar],
  );
  ctx.conv.tutorialVisto = true;
}

/**
 * Guarda no estado o wamid de cada imagem enviada (com a versão/opção e o visual): a cliente pode
 * responder citando uma arte ("coloca a minha foto nesse estilo") e o bot sabe qual é.
 */
async function lembrarArteEnviada(state: PostState, ids: [string, (1 | 2)?][], ctx: Ctx): Promise<void> {
  if (!ids.length) return;
  let st = state;
  for (const [id, opcao] of ids) if (id) st = registrarArteEnviada(st, id, opcao);
  try {
    // Relê o estado salvo: o envio acontece depois da renderização (nada se perde entre os dois).
    const salvo = (await loadPostState(state.postId)) ?? state;
    await savePostState({ ...salvo, artesEnviadas: st.artesEnviadas });
  } catch (e) {
    console.warn(`${ctx.tag}:    falha ao guardar as artes enviadas:`, e);
  }
}

/** Primeira arte em 2 opções: as duas imagens (na ordem) e os botões de escolha. */
async function sendOpcoes(state: PostState, intro: string, ctx: Ctx): Promise<void> {
  await calarAck(ctx);
  const alt = state.alternativa!;
  // As 2 no mesmo estilo (Campanha Pro): o nome da composição diferencia ("Campanha Pro · Manchete Topo").
  const mesmo = state.layoutStyle === alt.layoutStyle;
  const nome = (s?: string, comp?: number) => (s && isLayoutStyle(s) ? `${LAYOUT_STYLE_INFO[s].nome}${mesmo ? ` · ${nomeDaComposicao(s, comp)}` : ""}` : "da marca");
  // Kit Editorial: o nome é a arquitetura · atmosfera de cada opção (nunca um estilo antigo).
  // Paleta sazonal da opção (o Natal na 1, o equilíbrio tema + marca na 2) aparece no lugar da atmosfera.
  // Arte em retrato: o nome é a COMPOSIÇÃO ("Degradê Imersivo", "Revista"), que é o que muda de verdade entre as opções.
  const emRetrato = (d: NonNullable<PostState["direcao"]>) => direcaoEmRetrato(d, { fotoPropria: Boolean(state.fotoPropria && state.fotoUrl) });
  const nomeKit = (d?: PostState["direcao"], sazonal?: PostState["sazonal"] | null) =>
    d && kitEditorialAtivo() ? `${emRetrato(d) ? COMPOSICAO_INFO[d.composicao ?? "degrade_imersivo"].nome : ARQUITETURA_INFO[d.arquitetura].nome} · ${sazonal ? `${infoDaCampanha(sazonal).nomePaleta}${sazonal.modo === "equilibrio" ? " + marca" : ""}` : ATMOSFERA_INFO[d.atmosfera].nome}` : null;
  const imagens: [string, string][] = [
    [state.imageUrl!, `${intro}\n${MSG.opcaoArte(1, nomeKit(state.direcao, state.sazonal) ?? nome(state.layoutStyle, state.composicao))}`],
    [alt.imageUrl, MSG.opcaoArte(2, nomeKit(alt.direcao, alt.sazonal === undefined ? state.sazonal : alt.sazonal) ?? nome(alt.layoutStyle, alt.composicao))],
  ];
  console.log(`${ctx.tag}: 11) enviando arte v${state.versao} em 2 opções (${state.layoutStyle} | ${alt.layoutStyle})…`);
  const enviadas: [string, 1 | 2][] = [];
  for (const [i, [url, caption]] of imagens.entries()) {
    try {
      const id = await sendWhatsAppImage(ctx.to, url, { phoneNumberId: ctx.phoneNumberId, caption });
      console.log(`${ctx.tag}: opção enviada — ${id} ✅`);
      enviadas.push([id, i === 0 ? 1 : 2]);
    } catch (error) {
      console.error(`${ctx.tag}: falha ao enviar uma das opções:`, error);
    }
    addTurn(ctx.conv, "bot", `[arte v${state.versao}] ${caption}`);
    // A mídia demora a chegar: o atraso mantém a ordem opção 1 → opção 2 → botões.
    await new Promise((r) => setTimeout(r, IMAGE_DELIVERY_DELAY_MS));
  }
  await lembrarArteEnviada(state, enviadas, ctx);
  // Os 3 botões já são Opção 1, Opção 2 e Ajustar: o lembrete de girar a foto deitada vai no texto.
  const deitada = fotoDeitadaPendente(state, ctx.conv.fotosDeitadas);
  if (deitada) {
    console.log(`${ctx.tag}:    foto deitada nas 2 opções — lembrete de girar no texto (uma vez)`);
    ctx.conv.fotosDeitadas = (ctx.conv.fotosDeitadas ?? []).filter((u) => u !== state.fotoUrl);
  }
  await replyButtons(ctx, [MSG.escolhaOpcoes(!ctx.conv.opcoesVistas), deitada ? MSG.fotoDeitadaOpcoes : ""].filter(Boolean).join("\n\n"), [BOTAO.opcao1, BOTAO.opcao2, BOTAO.ajustar]);
  ctx.conv.opcoesVistas = true;
  ctx.conv.tutorialVisto = true;
}

/** Envia o aviso, a legenda pronta para copiar e o pedido de aprovação final. */
async function sendCaption(state: PostState, intro: string, ctx: Ctx): Promise<void> {
  await reply(ctx, intro);
  console.log(`${ctx.tag}: 12) enviando legenda (${state.legenda.length} caracteres)…\n${state.legenda}`);
  try {
    await sendWhatsAppText(ctx.to, state.legenda, { phoneNumberId: ctx.phoneNumberId });
  } catch (error) {
    console.error(`${ctx.tag}: falha ao enviar a legenda:`, error);
  }
  addTurn(ctx.conv, "bot", `[legenda] ${state.legenda.slice(0, 240)}`);
  await replyButtons(ctx, MSG.pedidoAprovacaoFinal(isInstagramConfigured(), !ctx.conv.dicasLegenda), [
    isInstagramConfigured() ? { ...BOTAO.aprovarFinal, title: "✅ Aprovar e postar" } : BOTAO.aprovarFinal,
    BOTAO.novaLegenda,
  ]);
  ctx.conv.dicasLegenda = true;
}

/** Envia uma mensagem e registra a fala do bot na memória da conversa. */
async function reply(ctx: Ctx, text: string): Promise<void> {
  await calarAck(ctx);
  await enviarTexto(ctx, text);
}

async function enviarTexto(ctx: Ctx, text: string): Promise<void> {
  addTurn(ctx.conv, "bot", text);
  try {
    await sendWhatsAppText(ctx.to, text, { phoneNumberId: ctx.phoneNumberId });
  } catch (error) {
    console.error(`${ctx.tag}: falha ao responder no WhatsApp:`, error);
  }
}

/** Mensagem com botões de resposta rápida (cai para texto se a Meta recusar). */
async function replyButtons(ctx: Ctx, text: string, botoes: { id: string; title: string }[]): Promise<void> {
  await calarAck(ctx);
  addTurn(ctx.conv, "bot", text);
  try {
    await sendWhatsAppButtons(ctx.to, text, botoes, { phoneNumberId: ctx.phoneNumberId });
  } catch (error) {
    console.error(`${ctx.tag}: falha ao responder no WhatsApp:`, error);
  }
}

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------

/** O bot já falou com este cliente há pouco (fora a mensagem atual)? */
function botFalouHaPouco(ctx: Ctx): boolean {
  const limite = Date.now() - CONVERSA_ATIVA_MS;
  return ctx.conv.turnos.some((t) => t.de === "bot" && Date.parse(t.em) >= limite);
}

/**
 * Confirmação de andamento: agendada (só a primeira do lote) e enviada apenas se nenhuma
 * resposta sair antes de ACK_DELAY_MS — nunca chega depois da resposta nem colada nela.
 */
async function ack(ctx: Ctx, text: string): Promise<void> {
  if (ctx.acked) return;
  ctx.acked = true;
  ctx.ackTimer = setTimeout(() => {
    ctx.ackTimer = undefined;
    ctx.ackEnvio = enviarTexto(ctx, text);
  }, ACK_DELAY_MS);
}

/** Antes de qualquer resposta: cancela a confirmação ainda não enviada (ou espera a que está saindo). */
async function calarAck(ctx: Ctx): Promise<void> {
  if (ctx.ackTimer) {
    clearTimeout(ctx.ackTimer);
    ctx.ackTimer = undefined;
  }
  if (ctx.ackEnvio) {
    const envio = ctx.ackEnvio;
    ctx.ackEnvio = undefined;
    await envio;
  }
}

/** Imagem de referência de estilo já lida (e a URL dela, se tinha entrado como foto da arte). */
interface ReferenciaRecebida {
  leitura: LeituraReferencia;
  url?: string;
}

/** Lê a referência: sharp (cores, luz, proporção) + visão (ocasião, disposição; opcional). */
async function lerReferencia(data: ArrayBuffer, mimeType: string, ctx: Ctx): Promise<LeituraReferencia | null> {
  const buf = Buffer.from(data);
  const t = Date.now();
  try {
    const [base, visao] = await Promise.all([
      analisarReferencia(buf),
      lerReferenciaVisual(buf, mimeType).catch((e) => {
        console.warn(`${ctx.tag}:    visão da referência indisponível — seguindo só com as cores:`, e);
        return null;
      }),
    ]);
    console.log(`${ctx.tag}:    referência lida (${elapsed(t)}): fundo ${base.fundo}, cores ${base.cores.join(" ")}, proporção ${base.proporcao.toFixed(2)}` +
      (visao ? `, ${visao.disposicao}, "${visao.ocasiao || visao.clima}"` : ""));
    return { ...base, visao };
  } catch (e) {
    console.warn(`${ctx.tag}:    falha ao ler a imagem de referência:`, e);
    return null;
  }
}

/** Referência mandada antes do pedido: a foto pendente, ou a última foto (até 30 min) que entrou na arte. */
async function referenciaGuardada(latest: LatestPost | null, ctx: Ctx): Promise<ReferenciaRecebida | undefined> {
  const pendente = await takePendingAsReference(ctx.to).catch(() => null);
  if (pendente) {
    const leitura = await lerReferencia(pendente.data, pendente.mimeType, ctx);
    return leitura ? { leitura } : undefined;
  }
  const u = ctx.conv.ultimaFoto;
  if (!u || Date.now() - Date.parse(u.em) > 30 * 60_000) return undefined;
  const foto = await lerImagem(u.url).catch(() => null);
  if (!foto) return undefined;
  const leitura = await lerReferencia(foto.data, foto.mimeType, ctx);
  if (!leitura) return undefined;
  // Era referência, não foto: deixa de valer como "a minha foto".
  ctx.conv.ultimaFoto = undefined;
  return { leitura, url: latest?.state.fotoUrl === u.url ? u.url : undefined };
}

function planoPara(ref: ReferenciaRecebida, pedido: string, brand: Brand): PlanoReferencia {
  const plano = planoDaReferencia(ref.leitura, {
    variantes: brand.variantesPaleta,
    querCores: asksForReferenceColors(pedido),
    formatoPedido: /\b(story|stories|storie|feed|quadrad\w*)\b/i.test(pedido),
  });
  console.log(`    plano da referência: ${JSON.stringify(plano)}`);
  return plano;
}

/** Aplica o plano da referência no estado (cores, disposição, formato). */
function aplicarPlano(state: PostState, plano: PlanoReferencia): void {
  if (typeof plano.variantePaleta === "number") {
    state.variantePaleta = plano.variantePaleta;
    state.corFundo = state.corDestaque = state.corTitulo = state.corTexto = undefined;
  }
  if (plano.corFundo) {
    state.corFundo = plano.corFundo;
    state.corDestaque = plano.corDestaque;
    state.corTitulo = state.corTexto = undefined;
  }
  if (plano.layoutStyle) {
    state.layoutStyle = plano.layoutStyle;
    state.composicao = plano.composicao;
  }
  if (plano.formato) state.formato = plano.formato;
  state.referencia = { cores: [plano.corFundo, plano.corDestaque].filter((c): c is string => Boolean(c)), resumo: plano.aproveitado.join("; ") };
}

/** Briefing criativo do painel + base do perfil do Instagram, para o texto da arte e a legenda. */
/**
 * DNA das referências com o clima aprendido nas aprovações (quando a memória tem um clima
 * dominante, ele orienta a opção 1 no modo "alternar"; a opção 2 mostra o outro clima).
 */
function dnaComMemoria(brand: Brand): DnaReferencias | null {
  const dna = brand.dnaReferencias ?? null;
  const clima = brand.memoria?.clima;
  if (!clima || dna?.clima === clima) return dna;
  return dna
    ? { ...dna, clima, fundo: null }
    : { estilos: [], composicoes: {}, clima, densidade: "medio", fundo: null, resumos: [] };
}

/** Data comemorativa do post (tema aplicado, ou citada no pedido original), para a legenda. */
function campanhaDo(st: PostState): Pick<Sazonal, "id" | "tema"> | null {
  return st.sazonal ?? campanhaDoPedido(st.mensagens[0], st.dados.tema_comemorativo) ?? campanhaDoPedido(st.dados.acao_promocional);
}

/** "usa a foto da opção 2 na opção 1": de qual opção, se é a mesma foto e os campos a trazer. */
interface TrazerFoto {
  de: 1 | 2;
  mesma: boolean;
  campos: Partial<PostState>;
}

function contextoDaMarca(brand: Brand): string | null {
  const briefing = briefingParaPrompt({
    nichoCategoria: brand.nichoCategoria,
    tomVoz: brand.tomVoz,
    preferenciasTexto: brand.preferenciasTexto,
    dna: brand.dnaReferencias ?? null,
  });
  return [briefing, memoriaParaPrompt(brand.memoria), insightsPromptContext(brand.perfil)].filter(Boolean).join("\n\n") || null;
}

/** Fração mínima da arte que a foto da cliente deve ocupar quando dá para escolher a composição. */
const FOTO_PROPRIA_AREA_MIN = 0.4;

/**
 * Composição de um post novo: a seguinte à do post anterior (variedade). Se a foto é da
 * cliente, a primeira dessa ordem em que a foto ocupa ≥ 40% da arte — ou, se nenhuma chega
 * lá (estilos de moldura), a que a mostra maior.
 */
/** Nome da composição de um estilo ("Manchete Topo"). */
function nomeDaComposicao(estilo: LayoutStyle, comp: number | undefined): string {
  return COMPOSICOES[estilo][clampComposicao(estilo, comp ?? 0)];
}

function composicaoInicial(state: PostState, brand: Brand, anterior?: number): number {
  const base = designFor({ ...state, composicao: 0 }, brand);
  const total = COMPOSICOES[base.layoutStyle].length;
  // Estilo que veio das referências do painel: começa pela composição da referência.
  const daReferencia = brand.composicoesPreferidas?.[base.layoutStyle];
  // Memória de aprovações: a composição que ela mais aprova nesse estilo (se não for a do post anterior).
  const aprendida = brand.memoria?.composicoes[base.layoutStyle];
  const daMemoria = typeof aprendida === "number" && aprendida !== anterior ? aprendida : undefined;
  const inicio = typeof daReferencia === "number" ? daReferencia : typeof daMemoria === "number" ? daMemoria : typeof anterior === "number" ? anterior + 1 : 0;
  const ordem = Array.from({ length: total }, (_, i) => clampComposicao(base.layoutStyle, inicio + i));
  // Foto da cliente ou foto real do estúdio: a primeira composição em que ela ganha palco.
  if (!state.fotoPropria && !base.fotoEstudio) return ordem[0];
  const area = (c: number) => {
    const b = photoBoxFor({ ...base, composicao: c });
    return (b.w * b.h) / (base.width * base.height);
  };
  return ordem.find((c) => area(c) >= FOTO_PROPRIA_AREA_MIN) ?? ordem.reduce((m, c) => (area(c) > area(m) ? c : m));
}

/** Última foto que a cliente mandou (até 24 h), para "usa a minha foto". */
function fotoRecente(ctx: Ctx): string | null {
  const u = ctx.conv.ultimaFoto;
  return u && Date.now() - Date.parse(u.em) < PENDING_PHOTO_TTL_MS ? u.url : null;
}

/** Identidade da marca do painel (carregada uma vez por lote). */
async function brandFor(ctx: Ctx): Promise<Brand> {
  if (ctx.brand) return ctx.brand;
  try {
    ctx.brand = await getBrandIdentity();
  } catch (error) {
    console.warn(`${ctx.tag}: perfil da marca indisponível — usando só a paleta do nicho:`, error);
    ctx.brand = { nichoCategoria: null, servicos: [], perfil: null };
  }
  return ctx.brand;
}

/** "PROMOÇÃO EXTENSÃO DE CÍLIOS" → "Promoção extensão de cílios" (para citar no meio da frase). */
function captionCase(titulo: string): string {
  const t = titulo.trim().toLocaleLowerCase("pt-BR");
  return t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
}

function snapshot(state: PostState): PostSnapshot {
  const s = {} as Record<string, unknown>;
  for (const k of SNAPSHOT_KEYS) s[k] = state[k];
  return s as PostSnapshot;
}

/** Estado do post no formato do interpretador. */
/**
 * Versões anteriores do post em uma linha cada (estilo e cores REAIS desenhadas), para o
 * interpretador entender "o rosa do primeiro pôster" ou "volta pro estilo da primeira".
 */
function resumoDasVersoes(state: PostState, brand: Brand): string[] {
  return (state.historico ?? []).slice(-8).map((h) => {
    const v = { ...state } as Record<string, unknown>;
    for (const k of SNAPSHOT_KEYS) v[k] = (h as Record<string, unknown>)[k];
    const sp = designFor(v as unknown as PostState, brand);
    return `v${h.versao}: estilo ${nomeDoVisual(sp)}, fundo ${sp.paleta.fundo}, título ${sp.paleta.titulo}` +
      `, textos ${sp.paleta.texto}, destaque ${sp.paleta.destaque}, foto ${h.fotoPropria ? "da cliente" : "do banco"}, ${h.formato}`;
  });
}

/** Blocos do Campanha Pro visíveis na arte, com o nome do campo de editar_campanha. */
function blocosParaInterpretar(k: CampanhaSpec): string {
  return [
    k.titulo ? `manchete="${k.titulo}"` : "",
    `titulo_script (nome do curso)="${k.tituloScript ?? ""}"`,
    `ofertas=${JSON.stringify(k.ofertas.map((o) => `${o.nome ? `${o.nome}: ` : ""}${o.numero} ${o.complemento}`.trim()))}`,
    `modalidade="${k.modalidade ?? ""}"`, `detalhe_agenda="${k.agenda ?? ""}"`, `urgencia="${k.urgencia ?? ""}"`,
    `bonus="${k.bonus ?? ""}"`, `local_horario="${k.local ?? ""}"`,
  ].filter(Boolean).join(", ");
}

function estadoPara(latest: LatestPost, spec: DesignSpec, coresOficiais: CorDaMarca[] = []): EstadoParaInterpretar {
  const s = latest.state;
  const f = clampFraming(s.enquadramento);
  const etapa: Etapa =
    latest.status === "aguardando_aprovacao" ? (s.etapa ?? "arte")
    : latest.status === "aprovado" || latest.status === "publicado" ? "finalizado"
    : "cancelado";
  return {
    etapa,
    minutosAtras: Math.max(0, Math.round((Date.now() - Date.parse(s.atualizadoEm || latest.createdAt)) / 60_000)),
    arte: {
      titulo: s.dados.texto_destaque,
      subtitulo: s.dados.subtitulo,
      ...(spec.itens.length ? { itens: spec.itens } : {}),
      oferta: s.dados.acao_promocional,
      selo: s.dados.selo,
      servicos: s.dados.servicos,
      botao: spec.cta,
      formato: s.formato,
      estilo: spec.editorial ? `Kit Editorial ${spec.editorial.arquitetura}` : isLayoutStyle(s.layoutStyle) ? s.layoutStyle : spec.layoutStyle,
      // Cores reais da arte (hex): o interpretador precisa saber que o fundo "da marca" é marrom, p.ex.
      fundo: `${spec.paleta.fundo}${s.corFundo ? " (pedido)" : " (cor da marca)"}`,
      destaque: `${spec.paleta.destaque}${s.corDestaque ? " (pedido)" : " (cor da marca)"}`,
      corTitulo: `${spec.paleta.titulo}${s.corTitulo ? " (pedido)" : " (cor da marca)"}`,
      corTexto: `${spec.paleta.texto}${s.corTexto ? " (pedido)" : " (cor da marca)"}`,
      logo: clampLogoScale(s.logoScale),
      zoom: f.zoom,
      rotacao: f.rotacao ?? 0,
      brilho: f.brilho ?? 1,
      foto: s.fotoPropria ? "enviada pelo cliente" : spec.fotoEstudio ? "foto do estúdio (painel)" : "banco profissional",
      composicao: spec.editorial ? `atmosfera ${spec.editorial.atmosfera}` : COMPOSICOES[spec.layoutStyle][clampComposicao(spec.layoutStyle, spec.composicao)],
      paleta: spec.variante?.nome ?? "única",
      ...(spec.campanha ? { campanha: blocosParaInterpretar(spec.campanha) } : {}),
    },
    podeDesfazer: Boolean(s.historico?.length),
    coresMarca: (coresOficiais.length ? coresOficiais : coresDaMarca({ paleta: spec.paleta })).map((c) => `${c.hex} (${c.papel})`),
    legenda: etapa === "legenda" || etapa === "finalizado" ? s.legenda : "",
    pedidosDeLegenda: s.instrucoesLegenda ?? [],
  };
}

function markProcessed(state: PostState, messageId: string): PostState {
  return state.mensagensProcessadas.includes(messageId)
    ? state
    : { ...state, mensagensProcessadas: [...state.mensagensProcessadas, messageId].slice(-50) };
}

async function createdPostFor(messageId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from("posts").select("id").eq("whatsapp_message_id", messageId).maybeSingle();
  if (error) throw new Error(`Supabase (select): ${error.message}`);
  return data !== null;
}

/** Último post APROVADO/publicado do cliente (72h), fora `exceto` — base do story derivado. */
async function findLatestApprovedPost(telefone: string, exceto?: string): Promise<LatestPost | null> {
  let q = getSupabaseAdmin()
    .from("posts")
    .select("id, status, created_at")
    .eq("telefone_cliente", telefone)
    .in("status", ["aprovado", "publicado"])
    .gte("created_at", new Date(Date.now() - LAST_POST_WINDOW_MS).toISOString());
  if (exceto) q = q.neq("id", exceto);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Supabase (último aprovado): ${error.message}`);
  if (!data) return null;
  const state = await loadPostState(data.id);
  return state ? { id: data.id, status: data.status, createdAt: data.created_at, state } : null;
}

/** Post mais recente do cliente (últimas 72h, exceto erros), com o seu estado. */
async function findLatestPost(telefone: string): Promise<LatestPost | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("posts")
    .select("id, status, created_at")
    .eq("telefone_cliente", telefone)
    .in("status", [...REVISABLE, "aprovado", "publicado"])
    .gte("created_at", new Date(Date.now() - LAST_POST_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Supabase (último post): ${error.message}`);
  if (!data) return null;
  const state = await loadPostState(data.id);
  return state ? { id: data.id, status: data.status, createdAt: data.created_at, state } : null;
}

async function updatePost(postId: string, update: PostUpdate): Promise<void> {
  const { error } = await getSupabaseAdmin().from("posts").update(update).eq("id", postId);
  if (error) throw new Error(`Supabase (update): ${error.message}`);
}

/**
 * Semente da rotação de fotos: hash do telefone + nº de posts do cliente. Cada post novo
 * avança uma foto no banco do nicho; o banco inteiro é usado antes de qualquer repetição.
 */
async function photoSeedFor(telefone: string, tag: string): Promise<number> {
  const { count, error } = await getSupabaseAdmin().from("posts").select("id", { count: "exact", head: true }).eq("telefone_cliente", telefone);
  if (error) {
    console.warn(`${tag}: contagem de posts falhou — rotação de fotos aleatória:`, error.message);
    return Math.floor(Math.random() * 1000);
  }
  return hashSeed(telefone) + (count ?? 0);
}

export type { ArtFormat, PostData };
