"use server";

import { refresh, updateTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { VITRINE_TAG } from "@/lib/data/public/vitrine";
import * as agenda from "@/lib/data/studio/agenda";
import * as bloqueios from "@/lib/data/studio/bloqueios";
import * as catalogo from "@/lib/data/studio/catalogo";
import * as clientes from "@/lib/data/studio/clientes";
import { saveStudioConfig, saveVitrineConfig } from "@/lib/data/studio/config";
import { rotuloEscolha } from "@/lib/simulador/presets";
import { AvisoError, StudioError } from "@/lib/data/studio/db";
import * as financeiro from "@/lib/data/studio/financeiro";
import * as pessoal from "@/lib/data/studio/pessoal";
import {
  agendamentoSchema,
  anotacaoSimuladorSchema,
  bloqueioSchema,
  clienteSchema,
  depositoSchema,
  despesaPessoalSchema,
  idSchema,
  itemCatalogoSchema,
  lancamentoSchema,
  metaSchema,
  proLaboreSchema,
  studioConfigSchema,
  vitrineConfigSchema,
} from "@/lib/validations/studio";

// Server Actions do painel do estúdio. Cada uma: valida a entrada (zod) → chama a camada
// de dados (que exige a sessão de administrador via requireStudio) → atualiza a tela.

export type Resultado<T = null> = { ok: true; data: T } | { ok: false; message: string };

async function executar<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (dados: z.output<S>) => Promise<T>,
  opts: { vitrine?: boolean } = {},
): Promise<Resultado<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  try {
    const data = await fn(parsed.data);
    if (opts.vitrine) updateTag(VITRINE_TAG);
    refresh();
    return { ok: true, data };
  } catch (error) {
    unstable_rethrow(error); // deixa passar o redirect do login
    if (error instanceof StudioError) return { ok: false, message: `Não foi possível ${error.contexto}. Tente novamente.` };
    // Só mensagens escritas para a usuária vão para a tela; erro técnico fica no log.
    if (error instanceof AvisoError) return { ok: false, message: error.message };
    console.error("[studio] erro inesperado:", error);
    return { ok: false, message: "Algo deu errado. Tente novamente." };
  }
}

// Configurações -----------------------------------------------------------------
export const salvarConfigAction = async (input: unknown) => executar(studioConfigSchema, input, saveStudioConfig);
/** Vitrine (textos, foto, tema) e horários de atendimento — mudam a vitrine pública. */
export const salvarVitrineAction = async (input: unknown) =>
  executar(vitrineConfigSchema, input, async (v) => {
    await saveVitrineConfig(v);
    return null;
  }, { vitrine: true });
/** Folga/bloqueio (o mesmo do bot do WhatsApp): some da vitrine e do bot na hora. */
export const criarBloqueioAction = async (input: unknown) => executar(bloqueioSchema, input, bloqueios.criarBloqueioDoPainel, { vitrine: true });
export const removerBloqueioAction = async (id: unknown) => executar(idSchema, id, bloqueios.removerBloqueioDoPainel, { vitrine: true });
/** Confirma um agendamento que chegou pela vitrine (status agendado → confirmado). */
export const confirmarAgendamentoAction = async (id: unknown) => executar(idSchema, id, (v) => agenda.alterarStatus(v, "confirmado"));

// Clientes ----------------------------------------------------------------------
export const salvarClienteAction = async (input: unknown) => executar(clienteSchema, input, clientes.salvarCliente);
export const arquivarClienteAction = async (id: unknown, arquivar: boolean) =>
  executar(idSchema, id, (v) => clientes.arquivarCliente(v, arquivar === true));

/** Simulador Lash: linha datada nas observações da cliente (sem foto). Devolve o nome dela. */
export const anotarSimulacaoAction = async (input: unknown) =>
  executar(anotacaoSimuladorSchema, input, (v) => clientes.anotarSimulacao(v.cliente_id, rotuloEscolha(v)));

// Catálogo (afeta a vitrine pública) ----------------------------------------------
export const salvarItemCatalogoAction = async (input: unknown) =>
  executar(itemCatalogoSchema, input, catalogo.salvarItemCatalogo, { vitrine: true });
export const excluirItemCatalogoAction = async (id: unknown) =>
  executar(idSchema, id, catalogo.excluirItemCatalogo, { vitrine: true });

// Agenda --------------------------------------------------------------------------
export const salvarAgendamentoAction = async (input: unknown, encaixe = false) =>
  executar(agendamentoSchema, input, (v) => agenda.salvarAgendamento(v, encaixe === true));
export const finalizarAgendamentoAction = async (id: unknown) => executar(idSchema, id, (v) => agenda.finalizarAgendamento(v));
export const reverterAgendamentoAction = async (id: unknown) => executar(idSchema, id, agenda.reverterAgendamento);
export const excluirAgendamentoAction = async (id: unknown) => executar(idSchema, id, agenda.excluirAgendamento);
export const alterarStatusAction = async (id: unknown, status: "confirmado" | "cancelado" | "faltou", encaixe = false) =>
  executar(idSchema, id, (v) => {
    if (!["confirmado", "cancelado", "faltou"].includes(status)) throw new AvisoError("Status inválido");
    return agenda.alterarStatus(v, status, encaixe === true);
  });

// Financeiro ----------------------------------------------------------------------
export const salvarLancamentoAction = async (input: unknown) => executar(lancamentoSchema, input, (v) => financeiro.salvarLancamento(v));
export const excluirLancamentoAction = async (id: unknown) => executar(idSchema, id, financeiro.excluirLancamento);

// Capital pessoal -----------------------------------------------------------------
export const salvarProLaboreAction = async (input: unknown) =>
  executar(proLaboreSchema, input, (v) => pessoal.salvarProLabore(v.competencia, v.valor));
export const salvarDespesaPessoalAction = async (input: unknown) => executar(despesaPessoalSchema, input, pessoal.salvarDespesaPessoal);
export const excluirDespesaPessoalAction = async (id: unknown) => executar(idSchema, id, pessoal.excluirDespesaPessoal);
export const salvarMetaAction = async (input: unknown) => executar(metaSchema, input, pessoal.salvarMeta);
export const depositarMetaAction = async (input: unknown) => executar(depositoSchema, input, (v) => pessoal.depositarNaMeta(v.meta_id, v.valor));
export const excluirMetaAction = async (id: unknown) => executar(idSchema, id, pessoal.excluirMeta);
