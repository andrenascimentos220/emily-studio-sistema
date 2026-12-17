// Contrato das ações de edição do bot. Cada ação declara:
//   - tipo e grupo
//   - descrição (vai para o prompt do interpretador: quando usar e como preencher)
//   - parâmetros (viram o JSON Schema estrito da resposta do GPT)
//   - aplicar(): função determinística que muda o rascunho do post
// O interpretador (lib/ai/interpret.ts) só escolhe ações e parâmetros; quem garante o efeito
// (passo de zoom, limites, contraste) é o código da ação. Para criar uma ação nova basta
// escrever um ActionDef e registrá-lo em ./index.ts.

import type { CampanhaSpec } from "@/lib/design/engine";
import type { PostState } from "@/lib/storage/post-state";

/** Subconjunto de JSON Schema aceito pelos Structured Outputs (modo estrito). */
export type ParamSchema =
  | { type: "string"; description?: string; enum?: readonly string[] }
  | { type: "number"; description?: string }
  | { type: "boolean"; description?: string };

export type ActionGroup = "visual" | "conteudo" | "legenda" | "historico";

export interface ActionContext {
  /** Rascunho da nova versão (a ação muda este objeto). */
  draft: PostState;
  /** Estado antes do pedido (para comparar e calcular passos). */
  atual: PostState;
  /** Padrões da marca usados por algumas ações. */
  marca: {
    logoScale?: number | null;
    /** Variações de fundo da paleta da marca (claro, escuro, rosado); ausente = paleta única. */
    variantes?: readonly { nome: string; tom: "escuro" | "claro" | "rosado" }[] | null;
    /** Fotos reais do estúdio com fundo (Kit Editorial: o trio da Agenda precisa de ≥ 3). */
    fotosDoEstudio?: number;
  };
  /** Blocos do Campanha Pro desenhados na arte atual (null fora do Campanha Pro). */
  campanha?: CampanhaSpec | null;
}

export interface ActionOutcome {
  /** O que mudou, em português curto (vai para a mensagem ao cliente). Vazio = nada mudou. */
  resumo?: string;
  /** Algo pedido que a ação não pôde aplicar (ex.: cor inválida). */
  aviso?: string;
}

export interface ActionDef<P extends Record<string, unknown> = Record<string, unknown>> {
  tipo: string;
  grupo: ActionGroup;
  /** Instrução para o interpretador (quando usar, exemplos de frases, como preencher). */
  descricao: string;
  /** Parâmetros (todos obrigatórios no schema; use "" / "manter" para "sem mudança"). */
  params: { [K in keyof P]: ParamSchema };
  aplicar(ctx: ActionContext, params: P): ActionOutcome;
}

/** Ação escolhida pelo interpretador: { tipo, ...parâmetros }. */
export type AcaoPedida = { tipo: string } & Record<string, unknown>;

/** Ajuda a tipar a definição sem perder a checagem dos parâmetros. */
export function defineAction<P extends Record<string, unknown>>(def: ActionDef<P>): ActionDef<P> {
  return def;
}
