import "server-only";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { studioDb } from "@/lib/data/studio/db";
import { firstName } from "@/lib/flow/commands";
import { chaveTelefoneBR, mesmoTelefone, normalizarWhatsApp } from "@/lib/studio/whatsapp";

// Quem pode falar com o bot (lista fechada). Qualquer outro número é ignorado em silêncio: não
// gera resposta, não baixa mídia e não grava nada (nem em `fotos-clientes`).
//  - proprietária: o telefone do Kit da marca e o WhatsApp de aviso (studio_config.whatsapp_notificacao),
//    ambos editáveis no painel;
//  - administrador/desenvolvedor: WHATSAPP_ADMIN_PHONES (ambiente; vários separados por vírgula),
//    com o nome em WHATSAPP_ADMIN_NAME. Serve para validar fluxos sem o celular da dona.
// Fase 2 (multi-estúdio): a lista passa a vir do estúdio resolvido pelo phone_number_id.

export type PapelNoBot = "proprietaria" | "admin";

export interface Remetente {
  papel: PapelNoBot;
  /** Como o bot chama quem está falando (null = sem nome utilizável). */
  nome: string | null;
  /** Nome do estúdio (Kit da marca), para o contexto da IA. */
  estudio: string | null;
}

/** Números de admin/dev do ambiente (só dígitos, com 55). */
export function telefonesAdmin(env: Record<string, string | undefined> = process.env): string[] {
  return (env.WHATSAPP_ADMIN_PHONES ?? "")
    .split(/[,;\s]+/)
    .map((n) => normalizarWhatsApp(n))
    .filter((n): n is string => Boolean(n));
}

/** Palavras que abrem nomes de estúdio e não são o nome da dona ("Studio Bella", "Espaço Ana"). */
const GENERICAS = new Set(
  "studio estudio espaco espaço salao salão clinica clínica instituto atelie ateliê casa beauty bela beleza lash lashes design cilios cílios sobrancelhas estetica estética".split(" "),
);

/**
 * Primeiro nome da dona: a 1ª palavra do nome do estúdio quando ela parece um nome de pessoa
 * ("Emily Matos Studio" → "Emily"); senão o nome do perfil do WhatsApp dela.
 */
export function nomeDaProprietaria(nomeMarca: string | null | undefined, perfil?: string | null): string | null {
  const primeira = (nomeMarca ?? "").trim().split(/\s+/)[0] ?? "";
  if (primeira && !GENERICAS.has(primeira.toLocaleLowerCase("pt-BR"))) {
    const n = firstName(primeira);
    if (n) return n;
  }
  return firstName(perfil);
}

interface Lista {
  donas: string[];
  estudio: string | null;
  em: number;
}

const TTL_MS = 60_000;
let cache: Lista | null = null;

/** Telefones da proprietária (Kit da marca + WhatsApp de aviso), com cache curto por instância. */
async function listaDoEstudio(): Promise<Lista> {
  if (cache && Date.now() - cache.em < TTL_MS) return cache;
  try {
    return await lerLista();
  } catch (e) {
    // Banco oscilando: a última lista conhecida evita ignorar a dona do estúdio.
    if (!cache) throw e;
    console.warn("[whatsapp] lista de autorizados indisponível — usando a última conhecida:", e instanceof Error ? e.message : e);
    return cache;
  }
}

async function lerLista(): Promise<Lista> {
  const marca = await getBrandProfile();
  let aviso: string | null = null;
  if (marca?.id) {
    const { data, error } = await studioDb().from("studio_config").select("whatsapp_notificacao").eq("brand_id", marca.id).maybeSingle();
    if (error) throw new Error(`Supabase (studio_config): ${error.message}`);
    aviso = (data?.whatsapp_notificacao as string | null) ?? null;
  }
  const donas = [normalizarWhatsApp(marca?.telefone), normalizarWhatsApp(aviso)].filter((n): n is string => Boolean(n));
  cache = { donas, estudio: marca?.nomeMarca?.trim() || null, em: Date.now() };
  return cache;
}

/** Fim do número para log (nunca o número inteiro de quem não é autorizado). */
export const finalDoTelefone = (n: string) => `…${chaveTelefoneBR(n).slice(-4)}`;

/**
 * Papel de quem mandou a mensagem, ou null (número não autorizado → ignorar).
 * O admin vem antes: se o número dele também estiver no Kit (fase de testes), ele continua admin.
 */
export async function quemEstaFalando(de: string, perfil?: string | null): Promise<Remetente | null> {
  const lista = await listaDoEstudio();
  if (telefonesAdmin().some((n) => mesmoTelefone(n, de))) {
    return { papel: "admin", nome: firstName(process.env.WHATSAPP_ADMIN_NAME) ?? firstName(perfil), estudio: lista.estudio };
  }
  if (lista.donas.some((n) => mesmoTelefone(n, de))) {
    return { papel: "proprietaria", nome: nomeDaProprietaria(lista.estudio, perfil), estudio: lista.estudio };
  }
  if (!lista.donas.length && !telefonesAdmin().length) {
    console.warn("[whatsapp] nenhum número autorizado (Kit da marca sem telefone e WHATSAPP_ADMIN_PHONES vazio) — bot fechado");
  }
  return null;
}
