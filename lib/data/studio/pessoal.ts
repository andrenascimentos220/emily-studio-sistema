import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { AvisoError, check, num, studioDb } from "@/lib/data/studio/db";
import { limitesDoMes } from "@/lib/studio/format";
import type { DespesaPessoal, MetaSaldo } from "@/lib/studio/types";
import type { DespesaPessoalInput, MetaInput } from "@/lib/validations/studio";

// Capital pessoal da Emily: separado do caixa do estúdio (pró-labore, dízimo, despesas
// pessoais e metas). Sempre em R$.

export async function getProLabore(competencia: string): Promise<number> {
  const { brandId } = await requireStudio();
  const r = check(
    await studioDb().from("pro_labore").select("valor").eq("brand_id", brandId).eq("competencia", competencia).maybeSingle(),
    "ler o pró-labore",
  );
  return r ? num(r.valor) : 0;
}

export async function salvarProLabore(competencia: string, valor: number): Promise<void> {
  const { brandId } = await requireStudio();
  check(
    await studioDb().from("pro_labore").upsert({ brand_id: brandId, competencia, valor }, { onConflict: "brand_id,competencia" }),
    "salvar o pró-labore",
  );
}

export async function listDespesasDoMes(competencia: string): Promise<DespesaPessoal[]> {
  const { brandId } = await requireStudio();
  const { inicio, fim } = limitesDoMes(competencia);
  const rows = check(
    await studioDb()
      .from("despesas_pessoais")
      .select("*")
      .eq("brand_id", brandId)
      .gte("data", inicio)
      .lte("data", fim)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false }),
    "listar as despesas pessoais",
  );
  return (rows ?? []).map((d: Record<string, unknown>) => ({ ...d, valor: num(d.valor) }) as DespesaPessoal);
}

export async function salvarDespesaPessoal(input: DespesaPessoalInput): Promise<void> {
  const { brandId } = await requireStudio();
  const dados = { descricao: input.descricao, valor: input.valor, categoria: input.categoria, data: input.data };
  const db = studioDb();
  if (input.id) {
    const r = check(
      await db.from("despesas_pessoais").update(dados).eq("brand_id", brandId).eq("id", input.id).is("meta_deposito_id", null).select("id").maybeSingle(),
      "salvar a despesa",
    );
    if (!r) throw new AvisoError("Depósitos em metas são editados pela própria meta.");
    return;
  }
  check(await db.from("despesas_pessoais").insert({ brand_id: brandId, ...dados }), "lançar a despesa");
}

export async function excluirDespesaPessoal(id: string): Promise<void> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const d = check(await db.from("despesas_pessoais").select("id, meta_deposito_id").eq("brand_id", brandId).eq("id", id).maybeSingle(), "abrir a despesa");
  if (!d) throw new AvisoError("Despesa não encontrada");
  // Depósito em meta: apagar o depósito leva a despesa junto (cascade) e corrige o saldo da meta.
  if (d.meta_deposito_id) check(await db.from("meta_depositos").delete().eq("id", d.meta_deposito_id), "estornar o depósito");
  else check(await db.from("despesas_pessoais").delete().eq("id", id), "excluir a despesa");
}

export async function listMetas(): Promise<MetaSaldo[]> {
  const { brandId } = await requireStudio();
  const rows = check(await studioDb().from("metas_saldo").select("*").eq("brand_id", brandId).order("created_at"), "listar as metas");
  return (rows ?? []).map(
    (m: Record<string, unknown>) => ({ ...m, objetivo: num(m.objetivo), guardado: num(m.guardado), progresso: num(m.progresso) }) as MetaSaldo,
  );
}

export async function salvarMeta(input: MetaInput): Promise<void> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  if (input.id) {
    check(await db.from("metas").update({ nome: input.nome, objetivo: input.objetivo }).eq("brand_id", brandId).eq("id", input.id), "salvar a meta");
    return;
  }
  check(await db.from("metas").insert({ brand_id: brandId, nome: input.nome, objetivo: input.objetivo }), "criar a meta");
}

/** Depósito (ou retirada, valor negativo) numa meta, registrado também no capital pessoal. */
export async function depositarNaMeta(metaId: string, valor: number): Promise<void> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const m = check(await db.from("metas").select("id").eq("brand_id", brandId).eq("id", metaId).maybeSingle(), "abrir a meta");
  if (!m) throw new AvisoError("Meta não encontrada");
  check(await db.rpc("depositar_meta", { p_meta: metaId, p_valor: valor }), "depositar na meta");
}

export async function excluirMeta(id: string): Promise<void> {
  const { brandId } = await requireStudio();
  check(await studioDb().from("metas").delete().eq("brand_id", brandId).eq("id", id), "excluir a meta");
}
