// Perfis do Simulador Lash: técnica (como os fios se agrupam), mapping (comprimento ao longo da
// pálpebra), curvatura (como cada fio dobra) e cor. Tudo puro e sem DOM: o mesmo perfil gera os
// fios do canvas (lib/simulador/canvas.ts) e as miniaturas SVG dos seletores.

export type TecnicaId = "fio-a-fio" | "y" | "3d" | "4d" | "5d" | "wispy" | "molhado" | "russo" | "fox";
export type MappingId = "natural" | "boneca" | "esquilo" | "gatinho";
export type CurvaturaId = "C" | "D" | "M" | "L";
export type CorId = "preto" | "marrom";

export interface Escolha {
  tecnica: TecnicaId;
  mapping: MappingId;
  curvatura: CurvaturaId;
  cor: CorId;
}

export const ESCOLHA_PADRAO: Escolha = { tecnica: "y", mapping: "natural", curvatura: "C", cor: "preto" };

/**
 * Como os fios nascem em cada ponto da raiz — calibrado no acabamento real da Emily (fios
 * tecnológicos Nagaraku 0.07 PBT): camada de baixo curta e densa sustentando a de cima, que
 * desenha a silhueta; raiz fechada e pontas ultrafinas; canto interno progressivo; leques W.
 */
export interface PerfilTecnica {
  nome: string;
  resumo: string;
  /** Pontos de raiz ao longo da pálpebra (camada de cima). */
  bases: number;
  /** Pontas por leque: 1 = fio a fio, 2 = Y, 3–5 = W (3D/4D/5D), 7 = russo. */
  fios: number;
  /** Abertura total do leque nas pontas, em graus. */
  abertura: number;
  /** 0–1: quanto do começo do leque fica unido (raiz fechada que abre só no alto). */
  haste: number;
  /** Espessura relativa na raiz (0.07 PBT = 1 no fio a fio). */
  espessura: number;
  /** Comprimento relativo da camada de cima. */
  comprimento: number;
  /** Fios da camada de baixo por base (curtos, densos; frações viram probabilidade). */
  baixa: number;
  /** Variação de comprimento entre as pontas (respiros no topo; 0 = topo alinhado). */
  respiro: number;
  /** Spikes/feixes fechados: a cada N bases nasce um feixe mais longo de pontas unidas. */
  spikes?: { cada: number; fios: number; comprimento: number; colado: number };
  /** Só feixes (efeito molhado): sem preenchimento entre eles além de fios esparsos. */
  soFeixes?: boolean;
  /** Fox eyes: interno e centro baixos, terço externo longo e deitado para fora. */
  puxadoFora?: boolean;
  /** Delineado da raiz (0–1): densidade visual na linha dos cílios. */
  raiz: number;
}

export const TECNICAS: Record<TecnicaId, PerfilTecnica> = {
  "fio-a-fio": { nome: "Fio a fio", resumo: "Clássico natural", bases: 34, fios: 1, abertura: 0, haste: 0, espessura: 1.15, comprimento: 1, baixa: 0.15, respiro: 0.1, raiz: 0.3 },
  y: { nome: "Cílios Y", resumo: "Brasileiro, leve e arejado", bases: 40, fios: 2, abertura: 22, haste: 0.45, espessura: 0.82, comprimento: 1, baixa: 0.45, respiro: 0.16, raiz: 0.5 },
  "3d": { nome: "Cílios 3D", resumo: "Egípcio W, aveludado", bases: 46, fios: 3, abertura: 17, haste: 0.24, espessura: 0.6, comprimento: 1, baixa: 0.9, respiro: 0.06, raiz: 0.68 },
  "4d": { nome: "Cílios 4D", resumo: "W cheio, raiz marcada", bases: 52, fios: 4, abertura: 21, haste: 0.22, espessura: 0.56, comprimento: 1.03, baixa: 1.4, respiro: 0.05, raiz: 0.88 },
  "5d": { nome: "Cílios 5D", resumo: "W denso, mais impacto", bases: 56, fios: 5, abertura: 24, haste: 0.2, espessura: 0.5, comprimento: 1.05, baixa: 1.8, respiro: 0.05, raiz: 0.95 },
  wispy: { nome: "Wispy", resumo: "Base cheia com picos", bases: 42, fios: 3, abertura: 17, haste: 0.24, espessura: 0.56, comprimento: 0.88, baixa: 0.9, respiro: 0.08, spikes: { cada: 4, fios: 5, comprimento: 1.34, colado: 0.9 }, raiz: 0.78 },
  molhado: { nome: "Efeito molhado", resumo: "Feixes fechados", bases: 22, fios: 1, abertura: 0, haste: 0, espessura: 0.72, comprimento: 0.86, baixa: 0.8, respiro: 0.08, spikes: { cada: 1, fios: 7, comprimento: 1.12, colado: 0.97 }, soFeixes: true, raiz: 0.6 },
  russo: { nome: "Volume Russo", resumo: "Denso e fofinho", bases: 60, fios: 7, abertura: 32, haste: 0.14, espessura: 0.42, comprimento: 1.05, baixa: 2.2, respiro: 0.1, raiz: 1 },
  fox: { nome: "Fox Eyes", resumo: "Puxado para fora", bases: 46, fios: 3, abertura: 15, haste: 0.24, espessura: 0.6, comprimento: 1.1, baixa: 0.9, respiro: 0.05, puxadoFora: true, raiz: 0.8 },
};

export const ORDEM_TECNICAS: TecnicaId[] = ["fio-a-fio", "y", "3d", "4d", "5d", "wispy", "molhado", "russo", "fox"];

/** Comprimento relativo ao longo da pálpebra (t = 0 canto interno → 1 canto externo). */
export const MAPPINGS: Record<MappingId, { nome: string; resumo: string; pontos: [number, number][] }> = {
  natural: { nome: "Natural", resumo: "Segue o olho", pontos: [[0, 0.5], [0.3, 0.8], [0.62, 1], [0.85, 0.93], [1, 0.76]] },
  boneca: { nome: "Boneca", resumo: "Pico no centro", pontos: [[0, 0.5], [0.28, 0.84], [0.5, 1.14], [0.72, 0.86], [1, 0.6]] },
  esquilo: { nome: "Esquilo", resumo: "Pico a 2/3", pontos: [[0, 0.48], [0.35, 0.76], [0.68, 1.14], [0.88, 0.96], [1, 0.82]] },
  gatinho: { nome: "Gatinho", resumo: "Cresce para fora", pontos: [[0, 0.44], [0.4, 0.7], [0.75, 0.95], [1, 1.12]] },
};

export const ORDEM_MAPPINGS: MappingId[] = ["natural", "boneca", "esquilo", "gatinho"];

/**
 * Curvatura do fio em 3D (olho aberto de frente): o ângulo vai de `base` (0° = apontando para a
 * câmera, 90° = para cima) até `fim` na ponta. `reta` é a fração inicial reta (base horizontal do
 * M e do L), `dobra` concentra a curva logo depois dela (1 = arco contínuo; alto = cotovelo) e
 * `lateral` puxa o fio para a têmpora (graus, mais no terço externo).
 */
export interface PerfilCurvatura {
  nome: string;
  resumo: string;
  base: number;
  fim: number;
  reta: number;
  dobra: number;
  lateral: number;
}

export const CURVATURAS: Record<CurvaturaId, PerfilCurvatura> = {
  // C: arco suave, projeta para a frente → de frente fica baixa e rente ao contorno (natural).
  C: { nome: "C", resumo: "Suave e natural", base: -6, fim: 58, reta: 0, dobra: 1, lateral: 0 },
  // D: dobra forte para cima → altura projetada bem maior no centro, faixa mais cheia.
  D: { nome: "D", resumo: "Bem curvada", base: 4, fim: 98, reta: 0, dobra: 1.35, lateral: 0 },
  // M: base horizontal curta e subida marcada e firme → erguido e alinhado.
  M: { nome: "M", resumo: "Base reta, sobe firme", base: 8, fim: 90, reta: 0.3, dobra: 2.6, lateral: 4 },
  // L: base horizontal longa, cotovelo angular e projeção para fora → efeito delineado.
  L: { nome: "L", resumo: "Base reta, delineada", base: 6, fim: 80, reta: 0.46, dobra: 4.5, lateral: 18 },
};

export const ORDEM_CURVATURAS: CurvaturaId[] = ["C", "D", "M", "L"];

/** Marrom expresso (frio e escuro, nunca alaranjado). */
export const CORES: Record<CorId, { nome: string; rgb: [number, number, number] }> = {
  preto: { nome: "Preto", rgb: [16, 14, 16] },
  marrom: { nome: "Marrom", rgb: [52, 37, 31] },
};

export const ORDEM_CORES: CorId[] = ["preto", "marrom"];

/** Interpolação linear por trechos de um perfil de mapping. */
export function perfilMapping(id: MappingId, t: number): number {
  const p = MAPPINGS[id].pontos;
  if (t <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (t <= p[i][0]) {
      const [t0, v0] = p[i - 1];
      const [t1, v1] = p[i];
      const k = (t - t0) / (t1 - t0);
      // suavização (smoothstep) para a transição não ficar "quebrada"
      return v0 + (v1 - v0) * (k * k * (3 - 2 * k));
    }
  }
  return p[p.length - 1][1];
}

/** "Cílios Y · Esquilo · Curvatura D · Marrom" — vai na arte e na ficha da cliente. */
export function rotuloEscolha(e: Escolha): string {
  return `${TECNICAS[e.tecnica].nome} · ${MAPPINGS[e.mapping].nome} · Curvatura ${CURVATURAS[e.curvatura].nome} · ${CORES[e.cor].nome}`;
}
