import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { AvisoError, check, checkOne, num, studioDb } from "@/lib/data/studio/db";
import { intervaloDoDia, paraTimestamp, partesLocais } from "@/lib/studio/format";
import { REATIVAR_MESMO_ASSIM, type Agendamento, type AgendamentoStatus } from "@/lib/studio/types";
import type { AgendamentoInput } from "@/lib/validations/studio";

const SELECT = "*, cliente:clientes(id, nome, telefone, whatsapp, alergias), servico:servicos(id, nome, tipo)";
const normalizar = (a: Record<string, unknown>) => ({ ...a, valor: num(a.valor), duracao_min: num(a.duracao_min) }) as Agendamento;

export async function listAgendaDoDia(dia: string): Promise<Agendamento[]> {
  const { brandId } = await requireStudio();
  const { de, ate } = intervaloDoDia(dia);
  const rows = check(
    await studioDb().from("agendamentos").select(SELECT).eq("brand_id", brandId).gte("inicio", de).lt("inicio", ate).order("inicio"),
    "carregar a agenda",
  );
  return (rows ?? []).map(normalizar);
}

async function confereDaMarca(tabela: "clientes" | "servicos", id: string, brandId: string) {
  const r = check(await studioDb().from(tabela).select("id").eq("brand_id", brandId).eq("id", id).maybeSingle(), "conferir o cadastro");
  if (!r) throw new AvisoError(tabela === "clientes" ? "Cliente não encontrada" : "Serviço não encontrado");
}

export async function salvarAgendamento(input: AgendamentoInput): Promise<string> {
  const { brandId } = await requireStudio();
  await confereDaMarca("clientes", input.cliente_id, brandId);
  if (input.servico_id) await confereDaMarca("servicos", input.servico_id, brandId);
  const dados = {
    cliente_id: input.cliente_id,
    servico_id: input.servico_id || null,
    inicio: paraTimestamp(input.dia, input.hora),
    duracao_min: input.duracao_min,
    valor: input.valor,
    observacoes: input.observacoes,
  };
  const db = studioDb();
  if (input.id) {
    const r = check(
      await db.from("agendamentos").update(dados).eq("brand_id", brandId).eq("id", input.id).neq("status", "concluido").select("id").maybeSingle(),
      "reagendar",
    );
    if (!r) throw new AvisoError("Atendimento concluído não pode ser alterado: reverta antes.");
    return r.id;
  }
  return checkOne(await db.from("agendamentos").insert({ brand_id: brandId, status: "confirmado", ...dados }).select("id").single(), "agendar").id;
}

async function exigirDaMarca(id: string) {
  const { brandId } = await requireStudio();
  const r = check(await studioDb().from("agendamentos").select("id, status").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir o agendamento");
  if (!r) throw new AvisoError("Agendamento não encontrado");
  return r as { id: string; status: AgendamentoStatus };
}

/** Finaliza e lança a receita (transação no banco; finalizar 2x não duplica). */
export async function finalizarAgendamento(id: string, custo?: number): Promise<void> {
  const { brandId } = await requireStudio();
  await finalizarDaMarca(brandId, id, custo);
}

/**
 * Mesma finalização do painel para quem já sabe a marca (o bot do WhatsApp, que não tem sessão):
 * confere que o atendimento é da marca e chama a MESMA transação finalizar_agendamento()
 * (status "concluido" + receita no Financeiro; idempotente — concluir 2x não duplica a receita).
 */
export async function finalizarDaMarca(brandId: string, id: string, custo?: number): Promise<void> {
  const r = check(await studioDb().from("agendamentos").select("id").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir o agendamento");
  if (!r) throw new AvisoError("Agendamento não encontrado");
  check(await studioDb().rpc("finalizar_agendamento", { p_agendamento: id, p_custo: custo ?? null }), "finalizar o atendimento");
}

/** Volta para confirmado e remove só a receita deste atendimento. */
export async function reverterAgendamento(id: string): Promise<void> {
  await exigirDaMarca(id);
  check(await studioDb().rpc("reverter_agendamento", { p_agendamento: id }), "reverter o atendimento");
}

/**
 * Cancelar ou marcar falta libera o horário. Ao reativar, outra cliente pode já estar nele: avisa e só
 * segue com `encaixe` (a dona do estúdio confirmou que quer as duas).
 */
export async function conferirReativacao(brandId: string, id: string): Promise<void> {
  const db = studioDb();
  const a = check(await db.from("agendamentos").select("inicio, duracao_min, status").eq("brand_id", brandId).eq("id", id).maybeSingle(), "conferir o horário");
  if (!a || (a.status !== "cancelado" && a.status !== "faltou")) return;
  const ini = Date.parse(a.inicio);
  const fim = ini + (num(a.duracao_min) || 60) * 60_000;
  const perto = check(
    await db
      .from("agendamentos")
      .select("id, inicio, duracao_min, cliente:clientes(nome)")
      .eq("brand_id", brandId)
      .in("status", ["agendado", "confirmado", "concluido"])
      .gte("inicio", new Date(ini - 86_400_000).toISOString())
      .lt("inicio", new Date(fim).toISOString())
      .order("inicio"),
    "conferir o horário",
  );
  const outro = (perto ?? []).find((x) => x.id !== id && Date.parse(x.inicio) + (num(x.duracao_min) || 60) * 60_000 > ini);
  if (!outro) return;
  const nome = (outro.cliente as unknown as { nome: string } | null)?.nome ?? "outra cliente";
  throw new AvisoError(`Esse horário já tem ${nome}, às ${partesLocais(outro.inicio).hora}. ${REATIVAR_MESMO_ASSIM}`);
}

export async function alterarStatus(id: string, status: Extract<AgendamentoStatus, "confirmado" | "cancelado" | "faltou">, encaixe = false): Promise<void> {
  const { brandId } = await requireStudio();
  await exigirDaMarca(id);
  if (status === "confirmado" && !encaixe) await conferirReativacao(brandId, id);
  // A condição vai no próprio UPDATE: se outra aba ou o bot finalizar no meio, o concluído (com
  // receita lançada) não é sobrescrito.
  const r = check(
    await studioDb().from("agendamentos").update({ status }).eq("brand_id", brandId).eq("id", id).neq("status", "concluido").select("id").maybeSingle(),
    "mudar o status",
  );
  if (!r) throw new AvisoError("Atendimento concluído: reverta antes de mudar o status.");
}

/** Exclui o agendamento (a receita vinculada sai junto, pelo ON DELETE CASCADE). */
export async function excluirAgendamento(id: string): Promise<void> {
  await exigirDaMarca(id);
  check(await studioDb().from("agendamentos").delete().eq("id", id), "excluir o agendamento");
}
