// Registro das ações de edição. O schema da resposta do interpretador e a lista de ações no
// prompt são gerados daqui: para criar uma ação basta escrever o ActionDef e incluí-lo em ACOES.

import { CONTEUDO, HISTORICO, LEGENDA } from "@/lib/flow/actions/conteudo";
import type { AcaoPedida, ActionContext, ActionDef, ActionOutcome } from "@/lib/flow/actions/types";
import { VISUAL } from "@/lib/flow/actions/visual";

export type { AcaoPedida, ActionContext, ActionDef, ActionOutcome } from "@/lib/flow/actions/types";

export const ACOES: readonly ActionDef[] = [...VISUAL, ...CONTEUDO, ...LEGENDA, ...HISTORICO] as unknown as ActionDef[];
const POR_TIPO = new Map(ACOES.map((a) => [a.tipo, a]));

/**
 * O que o renderizador ainda NÃO faz (o interpretador lista em nao_suportado quando pedirem).
 * Ao implementar uma destas, remova daqui e crie a ação.
 */
export const NAO_SUPORTADO = [
  "ajustar margens, espaçamentos ou o tamanho da moldura de um layout",
  "mover um elemento isolado para uma posição livre (ex.: selo no canto esquerdo)",
  "trocar a fonte/tipografia",
  // Textos e LISTAS de tópicos são suportados (texto_arte: título, subtítulo e itens) — não entram aqui.
  "acrescentar emojis, ícones ou ilustrações novas na arte",
  "remover o fundo ou recortar uma pessoa/objeto da foto",
  "usar mais de uma foto na mesma arte (colagem, antes e depois)",
  "efeitos na foto (desfoque, vinheta, filtros de aplicativo, retoque de pele)",
  "retocar ou mudar detalhes DENTRO da foto (cílios mais cheios, tirar olheira, cor do olho/cabelo, adicionar maquiagem)",
  "vídeo, carrossel ou animação",
];

/** Schema estrito de uma ação: { tipo: <enum único>, ...parâmetros } (todos obrigatórios). */
function schemaDaAcao(a: ActionDef): object {
  return {
    type: "object",
    properties: { tipo: { type: "string", enum: [a.tipo] }, ...a.params },
    required: ["tipo", ...Object.keys(a.params)],
    additionalProperties: false,
  };
}

/** Item do array "acoes" na resposta do interpretador (uma das ações registradas). */
export function schemaDasAcoes(): object {
  return { anyOf: ACOES.map(schemaDaAcao) };
}

/** Lista de ações para o prompt do interpretador. */
export function acoesParaPrompt(): string {
  const grupos: Record<string, string> = { visual: "Visual da arte", conteudo: "Texto da arte", legenda: "Legenda do Instagram", historico: "Histórico" };
  return Object.entries(grupos)
    .map(([g, nome]) => {
      const itens = ACOES.filter((a) => a.grupo === g).map((a) => {
        const ps = Object.entries(a.params).map(([k, s]) => `${k}${"enum" in s && s.enum ? `: ${s.enum.join("|")}` : ""}`);
        return `- ${a.tipo}(${ps.join(", ")}): ${a.descricao}`;
      });
      return `${nome}:\n${itens.join("\n")}`;
    })
    .join("\n\n");
}

/** Mantém só ações registradas e com os parâmetros esperados (defesa contra JSON fora do formato). */
export function validarAcoes(acoes: unknown): AcaoPedida[] {
  if (!Array.isArray(acoes)) return [];
  return acoes.filter((a): a is AcaoPedida => {
    if (typeof a !== "object" || a === null || typeof (a as AcaoPedida).tipo !== "string") return false;
    const def = POR_TIPO.get((a as AcaoPedida).tipo);
    if (!def) return false;
    return Object.entries(def.params).every(([k, s]) => {
      const v = (a as Record<string, unknown>)[k];
      if (s.type === "string") return typeof v === "string" && (!s.enum || s.enum.includes(v));
      return typeof v === s.type;
    });
  });
}

export interface ResultadoAcoes {
  /** Frases do que foi aplicado. */
  aplicadas: string[];
  /** Pedidos que não puderam ser aplicados (valor inválido ou no limite). */
  avisos: string[];
  /** Grupos tocados (para decidir se renderiza a arte e/ou mexe na legenda). */
  grupos: Set<string>;
  /** Frases aplicadas por grupo (a mensagem separa o que mudou na arte do que é da legenda). */
  porGrupo: Record<string, string[]>;
}

/** Aplica as ações em ordem sobre ctx.draft (determinístico; "desfazer" fica com o pipeline). */
export function aplicarAcoes(acoes: AcaoPedida[], ctx: ActionContext): ResultadoAcoes {
  const r: ResultadoAcoes = { aplicadas: [], avisos: [], grupos: new Set(), porGrupo: {} };
  for (const acao of acoes) {
    const def = POR_TIPO.get(acao.tipo);
    if (!def || def.grupo === "historico") continue;
    const params: Record<string, unknown> = { ...acao };
    delete params.tipo;
    let out: ActionOutcome;
    try {
      out = def.aplicar(ctx, params);
    } catch (e) {
      out = { aviso: `${def.tipo} (${e instanceof Error ? e.message : "erro"})` };
    }
    if (out.resumo) {
      r.aplicadas.push(out.resumo);
      r.grupos.add(def.grupo);
      (r.porGrupo[def.grupo] ??= []).push(out.resumo);
    }
    if (out.aviso) r.avisos.push(out.aviso);
  }
  return r;
}
