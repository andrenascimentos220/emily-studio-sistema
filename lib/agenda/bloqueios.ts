import "server-only";
import { randomUUID } from "node:crypto";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Bloqueios de horário/data do estúdio ("bloqueia sexta de tarde"). Retrocompatível: não mexe nas
// tabelas existentes — um JSON por marca no bucket privado "config" (o mesmo das conversas),
// lido pela vitrine (/studio) no cálculo de horários livres e na hora de reservar, e pelo bot.
// Pronto para a tela visual da Rodada 2 (listar / criar / remover).

export interface Bloqueio {
  id: string;
  /** timestamptz ISO */
  inicio: string;
  fim: string;
  motivo: string;
  criado_em: string;
}

const caminho = (brandId: string) => `agenda/bloqueios-${brandId}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);

/** Não deu para saber se há folga ou bloqueio: quem decide sobre um horário deve recusar. */
export class BloqueiosIndisponiveis extends Error {}

/** Leitura estrita (alterar e regravar, ou decidir um horário): falha LANÇA, nunca vira lista vazia. */
async function lerBloqueios(brandId: string): Promise<Bloqueio[]> {
  let lista: unknown;
  try {
    const texto = await lerConfig(caminho(brandId));
    if (!texto) return []; // o arquivo ainda não existe = nenhum bloqueio
    lista = JSON.parse(texto);
  } catch (e) {
    console.error("[agenda] falha ao ler bloqueios:", e);
    throw new BloqueiosIndisponiveis("Não foi possível conferir as folgas e os bloqueios da agenda.");
  }
  return Array.isArray(lista)
    ? lista.filter((b): b is Bloqueio => Boolean(b && typeof b.id === "string" && typeof b.inicio === "string" && typeof b.fim === "string"))
    : [];
}

/** Todos os bloqueios, só para EXIBIR no painel e no bot (vazio se o Storage falhar). Para decidir um horário, use bloqueiosEntre(). */
export async function listarBloqueios(brandId: string): Promise<Bloqueio[]> {
  try {
    return await lerBloqueios(brandId);
  } catch {
    return []; // a falha já foi registrada
  }
}

async function gravar(brandId: string, lista: Bloqueio[]): Promise<void> {
  await ensureBucket(BUCKETS.config);
  // Bloqueios que já passaram há mais de 2 dias saem do arquivo (ele não cresce sem fim).
  const limite = Date.now() - 2 * 86_400_000;
  const vivos = lista.filter((b) => Date.parse(b.fim) > limite).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const { error } = await storage().upload(caminho(brandId), JSON.stringify(vivos, null, 1), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`bloqueios: ${error.message}`);
}

/** Bloqueios que encostam no intervalo [de, ate). Falha de leitura LANÇA BloqueiosIndisponiveis: um dia de folga nunca aparece livre. */
export async function bloqueiosEntre(brandId: string, de: string, ate: string): Promise<Bloqueio[]> {
  const a = Date.parse(de);
  const b = Date.parse(ate);
  return (await lerBloqueios(brandId)).filter((x) => Date.parse(x.inicio) < b && Date.parse(x.fim) > a);
}

/** Bloqueios no formato de "ocupado" de horariosLivres() (início + duração). */
export function comoOcupados(lista: readonly Bloqueio[]): { inicio: string; duracao_min: number }[] {
  return lista.map((b) => ({ inicio: b.inicio, duracao_min: Math.max(1, Math.round((Date.parse(b.fim) - Date.parse(b.inicio)) / 60_000)) }));
}

export async function criarBloqueio(brandId: string, b: { inicio: string; fim: string; motivo?: string }): Promise<Bloqueio> {
  const novo: Bloqueio = { id: randomUUID(), inicio: new Date(b.inicio).toISOString(), fim: new Date(b.fim).toISOString(), motivo: (b.motivo ?? "").slice(0, 120), criado_em: new Date().toISOString() };
  await gravar(brandId, [...(await lerBloqueios(brandId)), novo]);
  return novo;
}

/** Remove bloqueios pelos ids; devolve quantos saíram. */
export async function removerBloqueios(brandId: string, ids: readonly string[]): Promise<number> {
  const lista = await lerBloqueios(brandId);
  const resto = lista.filter((b) => !ids.includes(b.id));
  if (resto.length !== lista.length) await gravar(brandId, resto);
  return lista.length - resto.length;
}
