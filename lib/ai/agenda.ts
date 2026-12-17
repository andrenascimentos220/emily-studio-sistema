import "server-only";
import { structured } from "@/lib/ai/openai";
import type { ComandoAgenda, Periodo } from "@/lib/agenda/intencao";
import { formatData } from "@/lib/studio/format";

// Classificador semântico leve (GPT-4o-mini) para os pedidos que PARECEM de agenda mas não foram
// lidos pelas regras determinísticas (ex.: "consegue encaixar a Helena depois do almoço amanhã?").
// Recebe os últimos turnos e se há post em andamento, e devolve o grau de confiança: com confiança
// baixa/média o bot PERGUNTA ("📅 É agendamento" / "🎨 É post") em vez de gerar arte no escuro.

const TIPOS = ["nenhum", "consultar", "semana", "livres", "agendar", "remarcar", "concluir", "cancelar", "bloquear"] as const;
const CONFIANCAS = ["alta", "media", "baixa"] as const;
export type Confianca = (typeof CONFIANCAS)[number];

const SCHEMA = {
  type: "object",
  properties: {
    tipo: { type: "string", enum: TIPOS },
    confianca: { type: "string", enum: CONFIANCAS },
    dia: { type: "string", description: "YYYY-MM-DD ou vazio" },
    hora: { type: "string", description: "HH:MM ou vazio" },
    ate: { type: "string", description: "HH:MM (fim de bloqueio) ou vazio" },
    periodo: { type: "string", enum: ["", "manha", "tarde", "noite", "dia"] },
    cliente: { type: "string" },
    servico: { type: "string" },
  },
  required: ["tipo", "confianca", "dia", "hora", "ate", "periodo", "cliente", "servico"],
  additionalProperties: false,
} as const;

type Saida = { tipo: (typeof TIPOS)[number]; confianca: Confianca; dia: string; hora: string; ate: string; periodo: "" | Periodo; cliente: string; servico: string };

const valido = (v: unknown): v is Saida => Boolean(v && typeof v === "object" && TIPOS.includes((v as Saida).tipo));

const PROMPT = `Você classifica mensagens que a dona de um estúdio de beleza manda para o assistente dela no WhatsApp
(texto ou áudio transcrito, às vezes começando com "Chat," ou "Fala chat").
O assistente faz DUAS coisas: (1) cria posts/artes/legendas para o Instagram e (2) gerencia a AGENDA do estúdio.
Diga se a mensagem é um COMANDO DE AGENDA e qual:
- consultar: ver os atendimentos de um dia ("o que tenho amanhã", "como está meu dia")
- semana: ver a agenda da semana
- livres: ver horários livres/vagas
- agendar: marcar uma cliente ("encaixa a Helena depois do almoço", "marca o André pra hoje às 5 da tarde" —
  mesmo sem citar procedimento nem a palavra agenda)
- remarcar: mudar o dia/horário de um atendimento já marcado
- concluir: dar baixa / finalizar um atendimento já feito
- cancelar: cancelar/desmarcar um atendimento
- bloquear: bloquear um dia/período (folga, compromisso)
- nenhum: qualquer outra coisa — principalmente pedidos de post, arte, legenda, story, promoção ou
  divulgação (mesmo que falem de "agenda aberta", "vagas" ou "horários": isso é texto de post), ajustes
  de arte, aprovações, conversa geral.
"marca" como VERBO (marcar alguém/um horário) é agenda; "marca" como SUBSTANTIVO (cores/logo/kit da marca) não.
Use os ÚLTIMOS TURNOS como contexto (ex.: logo depois de uma lista da agenda, "cancela a das 14h" é agenda).
Com POST EM ANDAMENTO, pedidos de mudar texto/hora/cor que aparecem NA ARTE são ajuste do post (nenhum).
confianca: "alta" quando é claramente agenda ou claramente não; "media" ou "baixa" quando pode ser as duas coisas.
Horas faladas: "5 da tarde" = 17:00, "duas da tarde" = 14:00, "meio-dia e meia" = 12:30, "às 5" = 17:00.
"depois do almoço" = 13:00. Datas relativas a partir de HOJE. Preencha só o que a mensagem diz; o resto vazio.`;

export interface LeituraGPT {
  comando: ComandoAgenda | null;
  confianca: Confianca;
}

/** Comando de agenda lido pelo GPT (null = não é agenda, ou o GPT falhou). */
export async function interpretarAgendaGPT(texto: string, hoje: string): Promise<ComandoAgenda | null> {
  return (await classificarAgendaGPT(texto, hoje))?.comando ?? null;
}

/**
 * Classificação semântica com contexto (últimos turnos e se há post em andamento) e confiança.
 * null = GPT indisponível ou falhou (quem chama decide com segurança: pergunta antes de gerar post).
 */
export async function classificarAgendaGPT(
  texto: string,
  hoje: string,
  ctx: { historico?: { de: "cliente" | "bot"; texto: string }[]; postEmAndamento?: boolean } = {},
): Promise<LeituraGPT | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const turnos = (ctx.historico ?? [])
      .slice(-6)
      .map((t) => `${t.de === "cliente" ? "Dona do estúdio" : "Assistente"}: ${t.texto.replace(/\s+/g, " ").slice(0, 200)}`)
      .join("\n");
    const user = [
      `HOJE: ${hoje} (${formatData(hoje, { weekday: "long" })})`,
      `POST EM ANDAMENTO: ${ctx.postEmAndamento ? "sim" : "não"}`,
      turnos ? `ÚLTIMOS TURNOS:\n${turnos}` : null,
      `Mensagem: ${texto}`,
    ]
      .filter(Boolean)
      .join("\n");
    const r = await structured("comando_agenda", SCHEMA, PROMPT, user, valido, 0);
    return { comando: paraComando(r, hoje), confianca: CONFIANCAS.includes(r.confianca) ? r.confianca : "baixa" };
  } catch (e) {
    console.error("[agenda] classificador GPT falhou:", e);
    return null;
  }
}

function paraComando(r: Saida, hoje: string): ComandoAgenda | null {
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(r.dia) ? r.dia : undefined;
  const hora = /^\d{2}:\d{2}$/.test(r.hora) ? r.hora : undefined;
  const resto = `${r.cliente} ${r.servico}`.trim();
  switch (r.tipo) {
    case "consultar":
      return { tipo: "consultar", dia: dia ?? hoje };
    case "semana":
      return { tipo: "semana", dia: dia ?? hoje };
    case "livres":
      return { tipo: "livres", dia: dia ?? hoje, resto };
    case "agendar":
    case "remarcar":
      return { tipo: r.tipo, dia, hora, resto, texto: resto };
    case "concluir":
    case "cancelar":
      return { tipo: r.tipo, dia, hora, resto };
    case "bloquear": {
      const ate = /^\d{2}:\d{2}$/.test(r.ate) ? r.ate : undefined;
      if (hora && ate) return { tipo: "bloquear", dia, de: hora, ate };
      if (hora) return { tipo: "bloquear", dia, de: hora };
      return { tipo: "bloquear", dia, periodo: r.periodo || (dia ? "dia" : undefined) };
    }
    default:
      return null;
  }
}
