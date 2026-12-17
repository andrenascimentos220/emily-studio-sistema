// Kit Editorial (motor Takumi): as 5 ARQUITETURAS de post e as 3 ATMOSFERAS, a especificação de
// direção de arte salva em cada post e as regras determinísticas do Diretor de Arte (o que cabe
// no conteúdo, trio de fotos distintas, alternância da opção 2 e do "troca o estilo").
// Puro (sem servidor): usado pelo motor, pelo pipeline do bot, pelo painel e pelos testes.
// Com RENDER_ENGINE=takumi o bot e o painel enxergam SÓ estas arquiteturas (zero mistura com os
// layouts antigos de lib/render/layouts.ts, que ficam dormentes como plano B).

import { fraseQueCabe, normalizeText } from "@/lib/design/copy";
import { extrairLista } from "@/lib/design/lista";
import type { FotoEstudio } from "@/lib/design/studio-photos";
import type { PhotoFraming } from "@/lib/design/styles";

export const ARQUITETURAS = ["educativo_callout", "impacto_lembrete", "agenda_vitrine", "promocao_oferta", "lista_editorial"] as const;
export type Arquitetura = (typeof ARQUITETURAS)[number];

export const ATMOSFERAS = ["editorial-claro", "soft-marca", "luxo-escuro"] as const;
export type Atmosfera = (typeof ATMOSFERAS)[number];

export const ARQUITETURA_INFO: Record<Arquitetura, { nome: string; descricao: string }> = {
  educativo_callout: { nome: "Educativo", descricao: "Foto macro real com pílulas de vidro e setas finas apontando os detalhes (benefícios, dicas, técnicas)." },
  impacto_lembrete: { nome: "Impacto", descricao: "Foto em destaque, tarja com brilhos e manchete cursiva + serifa gigante (manutenção, avisos, chamadas)." },
  agenda_vitrine: { nome: "Agenda & Vitrine", descricao: "Fundo desfocado, título com cursiva e trio de fotos reais em molduras (agenda aberta, portfólio)." },
  promocao_oferta: { nome: "Promoção", descricao: "Oferta em destaque com número grande, urgência e chamada forte (promoções, lançamentos, cursos)." },
  lista_editorial: { nome: "Lista Editorial", descricao: "Título curto e 4 a 5 tópicos numerados com respiro, sobre foto real fundida no fundo." },
};

export const ATMOSFERA_INFO: Record<Atmosfera, { nome: string }> = {
  "editorial-claro": { nome: "Editorial Claro" },
  "soft-marca": { nome: "Soft Marca" },
  "luxo-escuro": { nome: "Luxo Escuro" },
};

/**
 * COMPOSIÇÕES da arte em retrato (foto de rosto: a da cliente ou a do catálogo analisada como rosto).
 * A arquitetura diz O QUE a arte comunica (benefícios, oferta, aviso); a composição diz COMO a foto e o
 * texto se organizam. "Muda o estilo" gira por estas 4 (esqueletos realmente diferentes), não só a cor.
 * Em todas a foto ocupa 88–100% da largura e nenhum texto ou véu toca o rosto.
 */
export const COMPOSICOES_RETRATO = ["degrade_imersivo", "revista_lista", "degrade_invertido", "hero_cartao"] as const;
export type ComposicaoRetrato = (typeof COMPOSICOES_RETRATO)[number];

export const COMPOSICAO_INFO: Record<ComposicaoRetrato, { nome: string; descricao: string }> = {
  degrade_imersivo: { nome: "Degradê Imersivo", descricao: "foto de ponta a ponta no alto fundindo em degradê suave na cor da arte, texto e benefícios embaixo" },
  revista_lista: { nome: "Revista", descricao: "foto ampla em arco e benefícios em lista vertical numerada, com fios finos" },
  degrade_invertido: { nome: "Degradê Invertido", descricao: "manchete no alto fundindo na foto de ponta a ponta no meio, benefícios e marca na base" },
  hero_cartao: { nome: "Hero com Cartão", descricao: "foto grande de ponta a ponta e um cartão editorial na base com título e benefícios" },
};

export const isComposicaoRetrato = (v: unknown): v is ComposicaoRetrato => typeof v === "string" && (COMPOSICOES_RETRATO as readonly string[]).includes(v);
/** Composição padrão (o estilo favorito da marca piloto: degradê com a foto em destaque). */
export const COMPOSICAO_PADRAO: ComposicaoRetrato = "degrade_imersivo";
export const proximaComposicao = (c: ComposicaoRetrato): ComposicaoRetrato =>
  COMPOSICOES_RETRATO[(COMPOSICOES_RETRATO.indexOf(c) + 1) % COMPOSICOES_RETRATO.length];

export const isArquitetura = (v: unknown): v is Arquitetura => typeof v === "string" && (ARQUITETURAS as readonly string[]).includes(v);
export const isAtmosfera = (v: unknown): v is Atmosfera => typeof v === "string" && (ATMOSFERAS as readonly string[]).includes(v);

/** Motor novo ligado? (RENDER_ENGINE=takumi). Desligado = layouts antigos (plano B dormente). */
export function kitEditorialAtivo(env: Record<string, string | undefined> = process.env): boolean {
  return env.RENDER_ENGINE === "takumi";
}

// ---------------------------------------------------------------------------
// Análise de foto (visão, 1 vez por foto, guardada no catálogo)
// ---------------------------------------------------------------------------

export const TIPOS_FOTO = ["macro_olho", "rosto", "procedimento", "ambiente", "recorte"] as const;
export type TipoFoto = (typeof TIPOS_FOTO)[number];
export const ZONAS_LIVRES = ["topo", "base", "esquerda", "direita", "nenhuma"] as const;
export type ZonaLivre = (typeof ZONAS_LIVRES)[number];

export interface Ponto {
  x: number;
  y: number;
}

export interface AnaliseFoto {
  tipo: TipoFoto;
  /** Ponto focal principal (frações 0–1 da foto em pé). */
  focal: Ponto;
  /** Até 3 pontos de interesse para setas de callout (cílios, sobrancelha, olho). */
  alvos: Ponto[];
  zonaLivre: ZonaLivre;
  /** Versão do analisador (reanalisa quando mudar). */
  v: number;
}

export const VERSAO_ANALISE = 2;
const fr = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

/** Valida a análise vinda do catálogo/GPT (fora do formato = null). */
export function analiseValida(x: unknown): AnaliseFoto | null {
  const o = x as Partial<AnaliseFoto> | null;
  if (!o || !(TIPOS_FOTO as readonly string[]).includes(o.tipo as string) || !o.focal || !fr(o.focal.x) || !fr(o.focal.y)) return null;
  const alvos = Array.isArray(o.alvos) ? o.alvos.filter((p) => p && fr(p.x) && fr(p.y)).slice(0, 3).map((p) => ({ x: p.x, y: p.y })) : [];
  const zonaLivre = (ZONAS_LIVRES as readonly string[]).includes(o.zonaLivre as string) ? (o.zonaLivre as ZonaLivre) : "nenhuma";
  return { tipo: o.tipo as TipoFoto, focal: { x: o.focal.x, y: o.focal.y }, alvos, zonaLivre, v: typeof o.v === "number" ? o.v : 0 };
}

// ---------------------------------------------------------------------------
// Direção de arte de um post
// ---------------------------------------------------------------------------

export interface Direcao {
  arquitetura: Arquitetura;
  atmosfera: Atmosfera;
  /** Palavra/expressão de ênfase em cursiva ("é dia de", "Agenda"); "" = só a serifa. */
  cursiva: string;
  /** Manchete em serifa; *palavra* = destaque de cor. */
  serifa: string;
  /** Linha curta em caixa alta (serviço/tema). */
  kicker: string;
  /** Benefícios curtos do educativo (2–3), com *destaque*. */
  pilulas: string[];
  /** Diferenciais curtos do bloco de contato (agenda), só os ditos pela cliente/marca. */
  diferenciais: string[];
  /** Ponto focal pedido; ausente = o da análise da foto. */
  foco?: Ponto;
  /** Aproximação da foto ("centraliza/foca no olho" = 1.4); ausente = 1 (foto inteira na janela). */
  zoom?: number;
  /** Análise da foto ENVIADA pela cliente (as do catálogo ficam no catálogo). */
  fotoAnalisada?: { url: string; analise: AnaliseFoto };
  /** Título (texto_destaque) a partir do qual cursiva/serifa foram escritas: mudou = a serifa segue o novo título. */
  tituloBase: string;
  /** Composição da arte em retrato; ausente = COMPOSICAO_PADRAO (Degradê Imersivo). */
  composicao?: ComposicaoRetrato;
}

/**
 * Alvos das setas de callout: só os pontos da análise PERTO do foco (≤ 0,22 — o modelo de visão erra
 * pontos soltos, mas acerta o centro do olho); o que faltar é completado sobre a linha dos cílios,
 * em volta do foco. As setas sempre apontam para a região do detalhe, nunca para pele vazia.
 */
export function alvosParaSetas(a: Pick<AnaliseFoto, "focal" | "alvos"> | null | undefined, foco?: Ponto): Ponto[] {
  const f = foco ?? a?.focal ?? { x: 0.5, y: 0.5 };
  const perto = (a?.alvos ?? []).filter((p) => Math.hypot(p.x - f.x, p.y - f.y) <= 0.22);
  const sinteticos = [{ x: f.x - 0.13, y: f.y - 0.03 }, { x: f.x, y: f.y - 0.07 }, { x: f.x + 0.13, y: f.y - 0.02 }];
  const out = [...perto];
  for (const s of sinteticos) {
    if (out.length >= 3) break;
    if (!out.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 0.08)) out.push(s);
  }
  const lim = (n: number) => Math.min(0.97, Math.max(0.03, n));
  // Da esquerda para a direita (as pílulas alternam os lados nessa ordem).
  return out.slice(0, 3).map((p) => ({ x: lim(p.x), y: lim(p.y) })).sort((p, q) => p.x - q.x);
}

/** O que o conteúdo do post comporta (cada arquitetura precisa de algo). */
export interface ConteudoDoPost {
  itens: number;
  temOferta: boolean;
  fotosDoEstudio: number;
  /** Texto do pedido (normalizado) para os sinais de tema. */
  mensagem: string;
  /**
   * A arte usa a foto ENVIADA pela cliente: a Agenda & Vitrine (trio de fotos do catálogo) não é
   * possível — a foto dela nunca é trocada por fotos do banco/estúdio sem pedido explícito.
   */
  fotoPropria?: boolean;
}

/** Arquiteturas que DESENHAM os benefícios/tópicos (faixa editorial dedicada, fora do rosto). */
export const ARQUITETURAS_COM_BENEFICIOS: readonly Arquitetura[] = ["educativo_callout", "lista_editorial", "promocao_oferta"];

const SINAIS: Record<Arquitetura, RegExp> = {
  educativo_callout: /\b(beneficio|beneficios|dica|dicas|cuidado|cuidados|tecnica|tecnicas|mito|mitos|verdade|verdades|sabia|como funciona|por que|duvida|duvidas|passo|passos|vantage)/,
  impacto_lembrete: /\b(manutencao|lembrete|aviso|atencao|retoque|reposicao|frase|chegou|novidade|voltei|feriado|recesso|fechado)/,
  agenda_vitrine: /\b(agenda|agendas|horario|horarios|vaga|vagas|disponive|portfolio|vitrine|trabalhos|resultados|antes e depois)/,
  promocao_oferta: /\b(promo|promocao|desconto|off|black friday|oferta|lancamento|curso|cursos|formacao|turma|condicao especial|cupom|combo|preco|valor)/,
  lista_editorial: /\b(lista|topicos|itens)\b/,
};

/**
 * Tópicos ESCRITOS pela cliente na mensagem ("1. … 2. … 5. …"). Só eles obrigam a Lista Editorial;
 * tópicos que o GPT criou para um "benefícios de…" viram as pílulas do Educativo.
 */
export function itensEscritos(c: ConteudoDoPost): number {
  return extrairLista(c.mensagem)?.itens.length ?? 0;
}
const listaObrigatoria = (c: ConteudoDoPost) => itensEscritos(c) >= 4;

/** Arquiteturas que o conteúdo comporta (a ordem é a preferência). */
export function arquiteturasPossiveis(c: ConteudoDoPost): Arquitetura[] {
  const out: Arquitetura[] = [];
  // Benefícios/tópicos ativos: só arquiteturas que os desenham de verdade (Impacto e Agenda não têm
  // onde pôr a lista — o bot anunciava "5 tópicos na arte" e a arte saía sem nenhum).
  const comBeneficios = c.itens >= 2;
  if (listaObrigatoria(c)) out.push("lista_editorial");
  if (c.temOferta) out.push("promocao_oferta");
  out.push("educativo_callout");
  if (!comBeneficios) out.push("impacto_lembrete");
  // Agenda & Vitrine = trio de fotos do catálogo: nunca com a foto da cliente (ela sumia da arte).
  if (c.fotosDoEstudio >= 3 && !c.fotoPropria && !comBeneficios) out.push("agenda_vitrine");
  if (comBeneficios) out.push("lista_editorial");
  return [...new Set(out)];
}

/** Arquitetura pelo tema do pedido (regra; o Diretor com GPT pode refinar dentro das possíveis). */
export function arquiteturaPeloTema(c: ConteudoDoPost): Arquitetura {
  const possiveis = arquiteturasPossiveis(c);
  if (listaObrigatoria(c)) return "lista_editorial";
  const m = normalizeText(c.mensagem);
  for (const a of ["promocao_oferta", "agenda_vitrine", "educativo_callout", "impacto_lembrete"] as const) {
    if (possiveis.includes(a) && SINAIS[a].test(m)) return a;
  }
  if (c.temOferta) return "promocao_oferta";
  return c.itens >= 2 ? "educativo_callout" : "impacto_lembrete";
}

/** Garante que a arquitetura cabe no conteúdo (senão, a mais próxima que cabe). */
export function arquiteturaQueCabe(a: Arquitetura, c: ConteudoDoPost): Arquitetura {
  if (listaObrigatoria(c) && a !== "lista_editorial") return "lista_editorial";
  const possiveis = arquiteturasPossiveis(c);
  if (possiveis.includes(a)) return a;
  return arquiteturaPeloTema(c);
}

/** Atmosfera inicial: luxo para oferta/lançamento e foto escura; soft para educativo; claro para agenda. */
export function atmosferaPeloTema(a: Arquitetura, seed = 0): Atmosfera {
  const base: Record<Arquitetura, Atmosfera> = {
    educativo_callout: "soft-marca",
    impacto_lembrete: "luxo-escuro",
    agenda_vitrine: "editorial-claro",
    promocao_oferta: "luxo-escuro",
    lista_editorial: "editorial-claro",
  };
  // Variação entre posts: a cada 3 posts a atmosfera seguinte, para o feed não ficar igual.
  return seed % 3 === 2 ? proximaAtmosfera(base[a]) : base[a];
}

export const proximaAtmosfera = (a: Atmosfera): Atmosfera => ATMOSFERAS[(ATMOSFERAS.indexOf(a) + 1) % ATMOSFERAS.length];

/**
 * Arquiteturas IRMÃS (mesmo assunto, outra cara) para a opção 2 / "troca o estilo". Promoção fica na
 * promoção (a oferta não pode sumir) e lista escrita pela cliente fica na lista: trocam a atmosfera.
 */
const IRMAS: Record<Arquitetura, Arquitetura[]> = {
  educativo_callout: ["lista_editorial", "impacto_lembrete"],
  impacto_lembrete: ["agenda_vitrine", "educativo_callout"],
  agenda_vitrine: ["impacto_lembrete"],
  promocao_oferta: [],
  lista_editorial: ["educativo_callout"],
};

/** Chave de um visual já mostrado (arquitetura + atmosfera + composição do retrato). */
export const chaveDoVisual = (d: Pick<Direcao, "arquitetura" | "atmosfera" | "composicao">) =>
  `${d.arquitetura}|${d.atmosfera}|${d.composicao ?? COMPOSICAO_PADRAO}`;

/**
 * A arte desta direção sai em RETRATO (e portanto numa das COMPOSICOES_RETRATO)? Educativo e Lista
 * sempre; Impacto e Promoção com a foto da cliente. A Agenda tem o trio próprio.
 */
export function direcaoEmRetrato(d: Pick<Direcao, "arquitetura">, c: Pick<ConteudoDoPost, "fotoPropria">): boolean {
  if (d.arquitetura === "agenda_vitrine") return false;
  return d.arquitetura === "educativo_callout" || d.arquitetura === "lista_editorial" || Boolean(c.fotoPropria);
}

/**
 * Opção 2 / "troca o estilo": outra arte de VERDADE, nunca a mesma em outra cor.
 * - Arte em retrato: a próxima COMPOSIÇÃO ainda não mostrada (Degradê Imersivo → Revista → Degradê
 *   Invertido → Hero com Cartão), mantendo a arquitetura (os benefícios ficam os mesmos). Com
 *   `clima` (opção 2) a atmosfera também muda; sem ele (pedido "muda o estilo"), só quando as 4
 *   composições já foram vistas no clima atual.
 * - Fora do retrato: outra ARQUITETURA irmã que cabe no conteúdo e/ou outra atmosfera ainda não vista.
 */
export function alternarDirecao(d: Direcao, c: ConteudoDoPost, vistas: readonly string[] = [], o: { clima?: boolean } = {}): Direcao {
  const ja = new Set([...vistas, chaveDoVisual(d)]);
  if (direcaoEmRetrato(d, c)) {
    const atual = d.composicao ?? COMPOSICAO_PADRAO;
    const proximas: ComposicaoRetrato[] = [];
    for (let k = proximaComposicao(atual); k !== atual; k = proximaComposicao(k)) proximas.push(k);
    const climas = [proximaAtmosfera(d.atmosfera), proximaAtmosfera(proximaAtmosfera(d.atmosfera))];
    const ordemClimas = o.clima ? [...climas, d.atmosfera] : [d.atmosfera, ...climas];
    const candidatas = ordemClimas.flatMap((atmosfera) => proximas.map((composicao) => ({ arquitetura: d.arquitetura, atmosfera, composicao })));
    const nova = candidatas.find((x) => !ja.has(chaveDoVisual(x))) ?? candidatas[0];
    return { ...d, ...nova, foco: undefined, zoom: undefined };
  }
  const possiveis = arquiteturasPossiveis(c);
  const irmas = listaObrigatoria(c) ? [] : IRMAS[d.arquitetura].filter((a) => possiveis.includes(a));
  // Ordem de preferência: irmã no próximo clima, irmã nos outros climas, mesma arquitetura em outro clima.
  const climas = [proximaAtmosfera(d.atmosfera), proximaAtmosfera(proximaAtmosfera(d.atmosfera))];
  const candidatas = [
    ...irmas.flatMap((a) => [...climas, d.atmosfera].map((atmosfera) => ({ arquitetura: a, atmosfera }))),
    ...climas.map((atmosfera) => ({ arquitetura: d.arquitetura, atmosfera })),
  ];
  const nova = candidatas.find((x) => !ja.has(chaveDoVisual(x))) ?? candidatas[0] ?? { arquitetura: d.arquitetura, atmosfera: climas[0] };
  return { ...d, ...nova, foco: undefined, zoom: undefined };
}

/**
 * Pedido GENÉRICO de outro visual ("muda o estilo", "troca o estilo", "outro estilo", "muda o visual",
 * "quero outro modelo", "outro layout", ou a resposta curta "o estilo"): executa na hora, sem perguntar.
 * Pedido de clima específico ("mais escuro") fica com atmosferaPedida.
 */
export function pedidoDeEstilo(texto: string): boolean {
  const t = normalizeText(texto);
  if (!t) return false;
  // Reclamação de que a troca anterior foi só de cor, ou pedido de mudar TUDO: troca de arquitetura visual.
  // "só muda a cor" (presente) é pedido de cor; "só mudou a cor" (passado) é reclamação da troca anterior.
  const manter = /\b(mant\w*|manter|deixa|deixe|continua|conserva|mesmo assim)\b.{0,16}\b(mesmo|mesma)\b/.test(t);
  if (/\b(so|apenas)\s+(mudou|trocou|mudaram|trocaram|alterou)\s+(a |as |de )?cor(es)?\b/.test(t) ||
      /\b(mudou|trocou|mudaram|trocaram|alterou)\s+(so|apenas)\s+(a |as )?cor(es)?\b/.test(t) ||
      /\b(muda|mude|mudar|troca|troque|trocar)\s+(tudo|geral|completamente|totalmente)\b/.test(t) ||
      /\b(estilo|layout|visual|modelo|design)\s+(completo|inteiro|todo)\b/.test(t) ||
      (!manter && /\b(mesmo|mesma)\s+(layout|modelo|estrutura|esqueleto|cara)\b/.test(t))) return true;
  // Pedido de um elemento específico ("muda a cor do estilo", "troca o texto") não é troca de visual.
  if (/\b(cor|cores|texto|titulo|subtitulo|foto|imagem|fundo|logo|botao|selo|legenda|fonte|letra|preco|valor)\b/.test(t)) return false;
  const alvo = "(estilo|estilos|visual|layout|modelo|template|design|cara|clima|atmosfera|composicao|disposicao)";
  if (new RegExp(`^(o |a |um |uma |outro |outra |novo |nova )?${alvo}( (dela|da arte|todo|inteiro|novo|nova|diferente))?$`).test(t)) return true;
  return new RegExp(`\\b(muda|mude|mudar|troca|troque|trocar|outro|outra|novo|nova|diferente|varia|variar|alterna|alternar|quero outr\\w*|faz outr\\w*|tenta outr\\w*)\\b.{0,24}\\b${alvo}\\b`).test(t) ||
    new RegExp(`\\b${alvo}\\b.{0,12}\\b(diferente|novo|nova|outro|outra)\\b`).test(t);
}

// ---------------------------------------------------------------------------
// Zoom da foto no Kit (direção do Diretor × pedido de zoom da cliente)
// ---------------------------------------------------------------------------

/** passo = quanto cada "mais próximo" aproxima (+0,3x); max = teto seguro de nitidez. */
export const ZOOM_KIT = { min: 1, max: 1.8, passo: 0.3 } as const;

/**
 * Zoom efetivo da foto no Kit: 1 = a foto inteira cobrindo a janela (o mais aberto possível sem
 * criar borda vazia); acima disso, aproxima em volta do foco.
 */
export function zoomDoKit(direcaoZoom?: number, enquadramentoZoom?: number): number {
  const z = (direcaoZoom ?? 1) * (enquadramentoZoom ?? 1);
  return Math.round(Math.min(ZOOM_KIT.max, Math.max(ZOOM_KIT.min, z)) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Categoria do procedimento (sobrancelhas × cílios) e kicker que não repete a manchete
// ---------------------------------------------------------------------------

export type CategoriaProcedimento = "sobrancelhas" | "cilios" | "combo";

const ASSUNTO_SOBRANCELHA = /\b(sobrancelh\w*|brow\w*|henna|tintura|design de sobrancelh\w*|micropigmentacao de sobrancelh\w*|nanoblading|microblading)\b/;
const ASSUNTO_CILIOS = /\b(cilios?|lash\w*|extensao de cilios|volume (russo|brasileiro|egipcio|hibrido|classico)|mega volume|fio a fio|fox eyes|rimel)\b/;

/**
 * Categoria do post pelo que ele divulga (serviços, título, oferta): sobrancelhas, cílios ou combo
 * (os dois citados). null = outro nicho ou sem pista.
 */
export function categoriaDoProcedimento(tema: string): CategoriaProcedimento | null {
  const t = normalizeText(tema);
  const s = ASSUNTO_SOBRANCELHA.test(t);
  const c = ASSUNTO_CILIOS.test(t);
  return s && c ? "combo" : s ? "sobrancelhas" : c ? "cilios" : null;
}

/** Rótulo editorial da categoria, para o kicker quando a manchete já é o nome do procedimento. */
const ROTULO_DA_CATEGORIA: Record<CategoriaProcedimento, string> = {
  sobrancelhas: "Design de sobrancelhas",
  cilios: "Beleza do olhar",
  combo: "Olhar e sobrancelhas",
};

/** O kicker diz o mesmo que a manchete? (todas as palavras dele já estão nela.) */
function kickerRepete(kicker: string, manchete: string): boolean {
  const k = normalizeText(kicker).split(" ").filter((w) => w.length >= 3);
  const m = new Set(normalizeText(manchete).split(" "));
  return k.length > 0 && k.every((w) => m.has(w));
}

/**
 * Kicker complementar: se ele repete a manchete ("• BROW LAMINATION" em cima de "Brow Lamination"
 * em cursiva), vira o rótulo da categoria ("DESIGN DE SOBRANCELHAS") ou o nome da marca; se tudo
 * repetir, sai (nunca a mesma frase duas vezes).
 */
export function kickerSemRepetir(kicker: string, manchete: string, o: { servicos?: readonly string[]; marca?: string | null } = {}): string {
  if (!kicker.trim() || !kickerRepete(kicker, manchete)) return kicker;
  const categoria = categoriaDoProcedimento([...(o.servicos ?? []), kicker, manchete].join(" "));
  const opcoes = [categoria ? ROTULO_DA_CATEGORIA[categoria] : "", o.marca ?? ""].filter((x) => x.trim());
  return opcoes.find((x) => !kickerRepete(x, manchete)) ?? "";
}

/** Aviso do zoom no limite: o pipeline troca por uma resposta honesta (sem gastar versão). */
export const AVISO_FOTO_ABERTA = "foto-ja-no-limite-de-afastar";

/** Pedido de atmosfera no texto ("mais escuro", "mais claro", "cor da marca", "muda o clima"), ou null. */
export function atmosferaPedida(texto: string, atual: Atmosfera): Atmosfera | null {
  const t = normalizeText(texto);
  if (/\b(mais escur\w*|escurinh\w*|escuro|luxo|luxuos\w*|dark|preto|noturn\w*|sofisticad\w* escur\w*)\b/.test(t)) return "luxo-escuro";
  // "claro" sozinho só como resposta inteira ("claro, pode ser" é um sim, não um clima).
  if (/\b(mais clar\w*|clarinh\w*|mais leve|fundo claro|fundo branco|off white|clean|versao clara|no claro|deixa clar\w*|creme)\b/.test(t) || /^(o |no |versao )?clar[oa]$/.test(t)) return "editorial-claro";
  if (/\b(cor(es)? da marca|rosa da marca|tom da marca|mais rosa|rosad\w*|soft|rose|nude)\b/.test(t)) return "soft-marca";
  if (/\b(muda|troca|outra|outro|mude|troque)\b.*\b(atmosfera|clima|ambiente|vibe)\b/.test(t)) return proximaAtmosfera(atual);
  // "muda a cor" / "outra cor" GENÉRICO = só o clima muda (o esqueleto fica). Cor exata ("fundo vinho") é cor_fundo.
  if (/^(muda|mude|troca|troque|mudar|trocar)( a| as)? cor(es)?( da arte| do post| dela)?$/.test(t) || /^(outra|outras) cor(es)?$/.test(t)) return proximaAtmosfera(atual);
  return null;
}

/**
 * Aproximar (zoom in) × afastar (zoom out), lidos sem depender do GPT. "mais próximo", "mais perto",
 * "aproxima", "dar zoom", "destaque nas sobrancelhas", "foca nos olhos" → aproximar; "afasta", "mais
 * longe", "mais aberto", "tira o zoom", "mostra o rosto todo" → afastar. null = nenhum dos dois.
 */
export function aproximacaoPedida(texto: string): "aproximar" | "afastar" | null {
  const t = normalizeText(texto);
  const afastar = /\b(afast\w*|mais longe|mais aberta?o?|tira (o|esse) zoom|menos zoom|sem zoom|zoom out|rosto (todo|inteiro)|foto (toda|inteira)|mostra (mais|o rosto todo))\b/.test(t);
  const aproximar =
    /\b(mais proxim\w*|mais perto|aproxim\w*|(da|dar|de|da um|dar um|mais) zoom|zoom in|close|mais fechad\w*)\b/.test(t) ||
    /\bdestaque (e|sao|nas?|nos?|para|pras?|pros?)( as| os| a| o)? (sobrancelh\w*|olho\w*|cilio\w*|olhar)\b/.test(t) ||
    /\b(foca\w*|foco|destac\w*) (n[ao]s?|em|para|pras?|pros?)( as| os| a| o)? (sobrancelh\w*|olho\w*|cilio\w*|olhar)\b/.test(t);
  if (aproximar) return "aproximar";
  return afastar ? "afastar" : null;
}

/** "centraliza no olho", "foca nos cílios", "mostra mais o rosto": o ponto que a foto deve centrar. */
export function focoPedido(texto: string): "olho" | "rosto" | null {
  const t = normalizeText(texto);
  // Aproximar sempre centra na região de olhos/sobrancelhas, mesmo citando o "rosto" ("centralize o rosto mais próximo").
  if (aproximacaoPedida(texto) === "aproximar") return "olho";
  if (!/\b(centraliz\w*|foca\w*|foco|enquadr\w*|mostra\w* mais|destaca\w*|aproxim\w*|zoom)\b/.test(t)) return null;
  if (/\b(olho|olhos|cilio|cilios|olhar|sobrancelha|sobrancelhas)\b/.test(t)) return "olho";
  if (/\b(rosto|face|sorriso|cara)\b/.test(t)) return "rosto";
  return null;
}

// ---------------------------------------------------------------------------
// Fotos do estúdio para as arquiteturas
// ---------------------------------------------------------------------------

export type FotoComAnalise = FotoEstudio & { analise?: AnaliseFoto };

const PREFERENCIA: Record<Arquitetura, TipoFoto[]> = {
  educativo_callout: ["macro_olho", "procedimento", "rosto"],
  impacto_lembrete: ["macro_olho", "rosto", "procedimento"],
  agenda_vitrine: ["rosto", "procedimento", "macro_olho"],
  promocao_oferta: ["rosto", "macro_olho", "procedimento"],
  lista_editorial: ["procedimento", "macro_olho", "rosto"],
};

/**
 * Fotos do catálogo coerentes com o TEMA do post: post de sobrancelhas nunca pega foto etiquetada como
 * cílios (e vice-versa). Prefere as da mesma categoria; sem elas, as neutras; só da outra → nenhuma
 * (o motor cai na foto do banco do nicho). Sem tema/categoria: todas.
 */
export function fotosDoTema<T extends FotoEstudio>(fotos: readonly T[], tema?: string | null): T[] {
  const cat = tema ? categoriaDoProcedimento(tema) : null;
  if (!cat || cat === "combo") return [...fotos];
  const catDa = (f: T) => categoriaDoProcedimento([...(f.tags ?? []), f.nota ?? ""].join(" "));
  const mesmas = fotos.filter((f) => catDa(f) === cat || catDa(f) === "combo");
  if (mesmas.length) return mesmas;
  return fotos.filter((f) => catDa(f) === null);
}

/** Foto principal do estúdio para a arquitetura (pelo tipo da análise, em rodízio pela semente). */
export function fotoDaArquitetura(fotos: readonly FotoComAnalise[], a: Arquitetura, seed: number, tema?: string): FotoComAnalise | null {
  const comFundo = fotosDoTema(fotos.filter((f) => !f.semFundo && f.analise?.tipo !== "recorte"), tema);
  for (const tipo of PREFERENCIA[a]) {
    const doTipo = comFundo.filter((f) => f.analise?.tipo === tipo);
    if (doTipo.length) return doTipo[Math.abs(seed) % doTipo.length];
  }
  return comFundo.length ? comFundo[Math.abs(seed) % comFundo.length] : null;
}

/**
 * Trio da Agenda/Vitrine: 3 fotos DISTINTAS (nunca a mesma foto em dois círculos quando há ≥ 3),
 * a principal no centro, preferindo variar os tipos (rosto + macro + procedimento).
 */
export function trioDeFotos(fotos: readonly FotoComAnalise[], principalUrl: string | null, seed: number): FotoComAnalise[] {
  const base = fotos.filter((f) => !f.semFundo && f.analise?.tipo !== "recorte");
  const pool = base.length >= 3 ? base : fotos.filter((f) => f.analise?.tipo !== "recorte").length >= 3 ? fotos.filter((f) => f.analise?.tipo !== "recorte") : [...fotos];
  if (!pool.length) return [];
  const rot = (xs: FotoComAnalise[]) => xs.map((_, i) => xs[(i + Math.abs(seed)) % xs.length]);
  const centro = pool.find((f) => f.url === principalUrl) ?? rot(pool)[0];
  const resto = rot(pool.filter((f) => f.id !== centro.id));
  const escolhidas: FotoComAnalise[] = [];
  const tipos = new Set([centro.analise?.tipo]);
  for (const f of resto) {
    if (escolhidas.length === 2) break;
    if (!tipos.has(f.analise?.tipo)) {
      escolhidas.push(f);
      tipos.add(f.analise?.tipo);
    }
  }
  for (const f of resto) {
    if (escolhidas.length === 2) break;
    if (!escolhidas.includes(f)) escolhidas.push(f);
  }
  // Menos de 3 fotos no catálogo: repete só o que falta (nunca acontece com ≥ 3).
  while (escolhidas.length < 2) escolhidas.push(resto[escolhidas.length % Math.max(1, resto.length)] ?? centro);
  return [escolhidas[0], centro, escolhidas[1]];
}

// ---------------------------------------------------------------------------
// Texto da direção (cursiva + serifa sem cortes secos)
// ---------------------------------------------------------------------------

/** Garante um *destaque* na manchete (a última palavra de conteúdo, se o Diretor não marcou). */
export function comPalavraDestaque(serifa: string): string {
  const s = serifa.replace(/\s+/g, " ").trim();
  if (/\*[^*]+\*/.test(s)) return s;
  const palavras = s.split(" ");
  for (let i = palavras.length - 1; i >= 0; i--) {
    const limpa = palavras[i].replace(/[^\p{L}\p{N}%]/gu, "");
    if (limpa.length >= 4) {
      palavras[i] = palavras[i].replace(limpa, `*${limpa}*`);
      return palavras.join(" ");
    }
  }
  return s;
}

/** Direção de reserva, sem GPT: arquitetura pelo tema, serifa = título, cursiva vazia. */
export function direcaoPadrao(o: { titulo: string; subtitulo: string; servicos: string[]; itens: string[]; conteudo: ConteudoDoPost; seed: number }): Direcao {
  const arquitetura = arquiteturaPeloTema(o.conteudo);
  return {
    arquitetura,
    atmosfera: atmosferaPeloTema(arquitetura, o.seed),
    cursiva: "",
    serifa: comPalavraDestaque(o.titulo),
    kicker: o.servicos[0] ?? "",
    pilulas: o.itens.slice(0, 3),
    diferenciais: [],
    tituloBase: o.titulo,
  };
}

// ---------------------------------------------------------------------------
// Normalização da resposta do Diretor (GPT): limites, destaque e nada inventado
// ---------------------------------------------------------------------------

export const LIMITES_DIRECAO = {
  cursiva: { palavras: 4, caracteres: 26 },
  serifa: { palavras: 6, caracteres: 38 },
  kicker: { palavras: 6, caracteres: 40 },
  pilula: { palavras: 6, caracteres: 36 },
  diferencial: { palavras: 3, caracteres: 24 },
} as const;

/** Frase completa dentro do limite, preservando os *destaques* (sem cortar no meio). */
export function frasePronta(texto: string, l: { palavras: number; caracteres: number }): string {
  // Palavras marcadas (normalizadas) antes de encurtar; depois de encurtar, marca de novo a 1ª sequência que sobrou.
  const marcada = [...texto.matchAll(/\*([^*]+)\*/g)].map((m) => normalizeText(m[1]).split(" ").filter(Boolean))[0] ?? [];
  const limpo = texto.replace(/\*/g, "").replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ").trim();
  // Já cabe: fica como o Diretor escreveu (a cursiva de entrada "é dia de" mantém a preposição).
  if (limpo.split(" ").length <= l.palavras && limpo.length <= l.caracteres) {
    return texto.replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ").trim().replace(/[.;,]+$/u, "");
  }
  const curto = fraseQueCabe(limpo, l.palavras, l.caracteres).replace(/[.;,]+$/u, "");
  if (!marcada.length) return curto;
  const palavras = curto.split(" ");
  const chave = palavras.map((w) => normalizeText(w));
  for (let i = 0; i + marcada.length <= palavras.length; i++) {
    if (marcada.every((m, j) => chave[i + j] === m)) {
      const fim = i + marcada.length - 1;
      // Pontuação colada ao fim da palavra fica fora do destaque ("*olhar*?").
      const ultima = palavras[fim].match(/^(.*?)([?!.,;:]*)$/u)!;
      palavras[i] = `*${palavras[i]}`;
      palavras[fim] = fim === i ? `*${ultima[1]}*${ultima[2]}` : `${ultima[1]}*${ultima[2]}`;
      return palavras.join(" ");
    }
  }
  return curto;
}

/** Números (preço, %, data) do texto que a cliente NÃO disse. */
function numerosInventados(texto: string, mensagem: string): boolean {
  const nums = texto.match(/\d+/g) ?? [];
  return nums.some((n) => !mensagem.includes(n));
}

/**
 * Nomes de procedimentos do NICHO (beleza do olhar) com a grafia editorial: "brow lamination" →
 * "Brow Lamination". Vocabulário do nicho, não de um estúdio; os serviços do post entram junto.
 */
const PROCEDIMENTOS_NICHO = [
  "Brow Lamination", "Lash Lifting", "Lash Lift", "Brow Lift", "Volume Brasileiro", "Volume Russo", "Volume Egípcio",
  "Volume Híbrido", "Volume Clássico", "Mega Volume", "Fox Eyes", "Fio a Fio", "Hydra Gloss",
];

/** Capitaliza os nomes de procedimento no texto (só a grafia; o resto da frase fica como está). */
export function capitalizarProcedimentos(texto: string, servicos: readonly string[] = []): string {
  if (!texto) return texto;
  // Serviços do post com 2+ palavras ("brow lamination") viram nome próprio; 1 palavra é genérica demais.
  const doPost = servicos.map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 2 && s.length <= 32)
    .map((s) => s.split(/\s+/).map((w, i) => (i > 0 && /^(a|de|do|da|e)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toLocaleUpperCase("pt-BR") + w.slice(1))).join(" "));
  // Letra com ou sem acento, em qualquer caixa ("í" casa í/i/Í/I).
  const classe = (w: string) => [...w].map((ch) => {
    const base = normalizeText(ch);
    return base && base !== ch.toLowerCase() ? `[${ch}${base}${ch.toUpperCase()}${base.toUpperCase()}]` : `[${ch.toLowerCase()}${ch.toUpperCase()}]`;
  }).join("");
  let out = texto;
  for (const nome of [...PROCEDIMENTOS_NICHO, ...doPost]) {
    const palavras = nome.split(/\s+/).filter(Boolean);
    if (!palavras.length) continue;
    // Entre as palavras, espaço e/ou a marca de *destaque* ("brow *lamination*"), preservada na troca.
    const corpo = palavras.map((w, i) => `(${classe(w)})${i < palavras.length - 1 ? "([\\s*]+)" : ""}`).join("");
    const padrao = new RegExp(`(^|[^\\p{L}])${corpo}(?=$|[^\\p{L}])`, "gu");
    out = out.replace(padrao, (inteiro: string, antes: string, ...grupos: unknown[]) => {
      const partes = grupos.slice(0, palavras.length * 2 - 1) as string[];
      const achado = partes.join("");
      // Em CAIXA ALTA (kicker, selo) a grafia fica como está.
      if (achado === achado.toLocaleUpperCase("pt-BR")) return inteiro;
      return antes + partes.map((p, i) => (i % 2 === 0 ? palavras[i / 2] : p)).join("");
    });
  }
  return out;
}

/** "Após Extensão De Cílios" (Title Case em inglês) → "Após extensão de cílios"; caixa alta e frases normais ficam. */
export function semTitleCase(t: string): string {
  const palavras = t.replace(/\*/g, "").split(/\s+/).filter((w) => /\p{L}{3,}/u.test(w));
  const capitalizadas = palavras.filter((w) => /^\p{Lu}\p{Ll}/u.test(w)).length;
  if (palavras.length < 3 || capitalizadas < palavras.length) return t;
  let primeira = true;
  return t.replace(/\p{L}+/gu, (w) => {
    if (primeira) {
      primeira = false;
      return w;
    }
    return w.toLocaleLowerCase("pt-BR");
  });
}

export interface DirecaoBruta {
  arquitetura: string;
  atmosfera: string;
  cursiva: string;
  serifa: string;
  kicker: string;
  pilulas: string[];
  diferenciais: string[];
}

/** Resposta do Diretor (GPT) → Direcao válida, que cabe no conteúdo e não inventa nada. */
export function normalizarDirecao(b: DirecaoBruta, o: { conteudo: ConteudoDoPost; titulo: string; mensagem: string; seed: number }): Direcao {
  // Lista Editorial só com tópicos ESCRITOS pela cliente (ou pedido explícito de lista); senão o tema decide.
  const pedida = isArquitetura(b.arquitetura) ? b.arquitetura : arquiteturaPeloTema(o.conteudo);
  const listaSemTopicos = pedida === "lista_editorial" && !listaObrigatoria(o.conteudo) && !SINAIS.lista_editorial.test(normalizeText(o.conteudo.mensagem));
  const arquitetura = arquiteturaQueCabe(listaSemTopicos ? arquiteturaPeloTema(o.conteudo) : pedida, o.conteudo);
  const atmosfera = isAtmosfera(b.atmosfera) ? b.atmosfera : atmosferaPeloTema(arquitetura, o.seed);
  const semInvencao = (t: string) => (numerosInventados(t, o.mensagem) ? "" : t);
  const cursiva = frasePronta(semInvencao(b.cursiva).replace(/\*/g, ""), LIMITES_DIRECAO.cursiva);
  // Na Promoção o valor ("20% OFF", "R$ 35") tem bloco próprio: a manchete não o repete.
  const repeteOferta = (t: string) => arquitetura === "promocao_oferta" && /\d\s*%|R\$|\boff\b/i.test(t);
  // Manchete que é só o fim de uma frase ("dos cílios feitos") sem a cursiva que a abria: fragmento.
  const fragmento = (t: string) => !cursiva && /^(d[aoe]s?|n[ao]s?|para|pra|com|e|em|a|o|as|os|que)\s/i.test(t.replace(/\*/g, "").trim());
  // "5 benefícios…" que a cliente não disse (o GPT contou os tópicos dele): a contagem sai da manchete.
  const semContagem = (t: string) => {
    const limpo = numerosInventados(t, o.mensagem) ? t.replace(/^\s*\d+\s+/, "") : t;
    return limpo.charAt(0).toLocaleUpperCase("pt-BR") + limpo.slice(1);
  };
  const serifaBruta = semContagem([semInvencao(b.serifa), o.titulo].find((t) => t && !repeteOferta(t) && !fragmento(t)) || o.titulo.replace(/\s*(com\s+)?\d+\s*%\s*(off|de desconto)?/gi, "").trim() || o.titulo);
  return {
    arquitetura,
    atmosfera,
    cursiva: capitalizarProcedimentos(semTitleCase(cursiva)),
    // "Benefícios do brow lamination" → "Benefícios do Brow Lamination" (nome do procedimento com grafia editorial).
    serifa: comPalavraDestaque(frasePronta(capitalizarProcedimentos(semTitleCase(serifaBruta)), LIMITES_DIRECAO.serifa)),
    kicker: frasePronta(semInvencao(b.kicker).replace(/\*/g, ""), LIMITES_DIRECAO.kicker),
    pilulas: b.pilulas.map(semInvencao).filter(Boolean).slice(0, 4).map((p) => comPalavraDestaque(frasePronta(p, LIMITES_DIRECAO.pilula))),
    diferenciais: b.diferenciais.map(semInvencao).filter(Boolean).slice(0, 3).map((d) => frasePronta(d.replace(/\*/g, ""), LIMITES_DIRECAO.diferencial)),
    tituloBase: o.titulo,
  };
}

// ---------------------------------------------------------------------------
// Especificação pronta para o renderizador (montada em applyDesign)
// ---------------------------------------------------------------------------

export const TAMANHO_KIT = { feed: { W: 1080, H: 1350 }, story: { W: 1080, H: 1920 } } as const;

export interface FotoDaArte {
  url: string;
  /** Centro do recorte (frações da foto em pé). */
  foco: Ponto;
  /** Alvos das setas (só macro/rosto com análise). */
  alvos: Ponto[];
  /** Aproximação efetiva (1 = foto inteira na janela; ver zoomDoKit). */
  zoom?: number;
  /** Pedidos da cliente sobre a foto: posição (x/y), giro, luz, contraste e cor. */
  enquadramento?: PhotoFraming;
  /**
   * Foto de ROSTO (a enviada pela cliente ou a do catálogo analisada como rosto): entra inteira, na
   * proporção dela, num cartão editorial — testa, queixo e laterais preservados, sem texto por cima.
   */
  retrato?: boolean;
  /**
   * Foto inteira na LARGURA (sem cortar as laterais): true = pedido ("mostra as duas sobrancelhas"),
   * false = ela pediu para aproximar; ausente = automático (foto paisagem entra inteira).
   */
  inteira?: boolean;
  /**
   * Composições em degradê: fração da altura da arte para a FOTO (o resto é a área de texto).
   * Ausente = padrão do formato (story ~52%). "desce o degradê"/"mais foto" aumenta.
   */
  divisao?: number;
}

/** Limites e passo da divisão foto × degradê ("mais foto", "meio a meio"). */
export const DIVISAO_FOTO = { story: 0.52, feed: 0.5, min: 0.36, max: 0.68, passo: 0.06 } as const;

export interface EspecEditorial {
  arquitetura: Arquitetura;
  atmosfera: Atmosfera;
  formato: "feed" | "story";
  cursiva: string;
  serifa: string;
  kicker: string;
  subtitulo: string;
  pilulas: string[];
  itens: string[];
  diferenciais: string[];
  /** Selo da oferta ("20% OFF", "R$ 35") ou null. */
  selo: string | null;
  /** Urgência/condição curta da oferta ("Só até sábado"), ou "". */
  urgencia: string;
  cta: string;
  foto: FotoDaArte;
  /** Trio da Agenda/Vitrine (3 fotos distintas quando o catálogo tem ≥ 3). */
  trio: FotoDaArte[];
  /** Composição da arte em retrato (ausente nas especificações antigas = COMPOSICAO_PADRAO). */
  composicao?: ComposicaoRetrato;
}

/** Máximo de benefícios desenhados (o mesmo em toda composição: trocar de estilo não some com nenhum). */
export const MAX_BENEFICIOS = 5;

/** Janela da foto principal de cada arquitetura (px): a MESMA usada no render e no limite de posição/zoom. */
export const JANELA_FOTO: Record<Arquitetura, { feed: { w: number; h: number }; story: { w: number; h: number } }> = {
  educativo_callout: { feed: { w: 1080, h: 840 }, story: { w: 1080, h: 1080 } },
  impacto_lembrete: { feed: { w: 1080, h: 820 }, story: { w: 1080, h: 1240 } },
  // Agenda: a foto principal é o arco do centro do trio.
  agenda_vitrine: { feed: { w: 290, h: 380 }, story: { w: 400, h: 540 } },
  promocao_oferta: { feed: { w: 640, h: 1350 }, story: { w: 1080, h: 1000 } },
  lista_editorial: { feed: { w: 1080, h: 520 }, story: { w: 1080, h: 720 } },
};

/**
 * Janela APROXIMADA da foto em cada composição do retrato (a real depende da altura do texto): serve
 * à folga de posição/zoom ("sobe a foto"). Em todas a foto ocupa 90–100% da largura.
 */
export const JANELA_COMPOSICAO: Record<ComposicaoRetrato, { feed: { w: number; h: number }; story: { w: number; h: number } }> = {
  degrade_imersivo: { feed: { w: 1080, h: 1000 }, story: { w: 1080, h: 1160 } },
  revista_lista: { feed: { w: 972, h: 640 }, story: { w: 972, h: 700 } },
  degrade_invertido: { feed: { w: 1080, h: 800 }, story: { w: 1080, h: 800 } },
  hero_cartao: { feed: { w: 1080, h: 940 }, story: { w: 1080, h: 1180 } },
};

export const janelaDaFoto = (e: Pick<EspecEditorial, "arquitetura" | "formato"> & Partial<Pick<EspecEditorial, "foto" | "composicao">>) =>
  e.foto && fotoEmRetrato({ arquitetura: e.arquitetura, foto: e.foto })
    ? JANELA_COMPOSICAO[e.composicao ?? COMPOSICAO_PADRAO][e.formato]
    : JANELA_FOTO[e.arquitetura][e.formato];

/**
 * A arte mostra a foto principal em RETRATO (uma das COMPOSICOES_RETRATO: rosto livre e texto numa
 * zona editorial separada)? Educativo e Lista sempre (os benefícios nunca caem sobre o rosto);
 * Impacto e Promoção quando a foto é de rosto/da cliente. A Agenda tem o próprio trio.
 */
export function fotoEmRetrato(e: Pick<EspecEditorial, "arquitetura" | "foto">): boolean {
  if (e.arquitetura === "agenda_vitrine") return false;
  return e.arquitetura === "educativo_callout" || e.arquitetura === "lista_editorial" || Boolean(e.foto.retrato);
}

/**
 * Frase do que a arte DESENHOU de benefícios/tópicos (para o resumo do bot nunca afirmar algo que
 * não está na imagem). "" = nenhum benefício na arte.
 */
export function beneficiosDesenhados(e: Pick<EspecEditorial, "arquitetura" | "itens"> | null | undefined): string[] {
  if (!e || !ARQUITETURAS_COM_BENEFICIOS.includes(e.arquitetura)) return [];
  return e.arquitetura === "promocao_oferta" ? e.itens.slice(0, 2) : e.itens.slice(0, MAX_BENEFICIOS);
}

/**
 * Benefícios em GRADE de 2 colunas só com número par (2×1, 2×2): número ímpar vira lista vertical de
 * 1 coluna — nunca um item órfão sozinho na última linha.
 */
export const beneficiosEmGrade = (n: number): boolean => n >= 2 && n % 2 === 0;
