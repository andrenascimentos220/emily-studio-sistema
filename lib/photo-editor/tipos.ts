// Estado do editor de fotos. Tudo aqui é dado puro (sem DOM nem GPU): a foto nunca é alterada, a
// imagem final é sempre "original + estado". Por isso desfazer, comparar e exportar são exatos.

/** Maior lado da edição ao vivo. */
export const LADO_PREVIA = 1600;
/** Maior lado da foto exportada (também limitado pelo aparelho). */
export const LADO_EXPORTACAO = 3200;
/** Maior lado da máscara do corretivo (a borda é sempre suave: não precisa do tamanho da foto). */
export const LADO_MASCARA = 1024;

export interface Ajustes {
  // Luz
  exposicao: number;
  contraste: number;
  realces: number;
  sombras: number;
  brancos: number;
  pretos: number;
  // Cor
  temperatura: number;
  matiz: number;
  saturacao: number;
  vibracao: number;
  // Detalhe
  textura: number;
  clareza: number;
  nitidez: number;
  granulacao: number;
  /** Peso de todos os ajustes acima sobre a foto (não afeta o corretivo). */
  opacidade: number;
}

export type ChaveAjuste = keyof Ajustes;

/** Corretivo de pele: só age onde a máscara está pintada. */
export interface Corretivo {
  intensidade: number;
  /** Quanto da textura fina da pele fica (0 = lisa, 100 = toda). */
  textura: number;
  /** Quanto tira do brilho (oleosidade, reflexo do ring light). */
  brilho: number;
  /** Raio da suavização em fração do maior lado; o Automático calcula pelo tamanho do rosto. */
  raio: number;
}

/** Original, ou a silhueta inteira em branco ou em tom escuro. */
export type EstiloLogo = "original" | "clara" | "escura";

export interface MarcaDagua {
  ativa: boolean;
  /** De 10 a 100. */
  opacidade: number;
  /** Largura da logo em % da foto. */
  tamanho: number;
  /**
   * Posição dentro do recorte, em fração do espaço livre: 0 = encostada à esquerda/no topo (com a margem),
   * 1 = à direita/embaixo. Assim ela nunca sai do quadro, seja qual for o recorte ou o tamanho.
   */
  x: number;
  y: number;
  estilo: EstiloLogo;
  /** Contorno difuso atrás da logo, para ler em fundo do mesmo tom. */
  sombra: boolean;
}

/** Um toque da ferramenta Limpar. Posições em fração da foto original; raio em fração do maior lado. */
export interface Limpeza {
  x: number;
  y: number;
  r: number;
  /** Deslocamento até o trecho limpo copiado; null = borracha (volta o original neste círculo). */
  de: { x: number; y: number } | null;
}

export type Proporcao = "livre" | "original" | "4:5" | "9:16" | "1:1";

/** Retângulo do recorte, em fração da foto já girada (antes da inclinação). */
export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geometria {
  giro: 0 | 90 | 180 | 270;
  espelhar: boolean;
  /** Graus, de -15 a 15. */
  inclinacao: number;
  proporcao: Proporcao;
  corte: Retangulo;
}

export interface Estado {
  ajustes: Ajustes;
  corretivo: Corretivo;
  geometria: Geometria;
  marca: MarcaDagua;
  /** Toques da ferramenta Limpar, na ordem. Nunca alterado no lugar: lista nova a cada mudança. */
  limpezas: readonly Limpeza[];
}

export interface Limite {
  min: number;
  max: number;
  padrao: number;
}

const simetrico: Limite = { min: -100, max: 100, padrao: 0 };
const positivo: Limite = { min: 0, max: 100, padrao: 0 };

export const LIMITES: Record<ChaveAjuste, Limite> = {
  exposicao: simetrico,
  contraste: simetrico,
  realces: simetrico,
  sombras: simetrico,
  brancos: simetrico,
  pretos: simetrico,
  temperatura: simetrico,
  matiz: simetrico,
  saturacao: simetrico,
  vibracao: simetrico,
  textura: simetrico,
  clareza: simetrico,
  nitidez: positivo,
  granulacao: positivo,
  opacidade: { min: 0, max: 100, padrao: 100 },
};

export const CHAVES_AJUSTE = Object.keys(LIMITES) as ChaveAjuste[];

export const INCLINACAO_MAX = 15;
export const RAIO_PADRAO = 0.012;
export const RAIO_MIN = 0.005;
export const RAIO_MAX = 0.028;

export const AJUSTES_NEUTROS = Object.fromEntries(CHAVES_AJUSTE.map((k) => [k, LIMITES[k].padrao])) as unknown as Ajustes;

export const CORRETIVO_PADRAO: Corretivo = { intensidade: 60, textura: 55, brilho: 25, raio: RAIO_PADRAO };

export const GEOMETRIA_PADRAO: Geometria = { giro: 0, espelhar: false, inclinacao: 0, proporcao: "original", corte: { x: 0, y: 0, w: 1, h: 1 } };

export const OPACIDADE_LOGO: Limite = { min: 10, max: 100, padrao: 70 };
export const MARCA_PADRAO: MarcaDagua = { ativa: false, opacidade: OPACIDADE_LOGO.padrao, tamanho: 22, x: 1, y: 1, estilo: "original", sombra: true };

export const ESTADO_INICIAL: Estado = { ajustes: AJUSTES_NEUTROS, corretivo: CORRETIVO_PADRAO, geometria: GEOMETRIA_PADRAO, marca: MARCA_PADRAO, limpezas: [] };

export function limitar(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : Math.min(max, Math.max(min, 0));
}

/** Ajustes sempre dentro dos limites; chave ausente ou inválida volta ao neutro. */
export function normalizarAjustes(a: Partial<Ajustes>): Ajustes {
  const saida = { ...AJUSTES_NEUTROS };
  for (const k of CHAVES_AJUSTE) {
    const v = a[k];
    if (typeof v === "number" && Number.isFinite(v)) saida[k] = limitar(v, LIMITES[k].min, LIMITES[k].max);
  }
  return saida;
}

/** Nenhum ajuste de luz, cor ou detalhe muda a foto? */
export function ajustesNeutros(a: Ajustes): boolean {
  return a.opacidade === 0 || CHAVES_AJUSTE.every((k) => k === "opacidade" || a[k] === 0);
}
