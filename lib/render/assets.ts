// Preparo das imagens da arte com sharp: foto recortada e tratada no tamanho exato
// (lib/render/photo.ts); logo sem bordas transparentes.
// Tudo vira data URI para o satori (sem downloads durante a renderização).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { DEFAULT_FRAMING, type PhotoFraming } from "@/lib/design/styles";
import { folgaDoRecorte, tamanhoOrientado, tratarFoto } from "@/lib/render/photo";

const cache = new Map<string, Promise<Buffer>>();
const MAX_CACHE = 40;

/** Pexels: pede resolução alta o bastante para o story full-bleed (1080×1920). */
function highRes(url: string): string {
  return url.includes("images.pexels.com") ? url.replace(/([?&])w=\d+/, "$1w=2400") : url;
}

async function fetchBuffer(url: string): Promise<Buffer> {
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`imagem ${url}: HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    })();
    p.catch(() => cache.delete(url));
    cache.set(url, p);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/**
 * Quanto a foto ainda pode andar na janela w×h (px por eixo), já na orientação final. Lê só o
 * cabeçalho (o download fica no cache e serve à renderização). Falha = null (não bloqueia o ajuste).
 */
export async function folgaDaFoto(
  url: string,
  w: number,
  h: number,
  framing: PhotoFraming = DEFAULT_FRAMING,
  /** Retrato do Kit: a janela tem a proporção da própria foto (zoom 1 = foto inteira, sem sobra). */
  opts: { proporcaoDaFoto?: boolean } = {},
): Promise<{ x: number; y: number } | null> {
  try {
    const { w: sw0, h: sh0 } = tamanhoOrientado(await sharp(await fetchBuffer(highRes(url))).metadata(), framing.rotacao);
    if (opts.proporcaoDaFoto && sw0 && sh0) {
      const W = Math.round(w);
      return folgaDoRecorte(sw0, sh0, W, Math.round((W * sh0) / sw0), framing.zoom);
    }
    return folgaDoRecorte(sw0, sh0, Math.round(w), Math.round(h), framing.zoom);
  } catch {
    return null;
  }
}

const dataUri =(buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

/**
 * Foto recortada em w×h e tratada (lib/render/photo.ts): orientação, recorte com foco no
 * rosto/assunto, zoom/posição pedidos, revelação equilibrada e acabamento fino.
 */
export async function preparePhoto(
  url: string,
  w: number,
  h: number,
  framing: PhotoFraming = DEFAULT_FRAMING,
  /** Altura (fração da janela) onde o layout quer o rosto/assunto; ausente = foco centralizado. */
  focoY?: number,
  /** Fundo atrás de uma foto recortada (PNG sem fundo) nos estilos que usam a foto inteira. */
  fundo?: string,
): Promise<string> {
  let src = await fetchBuffer(highRes(url));
  // PNG recortado fora do Campanha Pro: a transparência vira o fundo da arte (nunca preto).
  // .rotate() ANTES do flatten: o PNG/WebP re-codificado perderia a orientação EXIF sem aplicá-la
  // (a foto sairia deitada). Depois disso tratarFoto → orientar() não tem mais EXIF a aplicar.
  if ((await sharp(src).metadata()).hasAlpha) src = await sharp(src).rotate().flatten({ background: fundo ?? "#F3E6E1" }).png().toBuffer();
  const { jpeg } = await tratarFoto(src, w, h, framing, focoY);
  return dataUri(jpeg, "image/jpeg");
}

/**
 * Foto RECORTADA (PNG sem fundo) para o Campanha Pro: a pessoa inteira na janela w×h, apoiada na
 * base e puxada para a direita, com "rim glow" — o contorno dela desfocado e tingido na cor de
 * destaque, atrás dela (um brilho estreito + um halo largo) — para integrar ao cenário escuro.
 * Mantém a transparência (PNG); revelação leve de luz/cor, sem retocar a pessoa.
 */
export async function prepareCutout(url: string, w: number, h: number, cor: string, opts: { larguraMax?: number; alturaMax?: number; alinhar?: "direita" | "centro" | "esquerda" } = {}): Promise<string> {
  let src = await sharp(await fetchBuffer(url)).rotate().ensureAlpha().png().toBuffer();
  try {
    src = await sharp(src).trim({ threshold: 1 }).png().toBuffer();
  } catch {
    // sem margens transparentes a cortar
  }
  const maxW = Math.round(w * (opts.larguraMax ?? 0.96));
  // A pessoa termina na linha alturaMax (o resto da janela é o esfumado sob o texto do story).
  const base0 = Math.round(h * (opts.alturaMax ?? 1));
  const maxH = Math.round(base0 * 0.97);
  const pessoa = await sharp(src).resize({ width: maxW, height: maxH, fit: "inside", kernel: sharp.kernel.lanczos3 }).modulate({ brightness: 1.02, saturation: 1.03 }).png().toBuffer();
  const pm = await sharp(pessoa).metadata();
  const pw = pm.width ?? maxW, ph = pm.height ?? maxH;
  const left = opts.alinhar === "centro" ? Math.round((w - pw) / 2) : opts.alinhar === "esquerda" ? Math.min(Math.round(w * 0.02), Math.max(0, w - pw)) : Math.max(0, w - pw - Math.round(w * 0.02));
  const top = base0 - ph;
  const vazio = { width: w, height: h, channels: 4 as const, background: { r: 0, g: 0, b: 0, alpha: 0 } };
  let base = await sharp({ create: vazio }).composite([{ input: pessoa, left, top }]).png().toBuffer();
  // Pessoa cortada antes da base da janela (story): o corpo some aos poucos (transparência em
  // degradê), sem linha de corte nem faixa escura por cima do brilho do fundo.
  if ((opts.alturaMax ?? 1) < 1) {
    const ini = Math.max(0, base0 - Math.round(ph * 0.32));
    const mascara = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="${ini / h}" stop-color="#fff" stop-opacity="1"/><stop offset="${base0 / h}" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
    base = await sharp(base).composite([{ input: Buffer.from(mascara), blend: "dest-in" }]).png().toBuffer();
  }
  const alfa = await sharp(base).extractChannel(3).toBuffer();
  const brilho = async (sigma: number, forca: number) => {
    const a = await sharp(alfa).blur(sigma).linear(forca, 0).toBuffer();
    return sharp({ create: { width: w, height: h, channels: 3, background: cor } }).joinChannel(a).png().toBuffer();
  };
  const [halo, contorno] = await Promise.all([brilho(Math.max(8, w * 0.07), 0.55), brilho(Math.max(3, w * 0.018), 0.95)]);
  const png = await sharp({ create: vazio })
    .composite([{ input: halo }, { input: contorno }, { input: base }])
    .png({ compressionLevel: 6 })
    .toBuffer();
  return dataUri(png, "image/png");
}

export interface PreparedLogo {
  src: string;
  /** largura / altura do logo já sem margens transparentes. */
  aspect: number;
  /** Cor média dos pixels visíveis (para decidir se precisa da versão monocromática). */
  cor: string;
  /** PNG já recortado (base da versão monocromática). */
  png: Buffer;
}

/** Cor média dos pixels visíveis da logo (ponderada pela opacidade), em #RRGGBB. */
async function visibleColor(png: Buffer): Promise<string> {
  const { data } = await sharp(png).ensureAlpha().resize(200, 200, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, peso = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.25) continue;
    r += data[i] * a;
    g += data[i + 1] * a;
    b += data[i + 2] * a;
    peso += a;
  }
  if (!peso) return "#808080";
  return "#" + [r, g, b].map((v) => Math.round(v / peso).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Logo sem margens transparentes (fica maior e nítido no mesmo espaço). */
export async function prepareLogo(url: string): Promise<PreparedLogo> {
  const src = await fetchBuffer(url);
  let img = sharp(src).rotate().png();
  try {
    img = sharp(await img.trim({ threshold: 10 }).toBuffer());
  } catch {
    // logo sem bordas a remover
  }
  const buf = await img.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const meta = await sharp(buf).metadata();
  return {
    src: dataUri(buf, "image/png"),
    aspect: (meta.width ?? 1) / (meta.height ?? 1),
    cor: await visibleColor(buf),
    png: buf,
  };
}

/**
 * Versão monocromática da logo na cor dada (mesmo desenho, mesma transparência): usada
 * quando a logo original some sobre o fundo (ex.: logo rosé claro sobre off-white).
 */
export async function tintLogo(logo: PreparedLogo, cor: string): Promise<PreparedLogo> {
  const alpha = await sharp(logo.png).ensureAlpha().extractChannel(3).toBuffer();
  const { width = 1, height = 1 } = await sharp(logo.png).metadata();
  const mono = await sharp({ create: { width, height, channels: 3, background: cor } })
    .joinChannel(alpha)
    .png()
    .toBuffer();
  return { ...logo, src: dataUri(mono, "image/png"), cor, png: mono };
}

export interface FontDef {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700 | 800;
  style: "normal" | "italic";
}

let fontsPromise: Promise<FontDef[]> | null = null;

/** Fontes da arte (assets/fonts, licença OFL): Montserrat e Playfair Display; Anton (display) e Great Vibes (script) no Campanha Pro. */
export function loadFonts(): Promise<FontDef[]> {
  fontsPromise ??= (async () => {
    const dir = join(process.cwd(), "assets", "fonts");
    const defs: [string, string, FontDef["weight"], FontDef["style"]][] = [
      ["Montserrat", "montserrat-500-normal.woff", 500, "normal"],
      ["Montserrat", "montserrat-600-normal.woff", 600, "normal"],
      ["Montserrat", "montserrat-700-normal.woff", 700, "normal"],
      ["Montserrat", "montserrat-800-normal.woff", 800, "normal"],
      ["Playfair", "playfair-display-600-normal.woff", 600, "normal"],
      ["Playfair", "playfair-display-700-normal.woff", 700, "normal"],
      ["Playfair", "playfair-display-500-italic.woff", 500, "italic"],
      ["Anton", "anton-400-normal.woff", 400, "normal"],
      ["GreatVibes", "great-vibes-400-normal.woff", 400, "normal"],
    ];
    return Promise.all(
      defs.map(async ([name, file, weight, style]) => {
        const buf = await readFile(join(dir, file));
        const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
        return { name, data, weight, style };
      }),
    );
  })();
  fontsPromise.catch(() => (fontsPromise = null));
  return fontsPromise;
}
