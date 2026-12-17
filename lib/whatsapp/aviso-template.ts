// Aviso de novo agendamento para a dona do estúdio — partes puras (testáveis sem rede):
//  - configuração do Template de Utilidade da Meta (env) e os parâmetros {{1}}…{{7}};
//  - leitura dos callbacks `statuses` do webhook para o estado real do aviso no painel.
//
// Por que template: mensagem livre (texto/botões) só é ENTREGUE dentro da janela de 24 h desde a
// última mensagem da destinatária para o bot. Fora dela a Meta responde 200 + wamid e, segundos
// depois, manda `statuses: failed` com o erro 131047 — o envio "deu certo" mas nada chega.

import { formatBRL, formatDiaLongo } from "@/lib/studio/format";
import type { WhatsAppStatus } from "@/lib/whatsapp/types";

/** Erro da Meta: mensagem livre fora da janela de 24 h (re-engagement message). */
export const ERRO_FORA_DA_JANELA = 131047;

/**
 * Corpo do template a cadastrar no Meta Business Manager (categoria UTILITY, idioma pt_BR),
 * com 3 botões de resposta rápida, nesta ordem: "Agenda do dia", "Remarcar", "Cancelar".
 * Nada de marca no texto: o mesmo template serve a qualquer estúdio.
 */
export const CORPO_TEMPLATE_NOVO_AGENDAMENTO = [
  "Novo agendamento confirmado pela vitrine.",
  "",
  "Cliente: {{1}}",
  "WhatsApp da cliente: {{2}}",
  "Procedimento: {{3}}",
  "Valor: {{4}}",
  "Data: {{5}}, das {{6}}",
  "Alergias e observações: {{7}}",
  "",
  "Use os botões abaixo para ver a agenda do dia, remarcar ou cancelar.",
].join("\n");

export interface TemplateConfig {
  nome: string;
  idioma: string;
}

/** Template configurado na Vercel (WHATSAPP_TEMPLATE_NOVO_AGENDAMENTO); null = só mensagem livre. */
export function templateNovoAgendamento(env: Record<string, string | undefined> = process.env): TemplateConfig | null {
  const nome = env.WHATSAPP_TEMPLATE_NOVO_AGENDAMENTO?.trim();
  if (!nome) return null;
  return { nome, idioma: env.WHATSAPP_TEMPLATE_IDIOMA?.trim() || "pt_BR" };
}

/** A Meta recusa parâmetro vazio, com quebra de linha, tab ou mais de 4 espaços seguidos. */
export function paramTemplate(valor: string | null | undefined, max = 200): string {
  const limpo = (valor ?? "").replace(/[\r\n\t]+/g, " · ").replace(/ {2,}/g, " ").trim();
  if (!limpo) return "—";
  return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

/** Parâmetros {{1}}…{{7}} do template, na ordem de CORPO_TEMPLATE_NOVO_AGENDAMENTO. */
export function parametrosNovoAgendamento(a: {
  cliente: string;
  telefone: string;
  servico: string;
  valor: number;
  dia: string;
  hora: string;
  horaFim: string;
  alergias?: string | null;
  observacoes?: string | null;
}): string[] {
  const alergia = a.alergias?.trim() ? `ALERGIA/SENSIBILIDADE: ${a.alergias.trim()}` : "sem alergias informadas";
  const extras = [alergia, a.observacoes?.trim() || null].filter(Boolean).join(" · ");
  return [
    paramTemplate(a.cliente, 80),
    paramTemplate(a.telefone, 40),
    paramTemplate(a.servico, 80),
    paramTemplate(formatBRL(a.valor), 30),
    paramTemplate(formatDiaLongo(a.dia), 60),
    paramTemplate(`${a.hora} às ${a.horaFim}`, 30),
    paramTemplate(extras, 300),
  ];
}

export type StatusAviso = "aceito" | "entregue" | "lido" | "falhou";

const ORDEM: Record<StatusAviso, number> = { aceito: 0, falhou: 1, entregue: 2, lido: 3 };

/** O callback novo deve substituir o atual? (status chegam fora de ordem; nunca rebaixa). */
export function statusAvanca(atual: StatusAviso | null | undefined, novo: StatusAviso): boolean {
  if (!atual) return true;
  if (atual === novo) return false;
  // "falhou" depois de entregue/lido não faz sentido; antes disso, sempre vale.
  return ORDEM[novo] > ORDEM[atual];
}

/** Traduz um callback `statuses` da Meta para o estado do aviso no painel. */
export function lerStatusDaMeta(st: Pick<WhatsAppStatus, "status" | "errors">): {
  status: StatusAviso;
  erro: string | null;
  codigo: number | null;
  foraDaJanela: boolean;
} {
  const status: StatusAviso = st.status === "failed" ? "falhou" : st.status === "read" ? "lido" : st.status === "delivered" ? "entregue" : "aceito";
  const e = st.errors?.[0];
  const codigo = e?.code ?? null;
  const foraDaJanela = codigo === ERRO_FORA_DA_JANELA;
  const erro =
    status !== "falhou"
      ? null
      : foraDaJanela
        ? "WhatsApp recusou a entrega (131047): a janela de 24 h com o bot estava fechada. Configure o template de aviso para entregar 24/7."
        : `WhatsApp recusou a entrega${codigo ? ` (${codigo})` : ""}: ${[e?.title, e?.error_data?.details].filter(Boolean).join(" — ") || "sem detalhes"}`.slice(0, 300);
  return { status, erro, codigo, foraDaJanela };
}

/** Selo do card do painel a partir do estado gravado (linhas antigas não têm status). */
export function seloDoAviso(a: {
  notificado_em: string | null;
  notificacao_erro: string | null;
  notificacao_status?: StatusAviso | null;
}): { tom: "success" | "warning" | "default"; texto: string; detalhe: string | null } | null {
  if (a.notificacao_status === "lido") return { tom: "success", texto: "aviso lido", detalhe: null };
  if (a.notificacao_status === "entregue") return { tom: "success", texto: "aviso entregue", detalhe: null };
  if (a.notificacao_status === "falhou") return { tom: "warning", texto: "aviso não entregue", detalhe: a.notificacao_erro };
  if (a.notificacao_status === "aceito") return { tom: "default", texto: "aviso a caminho", detalhe: "A Meta aceitou o envio; aguardando a confirmação de entrega." };
  if (a.notificacao_erro) return { tom: "warning", texto: "aviso no WhatsApp falhou", detalhe: a.notificacao_erro };
  // Antes deste controle só se sabia que a Meta ACEITOU o envio, não que entregou.
  if (a.notificado_em) return { tom: "default", texto: "aviso sem confirmação", detalhe: "Enviado antes do rastreio de entrega: não há confirmação de que chegou." };
  return null;
}
