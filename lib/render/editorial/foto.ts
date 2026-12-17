// Foto REAL do estúdio para o Kit Editorial: orientação pelo EXIF, recorte exato em torno de um
// ponto focal (para setas/pílulas saberem onde estão os cílios) e a mesma revelação sutil do motor
// atual (lib/render/photo: analisar → revelar → finalizar). Nada de retoque, suavização ou IA na foto.

import sharp from "sharp";
import { clampFraming, DEFAULT_FRAMING, posicaoNoRecorte, type PhotoFraming } from "@/lib/design/styles";
import { analisar, finalizar, orientar, revelacao, revelar } from "@/lib/render/photo";

export interface Foco {
  /** Fração da largura/altura da foto original (0 a 1). */
  x: number;
  y: number;
}

export interface FotoPreparada {
  src: string;
  w: number;
  h: number;
  /** Ponto da foto original (frações) → posição em px dentro da janela recortada. */
  mapear: (p: Foco) => { x: number; y: number };
}

/** Downloads recentes (a mesma foto é lida para medir a proporção e depois recortada). */
const cache = new Map<string, Promise<Buffer>>();

async function baixar(url: string): Promise<Buffer> {
  const emCache = cache.get(url);
  if (emCache) return emCache;
  const p = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`foto indisponível (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  })();
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  while (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return p;
}

/** Largura ÷ altura da foto já em pé (EXIF + giro pedido). null = não deu para ler. */
export async function proporcaoDaFoto(url: string, enquadramento?: Partial<PhotoFraming> | null): Promise<number | null> {
  try {
    const meta = await sharp(await orientar(await baixar(url), clampFraming(enquadramento ?? DEFAULT_FRAMING))).metadata();
    return meta.width && meta.height ? meta.width / meta.height : null;
  } catch {
    return null;
  }
}

/**
 * Foto que entra INTEIRA na largura da janela (sem cortar os lados): pedida ("mostra as duas
 * sobrancelhas") ou automática para foto deitada de propósito (paisagem: close das duas sobrancelhas).
 * Devolve a altura que mostra 100% da largura, ou null (segue o recorte "cover" de sempre).
 */
export async function alturaParaFotoInteira(
  foto: { url: string; zoom?: number; enquadramento?: Partial<PhotoFraming>; inteira?: boolean },
  largura: number,
): Promise<number | null> {
  // Pedido explícito vale mais que o zoom do Diretor; no automático, zoom pedido (> 1) mantém o recorte.
  if (foto.inteira === false || (!foto.inteira && (foto.zoom ?? 1) > 1)) return null;
  const r = await proporcaoDaFoto(foto.url, foto.enquadramento);
  if (!r) return null;
  if (!foto.inteira && r <= 1.05) return null;
  return Math.round(largura / r);
}

/** Recorta a foto em w×h cobrindo a janela, centrada no foco (limitado às bordas), e revela de leve. */
export async function prepararFotoReal(
  /** URL da foto ou os bytes já baixados (o retrato reaproveita o download). */
  url: string | Buffer,
  w: number,
  h: number,
  foco: Foco = { x: 0.5, y: 0.45 },
  fundo = "#F3E6E1",
  zoom = 1,
  /** Pedidos da cliente: giro, posição (x/y de -1 a 1), luz, contraste e cor. */
  enquadramento?: Partial<PhotoFraming> | null,
  /**
   * Onde o foco fica DENTRO da janela (frações; padrão o centro). As composições em degradê põem o
   * rosto no terço de cima da janela, longe da fusão da base.
   */
  ancora: Foco = { x: 0.5, y: 0.5 },
): Promise<FotoPreparada> {
  const f = clampFraming(enquadramento ?? DEFAULT_FRAMING);
  // EXIF primeiro e depois o giro pedido ("gira a foto").
  let src = await orientar(typeof url === "string" ? await baixar(url) : url, f);
  const meta = await sharp(src).metadata();
  if (meta.hasAlpha) src = await sharp(src).flatten({ background: fundo }).toBuffer();
  const sw0 = meta.width ?? w;
  const sh0 = meta.height ?? h;
  // zoom > 1 aproxima em torno do foco ("centraliza no olho"); limitado para não estourar a nitidez.
  const escala = Math.max(w / sw0, h / sh0) * Math.min(1.8, Math.max(1, zoom));
  const sw = Math.round(sw0 * escala);
  const sh = Math.round(sh0 * escala);
  // Sem pedido: centrada no foco (análise de visão / Diretor). Pedido ("sobe o rosto", "mais pra
  // direita"): anda a partir DESSA posição, em fração da sobra real (y > 0 = rosto sobe na arte).
  const pos = (p: number | null, sobra: number, centro: number) => posicaoNoRecorte(sobra, p, centro);
  const left = pos(f.x, sw - w, foco.x * sw - w * ancora.x);
  const top = pos(f.y, sh - h, foco.y * sh - h * ancora.y);
  const recorte = await sharp(src).resize(sw, sh, { kernel: sharp.kernel.lanczos3 }).extract({ left, top, width: w, height: h }).toBuffer();
  const analise = await analisar(recorte, escala);
  // Revelação sutil + luz/contraste/cor pedidos pela cliente (o zoom já foi aplicado no recorte).
  const revelada = await revelar(recorte, revelacao(analise, { ...f, zoom: 1 }));
  const jpeg = await finalizar(revelada, w, h, analise);
  return {
    src: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
    w,
    h,
    mapear: (p) => ({ x: p.x * sw - left, y: p.y * sh - top }),
  };
}

/**
 * Foto de ROSTO em retrato: o cartão tem a proporção da PRÓPRIA foto (já orientada pelo EXIF e pelo
 * giro pedido) e cabe em maxW×maxH — com zoom 1 a foto aparece inteira (testa, queixo e laterais),
 * sem o recorte "cover" que cortava o rosto em janelas largas. Zoom > 1 ("aproxima", "foca no olho")
 * recorta dentro do cartão em volta do foco; a posição pedida (x/y) anda na sobra criada pelo zoom.
 */
export async function prepararRetrato(
  url: string,
  maxW: number,
  maxH: number,
  foco: Foco = { x: 0.5, y: 0.45 },
  fundo = "#F3E6E1",
  zoom = 1,
  enquadramento?: Partial<PhotoFraming> | null,
): Promise<FotoPreparada> {
  const f = clampFraming(enquadramento ?? DEFAULT_FRAMING);
  const bruto = await baixar(url);
  const meta = await sharp(await orientar(bruto, f)).metadata();
  const sw0 = meta.width ?? maxW;
  const sh0 = meta.height ?? maxH;
  const caber = Math.min(maxW / sw0, maxH / sh0);
  const w = Math.max(1, Math.round(sw0 * caber));
  const h = Math.max(1, Math.round(sh0 * caber));
  return prepararFotoReal(bruto, w, h, foco, fundo, zoom, f);
}

/** Versão pequena da foto para fundo desfocado (o blur é do motor; foto principal nunca leva blur). */
export async function fotoParaFundo(url: string, w: number, h: number, enquadramento?: Partial<PhotoFraming> | null): Promise<string> {
  // O giro pedido vale também no fundo (a foto nunca volta a ficar deitada atrás do cartão).
  const src = await orientar(await baixar(url), clampFraming(enquadramento ?? DEFAULT_FRAMING));
  const jpeg = await sharp(src).resize(Math.round(w / 4), Math.round(h / 4), { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}
