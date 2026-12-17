import "server-only";
import { aprovacaoValida, registrarNaMemoria, resumirMemoria, type Aprovacao, type MemoriaAprendida } from "@/lib/design/approval-memory";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Memória de Aprovações da marca (Storage privado "config"): memoria/<brand id>.json guarda a
// janela deslizante das últimas aprovações (arte + legenda finais). O resumo aprendido é puro
// (lib/design/approval-memory.ts) e entra na identidade da marca usada pelo bot.

const path = (brandId: string) => `memoria/${brandId}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);

/** Id da marca do painel (a mais recente), ou null. */
export async function brandIdAtual(): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin().from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Supabase (brand_settings): ${error.message}`);
  return data?.id ?? null;
}

/** Aprovações guardadas da marca (vazia se ainda não há memória ou o arquivo está corrompido). Falha de leitura lança. */
export async function carregarAprovacoes(brandId: string): Promise<Aprovacao[]> {
  const texto = await lerConfig(path(brandId));
  if (!texto) return [];
  try {
    const bruto = JSON.parse(texto) as { aprovacoes?: unknown[] };
    return (bruto.aprovacoes ?? []).map(aprovacaoValida).filter((a): a is Aprovacao => Boolean(a));
  } catch {
    return [];
  }
}

async function salvar(brandId: string, aprovacoes: Aprovacao[]): Promise<void> {
  await ensureBucket(BUCKETS.config);
  const corpo = JSON.stringify({ versao: 1, atualizadoEm: new Date().toISOString(), aprovacoes });
  const { error } = await storage().upload(path(brandId), corpo, { upsert: true, contentType: "application/json" });
  if (error) throw new Error(`Storage (memória de aprovações): ${error.message}`);
}

/** Registra um post aprovado na memória da marca (janela das últimas 20). Devolve o total guardado. */
export async function registrarAprovacao(aprovacao: Aprovacao, brandId?: string | null): Promise<number> {
  const id = brandId ?? (await brandIdAtual());
  if (!id) return 0;
  const lista = registrarNaMemoria(await carregarAprovacoes(id), aprovacao);
  await salvar(id, lista);
  return lista.length;
}

/** Apaga a memória (a cliente mudou de fase e quer recomeçar o aprendizado). */
export async function limparMemoria(brandId?: string | null): Promise<void> {
  const id = brandId ?? (await brandIdAtual());
  if (!id) return;
  await ensureBucket(BUCKETS.config);
  const { error } = await storage().remove([path(id)]);
  if (error) throw new Error(`Storage (memória de aprovações): ${error.message}`);
}

/** Perfil aprendido da marca (null = nenhuma aprovação ainda). Falha de leitura = sem memória. */
export async function getMemoriaAprendida(brandId?: string | null): Promise<MemoriaAprendida | null> {
  try {
    const id = brandId ?? (await brandIdAtual());
    return id ? resumirMemoria(await carregarAprovacoes(id)) : null;
  } catch {
    return null;
  }
}
