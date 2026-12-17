import type { PostData } from "@/lib/ai/openai";
import type { ArtFormat } from "@/lib/design/layouts";
import type { LayoutStyle, PhotoFraming } from "@/lib/design/styles";
import type { CorExata, ElementoOcultavel } from "@/lib/design/engine";
import type { Sazonal } from "@/lib/design/seasonal";
import type { Direcao } from "@/lib/design/kit";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerTexto } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Estado completo de cada post, guardado como JSON no bucket privado "posts-estado"
// (<postId>.json). A tabela posts guarda o status e os campos principais; aqui fica o
// que o fluxo de aprovação precisa para refazer a arte: dados do GPT, formato, foto,
// legenda e o histórico de pedidos do cliente.

const BUCKET = BUCKETS.estadoPosts;

export interface InstagramResult {
  mediaId: string;
  permalink: string | null;
  publicadoEm: string;
}

/** Campos que definem uma versão da arte (o que "desfazer" restaura). */
export const SNAPSHOT_KEYS = [
  "dados", "formato", "fotoUrl", "fotoPropria", "fotoSeed", "fotoFonte", "layoutStyle", "composicao", "variantePaleta", "logoScale", "corFundo",
  "corDestaque", "corTitulo", "corTexto", "cta", "enquadramento", "imageUrl", "assinatura", "versao",
  "textoEditado", "coresExatas", "ocultar", "escalaTexto", "escalaScript", "campanhaEditada", "sazonal", "direcao", "fotoInteira", "divisaoFoto",
] as const satisfies readonly (keyof PostState)[];
export type PostSnapshot = Pick<PostState, (typeof SNAPSHOT_KEYS)[number]>;

/** Uma arte enviada pelo bot (imagem do WhatsApp) e o visual completo dela. */
export interface ArteEnviada {
  wamid: string;
  versao: number;
  /** 1 ou 2 quando foi enviada como uma das 2 opções da primeira arte. */
  opcao?: 1 | 2;
  snapshot: PostSnapshot;
}

/** Segunda opção de estilo da primeira arte (já renderizada e publicada no Storage). */
export interface OpcaoAlternativa {
  layoutStyle: LayoutStyle;
  composicao: number;
  imageUrl: string;
  enquadramento?: PhotoFraming;
  assinatura?: string;
  /** Variação da paleta da opção 2 (o outro clima): escolhida, ela continua nas próximas versões. */
  variantePaleta?: number;
  /** Campanha sazonal da opção 2 (ex.: Natal equilibrado com a marca); null = paleta da marca. */
  sazonal?: Sazonal | null;
  /** Versão do post em que a opção foi oferecida. */
  versao: number;
  /** Direção de arte da opção 2 no Kit Editorial (outra arquitetura e/ou atmosfera). */
  direcao?: Direcao;
}

export interface PostState {
  postId: string;
  telefone: string;
  /** Pedido original (texto ou transcrição) + cada pedido de ajuste, em ordem. */
  mensagens: string[];
  dados: PostData;
  formato: ArtFormat;
  /** Foto usada na arte. */
  fotoUrl: string;
  /** true = foto enviada pelo cliente (nunca é trocada pelo banco de fotos). */
  fotoPropria: boolean;
  /** Semente da rotação do banco de fotos (avança quando o cliente pede outra foto). */
  fotoSeed: number;
  /**
   * Foto que não é da cliente: "estudio" = fotoUrl é uma foto do estúdio escolhida no "troca a
   * foto"; "generica" = banco do nicho (as do estúdio já rodaram); ausente = automático (estúdio
   * compatível pela semente, senão o banco do nicho).
   */
  fotoFonte?: "estudio" | "generica";
  /** Story aprovado: variação do kit rápido (adesivo + enquete) enviada no lugar da legenda. */
  kitStory?: number;
  /** Legenda final do Instagram (título, corpo, CTA, hashtags). */
  legenda: string;
  imageUrl: string | null;
  /** Nº de versões geradas da arte (1 = original). */
  versao: number;
  /** IDs de mensagens do WhatsApp já aplicadas (evita reprocessar reenvios da Meta). */
  mensagensProcessadas: string[];
  /** Estilo de layout da versão atual. */
  layoutStyle?: LayoutStyle;
  /** Composição dentro do estilo (lib/design/styles COMPOSICOES); ausente = a clássica. */
  composicao?: number;
  /** Variação de fundo da paleta da marca (claro, escuro, rosado); ausente = a principal. */
  variantePaleta?: number;
  /** Imagem enviada como referência de estilo (nunca entra na arte): o que foi aproveitado. */
  referencia?: { cores: string[]; resumo: string };
  /** Tamanho do logo da versão atual. */
  logoScale?: number;
  /** Assinatura visual da versão atual (garante que a próxima versão seja diferente). */
  assinatura?: string;
  /** Cor de fundo pedida pelo cliente (#RRGGBB); ausente = fundo da paleta da marca. */
  corFundo?: string;
  /** Cor de destaque pedida (#RRGGBB). */
  corDestaque?: string;
  /** Texto do botão (CTA) pedido pelo cliente. */
  cta?: string;
  /** Estrutura usada na última legenda (ver ABORDAGENS_LEGENDA), para variar na próxima. */
  abordagemLegenda?: string;
  /** Cor do título pedida (#RRGGBB). */
  corTitulo?: string;
  /** Cor dos textos secundários pedida (#RRGGBB). */
  corTexto?: string;
  /**
   * Etapa da aprovação: "arte" (ajustes visuais; a legenda ainda não foi enviada) ou "legenda"
   * (arte aprovada, legenda final enviada aguardando a aprovação final). Ausente = "arte".
   */
  etapa?: "arte" | "legenda";
  /** Pedidos sobre a legenda feitos durante a etapa da arte (aplicados ao gerar a legenda final). */
  instrucoesLegenda?: string[];
  /** Pedidos de ajuste da legenda feitos na etapa final (memória de aprovações: preferências recorrentes). */
  pedidosLegenda?: string[];
  /** Versões anteriores (para "desfazer"), da mais antiga para a mais recente. */
  historico?: PostSnapshot[];
  /** Zoom e foco da foto pedidos pelo cliente; ausente = preenche com foco automático. */
  enquadramento?: PhotoFraming;
  /** Título/subtítulo escritos a pedido da cliente (o motor não troca pelo nome do serviço). */
  textoEditado?: boolean;
  /** Cores que a cliente escolheu explicitamente (desenhadas como pedidas, com aviso se ficar suave). */
  coresExatas?: CorExata[];
  /**
   * Último elemento cuja cor a cliente mudou na conversa: um pedido relativo logo depois ("um tom
   * mais claro") ajusta ESSE elemento, não a paleta inteira.
   */
  ultimoAlvoCor?: "titulo" | "textos" | "todos" | "destaque";
  /** Elementos escondidos a pedido ("tira o selo", "sem botão"). */
  ocultar?: ElementoOcultavel[];
  /** Foto inteira na largura ("mostra as duas sobrancelhas"): true; false = ela pediu para aproximar. */
  fotoInteira?: boolean;
  /** Composições em degradê: fração da altura para a foto ("mais foto", "meio a meio"); ausente = padrão. */
  divisaoFoto?: number;
  /** Escala do texto da arte ("aumenta o texto"): 1 = padrão. */
  escalaTexto?: number;
  /** Escala só do nome do curso em script do Campanha Pro ("aumenta o nome do curso"): 1 = padrão. */
  escalaScript?: number;
  /** Blocos do Campanha Pro editados/limpos pela cliente ("tira o até dia 01/10"). */
  campanhaEditada?: string[];
  /**
   * Campanha sazonal (Natal, Dia das Mães…): a paleta da data substitui a da marca SÓ neste post
   * ("volta para as cores da marca" tira). Nunca vira gosto permanente na memória de aprovações.
   */
  sazonal?: Sazonal;
  /**
   * Primeira arte em 2 opções: a opção 2 (outro estilo), válida só enquanto a cliente não
   * escolheu nem ajustou (versao igual à do post). A opção 1 é a versão atual do estado.
   */
  alternativa?: OpcaoAlternativa;
  /**
   * Artes que o bot enviou no WhatsApp (wamid da imagem → versão/opção e o visual dela): quando a
   * cliente RESPONDE citando uma delas ("coloca a minha foto nesse estilo"), o bot sabe qual é.
   */
  artesEnviadas?: ArteEnviada[];
  instagram?: InstagramResult;
  /** Direção de arte do Kit Editorial (RENDER_ENGINE=takumi): arquitetura, atmosfera, textos e foco. */
  direcao?: Direcao;
  atualizadoEm: string;
}

function storage() {
  return getSupabaseAdmin().storage.from(BUCKET.name);
}

export async function savePostState(state: PostState): Promise<void> {
  await ensureBucket(BUCKET);
  const body = JSON.stringify({ ...state, atualizadoEm: new Date().toISOString() }, null, 1);
  const { error } = await storage().upload(`${state.postId}.json`, body, {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error(`Supabase Storage (estado ${state.postId}): ${error.message}`);
}

/** Estado do post (null = não existe). Falha de leitura LANÇA: senão o post em andamento pareceria não existir. */
export async function loadPostState(postId: string): Promise<PostState | null> {
  await ensureBucket(BUCKET);
  const texto = await lerTexto(() => storage().download(`${postId}.json`), `estado ${postId}`);
  return texto ? (JSON.parse(texto) as PostState) : null;
}

export async function removePostStates(postIds: string[]): Promise<void> {
  if (!postIds.length) return;
  await ensureBucket(BUCKET);
  await storage().remove(postIds.map((id) => `${id}.json`));
}
