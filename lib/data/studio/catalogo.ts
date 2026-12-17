import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { EXTRAS_PADRAO, fotosDaMarca, lerExtrasCatalogo, removerExtrasItem, salvarExtrasItem } from "@/lib/data/studio/catalogo-extras";
import { AvisoError, check, checkOne, num, studioDb } from "@/lib/data/studio/db";
import type { CatalogoTipo, ItemCatalogo } from "@/lib/studio/types";
import type { ExtrasItem, ItemCatalogoInput } from "@/lib/validations/studio";

function item(r: Record<string, unknown>, extras: ExtrasItem = EXTRAS_PADRAO): ItemCatalogo {
  const itens = (r.campanha_itens as { servico_id: string }[] | undefined)?.map((i) => i.servico_id);
  return {
    id: String(r.id),
    tipo: r.tipo as CatalogoTipo,
    nome: String(r.nome),
    preco: num(r.preco),
    custo: num(r.custo),
    duracao_min: r.duracao_min == null ? null : num(r.duracao_min),
    estoque: r.estoque == null ? null : num(r.estoque),
    mensagem_marketing: (r.mensagem_marketing as string) ?? null,
    imagem_url: (r.imagem_url as string) ?? null,
    descricao: String(r.descricao ?? ""),
    fotos_galeria: extras.fotos,
    exibir_valor: extras.exibirValor,
    ativo: Boolean(r.ativo),
    itens: itens ?? [],
  };
}

export async function listCatalogo(opts: { tipo?: CatalogoTipo; somenteAtivos?: boolean } = {}): Promise<ItemCatalogo[]> {
  const { brandId } = await requireStudio();
  let q = studioDb()
    .from("servicos")
    .select("*, campanha_itens!campanha_itens_campanha_id_fkey(servico_id)")
    .eq("brand_id", brandId)
    .order("tipo")
    .order("nome");
  if (opts.tipo) q = q.eq("tipo", opts.tipo);
  if (opts.somenteAtivos) q = q.eq("ativo", true);
  const [res, extras] = await Promise.all([q, lerExtrasCatalogo(brandId)]);
  return (check(res, "listar o catálogo") ?? []).map((r: Record<string, unknown>) => item(r, extras[String(r.id)]));
}

export async function salvarItemCatalogo(input: ItemCatalogoInput): Promise<string> {
  const { brandId } = await requireStudio();
  const db = studioDb();
  const dados = {
    tipo: input.tipo,
    nome: input.nome,
    preco: input.preco,
    custo: input.custo,
    ativo: input.ativo,
    // Duração vale para tudo que vai à agenda/vitrine (serviço, combo e curso); produto não tem.
    duracao_min: input.tipo !== "produto" && input.duracao_min !== "" && input.duracao_min != null ? input.duracao_min : null,
    estoque: input.tipo === "produto" && input.estoque !== "" && input.estoque != null ? input.estoque : null,
    mensagem_marketing: input.tipo === "campanha" ? input.mensagem_marketing || null : null,
    descricao: input.tipo === "produto" ? "" : input.descricao,
    imagem_url: input.imagem_url || null,
  };

  let id = input.id;
  if (id) {
    const r = check(await db.from("servicos").update(dados).eq("brand_id", brandId).eq("id", id).select("id").maybeSingle(), "salvar o item");
    if (!r) throw new AvisoError("Item não encontrado");
  } else {
    id = checkOne(await db.from("servicos").insert({ brand_id: brandId, ...dados }).select("id").single(), "criar o item").id as string;
  }

  if (input.tipo === "campanha") {
    // Só serviços desta marca entram no combo (o id vem do navegador: confere no banco).
    const validos = check(
      await db.from("servicos").select("id").eq("brand_id", brandId).eq("tipo", "servico").in("id", input.itens ?? []),
      "conferir os serviços da campanha",
    )?.map((s: { id: string }) => s.id) ?? [];
    check(await db.from("campanha_itens").delete().eq("campanha_id", id), "atualizar o combo");
    if (validos.length) {
      check(await db.from("campanha_itens").insert(validos.map((servico_id: string) => ({ campanha_id: id, servico_id }))), "atualizar o combo");
    }
  }
  // Galeria extra e "mostrar valor" (produto não vai à vitrine: limpa). Só fotos desta marca.
  const extras: ExtrasItem =
    input.tipo === "produto"
      ? EXTRAS_PADRAO
      : { fotos: fotosDaMarca(brandId, input.fotos_galeria ?? [], dados.imagem_url), exibirValor: input.exibir_valor ?? true };
  await salvarExtrasItem(brandId, id!, extras);
  return id!;
}

export async function excluirItemCatalogo(id: string): Promise<void> {
  const { brandId } = await requireStudio();
  // Agendamentos e lançamentos antigos ficam (servico_id vira null; descrição preserva o nome).
  check(await studioDb().from("servicos").delete().eq("brand_id", brandId).eq("id", id), "excluir o item");
  await removerExtrasItem(brandId, id).catch((e) => console.error("[catalogo] extras não removidos:", e));
}

/**
 * Procedimentos e cursos ATIVOS do Catálogo de uma marca, só os nomes (base dos "Serviços" e
 * "Cursos" do Kit da marca). Sem sessão: a página usa catalogoParaKit(); o teste, esta.
 */
export async function catalogoDaMarca(brandId: string): Promise<{ servicos: string[]; cursos: string[] }> {
  const rows = check(
    await studioDb().from("servicos").select("nome, tipo").eq("brand_id", brandId).eq("ativo", true).in("tipo", ["servico", "curso"]).order("nome"),
    "listar o catálogo",
  ) as { nome: string; tipo: string }[] | null;
  const nomes = (tipo: string) => (rows ?? []).filter((r) => r.tipo === tipo).map((r) => String(r.nome).trim()).filter(Boolean);
  return { servicos: nomes("servico"), cursos: nomes("curso") };
}

export async function catalogoParaKit(): Promise<{ servicos: string[]; cursos: string[] }> {
  const { brandId } = await requireStudio();
  return catalogoDaMarca(brandId);
}
