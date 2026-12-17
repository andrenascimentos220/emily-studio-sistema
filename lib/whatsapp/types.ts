// Tipos do payload de webhook da WhatsApp Cloud API (Meta).
// Referência: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components

export interface WhatsAppMetadata {
  display_phone_number: string;
  phone_number_id: string;
}

export interface WhatsAppContact {
  wa_id: string;
  profile?: { name?: string };
}

export interface WhatsAppMedia {
  id: string;
  mime_type: string;
  sha256?: string;
  caption?: string;
}

interface WhatsAppMessageBase {
  id: string;
  from: string;
  timestamp: string;
  context?: { from: string; id: string };
}

export interface WhatsAppTextMessage extends WhatsAppMessageBase {
  type: "text";
  text: { body: string };
}

export interface WhatsAppAudioMessage extends WhatsAppMessageBase {
  type: "audio";
  audio: WhatsAppMedia & { voice?: boolean };
}

export interface WhatsAppImageMessage extends WhatsAppMessageBase {
  type: "image";
  image: WhatsAppMedia;
}

/** Toque num botão de resposta rápida (ou item de lista) enviado pelo bot. */
export interface WhatsAppInteractiveMessage extends WhatsAppMessageBase {
  type: "interactive";
  interactive: {
    type: "button_reply" | "list_reply";
    button_reply?: { id: string; title: string };
    list_reply?: { id: string; title: string };
  };
}

/** Toque num botão de template (formato alternativo de resposta a botões). */
export interface WhatsAppButtonMessage extends WhatsAppMessageBase {
  type: "button";
  button: { payload?: string; text?: string };
}

export interface WhatsAppOtherMessage extends WhatsAppMessageBase {
  type: "video" | "document" | "sticker" | "location" | "contacts" | "reaction" | "unsupported";
}

export type WhatsAppMessage =
  | WhatsAppTextMessage
  | WhatsAppAudioMessage
  | WhatsAppImageMessage
  | WhatsAppInteractiveMessage
  | WhatsAppButtonMessage
  | WhatsAppOtherMessage;

export interface WhatsAppStatusError {
  code: number;
  title: string;
  message?: string;
  error_data?: { details?: string };
  href?: string;
}

export interface WhatsAppStatus {
  id: string;
  recipient_id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: string;
  /** Presente quando status === "failed" (falha de entrega assíncrona). */
  errors?: WhatsAppStatusError[];
}

export interface WhatsAppChangeValue {
  messaging_product: "whatsapp";
  metadata: WhatsAppMetadata;
  contacts?: WhatsAppContact[];
  messages?: WhatsAppMessage[];
  statuses?: WhatsAppStatus[];
}

export interface WhatsAppChange {
  field: string;
  value: WhatsAppChangeValue;
}

export interface WhatsAppEntry {
  id: string;
  changes: WhatsAppChange[];
}

export interface WhatsAppWebhookPayload {
  object: "whatsapp_business_account";
  entry: WhatsAppEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Validação estrutural mínima do envelope antes de confiar nos tipos acima. */
export function isWhatsAppWebhookPayload(
  value: unknown,
): value is WhatsAppWebhookPayload {
  if (!isRecord(value)) return false;
  if (value.object !== "whatsapp_business_account") return false;
  if (!Array.isArray(value.entry)) return false;
  return value.entry.every(
    (entry: unknown) =>
      isRecord(entry) &&
      Array.isArray(entry.changes) &&
      entry.changes.every(
        (change: unknown) =>
          isRecord(change) &&
          typeof change.field === "string" &&
          isRecord(change.value),
      ),
  );
}
