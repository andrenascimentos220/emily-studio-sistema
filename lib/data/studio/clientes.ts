import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { AvisoError, check, checkOne, num, studioDb } from "@/lib/data/studio/db";
import type { Agendamento, ClienteResumo, Lancamento } from "@/lib/studio/types";
import { STUDIO_TZ } from "@/lib/studio/format";
import type { ClienteInput } from "@/lib/validations/studio";

const resumo = (r: Record<string, unknown>): ClienteResumo => ({
  id: String(r.id),
  nome: String(r.nome),
  telefone: (r.telefone as string) ?? null,
  whatsapp: (r.whatsapp as string) ?? null,
  data_nascimento: (r.data_nascimento as string) ?? null,
  observacoes: String(r.observacoes ?? ""),
  alergias: String(r.alergias ?? ""),
  arquivado_em: (r.arquivado_em as string) ?? null,
  created_at: String(r.created_at),
  total_gasto: num(r.total_gasto),
  qtd_atendimentos: num(r.qtd_atendimentos),
  ultimo_atendimento: (r.ultimo_atendimento as string) ?? null,
  aniversario_no_mes: Boolean(r.aniversario_no_mes),
  vip: Boolean(r.vip),
});

export async function listClientes(opts: { arquivados?: boolean } = {}): Promise<ClienteResumo[]> {
  const { brandId } = await requireStudio();
  let q = studioDb().from("clientes_resumo").select("*").eq("brand_id", brandId).order("nome");
  q = opts.arquivados ? q.not("arquivado_em", "is", null) : q.is("arquivado_em", null);
  return (check(await q, "listar as clientes") ?? []).map(resumo);
}

/** Clientes ativas para seletores (agenda, financeiro). */
export async function listClientesSimples(): Promise<{ id: string; nome: string; telefone: string | null }[]> {
  const { brandId } = await requireStudio();
  const rows = check(
    await studioDb().from("clientes").select("id, nome, telefone").eq("brand_id", brandId).is("arquivado_em", null).order("nome"),
    "listar as clientes",
  );
  return rows ?? [];
}

export async function aniversariantesDoMes(): Promise<ClienteResumo[]> {
  const { brandId } = await requireStudio();
  const rows = check(
    await studioDb().from("clientes_resumo").select("*").eq("brand_id", brandId).is("arquivado_em", null).eq("aniversario_no_mes", true),
    "buscar aniversariantes",
  );
  // Ordena pelo dia do aniversário dentro do mês.
  return (rows ?? []).map(resumo).sort((a, b) => (a.data_nascimento ?? "").slice(8).localeCompare((b.data_nascimento ?? "").slice(8)));
}

export interface ClienteDetalhe {
  cliente: ClienteResumo;
  consumo: Lancamento[];
  agendamentos: Agendamento[];
}

export async function getCliente(id: string): Promise<ClienteDetalhe | null> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const row = check(await db.from("clientes_resumo").select("*").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir a ficha");
  if (!row) return null;
  const [consumo, agenda] = await Promise.all([
    db.from("lancamentos").select("*, cliente:clientes(nome)").eq("brand_id", brandId).eq("cliente_id", id).eq("tipo", "receita").order("data", { ascending: false }).limit(100),
    db
      .from("agendamentos")
      .select("*, cliente:clientes(id, nome, telefone, whatsapp, alergias), servico:servicos(id, nome, tipo)")
      .eq("brand_id", brandId)
      .eq("cliente_id", id)
      .order("inicio", { ascending: false })
      .limit(50),
  ]);
  return {
    cliente: resumo(row),
    consumo: (check(consumo, "ler o consumo") ?? []).map((l: Record<string, unknown>) => ({ ...l, valor: num(l.valor), custo: num(l.custo) }) as Lancamento),
    agendamentos: (check(agenda, "ler os agendamentos") ?? []).map((a: Record<string, unknown>) => ({ ...a, valor: num(a.valor) }) as Agendamento),
  };
}

function payload(input: ClienteInput) {
  return {
    nome: input.nome,
    telefone: input.telefone || null,
    data_nascimento: input.data_nascimento || null,
    observacoes: input.observacoes,
    alergias: input.alergias ?? "",
  };
}

/** WhatsApp já cadastrado em outra ficha (índice único por marca). */
function duplicada<T extends { error: { code?: string } | null }>(res: T): T {
  if (res.error?.code === "23505") throw new AvisoError("Já existe uma cliente com este WhatsApp. Procure a ficha dela na lista.");
  return res;
}

export async function salvarCliente(input: ClienteInput): Promise<string> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  if (input.id) {
    const r = check(duplicada(await db.from("clientes").update(payload(input)).eq("brand_id", brandId).eq("id", input.id).select("id").maybeSingle()), "salvar a ficha");
    if (!r) throw new AvisoError("Cliente não encontrada");
    return r.id;
  }
  const r = checkOne(duplicada(await db.from("clientes").insert({ brand_id: brandId, ...payload(input) }).select("id").single()), "cadastrar a cliente");
  return r.id;
}

/** "Excluir" sem perder o histórico financeiro: arquiva (ou desarquiva). */
export async function arquivarCliente(id: string, arquivar: boolean): Promise<void> {
  const { brandId } = await requireStudio();
  check(
    await studioDb().from("clientes").update({ arquivado_em: arquivar ? new Date().toISOString() : null }).eq("brand_id", brandId).eq("id", id),
    arquivar ? "arquivar a cliente" : "reativar a cliente",
  );
}

/**
 * Acrescenta nas observações da cliente uma linha datada do Simulador Lash (só o texto da
 * combinação aprovada — a foto nunca sai do aparelho). Sem coluna nova: usa `observacoes`.
 */
export async function anotarSimulacao(id: string, combinacao: string): Promise<string> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const row = check(await db.from("clientes").select("nome, observacoes").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir a ficha");
  if (!row) throw new AvisoError("Cliente não encontrada");
  const dia = new Date().toLocaleDateString("pt-BR", { timeZone: STUDIO_TZ, day: "2-digit", month: "2-digit", year: "numeric" });
  const linha = `[Simulador ${dia}] ${combinacao}`;
  const atuais = String(row.observacoes ?? "").trimEnd();
  const novas = atuais ? `${atuais}\n${linha}` : linha;
  if (novas.length > 4000) throw new AvisoError("As observações desta cliente estão cheias. Resuma a ficha e tente de novo.");
  check(await db.from("clientes").update({ observacoes: novas }).eq("brand_id", brandId).eq("id", id), "anotar na ficha");
  return String(row.nome);
}
