import "server-only";
import { BUCKETS } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import { extrasCatalogoSchema, GALERIA_MAX, type ExtrasItem } from "@/lib/validations/studio";

// Extras dos itens do Catálogo que não têm coluna em `servicos`: galeria de fotos extras e
// "mostrar o valor na vitrine". Mesmo padrão da landing (lib/data/studio/vitrine-landing.ts):
// um JSON por marca no bucket privado "config", chaveado pelo id do item — nada muda no schema
// nem nos dados atuais. Sem entrada = sem fotos extras e valor visível (comportamento de antes).
// Fase 2: promover para colunas (`servicos.fotos_galeria text[]`, `servicos.exibir_valor boolean`).

export const EXTRAS_PADRAO: ExtrasItem = { fotos: [], exibirValor: true };

const caminho = (brandId: string) => `catalogo/extras-${brandId}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);

/** Pasta pública das fotos desta marca no bucket da vitrine (o que o /api/studio/upload grava). */
function prefixoFotos(brandId: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/${BUCKETS.vitrine.name}/${brandId}/`;
}

/** Só fotos enviadas por esta marca (a URL vem do navegador), sem repetição, até o limite. */
export function fotosDaMarca(brandId: string, fotos: string[], capa?: string | null): string[] {
  const prefixo = prefixoFotos(brandId);
  const vistas = new Set<string>(capa ? [capa] : []);
  const out: string[] = [];
  for (const f of fotos) {
    const url = f.trim();
    if (!url.startsWith(prefixo) || url.includes("..") || vistas.has(url)) continue;
    vistas.add(url);
    out.push(url);
    if (out.length >= GALERIA_MAX) break;
  }
  return out;
}

/** Lê os extras para alterar e regravar: falha de leitura LANÇA (nunca vira "sem extras"). */
async function lerParaGravar(brandId: string): Promise<Record<string, ExtrasItem>> {
  const texto = await lerConfig(caminho(brandId));
  return texto ? extrasCatalogoSchema.parse(JSON.parse(texto)) : {};
}

/** Extras de exibição no painel: falha de leitura = padrão, nunca derruba a página. */
export async function lerExtrasCatalogo(brandId: string): Promise<Record<string, ExtrasItem>> {
  return (await lerExtrasOuNull(brandId)) ?? {};
}

/** Como lerExtrasCatalogo, mas diz quando não conseguiu ler (null): a vitrine esconde os preços na dúvida. */
export async function lerExtrasOuNull(brandId: string): Promise<Record<string, ExtrasItem> | null> {
  try {
    return await lerParaGravar(brandId);
  } catch (e) {
    console.error("[catalogo] extras indisponíveis:", e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  }
}

async function gravar(brandId: string, extras: Record<string, ExtrasItem>): Promise<void> {
  // Só guarda o que difere do padrão: o arquivo fica pequeno e "sem entrada" = como antes.
  const enxuto = Object.fromEntries(Object.entries(extras).filter(([, e]) => e.fotos.length > 0 || !e.exibirValor));
  if (Object.keys(enxuto).length === 0) {
    await storage().remove([caminho(brandId)]);
    return;
  }
  const { error } = await storage().upload(caminho(brandId), JSON.stringify(enxuto, null, 1), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`fotos extras do catálogo: ${error.message}`);
}

/** Salva (ou limpa) os extras de um item. Ler-alterar-gravar: o painel tem uma administradora por estúdio. */
export async function salvarExtrasItem(brandId: string, itemId: string, extras: ExtrasItem): Promise<void> {
  const atuais = await lerParaGravar(brandId);
  atuais[itemId] = extras;
  await gravar(brandId, atuais);
}

export async function removerExtrasItem(brandId: string, itemId: string): Promise<void> {
  const atuais = await lerParaGravar(brandId);
  if (!(itemId in atuais)) return;
  delete atuais[itemId];
  await gravar(brandId, atuais);
}
