// Base de referência do perfil do Instagram da marca, extraída de prints pela IA (visão) e
// revisada no painel. Compartilhada entre o painel (client), as actions e o pipeline.
//
// Uso: padrão para a geração de posts (tom de voz e hashtags nas legendas, estilos de layout
// preferidos na rotação automática) e para o planejamento semanal (mix de tipos de post).
// O pedido do cliente na mensagem sempre tem prioridade sobre a base.

import { z } from "zod";
import { LAYOUT_STYLES } from "@/lib/design/styles";

export const POST_TYPES = ["promocao", "educativo", "resultado", "bastidor", "curso", "depoimento", "institucional"] as const;
export type PostType = (typeof POST_TYPES)[number];

export const POST_TYPE_INFO: Record<PostType, { nome: string; emoji: string; descricao: string }> = {
  promocao: { nome: "Promoção", emoji: "🏷️", descricao: "Oferta, desconto, combo ou condição especial" },
  educativo: { nome: "Educativo", emoji: "💡", descricao: "Dicas, cuidados, mitos e verdades" },
  resultado: { nome: "Resultado", emoji: "✨", descricao: "Antes e depois, trabalho finalizado" },
  bastidor: { nome: "Bastidor", emoji: "🎬", descricao: "Rotina do estúdio, processo, preparação" },
  curso: { nome: "Curso", emoji: "🎓", descricao: "Turmas, mentorias e workshops" },
  depoimento: { nome: "Depoimento", emoji: "💬", descricao: "Avaliações e prints de clientes" },
  institucional: { nome: "Institucional", emoji: "🏛️", descricao: "Apresentação do estúdio, equipe, valores" },
};

export const EMOJI_LEVELS = ["nenhum", "poucos", "moderado", "muitos"] as const;

const HEX = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Cor inválida (use #RRGGBB)");
const shortList = (max: number, len = 120) => z.array(z.string().trim().min(1).max(len)).max(max);

export const profileInsightsSchema = z.object({
  /** Resumo em 2–4 frases da identidade do perfil. */
  resumo: z.string().trim().max(800),
  paleta: z.object({ fundo: HEX, titulo: HEX, destaque: HEX, texto: HEX }),
  /** Observação sobre a paleta (de onde vieram as cores). */
  paletaObservacao: z.string().trim().max(300),
  /** Estilos visuais predominantes (ex.: "close do procedimento com luz suave"). */
  estilosVisuais: shortList(8),
  /** Estilos de layout do motor que mais combinam com o perfil (rotação automática). */
  layoutsPreferidos: z.array(z.enum(LAYOUT_STYLES)).max(4),
  /** Mix de tipos de post (percentuais; a soma é normalizada para 100). */
  tiposPost: z
    .array(
      z.object({
        tipo: z.enum(POST_TYPES),
        percentual: z.number().min(0).max(100),
        observacao: z.string().trim().max(200),
      }),
    )
    .max(POST_TYPES.length),
  tomDeVoz: z.object({
    descricao: z.string().trim().max(400),
    emojis: z.enum(EMOJI_LEVELS),
    /** Como a marca chama a cliente ("você", "amiga", "linda"…). */
    tratamento: z.string().trim().max(40),
    /** Frases/expressões típicas das legendas. */
    expressoes: shortList(8, 100),
  }),
  /** Recomendações de composição para as próximas artes. */
  composicao: shortList(8, 200),
  /** Hashtags de referência, sem "#". */
  hashtags: z.array(z.string().trim().regex(/^[\p{L}\p{N}_]{2,40}$/u, "Hashtag inválida")).max(20),
});

export type ProfileInsights = z.infer<typeof profileInsightsSchema>;

/** Base salva (com metadados da análise). */
export interface SavedProfileInsights extends ProfileInsights {
  analisadoEm: string;
  atualizadoEm: string;
  quantidadePrints: number;
}

export const DEFAULT_POST_MIX: { tipo: PostType; percentual: number }[] = [
  { tipo: "promocao", percentual: 30 },
  { tipo: "resultado", percentual: 25 },
  { tipo: "educativo", percentual: 25 },
  { tipo: "bastidor", percentual: 20 },
];

/** Mix de tipos com percentuais somando 100 (sem tipos zerados); padrão se vazio. */
export function normalizedPostMix(insights: Pick<ProfileInsights, "tiposPost"> | null): { tipo: PostType; percentual: number }[] {
  const base = (insights?.tiposPost ?? []).filter((t) => t.percentual > 0);
  const lista = base.length ? base : DEFAULT_POST_MIX;
  const total = lista.reduce((s, t) => s + t.percentual, 0) || 1;
  return lista
    .map((t) => ({ tipo: t.tipo, percentual: Math.round((t.percentual / total) * 1000) / 10 }))
    .sort((a, b) => b.percentual - a.percentual);
}

/**
 * Trecho de prompt com a referência do perfil, para a IA usar como PADRÃO nas legendas
 * (o pedido do cliente na mensagem sempre vence).
 */
export function insightsPromptContext(insights: ProfileInsights | null): string | null {
  if (!insights) return null;
  const tom = insights.tomDeVoz;
  const partes = [
    "Referência do perfil do Instagram da marca (use como padrão; o pedido do cliente tem prioridade):",
    tom.descricao && `- Tom de voz: ${tom.descricao}`,
    tom.tratamento && `- Tratamento da cliente: "${tom.tratamento}"`,
    `- Emojis nas legendas: ${tom.emojis}`,
    tom.expressoes.length && `- Expressões típicas (inspire-se, sem copiar sempre): ${tom.expressoes.join("; ")}`,
    insights.hashtags.length && `- Hashtags de referência (priorize as relevantes ao post): ${insights.hashtags.join(", ")}`,
  ];
  return partes.filter(Boolean).join("\n");
}
