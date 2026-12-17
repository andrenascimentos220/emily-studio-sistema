// Tratamento do ARQUIVO das fotos do estúdio com sharp (sem Storage: testável offline).
//  - foto comum: orientação pelo EXIF, no máximo 1600 px no lado maior e JPEG 88 mozjpeg;
//  - foto com transparência REAL (PNG recortado, canal alfa usado): PNG otimizado SEM flatten,
//    marcada semFundo — a arte pode destacar a pessoa sem a caixa da foto;
//  - girar 90°: gira de vez o arquivo (foto que subiu deitada), mantendo o formato.

import sharp from "sharp";

/** Limite do bucket "fotos-estudio" (o arquivo tratado precisa caber). */
export const FOTO_ARQUIVO_MAX_BYTES = 5 * 1024 * 1024;
/** Lado menor mínimo: abaixo disso a foto fica borrada no story (960 px úteis). */
export const LADO_MINIMO = 600;
const LADO_MAXIMO = 1600;

export class FotoArquivoError extends Error {}

export interface FotoTratada {
  buf: Buffer;
  /** PNG com fundo transparente (true) ou JPEG (false). */
  semFundo: boolean;
  width: number;
  height: number;
}

/** A imagem tem transparência de verdade (algum pixel com alfa < 250), não só um canal alfa opaco. */
export async function temTransparencia(buf: Buffer): Promise<boolean> {
  const meta = await sharp(buf).metadata();
  if (!meta.hasAlpha) return false;
  const stats = await sharp(buf).stats();
  const alfa = stats.channels[3];
  return !stats.isOpaque && Boolean(alfa) && alfa.min < 250;
}

/** PNG otimizado que cabe no bucket: compressão máxima e, se ainda passar, lado menor. */
async function pngQueCabe(img: ReturnType<typeof sharp>, lado: number): Promise<Buffer> {
  let tamanho = lado;
  for (let i = 0; i < 4; i++) {
    const buf = await img.clone()
      .resize({ width: tamanho, height: tamanho, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9, adaptiveFiltering: true, effort: 8 })
      .toBuffer();
    if (buf.length <= FOTO_ARQUIVO_MAX_BYTES * 0.96) return buf;
    tamanho = Math.round(tamanho * 0.8);
  }
  // Último recurso: paleta de cores (a transparência continua).
  return img.clone().resize({ width: tamanho, height: tamanho, fit: "inside", withoutEnlargement: true }).png({ palette: true, quality: 92, effort: 8 }).toBuffer();
}

/**
 * Tratamento editorial do envio: orientação pelo EXIF (.rotate()), no máximo 1600 px no lado maior
 * (sem ampliar). Com transparência real → PNG sem flatten (semFundo); senão JPEG 88 mozjpeg.
 */
export async function processarFotoEstudio(buf: Buffer): Promise<FotoTratada> {
  const meta = await sharp(buf).metadata().catch(() => null);
  if (!meta) throw new FotoArquivoError("Não consegui ler essa imagem. Envie uma foto em JPG, PNG ou WEBP.");
  if (!meta.width || !meta.height) throw new FotoArquivoError("Não consegui ler o tamanho dessa foto.");
  if (Math.min(meta.width, meta.height) < LADO_MINIMO) {
    throw new FotoArquivoError(`Foto pequena demais (${meta.width}×${meta.height}). Envie com pelo menos ${LADO_MINIMO} px no lado menor.`);
  }
  const semFundo = await temTransparencia(buf).catch(() => false);
  const base = sharp(buf).rotate();
  const out = semFundo
    ? await pngQueCabe(base, LADO_MAXIMO)
    : await base.resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  const fim = await sharp(out).metadata();
  return { buf: out, semFundo, width: fim.width ?? 0, height: fim.height ?? 0 };
}

/** Gira o arquivo de vez (90° no sentido horário por padrão), no mesmo formato (PNG mantém a transparência). */
export async function girarArquivoDaFoto(buf: Buffer, graus: 90 | 180 | 270 = 90): Promise<FotoTratada> {
  const semFundo = await temTransparencia(buf).catch(() => false);
  // Orienta pelo EXIF primeiro (arquivo antigo que ainda tenha a tag): rotate(graus) com ângulo
  // explícito IGNORA o EXIF, e o giro sairia somado ao da câmera.
  const orientado = await sharp(buf).rotate().toBuffer();
  const img = sharp(orientado).rotate(graus);
  const out = semFundo ? await pngQueCabe(img, LADO_MAXIMO) : await img.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  const fim = await sharp(out).metadata();
  return { buf: out, semFundo, width: fim.width ?? 0, height: fim.height ?? 0 };
}
