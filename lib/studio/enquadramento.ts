// Matemática do enquadramento de foto (puro, testável, sem DOM).
//
// Modelo: a foto original (w × h) é girada em 0/90/180/270° → "espaço girado" (rw × rh). A moldura
// tem a proporção dos cartões da vitrine (ex.: 4:3). No zoom 1 a moldura mostra o MAIOR retângulo
// dessa proporção que cabe na foto girada (como object-cover); no zoom z mostra esse retângulo / z.
// O centro (cx, cy) é sempre limitado para o retângulo nunca sair da foto: nunca há borda vazia.
// Zoom de 1x a 3x (slider, botões, rodinha do mouse e pinça).

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 3;
export type Rotacao = 0 | 90 | 180 | 270;

export interface Enquadre {
  /** Tamanho original da foto. */
  w: number;
  h: number;
  rot: Rotacao;
  zoom: number;
  /** Centro da moldura no espaço girado (px). */
  cx: number;
  cy: number;
}

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const dimsGiradas = (w: number, h: number, rot: Rotacao) => (rot % 180 === 0 ? { rw: w, rh: h } : { rw: h, rh: w });

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const limitarZoom = (z: number) => limitar(Number.isFinite(z) ? z : ZOOM_MIN, ZOOM_MIN, ZOOM_MAX);

/** Tamanho da área visível (no espaço girado) para a proporção e o zoom. */
export function areaVisivel(w: number, h: number, rot: Rotacao, aspecto: number, zoom: number): { vw: number; vh: number } {
  const { rw, rh } = dimsGiradas(w, h, rot);
  const z = limitarZoom(zoom);
  const [vw, vh] = rw / rh > aspecto ? [rh * aspecto, rh] : [rw, rw / aspecto];
  return { vw: vw / z, vh: vh / z };
}

/** Centro limitado: a área visível fica sempre inteira dentro da foto. */
export function limitarCentro(e: Enquadre, aspecto: number): Enquadre {
  const { rw, rh } = dimsGiradas(e.w, e.h, e.rot);
  const zoom = limitarZoom(e.zoom);
  const { vw, vh } = areaVisivel(e.w, e.h, e.rot, aspecto, zoom);
  return { ...e, zoom, cx: limitar(e.cx, vw / 2, rw - vw / 2), cy: limitar(e.cy, vh / 2, rh - vh / 2) };
}

/** Enquadre inicial (ou "Centralizar"): zoom 1, centro da foto. */
export function enquadreInicial(w: number, h: number, aspecto: number, rot: Rotacao = 0): Enquadre {
  const { rw, rh } = dimsGiradas(w, h, rot);
  return limitarCentro({ w, h, rot, zoom: 1, cx: rw / 2, cy: rh / 2 }, aspecto);
}

/** Retângulo de origem (no espaço girado) que vira a imagem exportada. */
export function retanguloOrigem(e: Enquadre, aspecto: number): Retangulo {
  const c = limitarCentro(e, aspecto);
  const { vw, vh } = areaVisivel(c.w, c.h, c.rot, aspecto, c.zoom);
  return { x: c.cx - vw / 2, y: c.cy - vh / 2, w: vw, h: vh };
}

/** Arrastar dx/dy pixels na tela (moldura com `larguraTela` px): a foto acompanha o dedo. */
export function arrastar(e: Enquadre, dx: number, dy: number, larguraTela: number, aspecto: number): Enquadre {
  const { vw } = areaVisivel(e.w, e.h, e.rot, aspecto, e.zoom);
  const escala = vw / Math.max(1, larguraTela); // px da foto por px da tela
  return limitarCentro({ ...e, cx: e.cx - dx * escala, cy: e.cy - dy * escala }, aspecto);
}

/**
 * Há espaço para arrastar em cada eixo? Ex.: foto em pé no zoom 1x numa moldura 4:3 já encosta nas
 * laterais (x = false) — aí a dica é aumentar um pouco o zoom para mover para os lados.
 */
export function folgaDeArraste(e: Enquadre, aspecto: number): { x: boolean; y: boolean } {
  const { rw, rh } = dimsGiradas(e.w, e.h, e.rot);
  const { vw, vh } = areaVisivel(e.w, e.h, e.rot, aspecto, e.zoom);
  return { x: rw - vw > 0.5, y: rh - vh > 0.5 };
}

/** Novo zoom mantendo o mesmo centro (limitado). */
export const comZoom = (e: Enquadre, zoom: number, aspecto: number): Enquadre => limitarCentro({ ...e, zoom: limitarZoom(zoom) }, aspecto);

/** Gira 90° no sentido horário mantendo o ponto central da foto e o zoom. */
export function girar90(e: Enquadre, aspecto: number): Enquadre {
  // Ponto (cx, cy) no espaço girado → após +90° (horário): (rh_antigo − cy, cx).
  const { rh } = dimsGiradas(e.w, e.h, e.rot);
  const rot = ((e.rot + 90) % 360) as Rotacao;
  return limitarCentro({ ...e, rot, cx: rh - e.cy, cy: e.cx }, aspecto);
}

/**
 * Transformação para desenhar no canvas de saída (outW × outH): aplique, nesta ordem,
 * scale(s, s) → translate(-x, -y) → translate(rw/2, rh/2) → rotate(rot) → drawImage(img, -w/2, -h/2).
 */
export function transformacaoDeSaida(e: Enquadre, aspecto: number, outW: number) {
  const r = retanguloOrigem(e, aspecto);
  const { rw, rh } = dimsGiradas(e.w, e.h, e.rot);
  return { escala: outW / r.w, x: r.x, y: r.y, rw, rh, rad: (e.rot * Math.PI) / 180, outH: Math.round(outW / aspecto) };
}

/** Proporção dos cartões de procedimento/curso/campanha na vitrine (/studio usa aspect-[4/3]). */
export const ASPECTO_CARTAO_VITRINE = 4 / 3;
