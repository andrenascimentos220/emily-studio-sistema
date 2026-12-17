import "server-only";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import { LANDING_VAZIA, landingSchema, type LandingInput } from "@/lib/validations/studio";

// Textos opcionais da landing da vitrine (/studio): frase de destaque, "Me conheça", 3 diferenciais
// e FAQ. Sem colunas novas: um JSON por marca no bucket privado "config", lido pela vitrine pública
// e salvo junto de "Vitrine e horários". Sem arquivo = tudo vazio (seções escondidas).

const caminho = (brandId: string) => `vitrine/landing-${brandId}.json`;
const storage = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);

/** Grafias erradas comuns que a vitrine pública nunca deve mostrar ("alto estima" → "autoestima"). */
const GRAFIAS: [RegExp, string][] = [[/(?<!\p{L})([Aa])lto[\s-]+estima(?!\p{L})/gu, "$1utoestima"]];
const t = (s: string | undefined) => GRAFIAS.reduce((acc, [re, certo]) => acc.replace(re, certo), (s ?? "").trim());

/** Limpa o que veio salvo: sem linhas vazias, FAQ só com pergunta E resposta, grafia corrigida. */
export function limparLanding(v: LandingInput): LandingInput {
  return {
    frase: t(v.frase),
    historia: t(v.historia),
    diferenciais: v.diferenciais.map(t).filter(Boolean).slice(0, 3),
    faq: v.faq.map((f) => ({ pergunta: t(f.pergunta), resposta: t(f.resposta) })).filter((f) => f.pergunta && f.resposta).slice(0, 5),
    tituloSobre: t(v.tituloSobre),
    destaqueExperiencia: t(v.destaqueExperiencia),
    fotoSobre: (v.fotoSobre ?? "").trim(),
    subtituloTopo: t(v.subtituloTopo),
    depoimento: t(v.depoimento),
  };
}

/**
 * Textos salvos (vazio se o arquivo não existe). Falha de leitura LANÇA: no painel, um formulário
 * vazio por engano apagaria tudo ao salvar; na vitrine, quem chama decide o que mostrar.
 */
export async function lerLanding(brandId: string): Promise<LandingInput> {
  const texto = await lerConfig(caminho(brandId));
  if (!texto) return LANDING_VAZIA;
  try {
    const r = landingSchema.safeParse(JSON.parse(texto));
    return r.success ? limparLanding(r.data) : LANDING_VAZIA;
  } catch {
    return LANDING_VAZIA; // arquivo corrompido
  }
}

export async function salvarLanding(brandId: string, v: LandingInput): Promise<void> {
  await ensureBucket(BUCKETS.config);
  const limpo = limparLanding(v);
  const vazio = !limpo.frase && !limpo.historia && !limpo.diferenciais.length && !limpo.faq.length && !limpo.tituloSobre && !limpo.destaqueExperiencia && !limpo.fotoSobre && !limpo.subtituloTopo && !limpo.depoimento;
  if (vazio) {
    await storage().remove([caminho(brandId)]);
    return;
  }
  const { error } = await storage().upload(caminho(brandId), JSON.stringify(limpo, null, 1), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`landing da vitrine: ${error.message}`);
}
