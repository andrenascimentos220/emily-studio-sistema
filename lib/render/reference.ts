import "server-only";
import sharp from "sharp";
import { dominantColors } from "@/lib/brand/colors";
import type { LeituraReferencia } from "@/lib/design/reference";

// Leitura objetiva de uma imagem de referência com sharp: cor do fundo (bordas), cores
// dominantes, luz média e proporção. Nada desta imagem vai para a arte.

const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

export async function analisarReferencia(image: Buffer): Promise<Omit<LeituraReferencia, "visao">> {
  const base = sharp(image).rotate();
  const meta = await base.metadata();
  const girada = (meta.orientation ?? 1) >= 5; // EXIF 5–8 = 90°/270°
  const w = (girada ? meta.height : meta.width) ?? 1;
  const h = (girada ? meta.width : meta.height) ?? 1;
  const N = 32;
  const { data, info } = await base.clone().resize(N, N, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = info.channels;
  let borda = [0, 0, 0, 0];
  let soma = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * c;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      soma += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (x < 3 || y < 3 || x >= N - 3 || y >= N - 3) borda = [borda[0] + r, borda[1] + g, borda[2] + b, borda[3] + 1];
    }
  }
  return {
    fundo: toHex(borda[0] / borda[3], borda[1] / borda[3], borda[2] / borda[3]),
    cores: await dominantColors(image, 5),
    luz: soma / (N * N),
    proporcao: h / w,
  };
}
