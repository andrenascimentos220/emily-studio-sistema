import "server-only";
import sharp from "sharp";
import { ensureContrast, isChromatic, mixColors } from "@/lib/design/color";
import type { BrandPalette } from "@/lib/design/styles";

// Extração das cores dominantes de um logo e sugestão de paletas a partir delas.

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

type Bucket = { n: number; r: number; g: number; b: number };

/**
 * Cor de fundo opaca da imagem, se houver: a cor que domina a borda (≥ 60% dos pixels do
 * contorno). Logos em JPG ou PDF com página branca/colorida não devem "doar" o fundo à paleta.
 */
function borderBackground(data: Buffer, w: number, h: number, ch: number): [number, number, number] | null {
  const counts = new Map<string, Bucket>();
  let total = 0;
  const visit = (x: number, y: number) => {
    const i = (y * w + x) * ch;
    total++;
    if (data[i + 3] < 200) return; // borda transparente: não há fundo opaco
    const key = `${data[i] >> 4}-${data[i + 1] >> 4}-${data[i + 2] >> 4}`;
    const bk = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bk.n++;
    bk.r += data[i];
    bk.g += data[i + 1];
    bk.b += data[i + 2];
    counts.set(key, bk);
  };
  for (let x = 0; x < w; x++) {
    visit(x, 0);
    visit(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    visit(0, y);
    visit(w - 1, y);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  if (!top || top.n / total < 0.6) return null;
  return [top.r / top.n, top.g / top.n, top.b / top.n];
}

/**
 * Cores dominantes, da mais frequente à menos. Ignora pixels transparentes e o branco e o
 * preto puros. Com `logo: true` (upload de logo) também ignora o fundo opaco detectado pela
 * borda e o ruído de antisserrilhado, e logos monocromáticos (só preto, só branco) devolvem
 * esse tom em vez de lista vazia. Sem a opção, o comportamento é o original (referências).
 */
export async function dominantColors(image: Buffer, max = 5, opts: { logo?: boolean } = {}): Promise<string[]> {
  const side = opts.logo ? 128 : 96;
  const { data, info } = await sharp(image)
    .resize(side, side, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bg = opts.logo ? borderBackground(data, info.width, info.height, info.channels) : null;
  const colorful = new Map<string, Bucket>();
  const extremes = new Map<string, Bucket>();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 200) continue;
    if (bg && Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) < 36) continue;
    const max3 = Math.max(r, g, b);
    const min3 = Math.min(r, g, b);
    const target = min3 > 238 || max3 < 18 ? extremes : colorful;
    const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
    const bk = target.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bk.n++;
    bk.r += r;
    bk.g += g;
    bk.b += b;
    target.set(key, bk);
  }
  // Ruído de antisserrilhado (mistura da borda com o fundo) não conta como cor do logo.
  const counted = [...colorful.values()].reduce((s, bk) => s + bk.n, 0);
  const minN = Math.max(3, counted * 0.02);
  const significant = [...colorful.values()].filter((bk) => !opts.logo || bk.n >= minN);
  const buckets = significant.length > 0 || !opts.logo ? significant : [...extremes.values()];
  const ordered = buckets
    .sort((a, b) => b.n - a.n)
    .map((bk) => toHex(bk.r / bk.n, bk.g / bk.n, bk.b / bk.n));

  // Remove tons muito parecidos.
  const dist = (a: string, b: string) =>
    [1, 3, 5].reduce((s, i) => s + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0);
  const out: string[] = [];
  for (const c of ordered) {
    if (out.every((o) => dist(o, c) > 60)) out.push(c);
    if (out.length >= max) break;
  }
  return out;
}

/** Duas paletas (escura e clara) derivadas da cor principal do logo. */
export function palettesFromColors(colors: string[]): { escura: BrandPalette; clara: BrandPalette } | null {
  const main = colors.find((c) => isChromatic(c, 0.12)) ?? colors[0];
  if (!main) return null;
  const fundoEscuro = mixColors(main, "#0B0708", 0.86);
  const fundoClaro = mixColors(main, "#FFFFFF", 0.9);
  return {
    escura: {
      fundo: fundoEscuro,
      titulo: ensureContrast(mixColors(main, "#FFFFFF", 0.55), fundoEscuro),
      destaque: ensureContrast(mixColors(main, "#FFFFFF", 0.2), fundoEscuro),
      texto: ensureContrast(mixColors(main, "#FFFFFF", 0.85), fundoEscuro),
    },
    clara: {
      fundo: fundoClaro,
      titulo: ensureContrast(mixColors(main, "#000000", 0.55), fundoClaro),
      destaque: ensureContrast(mixColors(main, "#000000", 0.35), fundoClaro),
      texto: ensureContrast(mixColors(main, "#000000", 0.65), fundoClaro),
    },
  };
}
