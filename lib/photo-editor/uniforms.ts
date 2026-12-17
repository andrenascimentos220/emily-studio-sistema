import type { Ajustes } from "./tipos";

// Tradução dos controles (-100..100) para os números que o shader usa. É o único lugar que divide por 100
// e o único que define a força de cada controle: a tela e o arquivo em alta passam os dois por aqui.

/** Exposição nos extremos, em EV. */
export const EV_MAX = 1.5;

export interface UniformsAjustes {
  /** Ganho de R, G e B em luz linear (temperatura e matiz). */
  u_balanco: [number, number, number];
  /** EV, contraste, realces, sombras. */
  u_luz: [number, number, number, number];
  /** brancos, pretos. */
  u_pontas: [number, number];
  /** fator de saturação (0 = preto e branco, 1 = igual, 2 = dobro), vibração, textura, clareza. */
  u_tom: [number, number, number, number];
  /** nitidez, granulação, opacidade. */
  u_detalhe: [number, number, number];
}

export function uniformsDeAjustes(a: Ajustes): UniformsAjustes {
  const n = (v: number) => v / 100;
  const t = n(a.temperatura);
  const m = n(a.matiz);
  const exp = (v: number) => 2 ** v;
  // Textura e clareza: o lado negativo é mais contido, para suavizar sem parecer foto fora de foco.
  return {
    // Temperatura: azul <-> dourado. Matiz: verde <-> magenta. Em potências de 2, ida e volta são simétricas.
    u_balanco: [exp(0.45 * t + 0.14 * m), exp(-0.42 * m), exp(-0.7 * t + 0.14 * m)],
    u_luz: [n(a.exposicao) * EV_MAX, n(a.contraste), n(a.realces), n(a.sombras)],
    u_pontas: [n(a.brancos) * 0.3, n(a.pretos) * 0.24],
    u_tom: [1 + n(a.saturacao), n(a.vibracao), n(a.textura) * (a.textura > 0 ? 1.9 : 0.65), n(a.clareza) * (a.clareza > 0 ? 1.1 : 0.6)],
    u_detalhe: [n(a.nitidez), n(a.granulacao), n(a.opacidade)],
  };
}
