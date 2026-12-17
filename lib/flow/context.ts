// Contexto conversacional do bot, em funções puras (testáveis sem Supabase nem GPT):
//  - entrada do motor de design a partir do estado do post, sem o "dia de postar" na arte;
//  - respostas curtas de ajuste ("a cor do título") resolvidas com o pedido anterior;
//  - cores da logo/marca aplicadas no elemento certo, com contraste legível.

import { contrastRatio, isHexColor, mixColors } from "@/lib/design/color";
import { momentoDePostagem, normalizeText, semMomentoDePostagem } from "@/lib/design/copy";
import { fundoAtrasDoTexto, type BrandIdentity, type CorExata, type DesignInput } from "@/lib/design/engine";
import { clampComposicao, COMPOSICOES, ESTILOS_DO_RODIZIO, isLayoutStyle, type LayoutStyle } from "@/lib/design/styles";
import { ehTemaComemorativo } from "@/lib/design/seasonal";
import { beneficiosDesenhados, type EspecEditorial } from "@/lib/design/kit";
import { SNAPSHOT_KEYS, type ArteEnviada, type PostSnapshot, type PostState } from "@/lib/storage/post-state";
import type { AcaoPedida } from "@/lib/flow/actions";
import { mentionsLayout, mentionsSelo } from "@/lib/flow/commands";
import { corEditorialCitada, suavizarCorPedida, temHexDigitado, type CorEditorial } from "@/lib/design/editorial-colors";
import { escolherFotoEstudio, proximaFotoEstudio, type FotoEstudio, type TemaDoPost } from "@/lib/design/studio-photos";

// ---------------------------------------------------------------------------
// Dia de postar × data da oferta
// ---------------------------------------------------------------------------

/**
 * Dia/momento em que a cliente quer PUBLICAR o post ("segunda-feira"), ou null. Vem da extração
 * do GPT (quando_postar) e, se ela não trouxer, da detecção por regras no pedido original.
 */
export function diaDePostarDo(state: Pick<PostState, "dados" | "mensagens">): string | null {
  // "campanha para o Natal" / "promoção pro Dia das Mães": a data comemorativa é o TEMA (vai na
  // arte e orienta a legenda), nunca o dia de postar — mesmo se o GPT a pôs em quando_postar.
  const doGpt = typeof state.dados.quando_postar === "string" ? state.dados.quando_postar.trim() : "";
  if (doGpt && !ehTemaComemorativo(doGpt, state.dados.tema_comemorativo?.nome)) return doGpt;
  for (const m of state.mensagens) {
    const momento = momentoDePostagem(m);
    if (momento && !ehTemaComemorativo(momento.quando, state.dados.tema_comemorativo?.nome)) return momento.quando;
  }
  return null;
}

/**
 * Mensagens da cliente que descrevem a OFERTA (sem o trecho "pra segunda-feira" de quando
 * postar): é contra elas que o motor valida datas, então o dia de postar nunca chega à arte.
 */
export function mensagemDaOferta(mensagens: string[]): string {
  return mensagens.map((m) => semMomentoDePostagem(m)).join("\n");
}

/** Entrada do motor de design para um estado do post (a mesma usada na renderização). */
export function entradaDeDesign(state: PostState, variacao: number): DesignInput {
  return {
    ...state.dados,
    mensagem_original: mensagemDaOferta(state.mensagens),
    diaDePostar: diaDePostarDo(state),
    formato: state.formato,
    fotoSeed: state.fotoSeed,
    fotoUrl: state.fotoPropria || (state.fotoFonte === "estudio" && state.fotoUrl) ? state.fotoUrl : undefined,
    fotoFonte: state.fotoPropria ? undefined : state.fotoFonte,
    layoutStyle: state.layoutStyle,
    composicao: state.composicao,
    variantePaleta: state.variantePaleta,
    variacao,
    logoScale: state.logoScale,
    corFundo: state.corFundo,
    corDestaque: state.corDestaque,
    corTitulo: state.corTitulo,
    corTexto: state.corTexto,
    cta: state.cta,
    enquadramento: state.enquadramento,
    textoEditado: state.textoEditado,
    coresExatas: state.coresExatas,
    ocultar: state.ocultar,
    fotoInteira: state.fotoInteira,
    divisaoFoto: state.divisaoFoto,
    escalaTexto: state.escalaTexto,
    escalaScript: state.escalaScript,
    campanhaEditada: state.campanhaEditada,
    sazonal: state.sazonal ?? null,
    direcao: state.direcao,
  };
}

// ---------------------------------------------------------------------------
// Elemento da arte citado num pedido / numa resposta curta
// ---------------------------------------------------------------------------

/** Elemento da arte que recebe uma cor. */
export type AlvoCor = "titulo" | "textos" | "todos" | "destaque" | "fundo";

/** Elemento citado no texto ("a cor do título", "no subtítulo", "o selo"), ou null. */
export function alvoCitado(text: string): AlvoCor | null {
  const t = normalizeText(text);
  const titulo = /\b(titulo|titulos|chamada|frase principal|letra grande|letras grandes|nome do servico)\b/.test(t);
  const sub = /\b(subtitulo|subtitulos|texto menor|textinho|letra pequena|letras pequenas|arroba|@)\b/.test(t);
  const textoGeral = /\b(texto|textos|letra|letras|escrita|escritas|fonte|escrito|escritos)\b/.test(t);
  const destaque = /\b(destaque|destaques|selo|selos|botao|botoes|detalhe|detalhes|filete|filetes|etiqueta|desconto)\b/.test(t);
  const fundo = /\b(fundo|background)\b/.test(t);
  if (/\b(tudo|todos os textos|todas as letras|todo o texto|todos)\b/.test(t) && (textoGeral || titulo)) return "todos";
  if (titulo && sub) return "todos";
  if (titulo) return "titulo";
  if (sub) return "textos";
  if (destaque) return "destaque";
  if (fundo) return "fundo";
  // "a cor do texto": o texto da arte como um todo (título e textos).
  if (textoGeral) return "todos";
  return null;
}

/**
 * Resposta curta que só aponta o elemento ("A cor do texto", "o título", "no selo"),
 * complementando um pedido anterior. Sem verbo de pedido próprio nem cor própria.
 */
export function respostaCurtaDeAlvo(text: string): AlvoCor | null {
  const palavras = normalizeText(text).split(" ").filter(Boolean);
  if (!palavras.length || palavras.length > 7) return null;
  return alvoCitado(text);
}

/** Pedido que cita as cores da logo/marca ("usa as cores da logo", "a cor da marca no título"). */
export function pedeCoresDaMarca(text: string): boolean {
  const t = normalizeText(text);
  return /\b(cor|cores|tom|tons|paleta|colorid\w*)\b/.test(t) && /\b(logo|logotipo|logomarca|marca|identidade|oficia(l|is))\b/.test(t);
}

// ---------------------------------------------------------------------------
// Ajuste em aberto (memória curta da conversa)
// ---------------------------------------------------------------------------

/** Último pedido de ajuste na conversa (para respostas curtas que o complementam). */
export interface AjusteEmAberto {
  postId: string;
  pedido: string;
  em: string;
  /** O bot não conseguiu aplicar nada e pediu detalhes. */
  pendente: boolean;
}

/** Separa o pedido anterior do complemento curto da cliente ("— aplicar em: o título"). */
export const SEPARADOR_ALVO = " — aplicar em: ";

/** Janela em que uma resposta curta ainda complementa o pedido anterior. */
export const JANELA_AJUSTE_MS = 20 * 60 * 1000;

/** Pedido do ajuste anterior que fala de cor (fundo, tons, cores da logo…). */
export function falaDeCor(text: string): boolean {
  return /\b(cor|cores|fundo|tom|tons|paleta|colorid\w*|preto|preta|branco|branca|rosa|rose|dourado|vinho|nude|bege|grafite|claro|clara|escuro|escura)\b/.test(normalizeText(text));
}

/**
 * Se a mensagem é uma resposta curta ao ajuste anterior, devolve o pedido completo
 * ("muda as cores usando as cores da logo — na cor do título"); senão, null.
 * Só complementa um ajuste do mesmo post, recente, que ficou em aberto ou falava de cor.
 */
export function completarComAjusteAnterior(
  text: string,
  anterior: AjusteEmAberto | null | undefined,
  postId: string | null,
  agora = Date.now(),
): string | null {
  if (!anterior || !postId || anterior.postId !== postId) return null;
  if (agora - Date.parse(anterior.em) > JANELA_AJUSTE_MS) return null;
  if (!respostaCurtaDeAlvo(text)) return null;
  // "Muda a cor do fundo" é um pedido novo e completo, não o complemento do anterior.
  if (pedidoCompletoDeCor(text)) return null;
  if (!anterior.pendente && !falaDeCor(anterior.pedido)) return null;
  if (normalizeText(anterior.pedido) === normalizeText(text)) return null;
  return `${anterior.pedido.trim()}${SEPARADOR_ALVO}${text.trim()}`;
}

// ---------------------------------------------------------------------------
// Cores da logo/marca
// ---------------------------------------------------------------------------

export interface CorDaMarca {
  hex: string;
  /** Papel na paleta oficial ("título", "destaque"…), para o interpretador escolher bem. */
  papel: string;
}

const PAPEIS = [
  ["destaque", "destaque"],
  ["titulo", "título"],
  ["texto", "texto"],
  ["fundo", "fundo"],
] as const;

/** Cores oficiais da marca (paleta do painel, extraída da logo, e as suas variações), sem repetição. */
export function coresDaMarca(brand: Pick<BrandIdentity, "paleta" | "variantesPaleta">): CorDaMarca[] {
  const paletas = [brand.paleta, ...(brand.variantesPaleta ?? []).map((v) => v.paleta)].filter(Boolean);
  const out: CorDaMarca[] = [];
  for (const p of paletas) {
    for (const [k, papel] of PAPEIS) {
      const hex = p![k];
      if (isHexColor(hex) && !out.some((c) => c.hex === hex.toUpperCase())) out.push({ hex: hex.toUpperCase(), papel });
    }
  }
  return out;
}

/** Contraste mínimo para um texto da arte (título grande: 3; texto pequeno: 4.5). */
const CONTRASTE_MIN: Record<Exclude<AlvoCor, "fundo">, number> = { titulo: 3, todos: 4.5, textos: 4.5, destaque: 3 };

/**
 * Cor da marca para um elemento, sobre o fundo atual: a de papel mais adequado (destaque/título
 * primeiro) que já tenha contraste legível; sem nenhuma legível, a de maior contraste (o motor
 * ainda ajusta o tom). Nunca a própria cor do fundo.
 */
export function corDaMarcaPara(alvo: Exclude<AlvoCor, "fundo">, fundo: string, cores: CorDaMarca[], evitar: string[] = []): string | null {
  const fora = new Set(evitar.filter(isHexColor).map((c) => c.toUpperCase()));
  const candidatas = cores.filter((c) => c.papel !== "fundo" && c.hex !== fundo.toUpperCase() && !fora.has(c.hex));
  const pool = candidatas.length ? candidatas : cores.filter((c) => c.hex !== fundo.toUpperCase());
  if (!pool.length) return null;
  const legivel = pool.find((c) => contrastRatio(c.hex, fundo) >= CONTRASTE_MIN[alvo]);
  if (legivel) return legivel.hex;
  return pool.reduce((m, c) => (contrastRatio(c.hex, fundo) > contrastRatio(m.hex, fundo) ? c : m)).hex;
}

/** Ação de cor (determinística) para "cores da logo" num elemento. */
export function acaoCorDaMarca(alvo: AlvoCor, fundo: string, cores: CorDaMarca[], evitar: string[] = []): AcaoPedida | null {
  if (alvo === "fundo") return { tipo: "paleta_marca", variante: "outra" };
  const cor = corDaMarcaPara(alvo, fundo, cores, evitar);
  if (!cor) return null;
  if (alvo === "destaque") return { tipo: "cor_destaque", cor };
  return { tipo: "cor_texto", alvo, cor };
}

/** A ação já pinta esse elemento com uma cor válida (hex)? */
export function acaoPintaAlvo(a: AcaoPedida, alvo: AlvoCor): boolean {
  const hex = typeof a.cor === "string" && isHexColor(a.cor);
  if (alvo === "destaque") return a.tipo === "cor_destaque" && hex;
  if (alvo === "fundo") return a.tipo === "cor_fundo" || a.tipo === "paleta_marca";
  if (a.tipo !== "cor_texto" || !hex) return false;
  return a.alvo === alvo || a.alvo === "todos";
}

// ---------------------------------------------------------------------------
// Primeira arte em 2 opções de estilo
// ---------------------------------------------------------------------------

/**
 * Estilo da opção 2 da primeira arte: o seguinte ao da opção 1 no rodízio da marca (o do painel
 * ou, sem rodízio, todos). Null quando a cliente fixou um estilo, desligou as 2 opções ou o
 * rodízio tem um estilo só.
 */
export function estiloAlternativo(
  atual: LayoutStyle,
  brand: Pick<BrandIdentity, "layoutPadrao" | "layoutsPreferidos"> & { duasOpcoes?: boolean },
): LayoutStyle | null {
  if (brand.duasOpcoes === false) return null;
  if (brand.layoutPadrao && brand.layoutPadrao !== "auto") return null;
  const preferidos = (brand.layoutsPreferidos ?? []).filter(isLayoutStyle);
  const lista = preferidos.length >= 2 ? preferidos : ESTILOS_DO_RODIZIO;
  const i = lista.indexOf(atual);
  const proximo = lista[(i + 1) % lista.length];
  return proximo && proximo !== atual ? proximo : null;
}

/**
 * Opção 2 de um post no Campanha Pro: o MESMO pôster de impacto em outra composição (Palco Lateral →
 * Manchete Topo → Palco Invertido) e com a paleta oficial da marca (a opção 1 fica com a paleta da
 * campanha/data) — nunca um estilo editorial claro no lugar. null = não é Campanha Pro ou arte única.
 */
export function opcao2DaCampanha(
  state: Pick<PostState, "layoutStyle" | "composicao">,
  brand: Pick<BrandIdentity, "layoutPadrao"> & { duasOpcoes?: boolean },
): { layoutStyle: "campanha"; composicao: number } | null {
  if (state.layoutStyle !== "campanha" || brand.duasOpcoes === false) return null;
  // Estilo fixo no painel (que não o Campanha Pro): a campanha pedida vai numa arte só, como antes.
  if (brand.layoutPadrao && brand.layoutPadrao !== "auto" && brand.layoutPadrao !== "campanha") return null;
  const total = COMPOSICOES.campanha.length;
  const c1 = clampComposicao("campanha", state.composicao ?? 0);
  return { layoutStyle: "campanha", composicao: (c1 + 1) % total };
}

/** A opção 2 ainda vale: oferecida nesta versão e a arte não foi aprovada nem ajustada. */
export function temOpcaoAberta(state: Pick<PostState, "alternativa" | "versao" | "etapa">): boolean {
  return Boolean(state.alternativa && state.alternativa.versao === state.versao && (state.etapa ?? "arte") === "arte");
}

/** Estado com a opção escolhida como versão atual (a opção 2 assume o estilo e a imagem dela). */
export function comOpcaoEscolhida(state: PostState, opcao: 1 | 2): PostState {
  const alt = state.alternativa;
  if (opcao === 1 || !alt) return { ...state, alternativa: undefined };
  return {
    ...state,
    layoutStyle: alt.layoutStyle,
    composicao: alt.composicao,
    imageUrl: alt.imageUrl,
    enquadramento: alt.enquadramento,
    assinatura: alt.assinatura,
    // A opção 2 mostra o outro clima (e, em campanha, o equilíbrio tema + marca): escolhida, segue assim.
    ...(typeof alt.variantePaleta === "number" ? { variantePaleta: alt.variantePaleta } : {}),
    ...(alt.sazonal !== undefined ? { sazonal: alt.sazonal ?? undefined } : {}),
    // Kit Editorial: a opção 2 escolhida leva a arquitetura/atmosfera dela para as próximas versões.
    ...(alt.direcao ? { direcao: alt.direcao } : {}),
    alternativa: undefined,
  };
}

// ---------------------------------------------------------------------------
// Artes enviadas pelo bot e citadas pela cliente (reply / context.id do WhatsApp)
// ---------------------------------------------------------------------------

/** Máximo de artes enviadas lembradas por post (as mais recentes). */
export const MAX_ARTES_ENVIADAS = 16;

function snapshotDe(state: PostState): PostSnapshot {
  const s = {} as Record<string, unknown>;
  for (const k of SNAPSHOT_KEYS) s[k] = (state as unknown as Record<string, unknown>)[k];
  return s as PostSnapshot;
}

/** Registra no estado a imagem que o bot acabou de enviar (wamid → versão/opção e visual). */
export function registrarArteEnviada(state: PostState, wamid: string, opcao?: 1 | 2): PostState {
  const visual = opcao === 2 ? comOpcaoEscolhida(state, 2) : state;
  const arte: ArteEnviada = { wamid, versao: state.versao, ...(opcao ? { opcao } : {}), snapshot: snapshotDe(visual) };
  const outras = (state.artesEnviadas ?? []).filter((a) => a.wamid !== wamid);
  return { ...state, artesEnviadas: [...outras, arte].slice(-MAX_ARTES_ENVIADAS) };
}

/** A arte do bot que a cliente citou (respondeu), ou null. */
export function arteCitada(state: Pick<PostState, "artesEnviadas">, wamid: string | undefined | null): ArteEnviada | null {
  if (!wamid) return null;
  return state.artesEnviadas?.find((a) => a.wamid === wamid) ?? null;
}

/**
 * "nesse estilo", "nessa aqui", "igual essa", "assim" — a cliente aponta para uma arte (citada).
 * Sem citação, "nesse estilo" pode ser uma imagem de referência externa; com citação de uma arte
 * do próprio bot, NUNCA é referência externa.
 */
export function apontaParaArte(text: string): boolean {
  return /\b(nesse|nessa|neste|nesta|desse|dessa|deste|desta|esse|essa|este|esta|igual|assim|mesmo estilo|mesma)\b/.test(normalizeText(text));
}

/** Campos VISUAIS de uma arte (estilo, disposição, paleta e cores) — sem foto nem textos. */
export function visualDaArte(snap: PostSnapshot): Partial<PostState> {
  return {
    layoutStyle: snap.layoutStyle,
    composicao: snap.composicao,
    variantePaleta: snap.variantePaleta,
    corFundo: snap.corFundo,
    corDestaque: snap.corDestaque,
    corTitulo: snap.corTitulo,
    corTexto: snap.corTexto,
    formato: snap.formato,
  };
}

// ---------------------------------------------------------------------------
// Foto: deitada, "usa essa foto" depois do lote, foto da outra opção
// ---------------------------------------------------------------------------

/** Foto da cliente na arte que chegou deitada e ainda não foi girada. */
export function fotoDeitadaPendente(
  state: Pick<PostState, "fotoPropria" | "fotoUrl" | "enquadramento">,
  deitadas: readonly string[] | undefined,
): boolean {
  return Boolean(state.fotoPropria && state.fotoUrl && !state.enquadramento?.rotacao && (deitadas ?? []).includes(state.fotoUrl));
}

/** Janela em que "usa essa foto" ainda se refere à foto que acabou de chegar. */
export const JANELA_FOTO_RECENTE_MS = 2 * 60_000;

const USAR_ESSA_FOTO =
  /(?<![\p{L}])(?:pode\s+)?(?:usa|usar|use|usa\s+s[óo]|coloca|colocar|coloque|p[õo]e|bota|botar|aplica|aplicar|troca\s+pela|troca\s+por)\s+(?:(?:ess[ae]|est[ae]|a|minha|nova|aquela)\s+)*(?:foto|imagem|fotinha)(?:\s+(?:aqui|a[íi]|nova|que\s+(?:eu\s+)?(?:te\s+)?(?:mandei|enviei|acabei\s+de\s+mandar)))?(?![\p{L}])/iu;

/**
 * "Usa essa foto" / "coloca essa foto" (com ou sem outro pedido junto): devolve o resto do pedido
 * sem a troca de foto ("usa essa foto e muda o estilo" → "muda o estilo"), ou null.
 */
export function pedidoDeUsarEssaFoto(text: string): { resto: string } | null {
  if (!USAR_ESSA_FOTO.test(text)) return null;
  // "usa a foto da opção 2" / "usa a foto do banco" não é a foto recém-enviada.
  if (/(?:foto|imagem)\s+(?:da|do|de)\s+(?:op[çc][ãa]o|banco|outra|primeira|segunda|arte|vers[ãa]o)/iu.test(text)) return null;
  const resto = text
    .replace(USAR_ESSA_FOTO, " ")
    .replace(/^[\s,.;!-]*(?:e|mas|tamb[ée]m|a[íi]|ent[ãa]o)?(?![\p{L}])[\s,.;!-]*/iu, "")
    .replace(/[\s,.;!]+$/u, "")
    .trim();
  return { resto: /^(?:por favor|pfv|pf|ok|t[áa]|obrigad[ao]|valeu|please)?$/iu.test(normalizeText(resto)) ? "" : resto };
}

/** A foto que a cliente acabou de mandar (há menos de 2 min) já é a foto da arte atual? */
export function fotoRecenteJaNaArte(
  state: Pick<PostState, "fotoPropria" | "fotoUrl">,
  ultimaFoto: { url: string; em: string } | undefined | null,
  agora = Date.now(),
): boolean {
  if (!ultimaFoto?.url || !state.fotoPropria || state.fotoUrl !== ultimaFoto.url) return false;
  const em = Date.parse(ultimaFoto.em);
  return Number.isFinite(em) && agora - em <= JANELA_FOTO_RECENTE_MS;
}

const NUM_OPCAO = "(1|2|um|dois|uma|primeira|segunda)";
const opcaoDe = (s: string): 1 | 2 => (/^(2|dois|segunda)$/.test(s) ? 2 : 1);

/**
 * "usa a foto/imagem da opção 2 na opção 1", "coloca a imagem da 2 na 1", "quero a foto da
 * primeira": de qual opção vem a foto e em qual ela entra (a outra, se não disse). Null = não é isso.
 */
export function pedidoFotoDaOutraOpcao(text: string): { de: 1 | 2; para: 1 | 2 } | null {
  const t = normalizeText(text);
  const m = new RegExp(`(?:foto|imagem|fotinha|recorte|enquadramento)\\s+(?:da|de|do)\\s+(?:(?:opcao|op|arte|versao)\\s*)?${NUM_OPCAO}(?![a-z0-9])`).exec(t);
  if (!m) return null;
  const de = opcaoDe(m[1]);
  const depois = t.slice(m.index + m[0].length);
  const p = new RegExp(`^\\s*(?:(?:na|pra|para|para a|pra a|em|no|dentro da)\\s+(?:(?:opcao|op|arte|versao)\\s*)?${NUM_OPCAO}(?![a-z0-9]))`).exec(depois);
  const para: 1 | 2 = p ? opcaoDe(p[1]) : de === 1 ? 2 : 1;
  return para === de ? null : { de, para };
}

/** Foto (e o enquadramento dela) de uma das 2 opções enviadas da versão atual, ou null. */
export function fotoDaOpcao(
  state: PostState,
  opcao: 1 | 2,
): Pick<PostSnapshot, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte" | "enquadramento"> | null {
  const enviada = [...(state.artesEnviadas ?? [])].reverse().find((a) => a.opcao === opcao);
  const snap = enviada?.snapshot;
  if (snap?.fotoUrl !== undefined) {
    return { fotoUrl: snap.fotoUrl, fotoPropria: snap.fotoPropria, fotoSeed: snap.fotoSeed, fotoFonte: snap.fotoFonte, enquadramento: snap.enquadramento };
  }
  if (opcao === 2 && !state.alternativa) return null;
  return {
    fotoUrl: state.fotoUrl,
    fotoPropria: state.fotoPropria,
    fotoSeed: state.fotoSeed,
    fotoFonte: state.fotoFonte,
    enquadramento: opcao === 2 ? state.alternativa?.enquadramento : state.enquadramento,
  };
}

/**
 * Foto própria da cliente já conhecida: a última que ela mandou (ultimaFoto, se recente), a da
 * arte atual ou a de uma versão anterior deste post. Null = ela nunca mandou foto.
 */
export function fotoPropriaConhecida(
  state: Pick<PostState, "fotoPropria" | "fotoUrl" | "historico">,
  ultimaFoto: string | null | undefined,
): string | null {
  if (ultimaFoto) return ultimaFoto;
  if (state.fotoPropria && state.fotoUrl) return state.fotoUrl;
  const anterior = [...(state.historico ?? [])].reverse().find((h) => h.fotoPropria && h.fotoUrl);
  return anterior?.fotoUrl ?? null;
}

/** Visual completo da versão n do post (histórico, artes enviadas ou a atual), ou null. */
export function snapshotDaVersao(state: PostState, versao: number): PostSnapshot | null {
  if (!Number.isFinite(versao) || versao < 1) return null;
  if (state.versao === versao) return snapshotDe(state);
  const doHistorico = [...(state.historico ?? [])].reverse().find((h) => h.versao === versao);
  if (doHistorico) return doHistorico;
  return [...(state.artesEnviadas ?? [])].reverse().find((a) => a.versao === versao && a.opcao !== 2)?.snapshot ?? null;
}

/**
 * Resumo da arte com as cores REALMENTE desenhadas: se uma cor pedida precisou ser ajustada para
 * dar leitura, troca o hex pedido pelo aplicado (nunca informa uma cor que não está na arte).
 */
export function resumoComCoresReais(resumo: string, pares: [pedida: string | undefined, aplicada: string][]): { resumo: string; ajustou: boolean } {
  let out = resumo;
  let ajustou = false;
  for (const [pedida, aplicada] of pares) {
    if (!pedida || !isHexColor(pedida) || pedida.toUpperCase() === aplicada.toUpperCase()) continue;
    const re = new RegExp(pedida.replace("#", "#?"), "gi");
    if (re.test(out)) {
      out = out.replace(re, aplicada.toUpperCase());
      ajustou = true;
    }
  }
  return { resumo: out, ajustou };
}

// ---------------------------------------------------------------------------
// Edição enxuta: texto da arte × legenda, cores exatas, mensagem = arte
// ---------------------------------------------------------------------------

/**
 * Pedido sobre o TEXTO DESENHADO na arte ("muda o texto", "outra frase mais chamativa", "gera outra
 * frase de promoção", "a legenda da arte"). Na etapa da arte isso muda título/subtítulo — nunca
 * fica só anotado para a legenda do Instagram.
 */
export function pedeTextoDaArte(text: string): boolean {
  const t = normalizeText(text);
  return (
    /\b(legenda|texto|frase|escrita|chamada|letreiro)s? (da|na|de|dentro da) (arte|imagem|foto|poster|post|banner)\b/.test(t) ||
    /\b(outra|nova|novas|outras) (frase|chamada|escrita)s?\b/.test(t) ||
    /\bfrases? (de promocao|mais|menos)\b/.test(t) ||
    /\b(muda|troca|mude|troque|altera|reescreve|refaz) (o|os|a|as)? ?(texto|textos|frase|escrita)\b/.test(t)
  );
}

/** Fala explicitamente da LEGENDA do Instagram (o texto do post), não do texto da arte. */
export function falaDaLegendaDoPost(text: string): boolean {
  const t = normalizeText(text);
  return /\b(legenda|copy|descricao|texto do post|texto da publicacao)\b/.test(t) && !/\b(legenda|texto|frase) (da|na|de) (arte|imagem|foto|poster)\b/.test(t);
}

/** A cliente escolheu a cor de forma explícita (hex dito, "mais claro", "clarinho"): respeitar como pediu. */
export function corEscolhidaExata(text: string): boolean {
  return /#[0-9a-f]{6}\b/i.test(text) || /\b(mais clar[oa]|clarinh[oa]|bem clar[oa]|tom clar[oa]|mais suave|bem suave)\b/.test(normalizeText(text));
}

/** Papéis de cor tocados pelas ações (cor_texto/cor_destaque). */
function papeisDeCor(acoes: AcaoPedida[]): { papel: CorExata; marca: boolean }[] {
  const out: { papel: CorExata; marca: boolean }[] = [];
  for (const a of acoes) {
    const marca = !(typeof a.cor === "string" && isHexColor(a.cor));
    if (a.tipo === "cor_texto") {
      if (a.alvo !== "textos") out.push({ papel: "titulo", marca });
      if (a.alvo !== "titulo") out.push({ papel: "texto", marca });
    } else if (a.tipo === "cor_destaque") out.push({ papel: "destaque", marca });
  }
  return out;
}

/**
 * Cores exatas depois deste pedido: cor escolhida explicitamente (hex/"mais claro") entra na lista;
 * um pedido de cor comum (ou "volta pra cor da marca") no mesmo elemento tira o papel da lista.
 */
export function coresExatasApos(atuais: CorExata[] | undefined, acoes: AcaoPedida[], pedido: string): CorExata[] {
  const set = new Set(atuais ?? []);
  const exata = corEscolhidaExata(pedido);
  for (const { papel, marca } of papeisDeCor(acoes)) {
    if (exata && !marca) set.add(papel);
    else set.delete(papel);
  }
  return [...set];
}

/** Aviso curto quando uma cor exata da cliente fica com leitura suave sobre o fundo (sem mudar a cor). */
export function avisoCorSuave(spec: Parameters<typeof fundoAtrasDoTexto>[0] & { paleta: { titulo: string; texto: string; destaque: string }; coresExatas: CorExata[] }): string | null {
  // Contra o fundo REAL atrás do texto (ex.: o véu escuro do Editorial sobre a foto), não o da paleta.
  const fundo = fundoAtrasDoTexto(spec);
  const suaves = spec.coresExatas.filter((p) => {
    const cor = p === "titulo" ? spec.paleta.titulo : p === "texto" ? spec.paleta.texto : spec.paleta.destaque;
    return contrastRatio(cor, fundo) < (p === "texto" ? 4.5 : 3);
  });
  if (!suaves.length) return null;
  const nomes = suaves.map((p) => (p === "titulo" ? "no título" : p === "texto" ? "nos textos" : "no destaque"));
  return `ℹ️ Usei exatamente a cor que você escolheu ${nomes.join(" e ")}; sobre esse fundo a leitura fica mais suave — se quiser, eu fecho um pouco o tom.`;
}

/** Resumo do texto com o que FOI desenhado (título/subtítulo do spec), nunca o que só foi pedido. */
export function resumoDoTextoReal(
  resumo: string,
  spec: { titulo: string; subtitulo: string; editorial?: Pick<EspecEditorial, "arquitetura" | "itens" | "cursiva" | "serifa" | "subtitulo"> | null },
): string {
  const ed = spec.editorial;
  // Kit Editorial: a manchete desenhada é cursiva + serifa (não o título dos layouts antigos).
  const titulo = ed
    ? [ed.cursiva, ed.serifa.replace(/\*/g, "")].filter(Boolean).join(" ")
    : spec.titulo.toLocaleLowerCase("pt-BR").replace(/^\p{L}/u, (c) => c.toLocaleUpperCase("pt-BR"));
  const sub = ed ? ed.subtitulo : spec.subtitulo;
  let out = resumo
    .replace(/(?<!sub)título "[^"]*"/g, `título "${titulo}"`)
    .replace(/subtítulo "[^"]*"/g, sub ? `subtítulo "${sub}"` : "sem subtítulo");
  if (ed) {
    // Benefícios anunciados = benefícios DESENHADOS (nunca "5 tópicos na arte" com zero na imagem).
    const n = beneficiosDesenhados(ed).length;
    out = out.replace(/\d+ tópicos na arte/g, n >= 2 ? `${n} benefícios na arte` : "sem benefícios na arte")
      .replace(/sem a lista de tópicos/g, n >= 2 ? `${n} benefícios na arte` : "sem os benefícios (arte limpa)");
  }
  return out;
}

/**
 * Pedido completo por si só ("muda a cor do fundo", "troca a cor do título pra branco"): verbo de
 * ação + cor/fundo. Não é resposta curta a um pedido anterior (não deve ser "completado").
 */
export function pedidoCompletoDeCor(text: string): boolean {
  const t = normalizeText(text);
  return /\b(muda|mude|troca|troque|coloca|coloque|deixa|deixe|poe|ponha|altera|pinta|faz|faca)\b/.test(t) && (falaDeCor(text) || /\bfundo\b/.test(t));
}

// ---------------------------------------------------------------------------
// Ajuste RELATIVO de cor ("um tom mais claro") no último elemento pintado
// ---------------------------------------------------------------------------

/** Elemento de texto/destaque que recebe uma cor (o fundo troca a paleta, não entra aqui). */
export type AlvoCorElemento = NonNullable<PostState["ultimoAlvoCor"]>;

/** "um tom mais claro" / "mais escuro" / "fecha o tom" sem cor exata, ou null. */
export function tomRelativo(text: string): "clarear" | "escurecer" | null {
  if (/#[0-9a-f]{6}\b/i.test(text)) return null;
  const t = normalizeText(text);
  // Luz da FOTO ("deixa a foto mais clara") é enquadramento/tratamento, não cor de elemento.
  if (/\b(foto|imagem|logo|logomarca)\b/.test(t)) return null;
  if (/\b(mais clar[oa]|clarinh[oa]|mais suave|mais leve|mais palid[oa]|clareia|clarear|clareie|clareia)\b/.test(t)) return "clarear";
  if (/\b(mais escur[oa]|mais fechad[oa]|mais forte|mais intens[oa]|escurece|escurecer|escureca|fecha (um pouco )?o tom)\b/.test(t)) return "escurecer";
  return null;
}

/**
 * Pedido relativo de tom logo depois de mexer na cor de um elemento ("muda o tom do rosa para um
 * tom mais claro" depois de pintar o título): clareia/escurece ESSE elemento a partir da cor que
 * está desenhada, em vez de trocar a paleta do post. null = não é o caso (segue o fluxo normal).
 */
export function ajusteRelativoDeCor(
  pedido: string,
  ultimoAlvo: AlvoCorElemento | undefined,
  paleta: { titulo: string; texto: string; destaque: string },
): AcaoPedida | null {
  if (!ultimoAlvo) return null;
  // Citou o elemento ("o fundo mais claro", "o subtítulo mais escuro"): o pedido já diz onde.
  if (alvoCitado(pedido)) return null;
  const dir = tomRelativo(pedido);
  if (!dir) return null;
  const base = ultimoAlvo === "destaque" ? paleta.destaque : ultimoAlvo === "textos" ? paleta.texto : paleta.titulo;
  const cor = (dir === "clarear" ? mixColors(base, "#FFFFFF", 0.35) : mixColors(base, "#000000", 0.25)).toUpperCase();
  return ultimoAlvo === "destaque" ? { tipo: "cor_destaque", cor } : { tipo: "cor_texto", alvo: ultimoAlvo, cor };
}

/** Último elemento pintado depois destas ações (fundo/paleta zeram; sem ação de cor, mantém). */
export function ultimoAlvoCorApos(anterior: AlvoCorElemento | undefined, acoes: AcaoPedida[]): AlvoCorElemento | undefined {
  for (const a of [...acoes].reverse()) {
    if (a.tipo === "cor_texto" && (a.alvo === "titulo" || a.alvo === "textos" || a.alvo === "todos")) return a.alvo;
    if (a.tipo === "cor_destaque") return "destaque";
    if (a.tipo === "cor_fundo" || a.tipo === "paleta_marca") return undefined;
  }
  return anterior;
}

// ---------------------------------------------------------------------------
// Rotação da foto ("gira a foto", "coloca a foto em pé", "vira 90 graus")
// ---------------------------------------------------------------------------

/**
 * Sentido da rotação pedida para a FOTO, ou null. Rede de segurança do interpretador: o pedido
 * de girar sempre vira a ação girar_foto (antes, às vezes virava "outro estilo" ou nada).
 */
export function pedidoDeGiro(text: string): "horario" | "anti_horario" | "inverter" | null {
  const t = normalizeText(text);
  const fala =
    /\b(gira|girar|gire|rotaciona|rotacionar|rotacione|roda|rodar|rode|vira|virar|vire|endireita|endireitar|desvira)\b/.test(t) ||
    /\b(deitad[ao]|de lado|em pe|de pe|em retrato|na vertical|de cabeca pra baixo|de cabeca para baixo|ponta cabeca|90 graus|180 graus|90o|180o)\b/.test(t);
  if (!fala) return null;
  // Precisa ser sobre a foto: cita foto/imagem, ou é a forma típica ("tá deitada", "coloca em pé", "vira 90 graus").
  const daFoto = /\b(foto|imagem|selfie|retrato)\b/.test(t) || /\b(deitad[ao]|de lado|em pe|de pe|graus|cabeca)\b/.test(t);
  if (!daFoto) return null;
  // "vira o texto/a logo" ou "virar story" não é a foto.
  if (/\b(texto|titulo|logo|story|stories|feed|formato)\b/.test(t) && !/\b(foto|imagem|selfie)\b/.test(t)) return null;
  if (/\b(180|cabeca pra baixo|cabeca para baixo|ponta cabeca|de cabeca)\b/.test(t)) return "inverter";
  if (/\b(esquerda|anti ?horario|sentido contrario|pro outro lado|para o outro lado)\b/.test(t)) return "anti_horario";
  return "horario";
}

// ---------------------------------------------------------------------------
// Post novo explícito × ajuste; combinar atributos de versões diferentes
// ---------------------------------------------------------------------------

/**
 * Pedido EXPLÍCITO de post novo ("faz um post de Natal…", "cria uma arte nova", "outro post").
 * "Coloca as cores do Dia dos Namorados" sobre a arte em andamento NÃO é post novo.
 */
export function pedeNovoPost(text: string): boolean {
  const t = normalizeText(text);
  return /\b(?:novo|nova|outro|outra) (?:post|arte|story|publicacao)\b|\b(?:post|arte|story|publicacao) (?:novo|nova)\b/.test(t) ||
    /\b(?:faz|faca|fazer|cria|criar|crie|monta|montar|gera|gerar|quero|preciso de|manda)\s+(?:um|uma)\s+(?:post|arte|story|stories|publicacao)\b/.test(t);
}

const ORDINAL_VERSAO: Record<string, number> = { primeira: 1, segunda: 2, terceira: 3, quarta: 4, quinta: 5, sexta: 6 };

/** O que vem da versão citada: o LAYOUT (estilo, composição, foto) ou a PALETA (cores, tema). */
export interface PedidoHibrido {
  versao: number;
  traz: "layout" | "paleta";
}

/**
 * Pedido que combina a versão atual com uma anterior:
 * - "usa essas mesmas cores na versão 2" / "essas cores com o estilo da versão 2" → fica a paleta
 *   ATUAL e volta o layout (estilo, composição, foto) da versão 2;
 * - "usa as cores da versão 2 nessa aqui" → fica o layout atual e volta a paleta da versão 2.
 * Null = não é pedido híbrido (ex.: "volta pra versão 2" restaura a versão inteira).
 */
export function pedidoHibridoDeVersao(text: string): PedidoHibrido | null {
  const t = normalizeText(text);
  const VER = "(?:versao|opcao|arte|v)";
  const m = new RegExp(String.raw`\b${VER}\s*(\d{1,2})\b`).exec(t) ?? new RegExp(String.raw`\b(primeira|segunda|terceira|quarta|quinta|sexta)\s+${VER}\b`).exec(t);
  if (!m) return null;
  const versao = /^\d+$/.test(m[1]) ? Number(m[1]) : ORDINAL_VERSAO[m[1]];
  if (!versao) return null;
  const COR = "(?:cor|cores|paleta|tons?|tema)";
  if (!new RegExp(String.raw`\b${COR}\b`).test(t)) return null;
  // "essas/estas/mesmas cores", "mantém as cores", "com as cores daqui": a paleta é a ATUAL.
  const corAtual = new RegExp(
    String.raw`\b(?:essas?|estas?|mesmas?|mesmo|atua(?:l|is))\s+(?:mesm[ao]s?\s+)?${COR}\b|\b${COR}\s+(?:atua(?:l|is)|daqui|dessa|desta|de agora)\b|\b(?:mant[eé]m|manter|mantem|conserva|deixa|fica com)\s+(?:as\s+|a\s+|o\s+)?(?:mesm[ao]s?\s+)?${COR}\b`,
  ).test(t);
  // "as cores DA versão 2": a paleta vem de lá.
  const corDeLa = new RegExp(String.raw`\b${COR}\s+(?:da|de|do)\s+(?:${VER}\s*\d{1,2}|(?:primeira|segunda|terceira|quarta|quinta|sexta)\s+${VER})\b`).test(t);
  if (corAtual) return { versao, traz: "layout" };
  if (corDeLa) return { versao, traz: "paleta" };
  return null;
}

/** Campos que um pedido híbrido traz da versão citada (layout ou paleta). */
export function camposDoHibrido(snap: PostSnapshot, traz: PedidoHibrido["traz"]): Partial<PostState> {
  if (traz === "layout") {
    return {
      layoutStyle: snap.layoutStyle,
      composicao: snap.composicao,
      formato: snap.formato,
      fotoUrl: snap.fotoUrl,
      fotoPropria: snap.fotoPropria,
      fotoSeed: snap.fotoSeed,
      enquadramento: snap.enquadramento,
    };
  }
  return {
    variantePaleta: snap.variantePaleta,
    corFundo: snap.corFundo,
    corDestaque: snap.corDestaque,
    corTitulo: snap.corTitulo,
    corTexto: snap.corTexto,
    coresExatas: snap.coresExatas,
    sazonal: snap.sazonal,
  };
}

/** Snapshot da versão n, ou (com as 2 opções da primeira arte) o da opção n. */
export function snapshotParaHibrido(state: PostState, n: number): PostSnapshot | null {
  const daVersao = state.versao !== n ? snapshotDaVersao(state, n) : null;
  if (daVersao) return daVersao;
  if (n === 1 || n === 2) {
    const op = [...(state.artesEnviadas ?? [])].reverse().find((a) => a.opcao === n);
    if (op) return op.snapshot;
  }
  return state.versao === n ? snapshotDaVersao(state, n) : null;
}

/**
 * Trecho do pedido que fala do FUNDO ("coloca o fundo vermelho", "vermelho no fundo"), para achar a
 * cor citada por nome sem pegar a do título; sem a palavra "fundo", o pedido inteiro.
 */
export function trechoDoFundo(text: string): string {
  const t = normalizeText(text);
  const i = t.search(/\bfundo\b/);
  if (i < 0) return t;
  // normalizeText já tirou a pontuação: os trechos se separam pelo " e o/a …".
  const depois = t.slice(i, i + 40).split(/ e (?:o|a|os|as|no|na) /)[0];
  const antes = t.slice(Math.max(0, i - 28), i).split(/ e /).pop() ?? "";
  return `${antes} ${depois}`;
}

const ACOES_DE_COR = ["cor_fundo", "paleta_marca", "cor_texto", "cor_destaque"];

/**
 * Ações do GPT num pedido de tema sazonal ("coloca as cores do Dia dos Namorados"): a paleta vem
 * inteira da data (sem cores soltas) e o estilo/composição da arte ficam como estão — a cliente
 * pediu cores, não outro layout (só se ela falou de estilo/disposição).
 */
export function acoesDoPedidoSazonal(acoes: AcaoPedida[], pedido: string): AcaoPedida[] {
  const falaDeLayout = mentionsLayout(pedido);
  return acoes.filter((a) => !ACOES_DE_COR.includes(a.tipo) && (falaDeLayout || (a.tipo !== "estilo" && a.tipo !== "composicao")));
}

/**
 * Cores pedidas por NOME nas ações do GPT ("coloca o fundo vermelho" → cor_fundo #FF0000): o fundo
 * vira o tom editorial da tabela (rubi #7A1E2E, com os textos dele) e qualquer hex do GPT sem a
 * cliente ter digitado um hex é suavizado (sem neon). Hex digitado fica como ela escreveu.
 */
export function coresEditoriaisNasAcoes(acoes: AcaoPedida[], pedido: string): { acoes: AcaoPedida[]; corEditorial: CorEditorial | null } {
  if (temHexDigitado(pedido)) return { acoes, corEditorial: null };
  let corEditorial: CorEditorial | null = null;
  const novas = acoes.map((a) => {
    if (typeof a.cor !== "string" || !isHexColor(a.cor)) return a;
    if (a.tipo === "cor_fundo") {
      const tabela = corEditorialCitada(trechoDoFundo(pedido));
      if (tabela) corEditorial = tabela;
      return { ...a, cor: tabela ? tabela.fundo : suavizarCorPedida(a.cor, "fundo") };
    }
    if (a.tipo === "cor_texto" || a.tipo === "cor_destaque") return { ...a, cor: suavizarCorPedida(a.cor, "texto") };
    return a;
  });
  return { acoes: novas, corEditorial };
}

/** Textos (título, destaque, subtítulo) do fundo editorial aplicados ao rascunho, salvo os que ela pediu. */
export function aplicarTextosDoFundo(draft: PostState, cores: Pick<CorEditorial, "titulo" | "destaque" | "texto">, acoes: AcaoPedida[]): void {
  if (!acoes.some((a) => a.tipo === "cor_texto")) {
    draft.corTitulo = cores.titulo;
    draft.corTexto = cores.texto;
  }
  if (!acoes.some((a) => a.tipo === "cor_destaque")) draft.corDestaque = cores.destaque;
}

/**
 * Pedido híbrido sobre o estado: os campos que vêm da versão citada (layout OU paleta) e as ações
 * do GPT que ficam (sem voltar_versao/estilo/cores, que o híbrido já resolve). Null = não é híbrido
 * ou a versão citada não existe.
 */
export function visualDoHibrido(
  state: PostState,
  pedido: string,
  acoes: AcaoPedida[],
): { campos: Partial<PostState>; acoes: AcaoPedida[]; hibrido: PedidoHibrido; estiloDaVersao: string | undefined } | null {
  const hibrido = pedidoHibridoDeVersao(pedido);
  if (!hibrido) return null;
  const snap = snapshotParaHibrido(state, hibrido.versao);
  if (!snap) return null;
  return {
    campos: camposDoHibrido(snap, hibrido.traz),
    acoes: acoes.filter((a) => !["voltar_versao", "desfazer", "estilo", "composicao", "trocar_foto", ...ACOES_DE_COR].includes(a.tipo)),
    hibrido,
    estiloDaVersao: snap.layoutStyle,
  };
}

// ---------------------------------------------------------------------------
// Enquadramento da foto por frase curta ("mais pra direita", "sobe mais", "centraliza o olho")
// ---------------------------------------------------------------------------

export interface PedidoPosicaoFoto {
  horizontal: "manter" | "esquerda" | "centro" | "direita";
  /** subir/descer = movimento que ela vê na arte; topo/base = mostrar mais o topo/a base da foto. */
  vertical: "manter" | "subir" | "descer" | "topo" | "centro" | "base";
}

/** Assunto da FOTO citado (a foto em si ou o que aparece nela). */
const ASSUNTO_DA_FOTO = /\b(foto|fotos|imagem|rosto|olho|olhos|olhar|cilio|cilios|sobrancelha|sobrancelhas|modelo|cliente)\b/;
/** Outro elemento ou outro ajuste no pedido: aí não é só mover a foto. */
const OUTRO_ASSUNTO = /\b(titulo|subtitulo|texto|textos|frase|letra|letras|selo|logo|logotipo|marca|botao|cta|arroba|preco|valor|desconto|legenda|cor|cores|fundo|paleta|estilo|layout|disposicao|composicao|zoom|afasta|aproxima|gira|vira|clareia|escurece|brilho|post|story|stories)\b/;

/**
 * Pedido curto de enquadramento da foto, lido sem o GPT: "mais pra direita", "a foto mais para
 * direita", "puxa um pouco pra esquerda", "sobe mais", "desce mais", "centraliza o olho/rosto".
 * Direções seguem as da ação posicao_foto: "sobe o rosto/a foto" = o rosto vai PARA CIMA na arte
 * (subir); "desce" = para baixo (descer); "mostra mais o topo" = topo; direita = mostra mais o lado direito. Fala de outro elemento (logo, selo, texto) ou de outro ajuste: null.
 */
export function pedidoDePosicaoFoto(text: string): PedidoPosicaoFoto | null {
  // Selo de desconto ("coloca o 30% mais para cima"): é o selo, nunca a foto.
  if (mentionsSelo(text)) return null;
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || OUTRO_ASSUNTO.test(t)) return null;
  const palavras = t.split(" ").length;
  // Sem citar a foto, só frase curta de direção ("mais para direita", "sobe mais").
  if (!ASSUNTO_DA_FOTO.test(t) && palavras > 6) return null;
  const centro = /\b(centraliz\w*|no centro|no meio|bem no meio)\b/.test(t);
  const horizontal: PedidoPosicaoFoto["horizontal"] = /\bdireit\w*/.test(t) ? "direita" : /\besquerd\w*/.test(t) ? "esquerda" : centro ? "centro" : "manter";
  const vertical: PedidoPosicaoFoto["vertical"] =
    /\b(mostr\w*|aparec\w*|cortad\w*)\b.{0,30}\b(topo|em cima|de cima|parte de cima|testa)\b/.test(t) ? "topo"
    : /\b(mostr\w*|aparec\w*|cortad\w*)\b.{0,30}\b(parte de baixo|embaixo|de baixo|queixo)\b/.test(t) ? "base"
    : /\b(sobe|subir|suba|subo|sobe mais|levant\w*|(pra|para|mais) (pra |para )?cima)\b/.test(t) ? "subir"
    : /\b(desce|descer|desca|desco|abaix\w*|(pra|para|mais) (pra |para )?baixo)\b/.test(t) ? "descer"
    : /\btopo\b/.test(t) ? "topo"
    : centro ? "centro" : "manter";
  if (horizontal === "manter" && vertical === "manter") return null;
  // "sobe"/"desce" sem citar a foto e sem "mais": pode ser outra coisa ("sobe o post") — só com a foto ou "mais".
  if (!ASSUNTO_DA_FOTO.test(t) && horizontal === "manter" && vertical !== "centro" && !/\b(mais|pouco|pouquinho|ainda)\b/.test(t)) return null;
  return { horizontal, vertical };
}

/** Erros de digitação rápida nos verbos de posição ("sua" logo depois de "suba a foto"). */
const TYPOS_POSICAO: [RegExp, string][] = [
  [/^(sua|suab|sbua|soba|sub|suva|sube)\b/, "suba"],
  [/^(sob|sbe|soeb)\b/, "sobe"],
  [/^(dece|desse|dessa|desca|deca|dsce|decse)\b/, "desce"],
];

/**
 * Pedido curto que só faz sentido como continuação do ajuste de posição anterior (WhatsApp, digitação
 * rápida): "sua só mais um pouquinho" depois de "suba a foto" → "suba so mais um pouquinho"; "mais um
 * pouquinho" sozinho → repete o pedido anterior. Fora desse contexto (ou já entendido): null.
 */
export function corrigirDigitacaoDePosicao(text: string, anterior: string | null | undefined): string | null {
  if (!anterior || !pedidoDePosicaoFoto(anterior) || pedidoDePosicaoFoto(text)) return null;
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 7) return null;
  for (const [re, verbo] of TYPOS_POSICAO) {
    if (!re.test(t)) continue;
    const corrigido = t.replace(re, verbo);
    if (pedidoDePosicaoFoto(corrigido)) return corrigido;
  }
  if (/^(so |e )?(mais|mais um pouco|mais um pouquinho|um pouco mais|um pouquinho mais|mais um tiquinho|mais so um pouco|ainda mais)( mais)?( por favor)?$/.test(t)) return anterior;
  return null;
}

/**
 * "Tire os benefícios", "sem benefícios", "tira as frases da foto", "remove os tópicos", "apaga a
 * lista": a arte volta limpa, sem os tópicos (nunca "não entendi").
 */
export function pedidoTirarBeneficios(text: string): boolean {
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (/\blegenda\b/.test(t)) return false;
  const alvo = "(beneficios?|vantagens?|topicos?|itens|frases|lista|pilulas?|baloes|balaozinhos?|bolinhas)";
  return new RegExp(`\\b(tir\\w*|remov\\w*|apag\\w*|exclu\\w*|retir\\w*|limp\\w*|some com|sem)\\b.{0,24}\\b${alvo}\\b`).test(t) ||
    new RegExp(`\\b${alvo}\\b.{0,16}\\b(fora|nao precisa|desnecessari\\w*)\\b`).test(t);
}

/** "Coloque os benefícios", "adiciona as vantagens", "com os benefícios do procedimento". */
export function pedidoDeBeneficios(text: string): boolean {
  if (pedidoTirarBeneficios(text)) return false;
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  return /\b(coloc\w*|coloqu\w*|adicion\w*|acrescent\w*|poe|ponha|bot[ae]\w*|inclu\w*|com|mostr\w*|quero|insir\w*|insere|faz\w*|faca|cria\w*)\b.{0,24}\b(beneficios|vantagens|topicos)\b/.test(t) ||
    /^(os |as )?(beneficios|vantagens)( do procedimento| dele| dela)?$/.test(t);
}

/** "Usa outra foto", "troca a foto", "outra imagem" (sem dizer "do banco"/"do estúdio"). */
export function pedeOutraFotoPropria(text: string): boolean {
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ");
  return pedeOutraFoto(text) && !/\b(banco|estudio|profissional|sistema)\b/.test(t);
}

/**
 * Outra foto DA CLIENTE diferente da atual: a última que ela mandou na conversa (se for outra) ou a
 * de uma versão anterior deste post. Null = ela só mandou esta foto.
 */
export function outraFotoPropria(state: Pick<PostState, "fotoUrl" | "historico">, ultimaFoto: string | null | undefined): string | null {
  if (ultimaFoto && ultimaFoto !== state.fotoUrl) return ultimaFoto;
  const anterior = [...(state.historico ?? [])].reverse().find((h) => h.fotoPropria && h.fotoUrl && h.fotoUrl !== state.fotoUrl);
  return anterior?.fotoUrl ?? null;
}

/**
 * Snapshot COMPLETO de uma arte citada (reply): foto, rotação/enquadramento, direção (arquitetura +
 * atmosfera), estilo, textos e benefícios — o novo pedido é aplicado sobre ELA, nunca sobre a mais recente.
 */
export function estadoDaArteCitada(snap: PostSnapshot): Partial<PostState> {
  const campos = {} as Record<string, unknown>;
  for (const k of SNAPSHOT_KEYS) if (k !== "versao" && k !== "imageUrl" && k !== "assinatura") campos[k] = (snap as Record<string, unknown>)[k];
  return campos as Partial<PostState>;
}

/** Lados da foto que não andam mais (eixo pedido já em ±1 ou sem sobra na janela). */
export function ladosNoLimite(
  pedido: PedidoPosicaoFoto,
  antes: { x: number | null; y: number | null },
  depois: { x: number | null; y: number | null },
  folga: { x: number; y: number } | null,
): string[] {
  const lados: string[] = [];
  const ok = (eixo: "x" | "y", lado: string) => {
    if (lado === "manter" || lado === "centro") return;
    const semSobra = folga !== null && folga[eixo] < 8;
    if (semSobra || antes[eixo] === depois[eixo]) lados.push(lado === "topo" || lado === "descer" ? "de cima" : lado === "base" || lado === "subir" ? "de baixo" : lado === "direita" ? "do lado direito" : "do lado esquerdo");
  };
  ok("x", pedido.horizontal);
  ok("y", pedido.vertical);
  return lados;
}

// ---------------------------------------------------------------------------
// Retoque DENTRO da foto (não suportado) e "volta a imagem que tava"
// ---------------------------------------------------------------------------

/** Fala do texto da arte/legenda: aí "cílios mais cheios" é frase, não retoque da foto. */
const FALA_DE_TEXTO = /\b(titulo|subtitulo|texto|frase|legenda|escreve|escrito|chamada)\b/;

/** Pedidos de mexer no que aparece dentro da foto, com a descrição curta para o aviso. */
const RETOQUES: [RegExp, string][] = [
  [/\bcilios?\b[^.!?]{0,40}\b(cheios?|volumos[oa]s?|volume|grandes?|maiores|longos?|compridos?|densos?|marcados?|escuros?|curvados?)\b/, "deixar os cílios mais cheios"],
  [/\b(aumenta\w*|engross\w*|alonga\w*|preench\w*|volume|encorp\w*|enche\w*)\b[^.!?]{0,30}\bcilios?\b/, "deixar os cílios mais cheios"],
  [/\bsobrancelhas?\b[^.!?]{0,30}\b(cheias?|grossas?|preenchidas?|definidas?|escuras?|desenhadas?)\b/, "mexer na sobrancelha da foto"],
  [/\bolheiras?\b/, "tirar as olheiras"],
  [/\b(tira\w*|remove\w*|apaga\w*|disfarc\w*|esconde\w*|some\w*|sem)\b[^.!?]{0,25}\b(manchas?|espinhas?|rugas?|acnes?|poros?|cicatriz\w*|pintas?)\b/, "tirar marcas da pele"],
  [/\b(cor|tom)\s+d[oa]s?\s+(olhos?|cabelos?|labios?|boca|pele)\b/, "mudar a cor dos olhos/cabelo"],
  [/\b(olhos?|cabelos?)\s+(mais\s+)?(azu\w*|verde\w*|loir\w*|ruiv\w*|castanh\w*|pret\w*|claros?|escuros?)\b/, "mudar a cor dos olhos/cabelo"],
  [/\b(adiciona\w*|coloca\w*|poe|bota\w*|passa\w*|aplica\w*|acrescenta\w*|faz\w*)\b[^.!?]{0,20}\b(maquiagem|make|batom|rimel|delineador|blush)\b/, "adicionar maquiagem"],
];

/**
 * Pedido de retoque DENTRO da foto ("deixa os cílios mais cheios", "aumenta o volume dos cílios
 * na foto", "tira a olheira", "muda a cor do olho/cabelo", "adiciona maquiagem"). O renderizador
 * não edita a pessoa na imagem: o bot avisa com honestidade (e nunca sorteia outra foto por isso).
 * Devolve as descrições curtas do que foi pedido (vazio = não é retoque).
 */
export function pedidoDeRetoqueNaFoto(text: string): string[] {
  const t = normalizeText(text).replace(/[^a-z0-9 .!?]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || FALA_DE_TEXTO.test(t)) return [];
  return [...new Set(RETOQUES.filter(([re]) => re.test(t)).map(([, d]) => d))];
}

/**
 * "Volta a imagem que tava", "volta pra foto anterior", "a foto de antes de volta": a FOTO da
 * versão anterior (não uma foto nova do banco). "Volta pra minha foto" é usar_foto_cliente.
 */
export function pedidoVoltarFoto(text: string): boolean {
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!/\b(foto|imagem)\b/.test(t) || /\bminha foto\b/.test(t)) return false;
  const volta = /\b(volt\w*|retorn\w*|devolv\w*|de volta|desfaz\w*|deixa)\b/.test(t);
  const anterior = /\b(que (tava|estava|era|tinha|eu gostei)|anterior|de antes|antiga|original|da primeira|como (tava|estava|era))\b/.test(t);
  return volta && anterior;
}

/** Campos da foto de uma versão (a foto em si e o recorte dela). */
export type FotoDaVersao = Pick<PostState, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte" | "enquadramento">;

/** Qual foto a versão mostra: a URL (foto da cliente ou do estúdio escolhida) ou a semente do banco. */
function chaveDaFoto(s: Pick<PostState, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte">): string {
  return s.fotoPropria || s.fotoUrl ? `url:${s.fotoUrl}` : `seed:${s.fotoSeed}:${s.fotoFonte ?? "auto"}`;
}

/**
 * Foto da versão anterior com OUTRA foto (a mais recente no histórico), com o enquadramento dela,
 * para "volta a imagem que tava". null = a arte sempre teve esta mesma foto.
 */
export function fotoAnteriorDoHistorico(state: Pick<PostState, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte" | "historico">): FotoDaVersao | null {
  const atual = chaveDaFoto(state);
  const snap = [...(state.historico ?? [])].reverse().find((h) => chaveDaFoto(h) !== atual);
  if (!snap) return null;
  return { fotoUrl: snap.fotoUrl ?? "", fotoPropria: Boolean(snap.fotoPropria), fotoSeed: snap.fotoSeed, fotoFonte: snap.fotoFonte, enquadramento: snap.enquadramento };
}

/** Pedido EXPLÍCITO de outra foto ("troca a foto", "outra imagem", "foto do banco"). */
export function pedeOutraFoto(text: string): boolean {
  const t = normalizeText(text).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ");
  return /\b(troc\w*|substitu\w*)\b( (a|essa|esta|por|de))* (foto|imagem)\b|\boutra (foto|imagem)\b|\bfoto do banco\b/.test(t);
}

export interface PedidoDeFotoTratado {
  acoes: AcaoPedida[];
  naoSuportado: string[];
  /** Retoques pedidos dentro da foto (vazio = nenhum): viram o aviso honesto. */
  retoque: string[];
  /** Foto da versão anterior a restaurar ("volta a imagem que tava"), ou null. */
  fotoDeVolta: FotoDaVersao | null;
  /** Pediu a foto anterior, mas a arte sempre teve esta mesma foto. */
  semFotoAnterior: boolean;
  /** O GPT trocava a foto/estilo por causa do retoque (descartado). */
  descartouTroca: boolean;
}

/**
 * Retoque dentro da foto e "volta a imagem que tava" num ajuste da arte, sem depender do GPT:
 *  - retoque ("deixa os cílios mais cheios") nunca vira trocar_foto/outro estilo — só o aviso;
 *  - "volta a imagem que tava" devolve a foto anterior do histórico (nunca sorteia), mesmo
 *    junto de um retoque ("volta a imagem que tava porém coloca os cílios mais cheios").
 * `fotoEnviada` = a cliente mandou uma foto agora (ela vence tudo).
 */
export function tratarPedidoDeFoto(
  pedido: string,
  acoes: AcaoPedida[],
  naoSuportado: string[],
  atual: Pick<PostState, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte" | "historico">,
  fotoEnviada = false,
): PedidoDeFotoTratado {
  const out: PedidoDeFotoTratado = { acoes, naoSuportado, retoque: [], fotoDeVolta: null, semFotoAnterior: false, descartouTroca: false };
  if (fotoEnviada) return out;
  out.retoque = pedidoDeRetoqueNaFoto(pedido);
  if (out.retoque.length) {
    const antes = out.acoes.length;
    // Também sai o "texto/legenda" que o GPT às vezes inventa ecoando o pedido (legenda reescrita com
    // "deixa os cílios mais cheios"): pedido de retoque nunca fala de texto (ver FALA_DE_TEXTO).
    out.acoes = out.acoes.filter((a) => !(a.tipo === "trocar_foto" && !pedeOutraFoto(pedido)) &&
      !(!mentionsLayout(pedido) && ((a.tipo === "estilo" && a.estilo === "outro") || a.tipo === "composicao")) &&
      a.tipo !== "texto_arte" && a.tipo !== "legenda");
    out.descartouTroca = out.acoes.length < antes;
    // O aviso próprio substitui o que o GPT escreveu sobre a foto (sem repetir o mesmo recado).
    out.naoSuportado = naoSuportado.filter((s) => !/foto|imagem|c[ií]lio|olheir|olho|cabelo|maquiag|sobrancelh|pele|retoc|volume/i.test(s));
  }
  if (pedidoVoltarFoto(pedido)) {
    out.acoes = out.acoes.filter((a) => a.tipo !== "trocar_foto" && a.tipo !== "usar_foto_cliente" && a.tipo !== "desfazer" &&
      !(a.tipo === "voltar_versao" && !/\d/.test(pedido)));
    out.fotoDeVolta = fotoAnteriorDoHistorico(atual);
    out.semFotoAnterior = !out.fotoDeVolta;
  }
  return out;
}

// ---------------------------------------------------------------------------
// "Troca a foto" com as fotos do estúdio (aba do painel)
// ---------------------------------------------------------------------------

/** Tema do post para casar com as etiquetas das fotos do estúdio. */
export function temaDoPost(state: Pick<PostState, "dados" | "mensagens">): TemaDoPost {
  const d = state.dados;
  return { texto_destaque: d.texto_destaque, subtitulo: d.subtitulo, acao_promocional: d.acao_promocional, servicos: d.servicos, mensagem_original: mensagemDaOferta(state.mensagens) };
}

/** Foto do estúdio que uma versão mostrou (null = da cliente ou do banco do nicho). */
function fotoDoEstudioNaVersao(s: Pick<PostState, "fotoUrl" | "fotoPropria" | "fotoSeed" | "fotoFonte">, fotos: readonly FotoEstudio[], tema: TemaDoPost): string | null {
  if (s.fotoPropria || s.fotoFonte === "generica") return null;
  if (s.fotoFonte === "estudio") return s.fotoUrl || null;
  return escolherFotoEstudio(fotos, tema, s.fotoSeed)?.url ?? null;
}

/**
 * Foto depois de "troca a foto": com fotos do estúdio, a próxima foto REAL compatível que ainda
 * não apareceu neste post (sem repetir a atual); acabaram (ou nenhuma compatível) → banco do nicho
 * ("generica", semente seguinte). `fotoAtual` = a URL desenhada na arte atual.
 */
export function fotoDaTroca(
  atual: Pick<PostState, "dados" | "mensagens" | "historico">,
  fotos: readonly FotoEstudio[] | null | undefined,
  fotoAtual: string,
): { fotoUrl: string; fotoFonte: "estudio" | "generica" } {
  if (!fotos?.length) return { fotoUrl: "", fotoFonte: "generica" };
  const tema = temaDoPost(atual);
  const usadas = (atual.historico ?? []).map((h) => fotoDoEstudioNaVersao(h, fotos, tema)).filter((u): u is string => Boolean(u));
  const proxima = proximaFotoEstudio(fotos, tema, fotoAtual, usadas);
  return proxima ? { fotoUrl: proxima.url, fotoFonte: "estudio" } : { fotoUrl: "", fotoFonte: "generica" };
}

// ---------------------------------------------------------------------------
// Campanha Pro: quando o pedido tem perfil de campanha de impacto
// ---------------------------------------------------------------------------

const CAMPANHA_EXPLICITA = /\b(estilo (de )?campanha|campanha pro|poster (promocional|de campanha)|estilo (de )?poster|estilo (de )?black friday|cara de (campanha|lancamento))\b/;
const DATA_DE_IMPACTO = /\b(black ?friday|black ?november|cyber ?monday|esquenta black|semana black)\b/;
const FORMACAO = /\b(curso|cursos|formacao|formacoes|turma|turmas|workshop|mentoria|masterclass|treinamento|capacitacao)\b/;

/**
 * O pedido pede o pôster de campanha (Campanha Pro)? Pedido explícito ("estilo campanha", "pôster
 * promocional", "estilo Black Friday"), Black Friday, lançamento de formação/curso ou formação com
 * desconto forte (≥ 30%), ou 2 ofertas diferentes na mesma arte. Post comum do dia a dia: null.
 */
export function pedidoDeCampanhaPro(
  text: string,
  dados: { ofertas?: { nome: string; destaque: string }[]; tema_comemorativo?: { nome?: string } | null; acao_promocional?: string },
): { motivo: string; explicito: boolean } | null {
  const t = normalizeText(text);
  if (CAMPANHA_EXPLICITA.test(t)) return { motivo: "pedido explícito de pôster de campanha", explicito: true };
  if (DATA_DE_IMPACTO.test(t) || DATA_DE_IMPACTO.test(normalizeText(dados.tema_comemorativo?.nome ?? ""))) return { motivo: "Black Friday", explicito: false };
  const ofertas = (dados.ofertas ?? []).filter((o) => /\d/.test(o.destaque ?? ""));
  if (ofertas.length >= 2) return { motivo: "2 ofertas na mesma arte", explicito: false };
  const tudo = `${t} ${normalizeText(dados.acao_promocional ?? "")}`;
  if (FORMACAO.test(tudo)) {
    if (/\b(lancamento|lancando|lanca|nova turma|turma nova|inscricoes abertas|abri(u|ram)? as inscricoes)\b/.test(tudo)) return { motivo: "lançamento de formação/curso", explicito: false };
    const pct = Math.max(0, ...[...tudo.matchAll(/(\d{1,3})\s*(%|por cento)/g)].map((m) => Number(m[1])));
    if (pct >= 30) return { motivo: `formação com ${pct}% de desconto`, explicito: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Assunto do post (procedimento/curso) trocado ou corrigido
// ---------------------------------------------------------------------------

/** Mensagem que corrige o ASSUNTO do post ("o advanced brow é sobre brow lamination, não cílios"). */
export function pareceCorrecaoDeAssunto(text: string): boolean {
  const t = normalizeText(text);
  return /\b(e sobre|eh sobre|fala sobre|na verdade|nao e de|nao e sobre|nao e o|o curso e|o certo e|errad\w*|corrig\w*|e de sobrancelha|e de cilios|nao (tem|tem nada) a ver)\b/.test(t) ||
    /\bnao (e )?(cilios|sobrancelhas?|unhas?|cabelo|pele)\b/.test(t);
}

/**
 * O título novo fala de OUTRO assunto? (nenhum serviço do post nem palavra do título atual nele):
 * "ADVANCED BROW" num post de extensão de cílios = sim; "TURMA VIP: EXTENSÃO DE CÍLIOS" = não.
 */
export function tituloTrocaDeAssunto(tituloNovo: string, servicos: readonly string[], tituloAtual: string): boolean {
  const VAGAS = new Set(["curso", "cursos", "turma", "formacao", "promocao", "black", "friday", "desconto", "especial", "vip", "nova", "novo", "lancamento", "aula", "workshop"]);
  const raiz = (w: string) => w.slice(0, 5);
  const palavras = (t: string) => normalizeText(t).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !VAGAS.has(w)).map(raiz);
  const novo = new Set(palavras(tituloNovo));
  if (!novo.size || !servicos.length) return false;
  const doPost = new Set([...servicos.flatMap(palavras), ...palavras(tituloAtual)]);
  return ![...novo].some((w) => doPost.has(w));
}

/** "Troca o título por algo mais chamativo" — pede título NOVO sem ditar o texto (nada entre aspas, nada de "para Turma VIP"). */
export function pedeTituloNovoSemDitar(text: string): boolean {
  const t = normalizeText(text);
  if (!/\b(titulo|nome)\b/.test(t)) return false;
  if (!/\b(troca|troque|muda|mude|altera|outro|novo|refaz|melhora|chamativ\w*|diferente)\b/.test(t)) return false;
  if (/["“”']/.test(text)) return false;
  // O que vem depois do ÚLTIMO "para/pra/por/como" é o texto ditado ("para algo mais chamativo" não é).
  const ditas = [...t.matchAll(/\b(para|pra|por|como)\s+(\S+)/g)];
  const ultima = ditas[ditas.length - 1];
  return !(ultima && !/^(algo|um|uma|outro|outra|algum|alguma|mais|menos|isso)$/.test(ultima[2]));
}

// ---------------------------------------------------------------------------
// Briefing relâmpago (Campanha Pro com pedido curto)
// ---------------------------------------------------------------------------

/** Detalhes de campanha que o pedido já traz (oferta, modalidade, data/horário, urgência, bônus). */
export function detalhesDaCampanha(text: string): Set<"oferta" | "modalidade" | "data" | "urgencia" | "bonus"> {
  const t = normalizeText(text);
  const out = new Set<"oferta" | "modalidade" | "data" | "urgencia" | "bonus">();
  if (/\d+\s*(%|por cento|reais|off)\b|r\$\s*\d|\d+\s*%|\b(metade do preco|pela metade|desconto de \d)/.test(t)) out.add("oferta");
  if (/\b(vip|turma|individual|online|presencial|em grupo|particular|imersao)\b/.test(t)) out.add("modalidade");
  if (/\b(dia \d{1,2}|\d{1,2}\/\d{1,2}|\d{1,2}h\b|\d{1,2}:\d{2}|horario|segunda|terca|quarta|quinta|sexta|sabado|domingo|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|datas? combinad\w*)/.test(t)) out.add("data");
  if (/\b(so ate|somente ate|ate (o dia|sexta|sabado|domingo|amanha)|ultimas vagas|vagas limitadas|poucas vagas|so (esta|essa|nesta|nessa) semana|so hoje|somente hoje|por tempo limitado|ultimo dia|ultimos dias)\b/.test(t)) out.add("urgencia");
  if (/\b(certificad\w*|apostila|kit|brinde|bonus|material|coffee|mentoria inclusa|acompanhamento|suporte)\b/.test(t)) out.add("bonus");
  return out;
}

export interface BriefingRelampago {
  /** O que falta perguntar (rótulos para a mensagem). */
  faltam: ("curso" | "oferta" | "modalidade" | "data" | "urgencia" | "bonus" | "endereco")[];
  /** Cursos cadastrados para sugerir quando o pedido não diz qual. */
  cursos: string[];
}

/**
 * O pedido merece o briefing relâmpago? Só com perfil de Campanha Pro (Black Friday, lançamento ou
 * promoção de curso/formação, pôster promocional) E pobre em detalhes (menos de 2 entre oferta,
 * modalidade, data/horário, urgência e bônus). Post comum ou pedido já completo: null (gera direto).
 */
export function briefingRelampago(text: string, opts: { cursos?: readonly string[]; endereco?: string | null } = {}): BriefingRelampago | null {
  const t = normalizeText(text);
  const campanha = pedidoDeCampanhaPro(text, {}) ?? (FORMACAO.test(t) && /\b(promo\w*|desconto|oferta|lancamento|lanca\w*|vagas?|inscric\w*)\b/.test(t) ? { motivo: "promoção de curso", explicito: false } : null);
  if (!campanha) return null;
  const tem = detalhesDaCampanha(text);
  if (tem.size >= 2) return null;
  const cursos = (opts.cursos ?? []).filter((c) => c.trim());
  const citouCurso = cursos.some((c) => t.includes(normalizeText(c)));
  const faltam: BriefingRelampago["faltam"] = [];
  // Curso genérico ("promoção de curso") com cursos cadastrados: pergunta qual entra na arte.
  if (cursos.length && !citouCurso && FORMACAO.test(t)) faltam.push("curso");
  for (const k of ["oferta", "modalidade", "data", "urgencia", "bonus"] as const) if (!tem.has(k)) faltam.push(k);
  if (opts.endereco) faltam.push("endereco");
  return { faltam, cursos: citouCurso ? [] : cursos.slice(0, 3) };
}

/** "Pode gerar assim", "só isso", "gera direto": pula o briefing e gera com o pedido inicial. */
export function pulaBriefing(text: string): boolean {
  return /^(pode )?(gerar|gera|gere|faz|fazer|faca|manda)( direto| assim| ai| logo| desse jeito| sem)?\b|\b(so isso|pode gerar|gera direto|gerar direto|pode ser assim|assim mesmo|sem detalhes|nao tem mais|nada mais|ta bom assim|pode fazer assim)\b/.test(normalizeText(text));
}

/**
 * Pedido inicial + resposta do briefing num pedido só (o extrator e a conferência dos blocos do
 * pôster leem os detalhes como ditos pela cliente). "Inclui o endereço" vira o endereço cadastrado.
 */
export function mesclarBriefing(original: string, resposta: string, endereco?: string | null): string {
  const t = normalizeText(resposta);
  const querEndereco = Boolean(endereco) && /\b(endereco|local|onde fica)\b/.test(t) && !/\b(sem|nao) (o |coloca |precisa )?(o )?(endereco|local)\b/.test(t);
  return `${original.trim().replace(/[.!]*$/, "")}. Detalhes: ${resposta.trim().replace(/[.!]*$/, "")}${querEndereco ? `. Local: ${endereco}` : ""}.`;
}

// ---------------------------------------------------------------------------
// Campanha Pro: editar ou tirar um bloco do pôster ("tira o até dia 01/10")
// ---------------------------------------------------------------------------

/** Os blocos desenhados no pôster (o que o motor conferiu), por campo de editar_campanha. */
export interface BlocosDoPoster {
  tituloScript: string | null;
  ofertas: { nome: string; numero: string; complemento: string }[];
  modalidade: string | null;
  agenda: string | null;
  urgencia: string | null;
  bonus: string | null;
  local: string | null;
}

type CampoBloco = "titulo_script" | "modalidade" | "detalhe_agenda" | "urgencia" | "bonus" | "local_horario" | "ofertas";

const REMOVER = /\b(tira|tire|tirar|tiri|remove|remova|remover|apaga|apague|apagar|exclui|exclua|retira|retire|sem o|sem a|sem os|sem as|elimina|elimine|some com|nao quero o|nao quero a)\b/;
const MUDAR_PARA = /\b(muda|mude|mudar|troca|troque|trocar|altera|altere|alterar|coloca|coloque|poe|deixa|deixe|substitui|substitua)\s+(?:o |a |os |as )?(.+?)\s+(?:para|pra|por)\s+(.+)$/i;

/** Palavras que apontam o bloco sem citar o texto dele. */
const PALAVRAS_DO_BLOCO: [CampoBloco, RegExp][] = [
  ["urgencia", /\b(encerramento|encerra|prazo|validade|vale ate|ate dia|ate o dia|urgencia|ultimo dia|data limite|data final)\b/],
  ["titulo_script", /\b(nome do curso|nome da formacao|letra cursiva|escrita cursiva|letra de mao)\b/],
  ["bonus", /\b(bonus|brinde|certificado|apostila|material)\b/],
  ["local_horario", /\b(endereco|localizacao|local|horario|horarios)\b/],
  ["modalidade", /\b(modalidade|vip)\b/],
  ["detalhe_agenda", /\b(agenda|datas|data|calendario)\b/],
  ["ofertas", /\b(card|cards|cartao|cartoes|ofertas)\b/],
];

const semZero = (n: string) => n.replace(/^0+(?=\d)/, "");
const numerosDe = (t: string) => (normalizeText(t).match(/\d+/g) ?? []).map(semZero);

function valoresDosBlocos(k: BlocosDoPoster): [CampoBloco, string][] {
  const out: [CampoBloco, string | null][] = [
    ["urgencia", k.urgencia], ["detalhe_agenda", k.agenda], ["modalidade", k.modalidade], ["bonus", k.bonus],
    ["local_horario", k.local], ["titulo_script", k.tituloScript],
    ["ofertas", k.ofertas.map((o) => `${o.nome} ${o.numero} ${o.complemento}`).join(" ") || null],
  ];
  return out.filter((e): e is [CampoBloco, string] => Boolean(e[1]?.trim()));
}

/**
 * Qual bloco do pôster o trecho cita: o que tem os MESMOS números ("12/12", "01/10"), senão o que
 * tem as palavras dele ("o VIP", "o Advanced Brow"), senão a palavra do bloco ("dia de encerramento").
 */
function blocoCitado(trecho: string, k: BlocosDoPoster): CampoBloco | null {
  const t = normalizeText(trecho);
  const blocos = valoresDosBlocos(k);
  const nums = numerosDe(trecho);
  if (nums.length) {
    const porNumero = blocos.find(([, v]) => { const nv = numerosDe(v); return nv.length > 0 && nums.every((n) => nv.includes(n)); });
    if (porNumero) return porNumero[0];
  }
  const palavras = t.split(" ").filter((w) => w.length >= 3 && !["tira", "tire", "remove", "remova", "apaga", "data", "dia", "das", "dos", "que", "esse", "essa", "isso", "arte", "post"].includes(w));
  const porTexto = blocos.find(([c, v]) => c !== "ofertas" && normalizeText(v).split(" ").some((w) => w.length >= 3 && palavras.includes(w)));
  // A palavra do bloco vale mais que o texto quando a cliente nomeia o bloco ("tira o bônus").
  const porPalavra = PALAVRAS_DO_BLOCO.find(([, re]) => re.test(t))?.[0] ?? null;
  if (porPalavra && blocos.some(([c]) => c === porPalavra)) return porPalavra;
  if (porTexto) return porTexto[0];
  // "Dia de encerramento"/"prazo" sem bloco de urgência: o bloco que tem a data ("Até dia 01/10").
  if (porPalavra === "urgencia" || porPalavra === "detalhe_agenda") {
    const comData = blocos.find(([c, v]) => (c === "urgencia" || c === "detalhe_agenda") && /\bate\b|\d/.test(normalizeText(v)));
    if (comData) return comData[0];
  }
  return null;
}

/**
 * Pedido de tirar ou trocar um bloco do Campanha Pro, lido sem depender do GPT:
 * "Tira o até dia 01/10" → urgencia ""; "Remova o dia de encerramento" → urgencia "";
 * "muda o bônus para Certificado incluso" → bonus "Certificado incluso". [] = não é isso.
 */
export function edicaoDaCampanha(pedido: string, k: BlocosDoPoster | null | undefined): { tipo: "editar_campanha"; campo: CampoBloco; valor: string }[] {
  if (!k) return [];
  const t = normalizeText(pedido);
  const out: { tipo: "editar_campanha"; campo: CampoBloco; valor: string }[] = [];
  // Cada trecho ("tira o VIP e a data 12/12") pode tirar um bloco.
  const trechos = pedido.split(/\s*(?:[,;.]|\be também\b|\be tambem\b|\be\s+(?=(?:tira|remove|remova|apaga|muda|troca)\b))\s*/i).filter(Boolean);
  const mudar = MUDAR_PARA.exec(pedido.trim());
  if (mudar && !REMOVER.test(normalizeText(mudar[2]))) {
    const campo = blocoCitado(mudar[2], k) ?? PALAVRAS_DO_BLOCO.find(([, re]) => re.test(normalizeText(mudar[2])))?.[0] ?? null;
    const valor = mudar[3].trim().replace(/^["“”']+|["“”'.!]+$/g, "");
    // Só com o bloco nomeado ("o bônus", "o nome do curso", "o VIP") — "muda a cor para rosa" não é isto.
    if (campo && valor && !/\b(cor|tom|fundo|foto|estilo|fonte|letra maior|tamanho)\b/.test(normalizeText(mudar[2]))) {
      return [{ tipo: "editar_campanha", campo, valor }];
    }
  }
  if (!REMOVER.test(t)) return [];
  let tirando = false;
  for (const trecho of trechos) {
    const tt = normalizeText(trecho);
    // "tira o VIP, a data 12/12": o verbo vale para os trechos seguintes.
    if (REMOVER.test(tt)) tirando = true;
    if (!tirando) continue;
    // Selo/desconto ("tira o 50%") e botão têm ação própria (mostrar_elemento).
    if (/\b(selo|botao|logo|foto|fundo)\b|%|\b(desconto|off)\b/.test(tt) && !PALAVRAS_DO_BLOCO.some(([c, re]) => c !== "ofertas" && re.test(tt))) continue;
    const campo = blocoCitado(trecho, k);
    if (campo && !out.some((o) => o.campo === campo)) out.push({ tipo: "editar_campanha", campo, valor: "" });
  }
  return out;
}

/**
 * "Aumenta o nome do curso" / "aumenta o nome Advanced Brow" / "diminui a letra cursiva": só o
 * complemento em script do Campanha Pro. null = não é esse pedido (ou não há nome em script).
 */
export function pedidoDeTamanhoDoScript(pedido: string, script: string | null | undefined): "maior" | "menor" | null {
  if (!script) return null;
  const t = normalizeText(pedido);
  const citaScript = /\b(nome do curso|nome da formacao|nome do script|letra cursiva|escrita cursiva|o nome)\b/.test(t) || t.includes(normalizeText(script));
  if (!citaScript) return null;
  if (/\b(aumenta|aumente|aumentar|maior|mais grande|cresce|destaca mais|amplia)\b/.test(t)) return "maior";
  if (/\b(diminui|diminua|diminuir|menor|reduz|reduza|reduzir)\b/.test(t)) return "menor";
  return null;
}
