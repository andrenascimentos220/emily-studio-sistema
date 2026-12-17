import { after, type NextRequest } from "next/server";
import { handleIncomingMessage } from "@/lib/flow/pipeline";
import { registrarStatusDoAviso } from "@/lib/data/public/aviso-estudio";
import { conferirAssinatura, iguais } from "@/lib/whatsapp/assinatura";
import {
  isWhatsAppWebhookPayload,
  type WhatsAppMessage,
  type WhatsAppWebhookPayload,
} from "@/lib/whatsapp/types";

// Tempo máximo para o processamento em background via after()
// (download de mídia + Whisper + GPT-4o-mini + Supabase + render da arte + Instagram).
export const maxDuration = 120;
const LOG = "[whatsapp]";
/** Tamanho máximo do corpo cru impresso no terminal. */
const MAX_BODY_LOG = 4000;

function elapsed(start: number): string {
  return `${Date.now() - start}ms`;
}

/**
 * GET — verificação do webhook pela Meta.
 * A Meta chama: ?hub.mode=subscribe&hub.verify_token=XXX&hub.challenge=YYY
 * e espera receber o hub.challenge em texto puro com 200.
 */
export function GET(request: NextRequest): Response {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const tokenConfere = Boolean(expectedToken && token && iguais(token, expectedToken));

  console.log(
    `${LOG} GET verificação recebida — mode=${mode} token_confere=${tokenConfere} challenge=${challenge ? "sim" : "não"}`,
  );

  if (!expectedToken) {
    console.error(`${LOG} WHATSAPP_VERIFY_TOKEN não configurado`);
    return new Response("Server misconfigured", { status: 500 });
  }

  if (mode === "subscribe" && tokenConfere && challenge) {
    console.log(`${LOG} GET verificação OK — challenge devolvido`);
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  console.warn(`${LOG} GET verificação RECUSADA (403)`);
  return new Response("Forbidden", { status: 403 });
}

/**
 * POST — recebimento de mensagens/status.
 * Responde 200 imediatamente; todo o processamento roda em background via after().
 */
export async function POST(request: NextRequest): Promise<Response> {
  const requestId = Math.random().toString(36).slice(2, 8);
  const start = Date.now();
  console.log(`\n${LOG} ======== POST recebido (req ${requestId}) ========`);

  // Lê o corpo cru (necessário para validar a assinatura HMAC).
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch (error) {
    console.error(`${LOG} [${requestId}] falha ao ler o corpo do pedido:`, error);
    return new Response("OK", { status: 200 });
  }
  const signature = request.headers.get("x-hub-signature-256");

  console.log(
    `${LOG} [${requestId}] 1) payload recebido — ${rawBody.length} bytes, assinatura=${signature ? "presente" : "AUSENTE"}, user-agent=${request.headers.get("user-agent")}`,
  );
  // O corpo cru NÃO é logado (tem telefone, nome do perfil e texto das mensagens — LGPD). O passo 3
  // registra só metadados (phone_number_id, nº de mensagens/status); WHATSAPP_LOG_BODY=1 liga o corpo
  // (truncado) para uma depuração pontual.
  if (process.env.WHATSAPP_LOG_BODY === "1") {
    console.log(`${LOG} [${requestId}] corpo cru (depuração):`, rawBody.length > MAX_BODY_LOG ? `${rawBody.slice(0, MAX_BODY_LOG)}… (truncado)` : rawBody);
  }

  after(async () => {
    console.log(`${LOG} [${requestId}] processamento em background iniciado`);
    try {
      await processWebhook(rawBody, signature, requestId);
      console.log(
        `${LOG} [${requestId}] ======== processamento terminado em ${elapsed(start)} ========`,
      );
    } catch (error) {
      console.error(
        `${LOG} [${requestId}] ERRO não tratado ao processar webhook:`,
        error,
      );
    }
  });

  console.log(`${LOG} [${requestId}] respondendo 200 à Meta`);
  return new Response("OK", { status: 200 });
}

async function processWebhook(
  rawBody: string,
  signature: string | null,
  requestId: string,
): Promise<void> {
  const tag = `${LOG} [${requestId}]`;

  console.log(`${tag} 2) verificando assinatura HMAC…`);
  if (!isValidSignature(rawBody, signature, tag)) {
    console.warn(`${tag} assinatura INVÁLIDA — payload descartado`);
    return;
  }
  console.log(`${tag} assinatura OK`);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch (error) {
    console.warn(`${tag} corpo não é JSON válido — payload descartado:`, error);
    return;
  }

  if (!isWhatsAppWebhookPayload(parsed)) {
    console.warn(
      `${tag} payload com formato inesperado — descartado. object=${
        (parsed as { object?: unknown } | null)?.object
      }`,
    );
    return;
  }

  // Resumo do que a Meta enviou (mensagens vs. status de entrega).
  for (const entry of parsed.entry) {
    for (const change of entry.changes) {
      const v = change.value;
      console.log(
        `${tag} 3) entry ${entry.id} field="${change.field}" phone_number_id=${v.metadata?.phone_number_id} mensagens=${v.messages?.length ?? 0} statuses=${v.statuses?.length ?? 0}`,
      );
      for (const st of v.statuses ?? []) {
        const line = `${tag}    status: ${st.status} msg=${st.id} para=…${String(st.recipient_id ?? "").slice(-4)}`;
        if (st.errors?.length) {
          console.error(`${line} errors=${JSON.stringify(st.errors)}`);
        } else {
          console.log(line);
        }
        // Aviso de novo agendamento: grava entregue/lido/falhou (131047 = janela de 24 h fechada).
        try {
          if (await registrarStatusDoAviso(st)) console.log(`${line} → estado do aviso de agendamento atualizado`);
        } catch (error) {
          console.error(`${line} falha ao registrar o status do aviso:`, error);
        }
      }
    }
  }

  const messages = extractMessages(parsed);
  if (messages.length === 0) {
    console.log(
      `${tag} nenhuma mensagem no payload (só status/outros) — nada a fazer`,
    );
    return;
  }

  console.log(`${tag} ${messages.length} mensagem(ns) para processar`);
  for (const { message, phoneNumberId, profileName } of messages) {
    // Uma mensagem com erro não derruba as outras: a Meta já recebeu 200 e não reenvia.
    try {
      await handleIncomingMessage(message, phoneNumberId, profileName);
    } catch (error) {
      console.error(`${tag} falha ao processar a mensagem ${message.id}:`, error);
    }
  }
}

/** Valida a assinatura da Meta (lib/whatsapp/assinatura.ts) e registra o motivo quando recusa. */
function isValidSignature(rawBody: string, signature: string | null, tag: string): boolean {
  const r = conferirAssinatura(rawBody, signature, {
    segredo: process.env.WHATSAPP_APP_SECRET,
    producao: process.env.NODE_ENV === "production",
  });
  if (r === "ok") return true;
  if (r === "sem-segredo-dev") {
    console.warn(`${tag} WHATSAPP_APP_SECRET ausente — assinatura não verificada (desenvolvimento)`);
    return true;
  }
  if (r === "sem-segredo-producao") console.error(`${tag} WHATSAPP_APP_SECRET ausente em produção — payload recusado`);
  else if (r === "cabecalho-invalido") console.warn(`${tag} header X-Hub-Signature-256 ausente ou mal formado`);
  else console.warn(`${tag} HMAC não confere (o WHATSAPP_APP_SECRET é mesmo o do app Meta que envia o webhook?)`);
  return false;
}

interface IncomingMessage {
  message: WhatsAppMessage;
  /** Número (phone_number_id) que recebeu a mensagem — usado para responder. */
  phoneNumberId: string | undefined;
  /** Nome do perfil do WhatsApp de quem enviou (contacts[].profile.name). */
  profileName: string | undefined;
}

function extractMessages(payload: WhatsAppWebhookPayload): IncomingMessage[] {
  return payload.entry.flatMap((entry) =>
    entry.changes
      .filter((change) => change.field === "messages")
      .flatMap((change) =>
        (change.value.messages ?? []).map((message) => ({
          message,
          phoneNumberId: change.value.metadata?.phone_number_id,
          profileName: (
            change.value.contacts?.find((c) => c.wa_id === message.from) ??
            change.value.contacts?.[0]
          )?.profile?.name,
        })),
      ),
  );
}
