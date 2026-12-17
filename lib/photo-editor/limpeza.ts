import { limitar, type Limpeza } from "./tipos";
import type { Area } from "./mascara";

// Ferramenta Limpar: um toque apaga um pontinho copiando um trecho limpo que está ao lado. O estado guarda
// só onde tocou, o raio e de onde veio o trecho (tudo em fração da foto); os pixels são refeitos a partir
// do original. Por isso desfazer é exato e o arquivo em alta repete as mesmas escolhas da tela.

export interface Pixels {
  w: number;
  h: number;
  /** RGBA. */
  dados: Uint8ClampedArray;
}

/** Raio em fração do maior lado da foto: nem menor que um ponto visível, nem uma região inteira do rosto. */
export const RAIO_TOQUE_MIN = 0.0012;
export const RAIO_TOQUE_MAX = 0.06;

/** Raio do dedo (px da tela) → fração da foto. `escala` = px da tela por px da foto, já com o zoom. */
export function raioDoToque(raioTela: number, escala: number, ladoMaior: number): number {
  return limitar(raioTela / escala / ladoMaior, RAIO_TOQUE_MIN, RAIO_TOQUE_MAX);
}

const VOLTA = 24; // amostras na borda do círculo
const ANGULOS = 20;
const DISTANCIAS = [2.1, 2.7, 3.5]; // em raios: a partir de 2 o trecho não encosta na mancha
const DIRECOES = Array.from({ length: VOLTA }, (_, i) => ({ x: Math.cos((i * 2 * Math.PI) / VOLTA), y: Math.sin((i * 2 * Math.PI) / VOLTA) }));

const luma = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const prender = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);

/** Cor média em volta de cada ponto da borda do círculo (R, G, B em sequência). */
function borda(p: Pixels, cx: number, cy: number, r: number): Float32Array {
  const s = Math.max(1, Math.round(r * 0.12));
  const saida = new Float32Array(VOLTA * 3);
  DIRECOES.forEach((u, k) => {
    const x0 = Math.round(cx + u.x * r);
    const y0 = Math.round(cy + u.y * r);
    let n = 0;
    for (let y = y0 - s; y <= y0 + s; y++) {
      for (let x = x0 - s; x <= x0 + s; x++) {
        const i = (prender(y, p.h) * p.w + prender(x, p.w)) * 4;
        saida[k * 3] += p.dados[i];
        saida[k * 3 + 1] += p.dados[i + 1];
        saida[k * 3 + 2] += p.dados[i + 2];
        n++;
      }
    }
    for (let c = 0; c < 3; c++) saida[k * 3 + c] /= n;
  });
  return saida;
}

/**
 * Mediana com os vizinhos na volta do círculo: ignora outro pontinho ou fio que cruze a borda, mas
 * respeita uma mudança larga (pele de um lado, almofada do outro).
 */
function semFios(v: Float32Array): Float32Array {
  const saida = new Float32Array(v.length);
  for (let c = 0; c < 3; c++) {
    for (let k = 0; k < VOLTA; k++) {
      const viz: number[] = [];
      for (let j = -3; j <= 3; j++) viz.push(v[((k + j + VOLTA) % VOLTA) * 3 + c]);
      saida[k * 3 + c] = viz.sort((a, b) => a - b)[3];
    }
  }
  return saida;
}

const DIFERENCA_MAX = 16;

/**
 * Quanto falta somar ao trecho em cada ponto da borda. Um lado do círculo muito diferente do resto (um
 * contorno que o trecho não tem) é descartado: senão a cor dele escorre para dentro e vira uma mancha.
 */
function diferencaNaBorda(alvo: Float32Array, origem: Float32Array): Float32Array {
  const dif = semFios(alvo.map((v, i) => v - origem[i]));
  const meio = [0, 1, 2].map((c) => Array.from({ length: VOLTA }, (_, k) => dif[k * 3 + c]).sort((x, y) => x - y)[VOLTA / 2]);
  for (let k = 0; k < VOLTA; k++) if (meio.some((m, c) => Math.abs(dif[k * 3 + c] - m) > DIFERENCA_MAX)) dif.set(meio, k * 3);
  return dif;
}

const luma3 = (d: Float32Array, k: number) => 0.2126 * d[k * 3] + 0.7152 * d[k * 3 + 1] + 0.0722 * d[k * 3 + 2];

/** Luminosidade em volta da mancha: o que é normal encontrar num bom trecho. */
interface Volta {
  cor: Float32Array;
  min: number;
  max: number;
  desvio: number;
}

function medirVolta(p: Pixels, cx: number, cy: number, r: number): Volta {
  const cor = semFios(borda(p, cx, cy, r));
  const l = Array.from({ length: VOLTA }, (_, k) => luma3(cor, k));
  const media = l.reduce((s, v) => s + v, 0) / VOLTA;
  return { cor, min: Math.min(...l), max: Math.max(...l), desvio: Math.sqrt(l.reduce((s, v) => s + (v - media) ** 2, 0) / VOLTA) };
}

/**
 * Nota de um trecho candidato: quanto menor, melhor. Em fundo liso ganha o mais liso; quando a mancha está
 * sobre um contorno, ganha o trecho que tem o mesmo contorno no mesmo lugar.
 */
function nota(p: Pixels, volta: Volta, x: number, y: number, r: number): number {
  const passo = Math.max(1, Math.floor(r / 22));
  let n = 0;
  let soma = 0;
  let soma2 = 0;
  let min = 255;
  let max = 0;
  for (let dy = -r; dy <= r; dy += passo) {
    for (let dx = -r; dx <= r; dx += passo) {
      if (dx * dx + dy * dy > r * r) continue;
      const l = luma(p.dados, (prender(Math.round(y + dy), p.h) * p.w + prender(Math.round(x + dx), p.w)) * 4);
      n++;
      soma += l;
      soma2 += l * l;
      if (l < min) min = l;
      if (l > max) max = l;
    }
  }
  const media = soma / n;
  const desvio = Math.max(0, Math.sqrt(Math.max(0, soma2 / n - media * media)) - volta.desvio);
  const origem = borda(p, x, y, r);
  let medio = 0;
  for (let k = 0; k < VOLTA; k++) medio += (luma3(volta.cor, k) - luma3(origem, k)) / VOLTA;
  let forma = 0;
  for (let k = 0; k < VOLTA; k++) forma += Math.abs(luma3(volta.cor, k) - luma3(origem, k) - medio) / VOLTA;
  // Um pontinho sozinho quase não mexe no desvio: conta o que passa do claro/escuro que há em volta.
  const pico = Math.max(0, volta.min - (min + medio), max + medio - volta.max);
  return desvio + pico * 0.6 + forma * 1.6 + Math.abs(medio) * 0.25;
}

/**
 * Melhor trecho limpo em volta de (cx, cy), em px. Devolve o deslocamento até ele; null = não há
 * espaço na foto para copiar.
 */
export function escolherTrecho(p: Pixels, cx: number, cy: number, r: number): { dx: number; dy: number } | null {
  const volta = medirVolta(p, cx, cy, r);
  let melhor: { dx: number; dy: number } | null = null;
  let menor = Infinity;
  const tentar = (dx: number, dy: number) => {
    const [x, y] = [cx + dx, cy + dy];
    const k = Math.hypot(dx, dy) / r;
    if (k < 2 || x - r < 0 || y - r < 0 || x + r > p.w || y + r > p.h) return;
    const v = nota(p, volta, x, y, r) + k * 0.4; // empate: o mais perto
    if (v < menor) {
      menor = v;
      melhor = { dx, dy };
    }
  };
  for (const k of DISTANCIAS) {
    for (let a = 0; a < ANGULOS; a++) {
      const t = ((a + (k === 2.7 ? 0.5 : 0)) * 2 * Math.PI) / ANGULOS;
      tentar(Math.cos(t) * k * r, Math.sin(t) * k * r);
    }
  }
  // Ajuste fino: encaixa um contorno inclinado.
  for (const passo of [0.3, 0.15, 0.07]) {
    const m: { dx: number; dy: number } | null = melhor;
    if (!m) break;
    const { dx, dy } = m as { dx: number; dy: number };
    for (let a = 0; a < 8; a++) tentar(dx + Math.cos((a * Math.PI) / 4) * passo * r, dy + Math.sin((a * Math.PI) / 4) * passo * r);
  }
  return melhor;
}

/** 1 no miolo, 0 na borda do círculo. */
function peso(d: number, r: number, miolo: number): number {
  if (d >= r) return 0;
  if (d <= r * miolo) return 1;
  const t = (r - d) / (r * (1 - miolo));
  return t * t * (3 - 2 * t);
}

/** Aplica um toque em `p` (no lugar). Devolve a área mexida, ou null fora da foto. */
export function aplicarLimpeza(p: Pixels, original: Pixels, l: Limpeza): Area | null {
  const lado = Math.max(p.w, p.h);
  const cx = l.x * p.w;
  const cy = l.y * p.h;
  const r = Math.max(1, l.r * lado);
  const x0 = Math.max(0, Math.floor(cx - r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const x1 = Math.min(p.w, Math.ceil(cx + r) + 1);
  const y1 = Math.min(p.h, Math.ceil(cy + r) + 1);
  if (x0 >= x1 || y0 >= y1) return null;
  const { dados } = p;

  if (!l.de) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const a = peso(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), r, 0.6);
        if (!a) continue;
        const i = (y * p.w + x) * 4;
        for (let c = 0; c < 3; c++) dados[i + c] = dados[i + c] + (original.dados[i + c] - dados[i + c]) * a;
      }
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // Deslocamento inteiro: copiar pixel a pixel mantém a trama do tecido e os poros nítidos.
  const dx = Math.round(l.de.x * p.w);
  const dy = Math.round(l.de.y * p.h);
  const dif = diferencaNaBorda(borda(p, cx, cy, r), borda(p, cx + dx, cy + dy, r));
  const novo = new Float32Array((x1 - x0) * (y1 - y0) * 3);
  const alfa = new Float32Array((x1 - x0) * (y1 - y0));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      const a = peso(Math.hypot(px, py), r, 0.68);
      if (!a) continue;
      // O acerto de cor vem da borda inteira, com mais peso da parte mais próxima: degradê sem emenda.
      let s = 0;
      let c0 = 0;
      let c1 = 0;
      let c2 = 0;
      for (let k = 0; k < VOLTA; k++) {
        const ex = DIRECOES[k].x * r - px;
        const ey = DIRECOES[k].y * r - py;
        const w = 1 / (ex * ex + ey * ey + r * r * 0.02);
        s += w;
        c0 += dif[k * 3] * w;
        c1 += dif[k * 3 + 1] * w;
        c2 += dif[k * 3 + 2] * w;
      }
      const j = (y - y0) * (x1 - x0) + (x - x0);
      const o = (prender(y + dy, p.h) * p.w + prender(x + dx, p.w)) * 4;
      alfa[j] = a;
      novo[j * 3] = dados[o] + c0 / s;
      novo[j * 3 + 1] = dados[o + 1] + c1 / s;
      novo[j * 3 + 2] = dados[o + 2] + c2 / s;
    }
  }
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = (y - y0) * (x1 - x0) + (x - x0);
      if (!alfa[j]) continue;
      const i = (y * p.w + x) * 4;
      for (let c = 0; c < 3; c++) dados[i + c] = dados[i + c] + (novo[j * 3 + c] - dados[i + c]) * alfa[j];
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Novo toque de limpeza com o trecho já escolhido. `x`, `y` e `r` em fração da foto. */
export function novaLimpeza(p: Pixels, x: number, y: number, r: number): Limpeza | null {
  if (x < 0 || y < 0 || x > 1 || y > 1) return null;
  const d = escolherTrecho(p, x * p.w, y * p.h, r * Math.max(p.w, p.h));
  return d && { x, y, r, de: { x: d.dx / p.w, y: d.dy / p.h } };
}

/** A borracha só vale (e só entra no desfazer) onde alguma limpeza foi feita. */
export function tocaEmLimpeza(lista: readonly Limpeza[], x: number, y: number, r: number, w: number, h: number): boolean {
  const lado = Math.max(w, h);
  return lista.some((l) => l.de && Math.hypot((l.x - x) * w, (l.y - y) * h) < (l.r + r) * lado);
}

/** Pontos de um traço curto: perto o bastante para cobrir um fio sem falhas. Sem o ponto de partida. */
export function pontosDoTraco(de: { x: number; y: number }, ate: { x: number; y: number }, r: number, w: number, h: number) {
  const passo = r * Math.max(w, h) * 0.6;
  const dist = Math.hypot((ate.x - de.x) * w, (ate.y - de.y) * h);
  const n = Math.floor(dist / passo);
  return Array.from({ length: n }, (_, i) => {
    const t = ((i + 1) * passo) / dist;
    return { x: de.x + (ate.x - de.x) * t, y: de.y + (ate.y - de.y) * t };
  });
}

/** Refaz todas as limpezas, na ordem, sobre uma cópia do original. */
export function refazerLimpezas(original: Pixels, lista: readonly Limpeza[]): Pixels {
  const p: Pixels = { w: original.w, h: original.h, dados: original.dados.slice() };
  for (const l of lista) aplicarLimpeza(p, original, l);
  return p;
}
