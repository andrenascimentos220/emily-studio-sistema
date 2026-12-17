import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { comHorariosPorDia } from "@/lib/agenda/horarios-dia";
import { carregarFotosEstudio } from "@/lib/data/studio-photos";
import { TAG_RETRATO } from "@/lib/design/studio-photos";
import { lerLanding } from "@/lib/data/studio/vitrine-landing";
import { lerExtrasOuNull } from "@/lib/data/studio/catalogo-extras";
import { LANDING_VAZIA, type LandingInput } from "@/lib/validations/studio";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { normalizarConfig } from "@/lib/data/studio/config";
import { studioDb } from "@/lib/data/studio/db";
import { bancoConfigurado } from "@/lib/supabase/client";
import { resumoHorariosPartes } from "@/lib/studio/horarios";
import { cursosSoDoKit } from "@/lib/studio/vitrine-texto";
import type { HorariosConfig, VitrineTema } from "@/lib/studio/types";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";

// Dados PÚBLICOS da vitrine (/studio, link da bio). Sem login, então devolve APENAS
// campos escolhidos um a um: identidade da marca, textos da vitrine, horários de
// funcionamento e o portfólio ativo (foto, descrição, duração e preço em R$).
// Nunca clientes, agenda, financeiro, custos, estoque ou dados pessoais.
// Cache: tag "vitrine" (invalidada pelas actions do catálogo, da vitrine e do kit da marca).

export const VITRINE_TAG = "vitrine";

export interface VitrineServico {
  id: string;
  nome: string;
  preco: number;
  duracaoMin: number | null;
  descricao: string;
  imagemUrl: string | null;
  /** Fotos extras da galeria (sem a capa), na ordem do painel. */
  fotos: string[];
  /** false = "valor sob consulta": a vitrine não mostra o preço e leva ao WhatsApp. */
  exibirValor: boolean;
  /** Campanhas: texto curto com os serviços do combo. */
  combo: string | null;
  tipo: "servico" | "campanha" | "curso";
  /** Serviços e campanhas têm horário na agenda; cursos são tratados pelo WhatsApp. */
  agendavel: boolean;
}

export interface Vitrine {
  brandId: string;
  nomeMarca: string;
  instaName: string;
  logoUrl: string | null;
  cidade: string;
  /** WhatsApp de contato do estúdio (só dígitos com DDI) ou null. Nunca o número do bot. */
  whatsapp: string | null;
  topoTitulo: string;
  topoTexto: string;
  rodape: string;
  /** Endereço curto do Kit da marca ("" se não houver). */
  endereco: string;
  foto: string;
  tema: VitrineTema;
  horarios: HorariosConfig;
  /** Horário de funcionamento em grupos ("Seg a Sex · 09:00–18:00"): o MESMO no topo e no rodapé. */
  horariosLinhas: string[];
  servicos: VitrineServico[];
  campanhas: VitrineServico[];
  cursos: VitrineServico[];
  /** Cursos/formações citados no Kit da marca que não estão no Catálogo (só o nome). */
  cursosKit: string[];
  /** Nicho do Kit da marca ("Lash designer e estética de beleza"). */
  nicho: string;
  /** Frase de destaque, "Me conheça", diferenciais e FAQ (opcionais). */
  landing: LandingInput;
  /** Fotos reais do estúdio para a galeria (sem as recortadas/sem fundo). */
  galeria: { url: string; alt: string; retrato: boolean }[];
  /** A foto de destaque é recortada (sem fundo / PNG transparente)? → hero editorial recortado. */
  fotoRecortada: boolean;
  /** URLs das fotos recortadas (sem fundo) das Fotos do estúdio (o bloco "sobre" também usa o modo recortado). */
  recortadas: string[];
}

export async function getVitrine(): Promise<Vitrine | null> {
  "use cache";
  cacheTag(VITRINE_TAG);
  // Sem banco (build de Preview sem a service role): vitrine neutra em vez de quebrar o prerender.
  if (!bancoConfigurado()) {
    cacheLife("hours");
    console.warn("[vitrine] banco não configurado neste ambiente: usando a marca neutra");
    return null;
  }
  const marca = await getBrandProfile();
  if (!marca?.id) {
    cacheLife("hours");
    return null;
  }

  const db = studioDb();
  const [itensRes, cfgRes] = await Promise.all([
    db
      .from("servicos")
      .select(
        "id, tipo, nome, preco, duracao_min, descricao, imagem_url, campanha_itens!campanha_itens_campanha_id_fkey(servico:servicos!campanha_itens_servico_id_fkey(nome))",
      )
      .eq("brand_id", marca.id)
      .eq("ativo", true)
      .in("tipo", ["servico", "campanha", "curso"])
      .order("nome"),
    db.from("studio_config").select("*").eq("brand_id", marca.id).maybeSingle(),
  ]);
  if (itensRes.error) console.error("[vitrine] catálogo indisponível:", itensRes.error.message);
  if (cfgRes.error) console.error("[vitrine] configuração indisponível:", cfgRes.error.message);
  const [landingLida, fotosLidas, extrasLidos] = await Promise.all([
    lerLanding(marca.id).catch(() => null),
    carregarFotosEstudio(marca.id).catch(() => null),
    lerExtrasOuNull(marca.id),
  ]);
  // Longo de propósito: toda mudança no catálogo/vitrine/marca chama updateTag("vitrine"). Se algo não
  // pôde ser lido, a versão incompleta vale pouco: em cerca de 1 min a vitrine tenta de novo.
  const incompleta = Boolean(itensRes.error || cfgRes.error || !landingLida || !fotosLidas || !extrasLidos);
  if (incompleta) console.error("[vitrine] montada com dados incompletos: nova tentativa em cerca de 1 min");
  if (incompleta) cacheLife("minutes");
  else cacheLife("hours");
  const landing = landingLida ?? LANDING_VAZIA;
  const fotos = fotosLidas ?? [];
  const extras = extrasLidos ?? {};
  const base = normalizarConfig((cfgRes.data ?? { brand_id: marca.id }) as Record<string, unknown>);
  const cfg = { ...base, horarios: await comHorariosPorDia(marca.id, base.horarios) };

  const itens: VitrineServico[] = (itensRes.data ?? []).map((s) => {
    const combo = (s.campanha_itens as unknown as { servico: { nome: string } | null }[] | null)
      ?.map((c) => c.servico?.nome)
      .filter(Boolean)
      .join(" + ");
    const tipo = s.tipo as VitrineServico["tipo"];
    return {
      id: s.id,
      nome: s.nome,
      preco: Number(s.preco) || 0,
      duracaoMin: s.duracao_min == null ? null : Number(s.duracao_min),
      descricao: s.descricao ?? "",
      imagemUrl: s.imagem_url ?? null,
      fotos: (extras[s.id]?.fotos ?? []).filter((f) => f !== s.imagem_url),
      // Sem saber quais preços são "sob consulta", não mostra nenhum.
      exibirValor: extrasLidos ? (extras[s.id]?.exibirValor ?? true) : false,
      combo: tipo === "campanha" ? combo || null : null,
      tipo,
      agendavel: tipo !== "curso",
    };
  });

  const digitos = (marca.telefone ?? "").replace(/\D/g, "");
  return {
    brandId: marca.id,
    nomeMarca: marca.nomeMarca || MARCA_NEUTRA.nome,
    instaName: marca.instaName,
    logoUrl: marca.logoUrl || null,
    cidade: (marca.cidade ?? "").trim(),
    whatsapp: digitos.length >= 10 ? (/^55\d{10,11}$/.test(digitos) ? digitos : `55${digitos}`) : null,
    topoTitulo: cfg.vitrine.topo_titulo,
    topoTexto: cfg.vitrine.topo_texto,
    // Rodapé vazio: o endereço curto do Kit da marca, para a vitrine nunca ficar sem endereço.
    rodape: cfg.vitrine.rodape.trim() || (marca.endereco ?? "").trim(),
    endereco: (marca.endereco ?? "").trim(),
    foto: cfg.vitrine.foto,
    tema: cfg.vitrine.tema,
    horarios: cfg.horarios,
    horariosLinhas: resumoHorariosPartes(cfg.horarios),
    servicos: itens.filter((i) => i.tipo === "servico"),
    campanhas: itens.filter((i) => i.tipo === "campanha"),
    cursos: itens.filter((i) => i.tipo === "curso"),
    cursosKit: cursosSoDoKit(marca.cursos ?? [], itens.filter((i) => i.tipo === "curso")),
    nicho: (marca.nicho ?? "").trim(),
    landing,
    recortadas: fotos.filter((f) => f.semFundo).map((f) => f.url),
    fotoRecortada: fotos.some((f) => f.semFundo && f.url === cfg.vitrine.foto) || /\.png(\?|$)/i.test(cfg.vitrine.foto),
    galeria: fotos.filter((f) => !f.semFundo).slice(0, 8).map((f) => ({ url: f.url, alt: f.nota || f.tags[0] || `Foto do ${marca.nomeMarca || "estúdio"}`, retrato: f.tags.includes(TAG_RETRATO) })),
  };
}
