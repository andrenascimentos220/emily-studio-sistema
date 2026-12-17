// Memória de Aprovações: o que a dona do estúdio aprovou de verdade (arte + legenda finais),
// numa janela deslizante das últimas aprovações da marca. Funções puras (testáveis sem
// Supabase nem GPT): registro, resumo aprendido e o contexto para o GPT. A persistência fica
// em lib/data/brand-memory.ts.
//
// Uso na geração (sem engessar): a OPÇÃO 1 e a legenda ficam mais assertivas de primeira; a
// opção 2 continua variando no rodízio da marca, e o pedido explícito no WhatsApp sempre vence.

import { normalizeText } from "@/lib/design/copy";
import { isLayoutStyle, LAYOUT_STYLE_INFO, type LayoutStyle } from "@/lib/design/styles";
import { isIdCampanha, type IdCampanha, type Sazonal } from "@/lib/design/seasonal";

/** Tamanho da janela deslizante (aprovações mais antigas saem). */
export const MAX_APROVACOES = 20;
/** Aprovações mínimas para a memória orientar a opção 1 (antes disso, só o rodízio da marca). */
export const MIN_APROVACOES_ESTILO = 2;
/** Fração mínima para um clima ser "o preferido". */
const CLIMA_DOMINANTE = 0.6;

export type PapelCor = "fundo" | "titulo" | "texto" | "destaque";

/** Resumo estruturado de um post aprovado. */
export interface Aprovacao {
  em: string;
  postId?: string;
  layoutStyle: LayoutStyle;
  composicao: number;
  clima: "claro" | "escuro";
  variantePaleta?: number;
  /** Cores que a cliente pediu e manteve na versão final (só as personalizadas). */
  cores: Partial<Record<PapelCor, string>>;
  formato: string;
  titulo: string;
  subtitulo: string;
  /** Corpo da legenda aprovada (sem título, contatos nem hashtags). */
  legenda: string;
  /** Preferências explícitas pedidas antes de aprovar (tags de PREFERENCIAS). */
  preferencias: string[];
  /**
   * Post de campanha sazonal (Natal, Dia das Mães…): estilo, composição e textos contam, mas o
   * clima e as cores eram da data — nunca entram na paleta aprendida do estúdio.
   */
  sazonal?: IdCampanha;
}

/** Preferências reconhecidas nos pedidos de ajuste (tag → como o bot entende / o que a cliente vê). */
export const PREFERENCIAS: Record<string, { nome: string; prompt: string; re: RegExp }> = {
  primeira_pessoa: {
    nome: "Legenda em 1ª pessoa",
    prompt: "legenda em 1ª pessoa, como a própria profissional falando",
    re: /\b(primeira pessoa|1a pessoa|1ª pessoa|em 1a|fala como (se fosse )?eu|na minha voz|sem falar (o nome|da marca))\b/,
  },
  legenda_curta: {
    nome: "Legendas mais curtas",
    prompt: "legendas curtas e diretas",
    re: /\b(legenda|texto do post|copy)\b.*\b(mais curt[ao]|menor|resumid[ao]|enxut[ao]|curtinh[ao])\b|\b(mais curt[ao]|resume|encurta)\b.*\blegenda\b/,
  },
  texto_curto: {
    nome: "Pouco texto na arte",
    prompt: "título e subtítulo da arte bem enxutos",
    re: /\b(menos texto|texto (menor|mais curto)|frase (menor|mais curta)|titulo (menor|mais curto))\b/,
  },
  sem_emoji: {
    nome: "Sem emojis",
    prompt: "legenda sem emojis (ou no máximo um)",
    re: /\b(sem emoji|tira (os )?emoji|menos emoji)/,
  },
  fundo_claro: {
    nome: "Fundos claros",
    prompt: "",
    re: /\bfundo (mais )?(clar[oa]|clarinh[oa]|branco|off.?white|rosinha|rosa claro)\b/,
  },
  fundo_escuro: {
    nome: "Fundos escuros",
    prompt: "",
    re: /\bfundo (mais )?(escur[oa]|pret[oa]|grafite)\b/,
  },
  foto_maior: {
    nome: "Foto em evidência",
    prompt: "",
    re: /\b(foto maior|aumenta a foto|mais zoom|aproxima a foto|foto (mais )?em evidencia)\b/,
  },
  logo_maior: {
    nome: "Logo maior",
    prompt: "",
    re: /\b(logo maior|aumenta (a )?logo|logo (mais )?(grande|em evidencia))\b/,
  },
  sem_selo: {
    nome: "Sem selo",
    prompt: "",
    re: /\b(tira|sem|remove) (o )?selo\b/,
  },
};

/** Tags de preferência citadas numa lista de pedidos da cliente. */
export function preferenciasDosPedidos(pedidos: readonly string[]): string[] {
  const out = new Set<string>();
  for (const p of pedidos) {
    const t = normalizeText(p);
    for (const [tag, info] of Object.entries(PREFERENCIAS)) if (info.re.test(t)) out.add(tag);
  }
  return [...out];
}

/** Acrescenta a aprovação na janela deslizante (a mesma postagem aprovada de novo substitui a anterior). */
export function registrarNaMemoria(lista: readonly Aprovacao[], nova: Aprovacao, max = MAX_APROVACOES): Aprovacao[] {
  const sem = nova.postId ? lista.filter((a) => a.postId !== nova.postId) : [...lista];
  return [...sem, nova].slice(-max);
}

/** Aprovação válida (descarta registros corrompidos ou de versões antigas do formato). */
export function aprovacaoValida(v: unknown): Aprovacao | null {
  const o = v as Partial<Aprovacao> | null;
  if (!o || typeof o !== "object" || !isLayoutStyle(o.layoutStyle) || (o.clima !== "claro" && o.clima !== "escuro")) return null;
  const txt = (s: unknown, max: number) => (typeof s === "string" ? s.slice(0, max) : "");
  const cores: Partial<Record<PapelCor, string>> = {};
  for (const k of ["fundo", "titulo", "texto", "destaque"] as const) {
    const c = (o.cores as Record<string, unknown> | undefined)?.[k];
    if (typeof c === "string" && /^#[0-9A-F]{6}$/i.test(c)) cores[k] = c.toUpperCase();
  }
  return {
    em: txt(o.em, 40) || new Date(0).toISOString(),
    postId: typeof o.postId === "string" ? o.postId : undefined,
    layoutStyle: o.layoutStyle,
    composicao: Number.isInteger(o.composicao) ? (o.composicao as number) : 0,
    clima: o.clima,
    variantePaleta: Number.isInteger(o.variantePaleta) ? o.variantePaleta : undefined,
    cores,
    formato: txt(o.formato, 20) || "feed",
    titulo: txt(o.titulo, 120),
    subtitulo: txt(o.subtitulo, 160),
    legenda: txt(o.legenda, 2200),
    preferencias: Array.isArray(o.preferencias) ? o.preferencias.filter((p): p is string => typeof p === "string" && p in PREFERENCIAS) : [],
    ...(isIdCampanha(o.sazonal) ? { sazonal: o.sazonal } : {}),
  };
}

// ---------------------------------------------------------------------------
// Perfil aprendido
// ---------------------------------------------------------------------------

export interface MemoriaAprendida {
  total: number;
  /** Estilos aprovados, do mais aprovado ao menos. */
  estilos: { estilo: LayoutStyle; n: number }[];
  /** Composição mais aprovada em cada estilo. */
  composicoes: Partial<Record<LayoutStyle, number>>;
  /** Clima aprovado na maioria (≥ 60%), ou null. */
  clima: "claro" | "escuro" | null;
  /** Cor personalizada que se repete nas aprovações, por papel. */
  coresRecorrentes: Partial<Record<PapelCor, string>>;
  /** Preferências pedidas em 2+ posts (ou 1ª pessoa, que vale de primeira). */
  preferencias: { tag: string; n: number }[];
  /** Últimos títulos/subtítulos aprovados (mais recente primeiro). */
  exemplosTexto: { titulo: string; subtitulo: string }[];
  /** Últimas legendas aprovadas (mais recente primeiro) — exemplos de voz para o GPT. */
  exemplosLegenda: string[];
}

const contar = <T,>(xs: readonly T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
};

/** Preferências que valem já na primeira vez (correção explícita de voz). */
const PREFERENCIA_FORTE = new Set(["primeira_pessoa"]);

export function resumirMemoria(lista: readonly Aprovacao[] | null | undefined): MemoriaAprendida | null {
  const aps = (lista ?? []).slice(-MAX_APROVACOES);
  if (!aps.length) return null;
  const recentes = [...aps].reverse();
  const votos = contar(aps.map((a) => a.layoutStyle));
  // Empate: o aprovado mais recentemente vem antes.
  const ordemRecente = (e: LayoutStyle) => recentes.findIndex((a) => a.layoutStyle === e);
  const estilos = [...votos.entries()]
    .sort((x, y) => y[1] - x[1] || ordemRecente(x[0]) - ordemRecente(y[0]))
    .map(([estilo, n]) => ({ estilo, n }));
  const composicoes: Partial<Record<LayoutStyle, number>> = {};
  for (const { estilo } of estilos) {
    const c = [...contar(aps.filter((a) => a.layoutStyle === estilo).map((a) => a.composicao)).entries()].sort((x, y) => y[1] - x[1])[0];
    if (c) composicoes[estilo] = c[0];
  }
  // Clima e cores só dos posts com a paleta da marca: os de campanha sazonal (Natal…) não contam.
  const daMarca = aps.filter((a) => !a.sazonal);
  const claros = daMarca.filter((a) => a.clima === "claro").length;
  const clima = daMarca.length < MIN_APROVACOES_ESTILO ? null : claros / daMarca.length >= CLIMA_DOMINANTE ? "claro" : (daMarca.length - claros) / daMarca.length >= CLIMA_DOMINANTE ? "escuro" : null;
  const coresRecorrentes: Partial<Record<PapelCor, string>> = {};
  for (const k of ["fundo", "titulo", "texto", "destaque"] as const) {
    const top = [...contar(daMarca.map((a) => a.cores[k]).filter((c): c is string => Boolean(c))).entries()].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 2) coresRecorrentes[k] = top[0];
  }
  const preferencias = [...contar(aps.flatMap((a) => a.preferencias)).entries()]
    .filter(([tag, n]) => n >= 2 || PREFERENCIA_FORTE.has(tag))
    .sort((x, y) => y[1] - x[1])
    .map(([tag, n]) => ({ tag, n }));
  return {
    total: aps.length,
    estilos,
    composicoes,
    clima,
    coresRecorrentes,
    preferencias,
    exemplosTexto: recentes.filter((a) => a.titulo).slice(0, 3).map((a) => ({ titulo: a.titulo, subtitulo: a.subtitulo })),
    exemplosLegenda: recentes.map((a) => a.legenda.trim()).filter((l) => l.length > 20).slice(0, 3),
  };
}

/**
 * Estilo da OPÇÃO 1 de um post novo pela memória: o mais aprovado dentro do rodízio permitido.
 * Se ele foi o do post anterior e há outro estilo aprovado, usa esse (sem post repetido).
 * null = memória ainda curta ou nenhum estilo aprovado no rodízio.
 */
export function estiloDaMemoria(m: MemoriaAprendida | null | undefined, permitidos: readonly LayoutStyle[] | null | undefined, anterior?: string | null): LayoutStyle | null {
  if (!m || m.total < MIN_APROVACOES_ESTILO) return null;
  const ok = m.estilos.filter((e) => !permitidos?.length || permitidos.includes(e.estilo));
  if (!ok.length) return null;
  if (ok[0].estilo === anterior && ok[1]) return ok[1].estilo;
  return ok[0].estilo;
}

/** Contexto para o GPT (texto da arte e legenda): o gosto aprendido, sem engessar. */
export function memoriaParaPrompt(m: MemoriaAprendida | null | undefined): string {
  if (!m) return "";
  const linhas: string[] = [];
  const prefs = m.preferencias.map((p) => PREFERENCIAS[p.tag]?.prompt).filter(Boolean);
  if (prefs.length) linhas.push(`Ela costuma pedir: ${prefs.join("; ")}. Já entregue assim de primeira.`);
  if (m.exemplosTexto.length) {
    linhas.push(
      `Textos de arte que ela aprovou (siga o tamanho e o tom; NÃO repita): ${m.exemplosTexto.map((e) => `"${e.titulo}${e.subtitulo ? ` / ${e.subtitulo}` : ""}"`).join("; ")}.`,
    );
  }
  if (!linhas.length) return "";
  return `Memória de aprovações (${m.total} post${m.total > 1 ? "s" : ""} aprovado${m.total > 1 ? "s" : ""} pela dona do estúdio — o pedido de agora sempre vence):\n- ${linhas.join("\n- ")}`;
}

/** Linhas curtas do que o bot aprendeu, para o card do painel. */
export function descreverMemoria(m: MemoriaAprendida | null | undefined, opcoes: { semEstilos?: boolean } = {}): string[] {
  if (!m) return [];
  const out: string[] = [];
  // Kit Editorial ligado: os estilos antigos não existem mais para o bot; o card não os mostra.
  if (m.estilos.length && !opcoes.semEstilos) {
    out.push(`Estilos mais aprovados: ${m.estilos.slice(0, 3).map((e) => `${LAYOUT_STYLE_INFO[e.estilo].nome} (${e.n})`).join(", ")}`);
  }
  out.push(m.clima ? `Clima preferido: fundos ${m.clima === "claro" ? "claros" : "escuros"}` : "Clima: aprova fundos claros e escuros");
  if (m.preferencias.length) out.push(`Preferências: ${m.preferencias.map((p) => PREFERENCIAS[p.tag]?.nome ?? p.tag).join(", ")}`);
  const cores = Object.entries(m.coresRecorrentes);
  if (cores.length) {
    const nome: Record<string, string> = { fundo: "fundo", titulo: "título", texto: "textos", destaque: "destaque" };
    out.push(`Cores que ela mantém: ${cores.map(([k, c]) => `${nome[k]} ${c}`).join(", ")}`);
  }
  if (m.exemplosLegenda.length) out.push(`Voz das legendas: usa as ${m.exemplosLegenda.length} últimas aprovadas como exemplo`);
  return out;
}

/** Estado mínimo do post aprovado (subconjunto de PostState) para montar a aprovação. */
export interface PostAprovado {
  postId?: string;
  mensagens: readonly string[];
  instrucoesLegenda?: readonly string[];
  pedidosLegenda?: readonly string[];
  variantePaleta?: number;
  corFundo?: string;
  corTitulo?: string;
  corTexto?: string;
  corDestaque?: string;
  formato: string;
  dados: { texto_destaque?: string; subtitulo?: string; legenda?: string };
  sazonal?: Sazonal | null;
}

/** Resumo estruturado de um post aprovado (estado final + o que foi desenhado). */
export function aprovacaoDoPost(
  state: PostAprovado,
  spec: { layoutStyle: LayoutStyle; composicao: number; tema: "claro" | "escuro"; titulo: string; subtitulo: string },
  em: Date = new Date(),
): Aprovacao {
  const cores: Partial<Record<PapelCor, string>> = {};
  const pares: [PapelCor, string | undefined][] = [["fundo", state.corFundo], ["titulo", state.corTitulo], ["texto", state.corTexto], ["destaque", state.corDestaque]];
  // Campanha sazonal: as cores da data não viram gosto permanente do estúdio.
  const sazonal = state.sazonal?.id;
  if (!sazonal) for (const [k, c] of pares) if (c && /^#[0-9A-F]{6}$/i.test(c)) cores[k] = c.toUpperCase();
  // Pedidos feitos ANTES de aprovar: os ajustes da arte (o 1º texto é o pedido do post) e os da legenda.
  const pedidos = [...state.mensagens.slice(1), ...(state.instrucoesLegenda ?? []), ...(state.pedidosLegenda ?? [])];
  return {
    em: em.toISOString(),
    postId: state.postId,
    layoutStyle: spec.layoutStyle,
    composicao: spec.composicao,
    clima: spec.tema,
    variantePaleta: sazonal ? undefined : state.variantePaleta,
    cores,
    formato: state.formato,
    titulo: (state.dados.texto_destaque || spec.titulo).trim(),
    subtitulo: (state.dados.subtitulo || spec.subtitulo || "").trim(),
    legenda: (state.dados.legenda ?? "").trim(),
    preferencias: preferenciasDosPedidos(pedidos),
    ...(sazonal ? { sazonal } : {}),
  };
}

/** Telefone fictício dos testes ponta a ponta: as aprovações dele nunca entram na memória da marca. */
export const TELEFONE_DE_TESTE = "5500000000000";

/** A aprovação deve ensinar o gosto da marca? (não, se veio do telefone de teste) */
export function aprovacaoConta(telefone: string | null | undefined): boolean {
  return (telefone ?? "").replace(/\D/g, "") !== TELEFONE_DE_TESTE;
}
