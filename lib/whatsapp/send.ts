// Envio de mensagens pela WhatsApp Cloud API.
// Mensagens livres (não-template) só são entregues dentro da janela de 24h
// desde a última mensagem do cliente — o caso deste fluxo (o cliente acabou de enviar o pedido).

import { semNumeros } from "@/lib/whatsapp/registro";

const DEFAULT_GRAPH_API_VERSION = "v24.0";

export interface SendImageOptions {
  /** phone_number_id que recebeu a mensagem (do webhook); padrão: WHATSAPP_PHONE_NUMBER_ID. */
  phoneNumberId?: string;
  caption?: string;
}

/** Erro da Graph API com o código da Meta (ex: 131030 = destinatário fora da lista permitida). */
export class WhatsAppApiError extends Error {
  readonly status: number;
  readonly code: number | undefined;

  constructor(message: string, status: number, code: number | undefined) {
    super(message);
    this.name = "WhatsAppApiError";
    this.status = status;
    this.code = code;
  }
}

/** Código da Meta: número de destino não está na lista de permitidos (número de teste). */
const RECIPIENT_NOT_ALLOWED = 131030;

/**
 * Números de celular brasileiros chegam no webhook com 12 dígitos (55 + DDD + 8),
 * sem o 9 inicial; a lista de permitidos da Meta pode exigir os 13 dígitos.
 * Devolve a variante com o 9 após o DDD, ou null se não for celular BR de 12 dígitos.
 * (Celulares começam por 6–9; fixos, por 2–5, não recebem o 9.)
 */
export function withBrazilianNinthDigit(waId: string): string | null {
  const match = /^55(\d{2})([6-9]\d{7})$/.exec(waId);
  return match ? `55${match[1]}9${match[2]}` : null;
}

type MessagePayload =
  | { type: "image"; image: { link: string; caption?: string } }
  | { type: "text"; text: { body: string; preview_url?: boolean } }
  | { type: "template"; template: TemplatePayload }
  | {
      type: "interactive";
      interactive: {
        type: "button";
        body: { text: string };
        action: { buttons: { type: "reply"; reply: { id: string; title: string } }[] };
      };
    };

interface TemplatePayload {
  name: string;
  language: { code: string };
  components: (
    | { type: "body"; parameters: { type: "text"; text: string }[] }
    | { type: "button"; sub_type: "quick_reply"; index: string; parameters: { type: "payload"; payload: string }[] }
  )[];
}

/**
 * Mensagem de TEMPLATE aprovado na Meta: é a única que chega fora da janela de 24 h
 * (mensagens livres fora dela são aceitas com 200 e depois falham com 131047).
 * `quickReplyPayloads[i]` vira o payload do i-ésimo botão de resposta rápida do template
 * (volta no webhook como message.type "button", button.payload).
 */
export async function sendWhatsAppTemplate(
  to: string,
  template: { nome: string; idioma: string },
  bodyParams: string[],
  { quickReplyPayloads = [], phoneNumberId }: { quickReplyPayloads?: string[]; phoneNumberId?: string } = {},
): Promise<string> {
  const components: TemplatePayload["components"] = [];
  if (bodyParams.length) components.push({ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) });
  quickReplyPayloads.forEach((payload, i) =>
    components.push({ type: "button", sub_type: "quick_reply", index: String(i), parameters: [{ type: "payload", payload: payload.slice(0, 1000) }] }),
  );
  return sendWithRetry(to, { type: "template", template: { name: template.nome, language: { code: template.idioma }, components } }, phoneNumberId);
}

export interface ReplyButton {
  /** Volta no webhook em interactive.button_reply.id. */
  id: string;
  /** Até 20 caracteres. */
  title: string;
}

/**
 * Mensagem com até 3 botões de resposta rápida (ex.: "Aprovar" / "Ajustar"). Se a Meta recusar
 * os botões, envia o mesmo texto como mensagem comum (o cliente ainda pode responder digitando).
 */
export async function sendWhatsAppButtons(
  to: string,
  body: string,
  buttons: ReplyButton[],
  { phoneNumberId }: { phoneNumberId?: string } = {},
): Promise<string> {
  const payload: MessagePayload = {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })) },
    },
  };
  try {
    return await sendWithRetry(to, payload, phoneNumberId);
  } catch (error) {
    // Só quando a Meta RECUSOU (4xx). Num prazo esgotado ou erro 5xx a mensagem pode ter saído, e
    // mandar o texto por cima duplicaria.
    if (!(error instanceof WhatsAppApiError && error.status >= 400 && error.status < 500)) throw error;
    console.warn(`[whatsapp:send] botões recusados — enviando como texto:`, error instanceof Error ? error.message : error);
    return sendWhatsAppText(to, body, { phoneNumberId });
  }
}

/**
 * Marca a mensagem recebida como lida e mostra "digitando…" para o cliente enquanto o bot
 * trabalha (some sozinho na próxima resposta ou em ~25 s). Falhas só vão para o log.
 */
export async function sendTypingIndicator(messageId: string, { phoneNumberId }: { phoneNumberId?: string } = {}): Promise<void> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const fromId = phoneNumberId ?? process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !fromId) return;
  const version = process.env.WHATSAPP_GRAPH_API_VERSION ?? DEFAULT_GRAPH_API_VERSION;
  try {
    const r = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(fromId)}/messages`, {
      method: "POST",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: messageId, typing_indicator: { type: "text" } }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!r.ok) console.warn(`[whatsapp:send] indicador de digitação recusado: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  } catch (error) {
    console.warn(`[whatsapp:send] indicador de digitação falhou:`, error instanceof Error ? error.message : error);
  }
}

/**
 * Envia uma mensagem e devolve o id (wamid). Se a Meta recusar um celular brasileiro
 * de 12 dígitos com o erro 131030, tenta de novo uma vez com o 9º dígito.
 */
async function sendWithRetry(
  to: string,
  payload: MessagePayload,
  phoneNumberId: string | undefined,
): Promise<string> {
  try {
    return await postMessage(to, payload, phoneNumberId);
  } catch (error) {
    const retryTo = withBrazilianNinthDigit(to);
    if (
      error instanceof WhatsAppApiError &&
      error.code === RECIPIENT_NOT_ALLOWED &&
      retryTo
    ) {
      console.warn(
        `[whatsapp:send] …${to.slice(-4)} recusado (131030) — tentando com o 9º dígito`,
      );
      return postMessage(retryTo, payload, phoneNumberId);
    }
    throw error;
  }
}

/** Envia uma imagem (por URL pública) e devolve o id da mensagem enviada (wamid). */
export async function sendWhatsAppImage(
  to: string,
  imageUrl: string,
  { phoneNumberId, caption }: SendImageOptions = {},
): Promise<string> {
  return sendWithRetry(
    to,
    { type: "image", image: { link: imageUrl, ...(caption ? { caption } : {}) } },
    phoneNumberId,
  );
}

/** Limite do WhatsApp para o corpo de mensagens de texto. */
const MAX_TEXT_LENGTH = 4096;

/** Envia uma mensagem de texto e devolve o id da mensagem enviada (wamid). */
export async function sendWhatsAppText(
  to: string,
  body: string,
  { phoneNumberId }: { phoneNumberId?: string } = {},
): Promise<string> {
  return sendWithRetry(
    to,
    { type: "text", text: { body: body.slice(0, MAX_TEXT_LENGTH), preview_url: false } },
    phoneNumberId,
  );
}

async function postMessage(
  to: string,
  payload: MessagePayload,
  phoneNumberId: string | undefined,
): Promise<string> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) throw new Error("WHATSAPP_ACCESS_TOKEN não configurado");
  const fromId = phoneNumberId ?? process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!fromId) throw new Error("WHATSAPP_PHONE_NUMBER_ID não configurado");
  const version =
    process.env.WHATSAPP_GRAPH_API_VERSION ?? DEFAULT_GRAPH_API_VERSION;

  const response = await fetch(
    `https://graph.facebook.com/${version}/${encodeURIComponent(fromId)}/messages`,
    {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        ...payload,
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );

  const text = await response.text();
  if (!response.ok) {
    let code: number | undefined;
    try {
      code = (JSON.parse(text) as { error?: { code?: number } }).error?.code;
    } catch {
      // corpo não-JSON: segue sem código
    }
    throw new WhatsAppApiError(
      `WhatsApp (envio de ${payload.type} para …${to.slice(-4)}): HTTP ${response.status} ${semNumeros(text)}`,
      response.status,
      code,
    );
  }
  const body = JSON.parse(text) as { messages?: { id: string }[] };
  const id = body.messages?.[0]?.id;
  if (!id) throw new Error(`WhatsApp: resposta sem id de mensagem: ${semNumeros(text)}`);
  return id;
}
