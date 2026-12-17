// DNA criativo da marca, definido no painel: tom de voz, clima visual, botão preferido e as
// referências de estilo de post (1 a 3 imagens analisadas). Módulo puro (servidor, painel e
// testes): diz ao motor e ao GPT como a PRIMEIRA arte deve sair, sem a cliente precisar pedir.
// Pedido explícito da cliente no WhatsApp continua vencendo tudo isto.

import type { NicheCategory } from "@/lib/images/niche-photos";
import { NICHE_INFO } from "@/lib/brand/niches";
import { COMPOSICOES, isLayoutStyle, LAYOUT_STYLE_INFO, LAYOUT_STYLES, type LayoutStyle, type PaletaVariante } from "@/lib/design/styles";

// ---------------------------------------------------------------------------
// Briefing criativo
// ---------------------------------------------------------------------------

export const TONS_DE_VOZ = ["auto", "sofisticado", "acolhedor", "direto", "ousado"] as const;
export type TomDeVoz = (typeof TONS_DE_VOZ)[number];

export const TOM_INFO: Record<TomDeVoz, { nome: string; descricao: string; prompt: string }> = {
  auto: {
    nome: "Automático",
    descricao: "A IA escolhe pelo nicho e pelo perfil",
    prompt: "",
  },
  sofisticado: {
    nome: "Sofisticado & Editorial",
    descricao: "Frases curtas e elegantes, tom de revista",
    prompt: "sofisticado e editorial: frases curtas, vocabulário elegante, ritmo de revista de beleza, sem exageros nem gírias",
  },
  acolhedor: {
    nome: "Acolhedor & Próximo",
    descricao: "Conversa de amiga, calorosa e humana",
    prompt: "acolhedor e próximo: fala direto com a cliente (você), caloroso e humano, como uma conversa no estúdio",
  },
  direto: {
    nome: "Direto & Promocional",
    descricao: "Oferta clara, benefício e chamada",
    prompt: "direto e promocional: a oferta e o benefício logo no começo, frases objetivas e chamada clara para agendar",
  },
  ousado: {
    nome: "Moderno & Ousado",
    descricao: "Atitude, frases de impacto e ritmo",
    prompt: "moderno e ousado: frases de impacto, atitude e ritmo, criativo sem perder a elegância",
  },
};

export const CLIMAS_VISUAIS = ["alternar", "claro", "escuro"] as const;
export type ClimaVisual = (typeof CLIMAS_VISUAIS)[number];

export const CLIMA_INFO: Record<ClimaVisual, { nome: string; descricao: string }> = {
  alternar: { nome: "Alternar claro e escuro", descricao: "Cada post usa uma variação da paleta" },
  claro: { nome: "Mais claro / clean", descricao: "Fundos claros e muito respiro" },
  escuro: { nome: "Mais escuro / marcante", descricao: "Fundos profundos e contraste" },
};

export const MAX_PREFERENCIAS_TEXTO = 200;

/** Quem "fala" na legenda do Instagram. Estúdio autoral = a própria profissional, em 1ª pessoa. */
export const PESSOAS_LEGENDA = ["primeira_singular", "primeira_plural", "automatico"] as const;
export type PessoaLegenda = (typeof PESSOAS_LEGENDA)[number];
export const PESSOA_PADRAO: PessoaLegenda = "primeira_singular";

export const PESSOA_INFO: Record<PessoaLegenda, { nome: string; descricao: string; prompt: string }> = {
  primeira_singular: {
    nome: "Eu (1ª pessoa)",
    descricao: "“Aqui no meu estúdio, eu…” — ideal para estúdio autoral",
    prompt: 'em 1ª pessoa do SINGULAR, como a própria profissional falando ("eu", "aqui no meu estúdio", "te espero")',
  },
  primeira_plural: {
    nome: "Nós (equipe)",
    descricao: "“Nossa equipe, aqui no estúdio…”",
    prompt: 'em 1ª pessoa do PLURAL, como a equipe do estúdio ("nós", "nossa equipe", "te esperamos")',
  },
  automatico: {
    nome: "Automático",
    descricao: "A IA escolhe entre eu e nós, sempre em 1ª pessoa",
    prompt: 'em 1ª pessoa ("eu" ou "nós", escolha uma e mantenha)',
  },
};

export function isPessoaLegenda(v: unknown): v is PessoaLegenda {
  return typeof v === "string" && (PESSOAS_LEGENDA as readonly string[]).includes(v);
}

/** Regra de voz da legenda: 1ª pessoa, sem falar da própria marca em 3ª pessoa. */
export function vozDaLegendaPrompt(pessoa: PessoaLegenda | null | undefined, nomeMarca?: string | null): string {
  const info = PESSOA_INFO[isPessoaLegenda(pessoa) ? pessoa : PESSOA_PADRAO];
  const marca = nomeMarca?.trim();
  return (
    `Voz: escreva ${info.prompt}. NUNCA fale da própria marca em 3ª pessoa` +
    (marca ? ` (nada de "No ${marca}, usamos…", "o ${marca} oferece…" ou "a equipe do ${marca}")` : ` (nada de "No estúdio X, usamos…")`) +
    "; o nome da marca já vai na assinatura."
  );
}

// ---------------------------------------------------------------------------
// Referências de estilo de post (painel)
// ---------------------------------------------------------------------------

export const MAX_REFERENCIAS = 3;

export const DENSIDADES_TEXTO = ["pouco", "medio", "muito"] as const;
export type DensidadeTexto = (typeof DENSIDADES_TEXTO)[number];

/** Leitura estruturada de uma imagem de referência salva no painel. */
export interface AnaliseReferencia {
  /** Fundo claro ou escuro (luz média da imagem). */
  clima: "claro" | "escuro";
  /** Quanto texto a peça tem. */
  densidadeTexto: DensidadeTexto;
  /** Estilo mais próximo entre os 7 layouts editoriais do motor. */
  estilo: LayoutStyle;
  /** Composição equivalente dentro do estilo. */
  composicao: number;
  /** Cor das bordas (fundo) e cores dominantes da peça. */
  fundo: string;
  cores: string[];
  /** Clima em poucas palavras ("delicado e romântico"), para o texto. */
  resumo: string;
}

export interface ReferenciaPainel {
  url: string;
  analise: AnaliseReferencia | null;
}

const HEX = /^#[0-9A-F]{6}$/i;

/** Valida/normaliza uma análise vinda do Storage (registro antigo ou corrompido = null). */
export function analiseValida(a: unknown): AnaliseReferencia | null {
  const v = a as Partial<AnaliseReferencia> | null;
  if (!v || typeof v !== "object" || !isLayoutStyle(v.estilo)) return null;
  if (v.clima !== "claro" && v.clima !== "escuro") return null;
  return {
    clima: v.clima,
    densidadeTexto: (DENSIDADES_TEXTO as readonly string[]).includes(v.densidadeTexto ?? "") ? (v.densidadeTexto as DensidadeTexto) : "medio",
    estilo: v.estilo,
    composicao: Number.isInteger(v.composicao) ? Math.max(0, Math.min(COMPOSICOES[v.estilo].length - 1, v.composicao as number)) : 0,
    fundo: typeof v.fundo === "string" && HEX.test(v.fundo) ? v.fundo.toUpperCase() : "#FFFFFF",
    cores: Array.isArray(v.cores) ? v.cores.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 5) : [],
    resumo: typeof v.resumo === "string" ? v.resumo.trim().slice(0, 60) : "",
  };
}

/** Estilo "irmão" de cada layout: segunda opção quando as referências apontam para um só. */
const ESTILO_IRMAO: Record<LayoutStyle, LayoutStyle> = {
  editorial: "magazine",
  magazine: "editorial",
  luxury: "atelier",
  atelier: "luxury",
  minimal: "atelier",
  tipografico: "bloco",
  bloco: "tipografico",
  campanha: "tipografico",
  lista: "atelier",
};

/** O que as referências do painel têm em comum (null = nenhuma analisada). */
export interface DnaReferencias {
  /** Estilos das referências, do mais votado ao menos (sempre ≥ 2 para a opção 2). */
  estilos: LayoutStyle[];
  /** Composição da referência mais votada para cada estilo. */
  composicoes: Partial<Record<LayoutStyle, number>>;
  /** Clima dominante (null = empate claro × escuro). */
  clima: "claro" | "escuro" | null;
  densidade: DensidadeTexto;
  /** Fundo da referência que define o clima (para escolher a variação mais próxima). */
  fundo: string | null;
  resumos: string[];
}

export function resumirReferencias(refs: readonly ReferenciaPainel[] | null | undefined): DnaReferencias | null {
  const analises = (refs ?? []).map((r) => analiseValida(r.analise)).filter((a): a is AnaliseReferencia => Boolean(a));
  if (!analises.length) return null;
  const votos = new Map<LayoutStyle, number>();
  const composicoes: Partial<Record<LayoutStyle, number>> = {};
  for (const a of analises) {
    votos.set(a.estilo, (votos.get(a.estilo) ?? 0) + 1);
    if (composicoes[a.estilo] === undefined) composicoes[a.estilo] = a.composicao;
  }
  // Ordem estável: mais votos primeiro; empate = ordem de envio.
  const estilos = [...votos.keys()].sort((x, y) => (votos.get(y) ?? 0) - (votos.get(x) ?? 0));
  if (estilos.length === 1) estilos.push(ESTILO_IRMAO[estilos[0]]);
  const claros = analises.filter((a) => a.clima === "claro").length;
  const escuros = analises.length - claros;
  const clima = claros === escuros ? null : claros > escuros ? "claro" : "escuro";
  const peso: Record<DensidadeTexto, number> = { pouco: 0, medio: 1, muito: 2 };
  const media = analises.reduce((s, a) => s + peso[a.densidadeTexto], 0) / analises.length;
  const densidade: DensidadeTexto = media < 0.67 ? "pouco" : media > 1.33 ? "muito" : "medio";
  return {
    estilos,
    composicoes,
    clima,
    densidade,
    fundo: analises.find((a) => !clima || a.clima === clima)?.fundo ?? null,
    resumos: [...new Set(analises.map((a) => a.resumo).filter(Boolean))],
  };
}

/**
 * Rodízio de estilos de um post novo: o escolhido no painel vale mais; sem ele, os estilos das
 * referências salvas; sem referências, a sugestão da análise do perfil (null = todos).
 */
export function rodizioDaMarca(
  estilosPainel: readonly string[],
  dna: DnaReferencias | null,
  sugestaoPerfil: LayoutStyle[] | null,
): LayoutStyle[] | null {
  const painel = estilosPainel.filter(isLayoutStyle);
  if (painel.length) return painel;
  if (dna?.estilos.length) return dna.estilos;
  return sugestaoPerfil;
}

// ---------------------------------------------------------------------------
// Clima → variações da paleta oficial (opção 1 e opção 2)
// ---------------------------------------------------------------------------

const climaDa = (v: PaletaVariante): "claro" | "escuro" => (v.tom === "escuro" ? "escuro" : "claro");

const dist = (a: string, b: string) =>
  [1, 3, 5].reduce((s, i) => s + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0);

/**
 * Variações da paleta para a opção 1 e a opção 2 de um post novo.
 *  - "claro"/"escuro": só variações daquele clima (a seguinte à do post anterior; a opção 2 é
 *    outra do mesmo clima, se houver);
 *  - "alternar": a opção 1 segue o clima das referências do painel (ou alterna a cada post) e
 *    a opção 2 mostra o clima oposto — a cliente vê os dois lados da marca na mesma escolha.
 * Sem variações (paleta editada à mão) = undefined nas duas.
 */
export function variantesIniciais(
  variantes: readonly PaletaVariante[] | null | undefined,
  clima: ClimaVisual,
  anterior: number | undefined,
  dna: DnaReferencias | null,
): { opcao1: number | undefined; opcao2: number | undefined } {
  const n = variantes?.length ?? 0;
  if (!variantes || !n) return { opcao1: undefined, opcao2: undefined };
  const inicio = typeof anterior === "number" && Number.isFinite(anterior) ? (anterior + 1) % n : 0;
  const ordem = Array.from({ length: n }, (_, i) => (inicio + i) % n);
  const doClima = (c: "claro" | "escuro") => ordem.filter((i) => climaDa(variantes[i]) === c);
  const maisProxima = (lista: number[]) =>
    dna?.fundo && lista.length ? lista.reduce((m, i) => (dist(variantes[i].paleta.fundo, dna.fundo!) < dist(variantes[m].paleta.fundo, dna.fundo!) ? i : m)) : lista[0];

  if (clima !== "alternar") {
    const lista = doClima(clima);
    if (!lista.length) return { opcao1: ordem[0], opcao2: ordem[1 % n] };
    const o1 = lista[0];
    return { opcao1: o1, opcao2: lista.find((i) => i !== o1) ?? o1 };
  }
  if (dna?.clima) {
    const lista = doClima(dna.clima);
    const o1 = lista.length ? maisProxima(lista) : ordem[0];
    const oposto = doClima(dna.clima === "claro" ? "escuro" : "claro");
    return { opcao1: o1, opcao2: oposto[0] ?? ordem.find((i) => i !== o1) ?? o1 };
  }
  const o1 = ordem[0];
  const oposto = doClima(climaDa(variantes[o1]) === "claro" ? "escuro" : "claro");
  return { opcao1: o1, opcao2: oposto[0] ?? ordem[1 % n] };
}

// ---------------------------------------------------------------------------
// Briefing para o GPT (texto da arte e legenda)
// ---------------------------------------------------------------------------

export interface BriefingMarca {
  nichoCategoria?: NicheCategory | null;
  tomVoz?: TomDeVoz;
  preferenciasTexto?: string;
  dna?: DnaReferencias | null;
}

const DENSIDADE_PROMPT: Record<DensidadeTexto, string> = {
  pouco: "As referências da marca têm POUCO texto: título enxuto (2 a 4 palavras) e subtítulo bem curto.",
  medio: "As referências da marca têm texto moderado: título e subtítulo curtos e claros.",
  muito: "As referências da marca usam mais texto: o subtítulo pode trazer um detalhe concreto a mais (sem passar de 8 palavras).",
};

/** Bloco de contexto com o DNA criativo da marca ("" = nada definido no painel). */
export function briefingParaPrompt(b: BriefingMarca): string {
  const linhas: string[] = [];
  if (b.nichoCategoria) {
    const n = NICHE_INFO[b.nichoCategoria];
    linhas.push(`Nicho do estúdio: ${n.nome} (${n.descricao.toLowerCase()}). Use o vocabulário real desse nicho.`);
  }
  if (b.tomVoz && b.tomVoz !== "auto") linhas.push(`Tom de voz da marca: ${TOM_INFO[b.tomVoz].prompt}.`);
  const pref = (b.preferenciasTexto ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_PREFERENCIAS_TEXTO);
  if (pref) linhas.push(`O que a dona do estúdio gosta / quer evitar nos textos (siga à risca): "${pref}".`);
  if (b.dna) {
    linhas.push(DENSIDADE_PROMPT[b.dna.densidade]);
    if (b.dna.resumos.length) linhas.push(`Clima visual dos posts de referência: ${b.dna.resumos.join("; ")}. O texto combina com esse clima.`);
  }
  if (!linhas.length) return "";
  linhas.push("Escreva como a própria dona do estúdio escreveria: natural, específico e sem frases robóticas ou genéricas de IA.");
  return `DNA criativo da marca (definido no painel):\n- ${linhas.join("\n- ")}`;
}

/** Descrição curta de um estilo, para a cliente ver o que a análise entendeu. */
export function estiloLegivel(estilo: LayoutStyle): string {
  return LAYOUT_STYLE_INFO[estilo]?.nome ?? estilo;
}

/** Pistas VISUAIS de cada layout (onde está a foto e que forma ela tem), para a visão comparar. */
export const PISTAS_VISUAIS: Record<LayoutStyle, string> = {
  editorial: "a foto ocupa a peça INTEIRA (sangrada até as bordas) e o texto fica por cima dela, sobre um degradê",
  luxury: "a foto fica dentro de um ARCO ou janela redonda/oval, com moldura fina metálica contornando a peça",
  magazine: "a foto encosta nas bordas laterais e no topo (ou na base) e um card de cantos arredondados com o texto cobre a outra parte; um fundo só",
  minimal: "fundo liso de uma cor só, foto retangular MENOR flutuando no centro (ou lado a lado com o texto), com sombra suave",
  atelier: "fundo de papel CLARO/off-white, a foto NÃO encosta nas bordas (tem margem em volta, às vezes um fio fino) e o texto fica abaixo em colunas, com respiro",
  tipografico: "o título grande vem ANTES da foto (no alto, como manchete) e a foto fica numa faixa horizontal com margem, mais abaixo",
  bloco: "o fundo tem DUAS cores chapadas diferentes (uma faixa colorida + outra cor) e a foto atravessa a divisão entre elas",
  campanha: "pôster promocional de fundo ESCURO com brilho colorido, a pessoa grande à direita e, à esquerda, título enorme em letras condensadas + palavra cursiva e cards de oferta com número gigante",
  lista: "fundo claro de papel, a foto real de um lado e, do outro, um título curto seguido de 3 a 5 tópicos numerados (post educativo/lista de benefícios ou dicas)",
};

export const ESTILOS_PARA_VISAO = LAYOUT_STYLES.map((e) => `${e}: ${PISTAS_VISUAIS[e]}`).join("; ");

/** Limiar de luz média (0–1) a partir do qual uma referência é "clara". */
export const LUZ_CLARA = 0.5;

/**
 * Junta a leitura objetiva (sharp: fundo, cores, luz) com a da visão (estilo, composição,
 * densidade, clima em palavras). Sem visão: estilo pelo clima (claro = Atelier, escuro =
 * Editorial), densidade média — a referência ainda orienta clima e cores.
 */
export function analiseDaReferencia(
  leitura: { fundo: string; cores: string[]; luz: number },
  visao: Pick<AnaliseReferencia, "estilo" | "composicao" | "densidadeTexto" | "resumo"> | null,
): AnaliseReferencia {
  const clima = leitura.luz >= LUZ_CLARA ? "claro" : "escuro";
  const base = visao ?? { estilo: clima === "claro" ? "atelier" : "editorial", composicao: 0, densidadeTexto: "medio", resumo: "" };
  return analiseValida({ ...base, clima, fundo: leitura.fundo, cores: leitura.cores })!;
}

/** Frase curta do que a análise entendeu (painel). */
export function descreverAnalise(a: AnaliseReferencia): string {
  const densidade = { pouco: "pouco texto", medio: "texto moderado", muito: "bastante texto" }[a.densidadeTexto];
  return [estiloLegivel(a.estilo), a.clima === "claro" ? "fundo claro" : "fundo escuro", densidade].join(" · ");
}
