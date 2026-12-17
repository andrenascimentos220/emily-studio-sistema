// Motor de design: aplica regras rígidas (paleta, identidade da marca, limites de texto,
// selo de oferta, estilo de layout e tamanho do logo) a todos os posts antes da renderização
// (lib/render/art.ts). Nenhum ajuste manual: o mesmo spec gera a arte do WhatsApp e a prévia
// do painel.

import { pickNichePhoto, type NicheCategory } from "@/lib/images/niche-photos";
import { escolherFotoEstudio, fotoComFundo, fotoParaCampanha, type FotoEstudio } from "@/lib/design/studio-photos";
import { adaptToBackground, isHexColor, mixColors, tituloLegivel } from "@/lib/design/color";
import {
  badgeText,
  citaTodosOsServicos,
  COPY_RULES,
  SUB_TODOS_CURTO,
  subtituloInformal,
  formatSubtitle,
  formatTitle,
  falaDeTodosOsServicos,
  inventedTimeWords,
  missingServices,
  normalizeText,
  nicheCta,
  overlapWithTitle,
  removerDatasForaDaOferta,
  shortService,
  semPontasSoltas,
  stripBadgeFromTitle,
  subtituloDeVariosServicos,
  subtituloEhLista,
  terminaSolto,
} from "@/lib/design/copy";
import type { ArtFormat } from "@/lib/design/layouts";
import { itensDaArte, LISTA } from "@/lib/design/lista";
import {
  arquiteturaQueCabe, capitalizarProcedimentos, COMPOSICAO_PADRAO, kickerSemRepetir, comPalavraDestaque, direcaoPadrao, fotoDaArquitetura, frasePronta, kitEditorialAtivo,
  LIMITES_DIRECAO, TAMANHO_KIT, trioDeFotos, zoomDoKit, type ConteudoDoPost, type Direcao, type EspecEditorial, type FotoComAnalise,
} from "@/lib/design/kit";
import { resolvePalette, type ResolvedPalette } from "@/lib/design/palettes";
import { ehPostDeCurso, generoBlackFriday } from "@/lib/design/caption";
import { campanhaDoPedido, citaCampanha, infoDaCampanha, isSazonal, paletaSazonal, type Sazonal } from "@/lib/design/seasonal";
import {
  clampComposicao,
  clampFraming,
  clampLogoScale,
  isLayoutStyle,
  pickLayoutStyle,
  type BrandPalette,
  type LayoutStyle,
  type PaletaVariante,
  type PhotoFraming,
} from "@/lib/design/styles";

export { COPY_RULES } from "@/lib/design/copy";
export { NICHE_PALETTES } from "@/lib/design/palettes";
export { detectFormat, type ArtFormat } from "@/lib/design/layouts";
export { LAYOUT_STYLES, type LayoutStyle } from "@/lib/design/styles";

/** Dimensões de cada formato (px). */
export const FORMAT_SIZE: Record<ArtFormat, { width: number; height: number }> = {
  feed: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
};

/** Identidade visual do negócio (perfil da marca do painel). */
export interface BrandIdentity {
  /** Paleta por função definida no painel (null = paleta do nicho). */
  paleta?: BrandPalette | null;
  /**
   * Variações de fundo da paleta da marca (claro, escuro, rosado), a 1ª = a principal. Ausente =
   * a marca tem uma paleta só.
   */
  variantesPaleta?: PaletaVariante[] | null;
  /** URL pública do logotipo (PNG transparente de preferência). */
  logoUrl?: string | null;
  /** @ do Instagram, com ou sem "@". */
  instaName?: string | null;
  /** Nome da marca ("Emily Matos Studio"): usado quando não há logo. */
  nomeMarca?: string | null;
  /** Tamanho padrão do logo definido no painel. */
  logoScale?: number | null;
  /** Estilo padrão das artes ("auto" = alterna entre o rodízio do painel, os preferidos do perfil, ou todos). */
  layoutPadrao?: LayoutStyle | "auto" | null;
  /** Estilos que mais combinam com o perfil do Instagram (aba "Analisar Perfil"). */
  layoutsPreferidos?: LayoutStyle[] | null;
  /** Cidade/bairro (vai na legenda). */
  cidade?: string | null;
  /** WhatsApp/telefone de contato (vai na legenda). */
  telefone?: string | null;
  /** Botão preferido do estúdio (briefing do painel); null = variar pelas opções do nicho. */
  ctaPadrao?: string | null;
  /** Composição das referências de estilo do painel para cada estilo (a 1ª arte de um estilo usa esta). */
  composicoesPreferidas?: Partial<Record<LayoutStyle, number>> | null;
  /** Fotos reais do estúdio (aba "Fotos do estúdio"): vêm antes do banco genérico do nicho. */
  fotosEstudio?: FotoEstudio[] | null;
}

export interface DesignInput {
  nicho: string;
  categoria_imagem?: string;
  texto_destaque: string;
  /** Subtítulo sugerido para a arte (curto); se ausente, usa acao_promocional. */
  subtitulo?: string;
  /** Tópicos de um post educativo/lista ("5 benefícios"): 2+ itens = layout Editorial List. */
  itens?: string[];
  /** Direção de arte do Kit Editorial (RENDER_ENGINE=takumi), escolhida pelo Diretor de Arte. */
  direcao?: Direcao;
  acao_promocional: string;
  /** Serviços citados pelo cliente (todos precisam aparecer na arte). */
  servicos?: string[];
  /** Selo de oferta sugerido ("20% OFF", "R$ 35"); validado contra a mensagem. */
  selo?: string;
  /**
   * Mensagem original do cliente (texto ou transcrição), para barrar datas/valores inventados.
   * Deve chegar SEM o trecho do dia de postar (lib/design/copy semMomentoDePostagem).
   */
  mensagem_original?: string;
  /** Dia/momento em que a cliente quer publicar ("segunda-feira"): nunca vai para a arte. */
  diaDePostar?: string | null;
  formato?: ArtFormat;
  /** Semente da rotação de fotos e do estilo automático. */
  fotoSeed?: number;
  /** Foto própria do cliente (URL pública): substitui o banco de fotos do nicho. */
  fotoUrl?: string;
  /**
   * De onde vem a foto quando não é a da cliente: "estudio" = fotoUrl é uma foto do estúdio já
   * escolhida ("troca a foto"); "generica" = banco do nicho (as do estúdio já rodaram); ausente =
   * automático (foto do estúdio compatível com o tema pela semente, senão o banco do nicho).
   */
  fotoFonte?: "estudio" | "generica";
  /** Estilo da arte; ausente = padrão da marca ou rotação automática. */
  layoutStyle?: LayoutStyle;
  /** Composição dentro do estilo (lib/design/styles COMPOSICOES); ausente = a clássica (0). */
  composicao?: number;
  /** Semente estável do post para variações finas (texto do botão); ausente = a clássica. */
  variacao?: number;
  /** Índice da variação de fundo da paleta da marca; ausente = a principal (a do painel). */
  variantePaleta?: number;
  /** Tamanho do logo (1.0 a 3.0); ausente = padrão da marca (1.8). */
  logoScale?: number;
  /** Cor de fundo pedida pelo cliente (#RRGGBB); ausente = fundo da paleta. */
  corFundo?: string;
  /** Cor de destaque pedida (#RRGGBB: selo, botão, detalhes); ajustada ao fundo para o contraste. */
  corDestaque?: string;
  /** Cor do título pedida (#RRGGBB); ajustada ao fundo para o contraste. */
  corTitulo?: string;
  /** Cor dos textos secundários (subtítulo, @) pedida (#RRGGBB); ajustada ao fundo. */
  corTexto?: string;
  /** Texto do botão (CTA) pedido pelo cliente; ausente/ inválido = CTA do nicho. */
  cta?: string;
  /** Zoom e parte da foto em evidência; ausente = preenche a área com foco automático. */
  enquadramento?: Partial<PhotoFraming> | null;
  /** O texto da arte foi escrito/editado a pedido da cliente: nunca é trocado pelo nome do serviço. */
  textoEditado?: boolean;
  /** Cores que a cliente escolheu explicitamente (hex dito, "mais claro"): desenhadas como pedidas. */
  coresExatas?: CorExata[];
  /** Elementos que a cliente pediu para esconder. */
  ocultar?: ElementoOcultavel[];
  /** Foto inteira na largura ("mostra as duas sobrancelhas"): true; false = ela pediu para aproximar. */
  fotoInteira?: boolean;
  /** Composições em degradê: fração da altura para a foto ("mais foto", "meio a meio"); ausente = padrão. */
  divisaoFoto?: number;
  /** Escala do texto da arte (título e subtítulo): 1 = padrão; de ESCALA_TEXTO.min a .max. */
  escalaTexto?: number;
  /** Escala só do nome do curso em script (Campanha Pro): 1 = padrão. */
  escalaScript?: number;
  /** Blocos do Campanha Pro que a cliente editou/limpou (entram como ela disse; vazio não volta por fallback). */
  campanhaEditada?: readonly string[];
  /** Campanha sazonal (Natal, Dia das Mães…): a paleta da data no lugar da paleta da marca. */
  sazonal?: Sazonal | null;
  // Campanha Pro: campos estruturados preenchidos SÓ quando a cliente citou (o motor confere de
  // novo contra a mensagem original — nada inventado chega à arte).
  /** Complemento curto em script elegante ("das Formações"). */
  titulo_script?: string;
  /** Até 2 ofertas: nome + destaque numérico ("Formação VIP" / "50% DE DESCONTO"). */
  ofertas?: OfertaCampanha[];
  /** Modalidade ("VIP ou Turma"). */
  modalidade?: string;
  /** Agenda ("Datas combinadas comigo"). */
  detalhe_agenda?: string;
  /** Urgência ("Só para esta semana"). */
  urgencia?: string;
  /** Bônus/diferencial ("Inclui apostila e certificado"). */
  bonus?: string;
  /** Local e/ou horário ("09h às 18h · Centro"). */
  local_horario?: string;
}

export interface OfertaCampanha {
  nome: string;
  destaque: string;
}

/** Blocos do Campanha Pro já conferidos (vazio = o layout se adapta com respiro, sem inventar). */
export interface CampanhaSpec {
  /** Linha discreta de campanha (o nome da data, se houver). */
  kicker: string | null;
  /** Manchete do pôster quando difere do título ("BLACK FRIDAY" de "BLACK FRIDAY CURSO DE …"); null = o título. */
  titulo: string | null;
  tituloScript: string | null;
  /** 1 ou 2 cards: o número gigante ("50%", "R$ 297") + o complemento ("DE DESCONTO"). */
  ofertas: { nome: string; numero: string; complemento: string }[];
  modalidade: string | null;
  agenda: string | null;
  urgencia: string | null;
  /** Bônus/diferencial em faixa na base (troféu). */
  bonus: string | null;
  /** Local/horário com pin ou relógio. */
  local: string | null;
}

/** Papéis de cor que a cliente pode fixar exatamente. */
export type CorExata = "titulo" | "texto" | "destaque";
/** Elementos que podem ser escondidos (sem posicionamento livre). */
/** selo da oferta, botão (CTA) e a etiqueta acima da manchete (kicker: "• DESIGN DE SOBRANCELHAS"). */
export type ElementoOcultavel = "selo" | "botao" | "kicker";
/** Limites do "aumenta/diminui o texto". */
export const ESCALA_TEXTO = { min: 0.8, max: 1.25, passo: 0.1 } as const;

/** Limites do "aumenta o nome do curso" (só o complemento em script do Campanha Pro). */
export const ESCALA_SCRIPT = { min: 0.8, max: 1.75, passo: 0.25 } as const;

export function clampEscalaScript(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 1;
  return Math.round(Math.min(ESCALA_SCRIPT.max, Math.max(ESCALA_SCRIPT.min, n)) * 100) / 100;
}

export function clampEscalaTexto(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 1;
  return Math.round(Math.min(ESCALA_TEXTO.max, Math.max(ESCALA_TEXTO.min, n)) * 100) / 100;
}

export interface DesignSpec {
  categoria: NicheCategory;
  formato: ArtFormat;
  width: number;
  height: number;
  layoutStyle: LayoutStyle;
  /** Composição dentro do estilo (0 = clássica). */
  composicao: number;
  paleta: ResolvedPalette;
  /** Variação da paleta da marca usada (null = a principal ou paleta sem variações). */
  variante: PaletaVariante | null;
  /** Tema derivado do fundo: textos claros sobre fundo escuro, ou o contrário. */
  tema: "escuro" | "claro";
  /** Título final, em caixa alta. */
  titulo: string;
  /** Subtítulo final, sempre diferente do título. */
  subtitulo: string;
  /** Tópicos curtos do Editorial List (2 a 5; [] nos outros estilos). */
  itens: string[];
  /** Arte no Kit Editorial (motor Takumi); null = layouts antigos (motor desligado). */
  editorial: EspecEditorial | null;
  /** Nome da paleta temática ativa (campanha sazonal: "Pinheiro & Dourado"), que sobrepõe a atmosfera no rótulo. */
  temaPaleta: string | null;
  /** Selo de oferta ("20% OFF", "R$ 35") ou null. */
  badge: string | null;
  cta: string;
  fotoUrl: string;
  fotoPropria: boolean;
  /** A foto é uma das fotos reais do estúdio (painel), não do banco genérico. */
  fotoEstudio: boolean;
  /** A foto é um PNG recortado (fundo transparente): o Campanha Pro destaca a pessoa sem caixa. */
  fotoSemFundo: boolean;
  /** Blocos do Campanha Pro (null nos outros estilos). */
  campanha: CampanhaSpec | null;
  /** Cor do título pedida pela cliente (hex cru, antes do ajuste ao fundo da paleta): o Campanha Pro a aplica no fundo escuro. */
  corTituloPedida: string | null;
  logoUrl: string | null;
  logoScale: number;
  /** Zoom e foco da foto (aplicados no recorte, sem mudar o layout). */
  enquadramento: PhotoFraming;
  /** @ do Instagram da marca, ou null. */
  handle: string | null;
  nomeMarca: string | null;
  cidade: string | null;
  telefone: string | null;
  /** Cores desenhadas exatamente como a cliente pediu (os layouts não as reajustam). */
  coresExatas: CorExata[];
  /** Escala do título/subtítulo (1 = padrão). */
  escalaTexto: number;
  /** Escala do nome do curso em script do Campanha Pro (1 = padrão). */
  escalaScript: number;
  /** Correções aplicadas (para log). */
  ajustes: string[];
}

function normalizeHandle(insta: string | null | undefined): string | null {
  const h = insta?.trim().replace(/^@+/, "");
  return h ? `@${h}` : null;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function applyDesign(input: DesignInput, brand: BrandIdentity = {}): DesignSpec {
  const ajustes: string[] = [];
  const sazonal = isSazonal(input.sazonal) ? input.sazonal : null;
  const varianteMarca = varianteDaPaleta(brand, input.variantePaleta);
  // Campanha sazonal: a paleta da data (ou o fundo da marca com o acento da data) só neste post.
  const variante = sazonal ? null : varianteMarca;
  const paletaBase = sazonal ? paletaSazonal(sazonal, varianteMarca?.paleta ?? brand.paleta) : variante?.paleta ?? brand.paleta;
  let paleta = resolvePalette(input.categoria_imagem, input.nicho, paletaBase);
  if (sazonal) ajustes.push(`campanha sazonal: ${infoDaCampanha(sazonal).nome} (${sazonal.modo === "tema" ? "paleta da data" : "marca + acento da data"})`);
  const seed = input.fotoSeed ?? 0;
  // Post educativo com 2+ tópicos e sem estilo escolhido: Editorial List (os outros não comportam a lista).
  const itensPedidos = itensDaArte(input.itens);
  const layoutStyle = isLayoutStyle(input.layoutStyle)
    ? input.layoutStyle
    : itensPedidos.length >= LISTA.minItens
      ? "lista"
      : pickLayoutStyle(brand.layoutPadrao ?? "auto", seed, brand.layoutsPreferidos ?? []);
  const itens = layoutStyle === "lista" ? itensPedidos : [];
  if (itensPedidos.length && layoutStyle !== "lista") ajustes.push(`${itensPedidos.length} tópicos fora do Editorial List (o estilo ${layoutStyle} não desenha lista)`);
  const composicao = clampComposicao(layoutStyle, input.composicao);
  // Cor REAL atrás do texto (no Editorial com foto inteira, o véu escuro do degradê): é contra
  // ela que a cor pedida para o título/texto é ajustada — um rosa suave não escurece à toa.
  const atrasDoTexto = () =>
    fundoAtrasDoTexto({ layoutStyle, composicao, tema: luminance(paleta.fundo) < 0.45 ? "escuro" : "claro", paleta });
  if (isHexColor(input.corFundo) && input.corFundo.toUpperCase() !== paleta.fundo) {
    // Fundo pedido pelo cliente: as cores da marca mantêm o tom, ajustadas para o contraste.
    const fundo = input.corFundo.toUpperCase();
    paleta = {
      ...paleta,
      fundo,
      // Título é texto grande: 3.2:1 mantendo a matiz (um rosa continua rosa no fundo branco).
      destaque: adaptToBackground(paleta.destaque, fundo),
    };
    const leitura = atrasDoTexto();
    paleta = { ...paleta, titulo: tituloLegivel(paleta.titulo, leitura), texto: adaptToBackground(paleta.texto, leitura) };
    ajustes.push(`fundo pedido pelo cliente: ${fundo}`);
  }
  if (isHexColor(input.corDestaque)) {
    const destaque = adaptToBackground(input.corDestaque.toUpperCase(), paleta.fundo);
    if (destaque !== paleta.destaque) {
      paleta = { ...paleta, destaque };
      ajustes.push(`destaque pedido pelo cliente: ${input.corDestaque.toUpperCase()}${destaque !== input.corDestaque.toUpperCase() ? ` → ${destaque} (contraste)` : ""}`);
    }
  }
  const exatas = (input.coresExatas ?? []).filter((c): c is CorExata => c === "titulo" || c === "texto" || c === "destaque");
  if (exatas.includes("destaque") && isHexColor(input.corDestaque)) paleta = { ...paleta, destaque: input.corDestaque.toUpperCase() };
  for (const [papel, cor] of [["titulo", input.corTitulo], ["texto", input.corTexto]] as const) {
    if (!isHexColor(cor)) continue;
    // Cor escolhida pela cliente (hex dito, "mais claro"): fica como ela pediu — o aviso de leitura
    // vai na mensagem, não um tom que ela não escolheu.
    if (exatas.includes(papel)) {
      paleta = { ...paleta, [papel]: cor.toUpperCase() };
      ajustes.push(`cor do ${papel} pedida (exata): ${cor.toUpperCase()}`);
      continue;
    }
    const leitura = atrasDoTexto();
    const ajustada = papel === "titulo" ? tituloLegivel(cor.toUpperCase(), leitura) : adaptToBackground(cor.toUpperCase(), leitura);
    paleta = { ...paleta, [papel]: ajustada };
    ajustes.push(`cor do ${papel} pedida: ${cor.toUpperCase()}${ajustada !== cor.toUpperCase() ? ` → ${ajustada} (contraste)` : ""}`);
  }
  const { categoria } = paleta;
  const formato = input.formato ?? "feed";

  // Selo de oferta: só valores ditos pelo cliente.
  const badge = badgeText(input.selo, input.acao_promocional, input.mensagem_original);
  if (input.selo && input.selo.trim() && badge !== input.selo.trim().toLocaleUpperCase("pt-BR")) {
    ajustes.push(`selo ajustado: "${input.selo}" → "${badge ?? "sem selo"}"`);
  }

  // Datas na arte só se forem condição da oferta: o dia de POSTAR ("post pra segunda") e datas
  // inventadas saem do título e do subtítulo (a mensagem já chega sem o trecho de postagem).
  const mensagemOferta = input.mensagem_original;
  const semDataSolta = (t: string) => (mensagemOferta ? removerDatasForaDaOferta(t, mensagemOferta, input.diaDePostar) : t);
  const tituloLimpo = semDataSolta(input.texto_destaque);
  if (mensagemOferta && tituloLimpo !== input.texto_destaque.trim() && tituloLimpo.split(" ").length >= 2) {
    ajustes.push(`data fora da oferta tirada do título ("${input.texto_destaque}")`);
  }
  const limitesTitulo = layoutStyle === "lista" ? { palavras: LISTA.tituloMaxPalavras, caracteres: LISTA.tituloMaxCaracteres } : undefined;
  const tituloBruto = formatTitle(tituloLimpo.split(" ").length >= 2 ? tituloLimpo : input.texto_destaque, limitesTitulo);
  const titulo = tituloDeFormacao(stripBadgeFromTitle(tituloBruto, badge), input);
  if (titulo !== input.texto_destaque.trim().toLocaleUpperCase("pt-BR")) {
    ajustes.push(`título ajustado: "${input.texto_destaque}" → "${titulo}"`);
  }
  if (mensagemOferta) {
    const inventadas = inventedTimeWords(titulo, mensagemOferta);
    if (inventadas.length) {
      ajustes.push(`ATENÇÃO: título cita data que o cliente não disse (${inventadas.join(", ")})`);
    }
  }

  const subCandidato = input.subtitulo || input.acao_promocional;
  const subLimpo = semDataSolta(subCandidato);
  const sub = formatSubtitle(
    subLimpo.split(" ").length >= 2 ? subLimpo : subCandidato,
    titulo,
    categoria,
    input.mensagem_original,
  );
  if (sub.origem === "tagline") ajustes.push(`subtítulo trocado pela frase do nicho (${sub.motivo})`);

  // Todos os serviços citados precisam aparecer na arte — até 2 (combo). Com 3+ serviços ou
  // "todos os procedimentos", a arte leva uma frase curta e a lista completa vai para a legenda.
  const servicos = (input.servicos ?? []).filter((s) => s.trim());
  const todos = servicos.length >= 3 || (input.mensagem_original ? falaDeTodosOsServicos(input.mensagem_original) : false);
  if (!input.textoEditado && subtituloEhLista(sub.texto, servicos)) {
    const novo = subtituloDeVariosServicos(Boolean(badge || input.acao_promocional?.trim()), categoria);
    ajustes.push(`subtítulo em lista de serviços ("${sub.texto}") → "${novo}"`);
    sub.texto = novo;
    sub.origem = "gpt";
  }
  // Tom de revista: "descontos especiais para todas as meninas" sai; e "todos os procedimentos" pedido
  // explicitamente aparece na arte (curto), se o título e o subtítulo não dizem isso.
  const temOferta = Boolean(badge || input.acao_promocional?.trim());
  const pediuTodos = Boolean(input.mensagem_original && falaDeTodosOsServicos(input.mensagem_original));
  if (!input.textoEditado && (subtituloInformal(sub.texto) || (pediuTodos && !citaTodosOsServicos(`${titulo} ${sub.texto}`)))) {
    const novo = pediuTodos || servicos.length >= 3 ? subtituloDeVariosServicos(temOferta, categoria) : formatSubtitle("", titulo, categoria, input.mensagem_original).texto;
    ajustes.push(`subtítulo editorial ("${sub.texto}") → "${novo}"`);
    sub.texto = novo;
    sub.origem = pediuTodos || servicos.length >= 3 ? "gpt" : "tagline";
  }
  // Voz de FORMAÇÃO em post de curso: chamada de atendimento ("Transforme seu olhar") sai do
  // subtítulo; subtítulo genérico ("Aproveite a promoção especial de Black Friday") vira concreto.
  const curso = ehPostDeCurso({ ...input, texto_destaque: titulo });
  const chamadaCliente = curso && CHAMADA_DE_ATENDIMENTO.test(normalizeText(sub.texto)) && !(input.mensagem_original && CHAMADA_DE_ATENDIMENTO.test(normalizeText(input.mensagem_original)));
  // Em post de curso, abrir com "Aproveite…" também é genérico (o subtítulo diz a formação).
  if (chamadaCliente || SUBTITULO_GENERICO.test(normalizeText(sub.texto)) || (curso && /^aproveite\b/.test(normalizeText(sub.texto)))) {
    const novo = curso ? "Formação profissional" : formatSubtitle("", titulo, categoria, input.mensagem_original).texto;
    ajustes.push(`subtítulo ${chamadaCliente ? "de atendimento num post de curso" : "genérico"} ("${sub.texto}") → "${novo}"`);
    sub.texto = novo;
    sub.origem = curso ? "gpt" : "tagline";
  }
  // "Vagas limitadas"/"Últimas vagas" que a cliente não disse ("Até dia 01/10" é só a validade): sai do subtítulo.
  const msgNorm = normalizeText(input.mensagem_original ?? "");
  if (!input.textoEditado && input.mensagem_original && VAGAS_INVENTADAS.test(normalizeText(sub.texto)) && !/\bvagas?\b/.test(msgNorm)) {
    const limpo = sub.texto.split(/\s*[·•|–—,]\s*/).filter((p) => !VAGAS_INVENTADAS.test(normalizeText(p))).join(" · ").trim();
    const novo = limpo.split(/\s+/).length >= 2 ? limpo : curso ? "Formação profissional" : formatSubtitle("", titulo, categoria, input.mensagem_original).texto;
    ajustes.push(`subtítulo com vagas que a cliente não disse ("${sub.texto}") → "${novo}"`);
    sub.texto = novo;
  }
  sub.texto = generoBlackFriday(sub.texto);
  const faltando = todos ? [] : missingServices(servicos, titulo, sub.texto);
  // Só para posts com 2 serviços (combo) ou quando o subtítulo virou a frase genérica do nicho:
  // nunca troca um subtítulo criativo de um serviço só, nem um texto que a cliente editou.
  if (faltando.length && !input.textoEditado && (servicos.length >= 2 || sub.origem === "tagline")) {
    const novo = servicos.map(shortService).join(" + ");
    ajustes.push(`serviço ausente da arte (${faltando.join(", ")}): subtítulo → "${novo}"`);
    sub.texto = novo;
  }

  // Campanha comemorativa (Natal, Dia das Mães…): a data é o TEMA e aparece na arte — se o título
  // e o subtítulo não a citam, o subtítulo ganha a chamada da data.
  const campanha = sazonal ?? (input.mensagem_original ? campanhaDoPedido(input.mensagem_original) : null);
  if (campanha && !input.textoEditado && !citaCampanha(`${titulo} ${sub.texto}`, campanha)) {
    const info = infoDaCampanha(campanha);
    // Junto do subtítulo vai só o nome da data ("Natal · Somente neste sábado"): cabe numa linha.
    // "Todos os procedimentos com condição especial" não cabe junto da data: vai a versão curta.
    const base = falaDeTodosOsServicos(sub.texto) && `${info.nome} · ${sub.texto}`.length > COPY_RULES.subtituloMaxCaracteres ? SUB_TODOS_CURTO : sub.texto;
    const junto = `${info.nome} · ${base}`;
    sub.texto = sub.origem === "tagline" || junto.length > COPY_RULES.subtituloMaxCaracteres ? info.chamada : junto;
    ajustes.push(`campanha de ${info.nome}: data no subtítulo`);
  }

  const logoScale = clampLogoScale(input.logoScale ?? brand.logoScale ?? undefined);
  const logoUrl = brand.logoUrl?.trim() || null;
  const handle = normalizeHandle(brand.instaName);
  if (!logoUrl) ajustes.push("marca sem logo: a arte assina com o nome/@ da marca");
  if (paleta.origem === "marca" && !sazonal) ajustes.push("paleta da marca (painel)");

  // Foto: a da cliente; senão a do estúdio (escolhida, ou compatível com o tema pela semente);
  // senão o banco curado do nicho.
  const fotoDoEstudio = input.fotoUrl && input.fotoFonte === "estudio";
  // Campanha Pro: retrato da profissional (recortado primeiro) ou foto de Cursos, antes do tema.
  const estudio = input.fotoUrl || input.fotoFonte === "generica"
    ? null
    : layoutStyle === "campanha"
      ? fotoParaCampanha(brand.fotosEstudio, input, seed, brand.nomeMarca) ?? escolherFotoEstudio(brand.fotosEstudio, input, seed, brand.nomeMarca)
      : fotoComFundo(brand.fotosEstudio, input, seed, brand.nomeMarca);
  if (estudio) ajustes.push(`foto real do estúdio (painel)${estudio.semFundo ? ", recortada" : ""}`);
  const fotoSemFundo = Boolean(estudio?.semFundo || (fotoDoEstudio && brand.fotosEstudio?.find((f) => f.url === input.fotoUrl)?.semFundo));
  // "Tira o selo / o 30%" no Campanha Pro esconde os cards de oferta (são o selo do pôster).
  const semSelo = Boolean(input.ocultar?.includes("selo"));
  const campanhaSpec = layoutStyle === "campanha"
    ? blocosDaCampanha(semSelo ? { ...input, ofertas: [] } : input, semSelo ? null : badge, campanha ? infoDaCampanha(campanha).nome : null, ajustes, titulo)
    : null;

  const size = FORMAT_SIZE[formato];
  const fotoBase = input.fotoUrl || estudio?.url || pickNichePhoto(categoria, seed);
  const ctaFinal = input.ocultar?.includes("botao") ? "" : (ctaText(input.cta) ?? (curso ? "GARANTA SUA VAGA" : null) ?? ctaText(brand.ctaPadrao) ?? nicheCta(categoria, input.variacao));
  // Kit Editorial ligado: SÓ as arquiteturas novas (os layouts antigos ficam dormentes).
  const editorial = kitEditorialAtivo()
    ? especEditorial(input, brand, { subtitulo: sub.texto, badge: input.ocultar?.includes("selo") ? null : badge, cta: ctaFinal, fotoBase, seed, formato, fotoPropria: Boolean(input.fotoUrl) && !fotoDoEstudio })
    : null;
  if (editorial) ajustes.push(`Kit Editorial: ${editorial.arquitetura} · ${editorial.atmosfera}`);
  const tamanho = editorial ? TAMANHO_KIT[formato] : null;
  return {
    categoria,
    formato,
    width: tamanho?.W ?? size.width,
    height: tamanho?.H ?? size.height,
    layoutStyle,
    composicao,
    paleta,
    variante,
    tema: luminance(paleta.fundo) < 0.45 ? "escuro" : "claro",
    titulo,
    subtitulo: sub.texto,
    itens,
    editorial,
    temaPaleta: sazonal ? infoDaCampanha(sazonal).nomePaleta : null,
    badge: input.ocultar?.includes("selo") ? null : badge,
    // Botão escondido = "" (os layouts não desenham a pílula).
    // Curso/formação: a chamada é garantir a vaga (nunca "agende agora", que é de atendimento).
    cta: ctaFinal,
    fotoUrl: editorial?.foto.url ?? fotoBase,
    fotoPropria: Boolean(input.fotoUrl) && !fotoDoEstudio,
    fotoEstudio: Boolean(fotoDoEstudio || estudio),
    fotoSemFundo,
    campanha: campanhaSpec,
    corTituloPedida: isHexColor(input.corTitulo) ? input.corTitulo.toUpperCase() : null,
    logoUrl,
    logoScale,
    enquadramento: clampFraming(input.enquadramento),
    handle,
    nomeMarca: brand.nomeMarca?.trim() || null,
    cidade: brand.cidade?.trim() || null,
    telefone: brand.telefone?.trim() || null,
    coresExatas: exatas,
    escalaTexto: clampEscalaTexto(input.escalaTexto),
    escalaScript: clampEscalaScript(input.escalaScript),
    ajustes,
  };
}

/** Chamadas de atendimento para a cliente final — fora de lugar num post de curso/formação. */
const CHAMADA_DE_ATENDIMENTO = /\b(transform\w*|realc\w*|renov\w*|valoriz\w*) (o |a )?(seu|sua|teu|tua) (olhar|rosto|sorriso|visual|beleza|autoestima)\b|\b(transform\w*|realc\w*) (de )?olhares\b/;
/** Escassez de vagas inventada ("Vagas limitadas", "Últimas vagas", "Turmas reduzidas"). */
const VAGAS_INVENTADAS = /\b(vagas? limitadas?|ultimas vagas|poucas vagas|turmas? reduzidas?|vagas? restantes)\b/;
/** Subtítulo que não diz nada ("Aproveite a promoção especial de Black Friday"). */
const SUBTITULO_GENERICO = /^aproveite (a |essa |esta |nossa |nesta |na )?(super )?(promocao|oferta|black friday|desconto|condicao)( especial)?( de black friday| da black friday)?$/;

/**
 * Título de post de curso sem chamada de atendimento: "Extensão de Cílios: Transforme seu Olhar"
 * → "EXTENSÃO DE CÍLIOS" (a parte do curso fica). Se a cliente ditou a frase, fica como ela disse.
 * Sempre com "Black Friday" no feminino.
 */
function tituloDeFormacao(titulo: string, input: DesignInput): string {
  const t = generoBlackFriday(titulo);
  if (!ehPostDeCurso({ ...input, texto_destaque: t })) return t;
  if (input.mensagem_original && CHAMADA_DE_ATENDIMENTO.test(normalizeText(input.mensagem_original))) return t;
  const partes = t.split(/\s*[:–—|-]\s*/);
  const limpo = partes.filter((p) => !CHAMADA_DE_ATENDIMENTO.test(normalizeText(p))).join(" ").trim();
  if (limpo.length >= 4) return limpo;
  // O título era SÓ a chamada ("TRANSFORME SEU OLHAR"): volta o nome do curso/serviço do post.
  const curso = (input.servicos ?? []).find((s) => s.trim());
  return curso ? formatTitle(curso) : t;
}

// ---------------------------------------------------------------------------
// Campanha Pro: blocos estruturados, só com o que a cliente disse
// ---------------------------------------------------------------------------

const PALAVRAS_LIVRES = new Set(["para", "pra", "com", "comigo", "voce", "voces", "esta", "essa", "este", "esse", "nossa", "nosso", "seu", "sua", "todos", "todas", "mais", "somente", "apenas", "desconto", "off"]);
const radical = (w: string) => w.slice(0, 5);

/**
 * O texto do bloco foi dito pela cliente? Todo número tem de estar na mensagem e pelo menos metade
 * das palavras próprias (radicais de 5 letras) também. Sem mensagem (prévia do painel) = aceita.
 */
export function citadoPelaCliente(texto: string, mensagem: string | undefined): boolean {
  if (!texto.trim()) return false;
  if (!mensagem) return true;
  const m = normalizeText(mensagem);
  const numeros = texto.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const msgSemEspaco = m.replace(/\s+/g, "");
  // "09h" e "9h" são o mesmo número (zeros à esquerda não contam).
  const semZero = (n: string) => n.replace(/[.,]00$/, "").replace(/^0+(?=\d)/, "");
  if (numeros.some((n) => !msgSemEspaco.includes(semZero(n)))) return false;
  const palavrasMsg = m.split(" ").filter((w) => w.length >= 3);
  // A MESMA palavra (aceita plural/singular e flexão curta): "formações" ≠ "formas".
  const mesma = (a: string, b: string) => a === b || ((a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2) ||
    (radical(a) === radical(b) && Math.abs(a.length - b.length) <= 2);
  const proprias = normalizeText(texto).split(" ").filter((w) => w.length >= 4 && !/^\d/.test(w) && !PALAVRAS_LIVRES.has(w));
  if (!proprias.length) return numeros.length > 0 || normalizeText(texto).split(" ").some((w) => w.length >= 3 && palavrasMsg.includes(w));
  return proprias.filter((p) => palavrasMsg.some((w) => mesma(p, w))).length >= Math.ceil(proprias.length / 2);
}

/** "50% DE DESCONTO" → { numero: "50%", complemento: "DE DESCONTO" }; "POR R$ 297" → "R$ 297" / "POR". */
export function separarDestaque(destaque: string): { numero: string; complemento: string } {
  const t = destaque.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
  const m = /(R\$\s?\d[\d.,]*|\d{1,3}\s?%(?:\s?OFF)?|\d+[\d.,]*)/.exec(t);
  if (!m) return { numero: t, complemento: "" };
  const off = /OFF$/.test(m[1]);
  const numero = m[1].replace(/\s?OFF$/, "").replace(/\s+(?=%)/, "");
  const resto = `${t.slice(0, m.index)} ${t.slice(m.index + m[1].length)}`.replace(/\s+/g, " ").trim();
  return { numero, complemento: off && !resto ? "OFF" : resto };
}

const curtoCampanha = (t: string | undefined, max: number) => {
  const s = (t ?? "").trim().replace(/\s+/g, " ");
  return s.length > max ? s.slice(0, max).replace(/\s+\S*$/, "") : s;
};

/**
 * Complemento em script tirado das PALAVRAS DA CLIENTE: "Black Friday das formações: …" com o
 * título "Black Friday" → "das Formações". null se a mensagem não tem esse complemento logo após o título.
 */
export function scriptDaMensagem(titulo: string | undefined, mensagem: string | undefined): string | null {
  const palavras = (titulo ?? "").trim().split(/\s+/).filter(Boolean);
  if (!mensagem || !palavras.length) return null;
  const esc = palavras.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  // Só um complemento de UMA palavra que fecha a frase ("das formações:"), nunca "de extensão de cílios".
  const m = new RegExp(`${esc}\\s+(d[aeo]s?)\\s+(\\p{L}{3,})(?=\\s*(?:[:,.!;–—-]|$))`, "iu").exec(mensagem);
  if (!m) return null;
  const nome = m[2];
  return `${m[1].toLocaleLowerCase("pt-BR")} ${nome.charAt(0).toLocaleUpperCase("pt-BR")}${nome.slice(1).toLocaleLowerCase("pt-BR")}`;
}

const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "com", "para", "na", "no"]);

/**
 * Manchete de verdade no pôster da data: "BLACK FRIDAY CURSO DE EXTENSÃO DE CÍLIOS" → manchete
 * "BLACK FRIDAY" + complemento curto em script ("Extensão de Cílios"; sem "Curso de" se não couber).
 * null = o título não começa com o nome da data (ou é só ele).
 */
export function mancheteDaData(titulo: string, nomeDaData: string | null): { titulo: string; script: string | null } | null {
  if (!nomeDaData || !titulo) return null;
  const nome = nomeDaData.trim().split(/\s+/);
  const palavras = titulo.trim().split(/\s+/);
  if (palavras.length <= nome.length || normalizeText(palavras.slice(0, nome.length).join(" ")) !== normalizeText(nome.join(" "))) return null;
  const resto = palavras.slice(nome.length).join(" ").replace(/^[\s:–—\-|·,]+/, "").trim();
  if (!resto) return null;
  const capitalizar = (t: string) => t.toLocaleLowerCase("pt-BR").split(/\s+/)
    .map((w, i) => (w === "vip" ? "VIP" : i > 0 && MINUSCULAS.has(w) ? w : w.charAt(0).toLocaleUpperCase("pt-BR") + w.slice(1))).join(" ");
  let script = capitalizar(resto);
  if (script.length > 24) script = script.replace(/^(curso|formação|formacao|turma)\s+(de|em|do|da)\s+/i, "");
  return { titulo: nomeDaData.toLocaleUpperCase("pt-BR"), script: script.length <= 24 ? script : null };
}

/** Limite de caracteres do bônus (2 linhas curtas na faixa; nunca corta "…todo material incluso"). */
export const MAX_BONUS = 56;

/** Campos do Campanha Pro que a cliente pode editar/limpar um a um ("tira o até dia 01/10"). */
export const CAMPOS_CAMPANHA = ["titulo_script", "modalidade", "detalhe_agenda", "urgencia", "bonus", "local_horario", "ofertas"] as const;
export type CampoCampanha = (typeof CAMPOS_CAMPANHA)[number];

/**
 * Mesma condição para 2 cursos/serviços ("50% de desconto em extensão de cílios e no Advanced Brow"):
 * a mensagem tem UM único valor de oferta e dois serviços citados → um card por serviço.
 */
function ofertaParaCadaServico(ofertas: CampanhaSpec["ofertas"], input: DesignInput): CampanhaSpec["ofertas"] {
  const msg = input.mensagem_original;
  if (ofertas.length !== 1 || !msg) return ofertas;
  const servicos = (input.servicos ?? []).map((x) => x.trim()).filter((x) => x && citadoPelaCliente(x, msg));
  if (servicos.length !== 2 || normalizeText(servicos[0]) === normalizeText(servicos[1])) return ofertas;
  const valores = new Set((normalizeText(msg).match(/\d{1,3}\s?%|r\$\s?\d[\d.,]*/g) ?? []).map((v) => v.replace(/\s/g, "")));
  if (valores.size !== 1) return ofertas;
  const o = ofertas[0];
  const nomeDe = (s: string) => curtoCampanha(s, 28).toLocaleUpperCase("pt-BR");
  // O card existente sem nome (ou com o nome de um dos dois) vira o par nomeado.
  if (o.nome && !servicos.some((s) => normalizeText(nomeDe(s)) === normalizeText(o.nome))) return ofertas;
  return servicos.map((s) => ({ ...o, nome: nomeDe(s) }));
}

function blocosDaCampanha(input: DesignInput, badge: string | null, nomeDaData: string | null, ajustes: string[], titulo = ""): CampanhaSpec {
  const msg = input.mensagem_original;
  const editados = new Set(input.campanhaEditada ?? []);
  const chave: Record<string, CampoCampanha> = { "título script": "titulo_script", modalidade: "modalidade", agenda: "detalhe_agenda", urgência: "urgencia", bônus: "bonus", "local/horário": "local_horario" };
  const confere = (campo: string, valor: string | undefined, max: number): string | null => {
    const v = curtoCampanha(valor, max);
    if (!v) return null;
    // Texto que a própria cliente ditou numa edição ("muda o bônus para …") entra como ela disse.
    if (editados.has(chave[campo]) || citadoPelaCliente(v, msg)) return v;
    ajustes.push(`campanha: ${campo} fora da mensagem da cliente ("${v}") — não entra na arte`);
    return null;
  };
  const ofertas = (input.ofertas ?? [])
    .filter((o) => o && typeof o.destaque === "string" && o.destaque.trim())
    .slice(0, 2)
    .filter((o) => {
      const ok = editados.has("ofertas") || (citadoPelaCliente(o.destaque, msg) && (!o.nome?.trim() || citadoPelaCliente(o.nome, msg)));
      if (!ok) ajustes.push(`campanha: oferta "${o.nome} — ${o.destaque}" fora da mensagem — não entra na arte`);
      return ok;
    })
    .map((o) => ({ nome: curtoCampanha(o.nome, 28).toLocaleUpperCase("pt-BR"), ...separarDestaque(curtoCampanha(o.destaque, 26)) }));
  // Sem ofertas estruturadas: o selo da oferta (já conferido) vira o card único — a não ser que a
  // cliente tenha tirado os cards de propósito ("tira os cards").
  if (!ofertas.length && badge && !editados.has("ofertas")) {
    const servico = (input.servicos ?? []).find((x) => x.trim());
    const d = separarDestaque(badge);
    // "50% de desconto" dito pela cliente (pedido ou ajuste da oferta): o card diz "50% DE DESCONTO", não "OFF".
    const falado = normalizeText(`${input.acao_promocional ?? ""} ${msg ?? ""}`);
    if (/%$/.test(d.numero) && falado.includes(`${normalizeText(d.numero)} de desconto`)) d.complemento = "DE DESCONTO";
    ofertas.push({ nome: servico ? curtoCampanha(servico, 28).toLocaleUpperCase("pt-BR") : "", ...d });
  }
  const cards = ofertaParaCadaServico(ofertas, input);
  if (cards.length !== ofertas.length) ajustes.push("campanha: mesma condição para os 2 cursos/serviços → 1 card para cada");
  const script = confere("título script", input.titulo_script, 26) ?? (editados.has("titulo_script") ? null : scriptDaMensagem(input.texto_destaque, msg));
  const manchete = mancheteDaData(titulo, nomeDaData);
  return {
    kicker: nomeDaData ? nomeDaData.toLocaleUpperCase("pt-BR") : null,
    titulo: manchete?.titulo ?? null,
    // Nome do curso tirado pela cliente ("tira o Advanced Brow") não volta pelo complemento da manchete.
    tituloScript: script ?? (editados.has("titulo_script") ? null : manchete?.script ?? null),
    ofertas: cards,
    modalidade: confere("modalidade", input.modalidade, 26),
    agenda: confere("agenda", input.detalhe_agenda, 34),
    urgencia: confere("urgência", input.urgencia, 32),
    bonus: confere("bônus", input.bonus, MAX_BONUS),
    local: confere("local/horário", input.local_horario, 48),
  };
}

/** Texto do botão: 2 a 18 caracteres em caixa alta (cabe na pílula de todos os layouts). */
export const MAX_CTA = 18;
/**
 * Botão pedido (cliente ou GPT): acima do limite, reduz por palavras inteiras e só aceita se a
 * chamada continuar completa ("AGENDE SEU HORÁRIO COM DESCONTO" → "AGENDE SEU HORÁRIO"); nunca
 * termina em artigo, preposição ou pronome ("RESERVE O SEU"). Null = usa o botão curado do nicho.
 */
export function ctaText(cta: string | null | undefined): string | null {
  const t = cta?.replace(/["“”*]/g, "").replace(/\s+/g, " ").trim().toLocaleUpperCase("pt-BR") ?? "";
  if (t.length < 2) return null;
  if (t.length <= MAX_CTA) return terminaSolto(t) ? null : t;
  const palavras = t.split(" ");
  while (palavras.length && palavras.join(" ").length > MAX_CTA) palavras.pop();
  const reduzido = semPontasSoltas(palavras.join(" "));
  return reduzido.split(" ").length >= 2 && reduzido.length <= MAX_CTA && !terminaSolto(reduzido) ? reduzido : null;
}

/** Variação de fundo pedida (índice circular); null = paleta principal ou marca sem variações. */
export function varianteDaPaleta(brand: BrandIdentity, indice?: number): PaletaVariante | null {
  const vs = brand.variantesPaleta;
  if (!vs?.length || !brand.paleta) return null;
  const i = typeof indice === "number" && Number.isFinite(indice) ? ((Math.trunc(indice) % vs.length) + vs.length) % vs.length : 0;
  return vs[i];
}

/** Assinatura visual de uma arte: duas versões com a mesma assinatura sairiam idênticas. */
export function visualSignature(spec: DesignSpec): string {
  return [
    spec.layoutStyle, spec.composicao, spec.formato, spec.titulo, spec.subtitulo, spec.itens.join(";"), spec.badge, spec.cta,
    spec.fotoUrl, spec.logoUrl, spec.logoScale, spec.paleta.fundo, spec.paleta.titulo,
    spec.paleta.destaque, spec.paleta.texto, JSON.stringify(spec.enquadramento),
    // Controles enxutos também mudam a arte (texto maior, selo/botão escondidos, cor exata).
    spec.escalaTexto, spec.escalaScript, spec.coresExatas.join(","), JSON.stringify(spec.campanha),
    // Kit Editorial: arquitetura, atmosfera, textos, foto (zoom, foco, giro, luz) e trio fazem parte da
    // arte — sem isto "troca o estilo"/"mais escuro" pareciam "nada mudou" e a arte não era refeita.
    spec.editorial ? JSON.stringify(spec.editorial) : "",
  ].join("|");
}

/** Cor de superfície levemente diferente do fundo (cards, molduras internas). */
export function surfaceColor(spec: DesignSpec): string {
  return mixColors(spec.paleta.fundo, spec.tema === "escuro" ? "#FFFFFF" : "#000000", 0.06);
}

/**
 * Cor REAL atrás do texto da arte. Quase sempre o fundo da paleta; no Editorial com a foto
 * inteira (composições 0 e 2), o texto fica sobre o véu escuro do degradê — é contra ele que a
 * leitura deve ser medida (e é com ele que o layout desenha o degradê).
 */
export function fundoAtrasDoTexto(spec: Pick<DesignSpec, "layoutStyle" | "composicao" | "tema"> & { paleta: { fundo: string } }): string {
  if (spec.layoutStyle === "editorial" && spec.composicao !== 1) {
    return spec.tema === "escuro" ? spec.paleta.fundo : mixColors(spec.paleta.fundo, "#000000", 0.82);
  }
  return spec.paleta.fundo;
}

// ---------------------------------------------------------------------------
// Kit Editorial: especificação da arte a partir da direção do Diretor de Arte
// ---------------------------------------------------------------------------

const FOCO_PADRAO = { x: 0.5, y: 0.45 };
const FOCO_ROSTO = { x: 0.5, y: 0.3 };

function especEditorial(
  input: DesignInput,
  brand: BrandIdentity,
  base: { subtitulo: string; badge: string | null; cta: string; fotoBase: string; seed: number; formato: ArtFormat; fotoPropria: boolean },
): EspecEditorial {
  const fotos = (brand.fotosEstudio ?? []) as FotoComAnalise[];
  const d0 = input.direcao;
  // Benefícios: UMA fonte de verdade — os tópicos do post (escritos pela cliente, pelo GPT ou pedidos
  // depois: "coloca os benefícios"); sem eles, os da direção do Diretor. "Tira os benefícios" zera os dois.
  const itensDoPost = itensDaArte(input.itens);
  const itens = itensDoPost.length ? itensDoPost : itensDaArte((d0?.pilulas ?? []).map((p) => p.replace(/\*/g, "")));
  const urgencia = (input.urgencia ?? "").trim();
  const conteudo: ConteudoDoPost = {
    itens: itens.length,
    temOferta: Boolean(base.badge || urgencia),
    fotosDoEstudio: fotos.filter((f) => !f.semFundo && f.analise?.tipo !== "recorte").length,
    mensagem: `${input.mensagem_original ?? ""} ${input.texto_destaque}`,
    fotoPropria: base.fotoPropria,
  };
  const d = d0 ?? direcaoPadrao({ titulo: input.texto_destaque, subtitulo: base.subtitulo, servicos: input.servicos ?? [], itens, conteudo, seed: base.seed });
  // Sempre uma arquitetura que cabe: com benefícios, uma que os DESENHA; com a foto da cliente, nunca o trio do catálogo.
  const arquitetura = arquiteturaQueCabe(d.arquitetura, conteudo);
  // Título editado pela cliente depois da direção: a manchete segue o título novo (sem cursiva antiga).
  const tituloMudou = d.tituloBase.trim() !== input.texto_destaque.trim();
  // Nome do procedimento com grafia editorial ("Brow Lamination", "Fox Eyes") também nas direções já salvas.
  const servicos = input.servicos ?? [];
  const serifa = capitalizarProcedimentos(tituloMudou ? comPalavraDestaque(frasePronta(input.texto_destaque, LIMITES_DIRECAO.serifa)) : d.serifa, servicos);
  const cursiva = capitalizarProcedimentos(tituloMudou ? "" : d.cursiva, servicos);
  // Subtítulo nunca repete a manchete ("Realce sua beleza" / "Com sobrancelhas perfeitas" + o mesmo embaixo).
  const subtitulo = base.subtitulo && overlapWithTitle(base.subtitulo, `${cursiva} ${serifa.replace(/\*/g, "")}`) >= 0.5 ? "" : base.subtitulo;
  // Foto: a da cliente / escolhida; senão a do catálogo que combina com a arquitetura (análise de visão).
  const daArquitetura = input.fotoUrl ? null : fotoDaArquitetura(fotos, arquitetura, base.seed, [input.texto_destaque, ...(input.servicos ?? []), input.acao_promocional ?? ""].join(" "));
  const url = input.fotoUrl || daArquitetura?.url || base.fotoBase;
  const analise = fotos.find((f) => f.url === url)?.analise ?? (d.fotoAnalisada?.url === url ? d.fotoAnalisada.analise : undefined);
  // Rosto completo em destaque: a foto da cliente (e a do catálogo analisada como rosto) entra inteira.
  const retrato = base.fotoPropria || analise?.tipo === "rosto";
  // Retrato sem análise de visão: o rosto costuma estar no terço de cima da foto (nunca o centro geométrico,
  // que cortava o alto da cabeça nas janelas largas do degradê).
  const foco = d.foco ?? analise?.focal ?? (retrato ? FOCO_ROSTO : FOCO_PADRAO);
  return {
    arquitetura,
    atmosfera: d.atmosfera,
    formato: base.formato,
    cursiva,
    serifa,
    // Kicker complementar: nunca a mesma frase da manchete ("• BROW LAMINATION" + "Brow Lamination").
    // "Tira o nome X" que era a etiqueta: some de verdade (nunca volta pelo nome do serviço).
    kicker: input.ocultar?.includes("kicker") ? "" : kickerSemRepetir(d.kicker || servicos[0] || "", `${cursiva} ${serifa.replace(/\*/g, "")}`, { servicos, marca: brand.nomeMarca }),
    subtitulo,
    pilulas: itens.map((p) => comPalavraDestaque(p)),
    itens,
    diferenciais: d.diferenciais,
    selo: base.badge,
    urgencia,
    cta: base.cta,
    // Zoom = direção do Diretor ("centraliza no olho") × pedido da cliente ("afasta"); posição, giro,
    // luz, contraste e cor da cliente também chegam à foto do Kit (antes ficavam só na spec antiga).
    // Sem setas/pílulas sobre a foto: os benefícios ficam na faixa editorial (o rosto fica livre).
    foto: { url, foco, alvos: [], zoom: zoomDoKit(d.zoom, input.enquadramento?.zoom), enquadramento: input.enquadramento ? clampFraming(input.enquadramento) : undefined, retrato,
      ...(typeof input.fotoInteira === "boolean" ? { inteira: input.fotoInteira } : {}),
      ...(typeof input.divisaoFoto === "number" ? { divisao: input.divisaoFoto } : {}) },
    trio: arquitetura === "agenda_vitrine" ? trioDeFotos(fotos, url, base.seed).map((f) => ({ url: f.url, foco: f.analise?.focal ?? FOCO_PADRAO, alvos: [] })) : [],
    composicao: d.composicao ?? COMPOSICAO_PADRAO,
  };
}
