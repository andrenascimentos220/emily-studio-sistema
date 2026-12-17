import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { AvisoError, check, checkOne, num, studioDb } from "@/lib/data/studio/db";
import type { FinanceiroResumo, Lancamento } from "@/lib/studio/types";
import type { LancamentoInput } from "@/lib/validations/studio";
import { lancamentoSchema } from "@/lib/validations/studio";

const normalizar = (l: Record<string, unknown>) => ({ ...l, valor: num(l.valor), custo: num(l.custo) }) as Lancamento;

export async function listLancamentos(de: string, ate: string): Promise<Lancamento[]> {
  const { brandId } = await requireStudio();
  const rows = check(
    await studioDb()
      .from("lancamentos")
      .select("*, cliente:clientes(nome)")
      .eq("brand_id", brandId)
      .gte("data", de)
      .lte("data", ate)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false }),
    "listar os lançamentos",
  );
  return (rows ?? []).map(normalizar);
}

/** Ganhos brutos, custo de material, despesas e lucro real de uma lista de lançamentos. */
export function resumir(lancamentos: Lancamento[]): FinanceiroResumo {
  let receitas = 0, custos = 0, despesas = 0;
  for (const l of lancamentos) {
    if (l.tipo === "receita") {
      receitas += l.valor;
      custos += l.custo;
    } else despesas += l.valor;
  }
  const r = (v: number) => Math.round(v * 100) / 100;
  return { receitas: r(receitas), custos_material: r(custos), despesas: r(despesas), lucro: r(receitas - custos - despesas) };
}

/** Serviços mais procurados (receitas agrupadas pela descrição). */
export function topProcura(lancamentos: Lancamento[], limite = 6): { nome: string; qtd: number; total: number }[] {
  const mapa = new Map<string, { qtd: number; total: number }>();
  for (const l of lancamentos) {
    if (l.tipo !== "receita") continue;
    const nome = l.descricao.replace(/^Atendimento:\s*/i, "");
    const atual = mapa.get(nome) ?? { qtd: 0, total: 0 };
    mapa.set(nome, { qtd: atual.qtd + 1, total: atual.total + l.valor });
  }
  return [...mapa.entries()].map(([nome, v]) => ({ nome, ...v })).sort((a, b) => b.qtd - a.qtd || b.total - a.total).slice(0, limite);
}

export async function receitaDoMes(inicio: string, fim: string): Promise<FinanceiroResumo> {
  return resumir(await listLancamentos(inicio, fim));
}

export async function salvarLancamento(input: LancamentoInput): Promise<string> {
  const { brandId } = await requireStudio();
  const v = lancamentoSchema.parse(input);
  const db = studioDb();
  if (v.cliente_id) {
    const c = check(await db.from("clientes").select("id").eq("brand_id", brandId).eq("id", v.cliente_id).maybeSingle(), "conferir a cliente");
    if (!c) throw new AvisoError("Cliente não encontrada");
  }
  const dados = {
    tipo: v.tipo,
    categoria: v.categoria,
    descricao: v.descricao,
    valor: v.valor,
    custo: v.custo,
    data: v.data,
    cliente_id: v.cliente_id || null,
  };
  if (v.id) {
    // Receita de atendimento: valor/custo/data editáveis, vínculo com a agenda preservado.
    const r = check(await db.from("lancamentos").update(dados).eq("brand_id", brandId).eq("id", v.id).select("id").maybeSingle(), "salvar o lançamento");
    if (!r) throw new AvisoError("Lançamento não encontrado");
    return r.id;
  }
  return checkOne(await db.from("lancamentos").insert({ brand_id: brandId, ...dados }).select("id").single(), "lançar").id;
}

export async function excluirLancamento(id: string): Promise<void> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const l = check(await db.from("lancamentos").select("id, agendamento_id").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir o lançamento");
  if (!l) throw new AvisoError("Lançamento não encontrado");
  if (l.agendamento_id) throw new AvisoError("Esta receita veio de um atendimento: reverta pela agenda para manter tudo consistente.");
  check(await db.from("lancamentos").delete().eq("id", id), "excluir o lançamento");
}
