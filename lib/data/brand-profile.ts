import "server-only";
import type { BrandIdentity } from "@/lib/design/engine";
import { isLayoutStyle, PALETTE_PRESETS, rodizioSugerido, type BrandPalette, type PaletaVariante } from "@/lib/design/styles";
import { isNicheCategory, type NicheCategory } from "@/lib/images/niche-photos";
import {
  analiseValida,
  CLIMAS_VISUAIS,
  isPessoaLegenda,
  MAX_REFERENCIAS,
  resumirReferencias,
  rodizioDaMarca,
  TONS_DE_VOZ,
  type ClimaVisual,
  type DnaReferencias,
  type PessoaLegenda,
  type ReferenciaPainel,
  type TomDeVoz,
} from "@/lib/design/brand-dna";
import { CTAS_PADRAO } from "@/lib/design/copy";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";
import type { BrandSettingsRow } from "@/lib/supabase/types";
import { getProfileInsights } from "@/lib/data/profile-insights";
import { getMemoriaAprendida } from "@/lib/data/brand-memory";
import { getFotosEstudio } from "@/lib/data/studio-photos";
import type { MemoriaAprendida } from "@/lib/design/approval-memory";
import type { SavedProfileInsights } from "@/lib/profile/insights";
import {
  DEFAULT_BRAND_PROFILE,
  type BrandProfileInput,
} from "@/lib/validations/brand-settings";

// Perfil completo da marca.
//  - brand_settings (tabela): @ do Instagram, nicho, logo e as 4 cores por função
//    (brand_colors = [fundo, título, destaque, texto]).
//  - config/marca/<id>.json (Storage privado): nome da marca, telefone, cidade,
//    categoria do nicho, serviços, tamanho do logo, paleta escolhida e estilo padrão.
// MVP: uma marca por instalação (a mais recente).

interface ExtendedProfile {
  nomeMarca: string;
  telefone: string;
  cidade: string;
  nichoCategoria: string;
  servicos: string[];
  logoScale: number;
  presetId: string | null;
  layoutPadrao: string;
  /** Estilos do rodízio automático escolhidos no painel ([] = todos / sugestão do perfil). */
  estilosRodizio: string[];
  /** Primeira arte em 2 opções de estilo (ausente = ligado). */
  duasOpcoes: boolean;
  /** true = brand_colors guarda a paleta por função definida no painel. */
  paletaPorFuncao: boolean;
  /** Briefing criativo (ausente = automático). */
  tomVoz: string;
  preferenciasTexto: string;
  climaVisual: string;
  pessoaLegenda: string;
  ctaPadrao: string;
  /** Cursos/formações do estúdio e endereço curto (opcionais; ausentes nos registros antigos). */
  cursos: string[];
  endereco: string;
  /** Posts de referência de estilo salvos no painel (bucket público de referências). */
  referencias: ReferenciaPainel[];
}

const path = (id: string) => `marca/${id}.json`;

async function latestRow(): Promise<BrandSettingsRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("brand_settings")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Supabase (brand_settings): ${error.message}`);
  return data;
}

async function loadExtended(id: string): Promise<Partial<ExtendedProfile>> {
  const texto = await lerConfig(path(id));
  if (!texto) return {};
  try {
    return JSON.parse(texto) as Partial<ExtendedProfile>;
  } catch {
    return {};
  }
}

/** Perfil completo da marca para o painel (null = nenhuma marca cadastrada). */
export async function getBrandProfile(): Promise<BrandProfileInput | null> {
  return (await loadProfile())?.profile ?? null;
}

async function loadProfile(): Promise<{ profile: BrandProfileInput; paletaPorFuncao: boolean } | null> {
  const row = await latestRow();
  if (!row) return null;
  const ext = await loadExtended(row.id);
  return { profile: toProfile(row, ext), paletaPorFuncao: Boolean(ext.paletaPorFuncao && row.brand_colors.length >= 4) };
}

function toProfile(row: BrandSettingsRow, ext: Partial<ExtendedProfile>): BrandProfileInput {
  const d = DEFAULT_BRAND_PROFILE;
  const [fundo, titulo, destaque, texto] = row.brand_colors;
  const porFuncao = ext.paletaPorFuncao && row.brand_colors.length >= 4;
  return {
    id: row.id,
    nomeMarca: ext.nomeMarca ?? "",
    instaName: row.insta_name,
    telefone: ext.telefone ?? "",
    cidade: ext.cidade ?? "",
    nicho: row.nicho_padrao,
    nichoCategoria: ext.nichoCategoria && (isNicheCategory(ext.nichoCategoria) || ext.nichoCategoria === "auto") ? ext.nichoCategoria : "auto",
    servicos: ext.servicos ?? [],
    logoUrl: row.logo_url ?? "",
    logoScale: ext.logoScale ?? d.logoScale,
    paleta: porFuncao ? { fundo, titulo, destaque, texto } : d.paleta,
    presetId: porFuncao ? (ext.presetId ?? null) : d.presetId,
    layoutPadrao: ext.layoutPadrao && (isLayoutStyle(ext.layoutPadrao) || ext.layoutPadrao === "auto") ? (ext.layoutPadrao as BrandProfileInput["layoutPadrao"]) : "auto",
    estilosRodizio: [...new Set((ext.estilosRodizio ?? []).filter(isLayoutStyle))],
    duasOpcoes: ext.duasOpcoes ?? true,
    tomVoz: (TONS_DE_VOZ as readonly string[]).includes(ext.tomVoz ?? "") ? (ext.tomVoz as TomDeVoz) : d.tomVoz,
    preferenciasTexto: typeof ext.preferenciasTexto === "string" ? ext.preferenciasTexto : "",
    climaVisual: (CLIMAS_VISUAIS as readonly string[]).includes(ext.climaVisual ?? "") ? (ext.climaVisual as ClimaVisual) : d.climaVisual,
    pessoaLegenda: isPessoaLegenda(ext.pessoaLegenda) ? ext.pessoaLegenda : d.pessoaLegenda,
    ctaPadrao: (CTAS_PADRAO as readonly string[]).includes(ext.ctaPadrao ?? "") ? (ext.ctaPadrao as BrandProfileInput["ctaPadrao"]) : "",
    referencias: referenciasValidas(ext.referencias),
    cursos: Array.isArray(ext.cursos) ? ext.cursos.filter((c): c is string => typeof c === "string" && c.trim().length >= 2).map((c) => c.trim()).slice(0, 12) : [],
    endereco: typeof ext.endereco === "string" ? ext.endereco.trim().slice(0, 60) : "",
  };
}

/** Referências salvas (registro antigo/corrompido não quebra o painel nem o bot). */
function referenciasValidas(refs: unknown): ReferenciaPainel[] {
  if (!Array.isArray(refs)) return [];
  return refs
    .filter((r): r is ReferenciaPainel => typeof r?.url === "string" && /^https?:\/\//.test(r.url))
    .slice(0, MAX_REFERENCIAS)
    .map((r) => ({ url: r.url, analise: analiseValida(r.analise) }));
}

/** Caminho no bucket de referências a partir da URL pública (null = arquivo de fora). */
function caminhoDaReferencia(url: string): string | null {
  const marca = `/storage/v1/object/public/${BUCKETS.referencias.name}/`;
  const i = url.indexOf(marca);
  return i >= 0 ? decodeURIComponent(url.slice(i + marca.length).split("?")[0]) : null;
}

/** Salva o perfil completo (tabela + perfil estendido) e devolve o id da marca. */
export async function saveBrandProfile(p: BrandProfileInput): Promise<string> {
  const { data, error } = await getSupabaseAdmin()
    .from("brand_settings")
    .upsert(
      {
        ...(p.id ? { id: p.id } : {}),
        insta_name: p.instaName.replace(/^@/, ""),
        nicho_padrao: p.nicho,
        brand_colors: [p.paleta.fundo, p.paleta.titulo, p.paleta.destaque, p.paleta.texto].map((c) => c.toUpperCase()),
        logo_url: p.logoUrl || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    )
    .select("id")
    .single();
  if (error) throw new Error(`Supabase (brand_settings): ${error.message}`);

  const ext: ExtendedProfile = {
    nomeMarca: p.nomeMarca,
    telefone: p.telefone,
    cidade: p.cidade,
    nichoCategoria: p.nichoCategoria,
    servicos: p.servicos,
    logoScale: p.logoScale,
    presetId: p.presetId,
    layoutPadrao: p.layoutPadrao,
    estilosRodizio: p.estilosRodizio,
    duasOpcoes: p.duasOpcoes,
    paletaPorFuncao: true,
    tomVoz: p.tomVoz,
    preferenciasTexto: p.preferenciasTexto,
    climaVisual: p.climaVisual,
    pessoaLegenda: p.pessoaLegenda,
    ctaPadrao: p.ctaPadrao,
    cursos: p.cursos ?? [],
    endereco: p.endereco ?? "",
    referencias: p.referencias,
  };
  const antigas = p.id ? referenciasValidas((await loadExtended(data.id)).referencias) : [];
  await ensureBucket(BUCKETS.config);
  const { error: e2 } = await getSupabaseAdmin()
    .storage.from(BUCKETS.config.name)
    .upload(path(data.id), JSON.stringify(ext, null, 1), { contentType: "application/json", upsert: true });
  if (e2) throw new Error(`Supabase Storage (perfil da marca): ${e2.message}`);
  // Referência removida no painel: apaga o arquivo (melhor esforço — o perfil já está salvo).
  const removidas = antigas
    .filter((r) => !p.referencias.some((n) => n.url === r.url))
    .map((r) => caminhoDaReferencia(r.url))
    .filter((c): c is string => Boolean(c));
  if (removidas.length) {
    await getSupabaseAdmin().storage.from(BUCKETS.referencias.name).remove(removidas).catch(() => undefined);
  }
  return data.id;
}

export type BrandIdentityFull = BrandIdentity & {
  nichoCategoria: NicheCategory | null;
  servicos: string[];
  /** Primeira arte em 2 opções de estilo (ausente = ligado). */
  duasOpcoes?: boolean;
  /** Base do perfil do Instagram revisada no painel (null = ainda não analisado). */
  perfil: SavedProfileInsights | null;
  /** Briefing criativo do painel (ausente = automático). */
  tomVoz?: TomDeVoz;
  preferenciasTexto?: string;
  climaVisual?: ClimaVisual;
  pessoaLegenda?: PessoaLegenda;
  /** O que as referências de estilo salvas no painel têm em comum (null = nenhuma). */
  dnaReferencias?: DnaReferencias | null;
  /** Id da marca no painel (memória de aprovações). */
  brandId?: string;
  /** O que o bot aprendeu com os posts aprovados (null = nenhuma aprovação ainda). */
  memoria?: MemoriaAprendida | null;
  /** Cursos/formações cadastrados no Kit da marca ([] = nenhum). */
  cursos?: string[];
  /** Endereço curto para pôsteres presenciais (null = não cadastrado). */
  endereco?: string | null;
};

/**
 * Variações de fundo do preset escolhido no painel — só se a paleta salva é a do preset (uma
 * paleta editada à mão no painel vale sozinha, sem variações).
 */
function variantesDoPreset(presetId: string | null, paleta: BrandPalette): PaletaVariante[] | null {
  const preset = PALETTE_PRESETS.find((x) => x.id === presetId);
  if (!preset?.variantes?.length) return null;
  const igual = (Object.keys(paleta) as (keyof BrandPalette)[]).every((k) => paleta[k].toUpperCase() === preset.paleta[k].toUpperCase());
  return igual ? preset.variantes : null;
}

/** Identidade usada pelo motor de design e pela IA nas artes do WhatsApp. */
export async function getBrandIdentity(): Promise<BrandIdentityFull> {
  const loaded = await loadProfile();
  if (!loaded) return { nichoCategoria: null, servicos: [], perfil: null };
  const p = loaded.profile;
  const paleta: BrandPalette | null = loaded.paletaPorFuncao ? p.paleta : null;
  const variantesPaleta = paleta ? variantesDoPreset(p.presetId, paleta) : null;
  // A base do perfil é opcional: se falhar, as artes seguem só com o Kit da marca.
  const perfil = p.id ? await getProfileInsights(p.id).catch(() => null) : null;
  const dnaReferencias = resumirReferencias(p.referencias);
  // Memória de aprovações: opcional (falha = gera só com o Kit e o rodízio da marca).
  const memoria = p.id ? await getMemoriaAprendida(p.id) : null;
  // Fotos do estúdio (aba do painel): opcionais — falha de leitura = só o banco do nicho.
  const fotosEstudio = await getFotosEstudio(p.id);
  return {
    brandId: p.id,
    memoria,
    perfil,
    // Rodízio escolhido no painel vale mais que a sugestão da análise do perfil.
    // (sem rodízio no painel: sugestão do perfil + estilos editoriais novos — ver rodizioSugerido)
    // (com referências de estilo salvas no painel e sem rodízio: os estilos delas)
    layoutsPreferidos: rodizioDaMarca(p.estilosRodizio, dnaReferencias, rodizioSugerido(perfil?.layoutsPreferidos)),
    composicoesPreferidas: dnaReferencias?.composicoes ?? null,
    paleta,
    variantesPaleta,
    logoUrl: p.logoUrl || null,
    instaName: p.instaName,
    nomeMarca: p.nomeMarca || null,
    logoScale: p.logoScale,
    layoutPadrao: p.layoutPadrao === "auto" ? "auto" : p.layoutPadrao,
    cidade: p.cidade || null,
    telefone: p.telefone || null,
    nichoCategoria: isNicheCategory(p.nichoCategoria) ? p.nichoCategoria : null,
    servicos: p.servicos,
    duasOpcoes: p.duasOpcoes,
    tomVoz: p.tomVoz,
    preferenciasTexto: p.preferenciasTexto,
    climaVisual: p.climaVisual,
    pessoaLegenda: p.pessoaLegenda,
    ctaPadrao: p.ctaPadrao || null,
    dnaReferencias,
    fotosEstudio,
    cursos: p.cursos,
    endereco: p.endereco || null,
  };
}
