import "server-only";
import sharp from "sharp";

// Normalização do arquivo de logo enviado pelo painel: identifica o formato pelos bytes
// (não confia no MIME do navegador), renderiza a 1ª página de PDFs e devolve um PNG com
// transparência preservada e margens vazias recortadas — pronto para o Storage e para a
// extração de cores.

export type LogoKind = "png" | "jpeg" | "webp" | "svg" | "pdf";

/** Tamanho máximo do lado maior do PNG final. */
export const LOGO_MAX_SIDE = 1600;
export const LOGO_MAX_BYTES: Record<LogoKind, number> = {
  png: 5 * 1024 * 1024,
  jpeg: 5 * 1024 * 1024,
  webp: 5 * 1024 * 1024,
  svg: 2 * 1024 * 1024,
  pdf: 8 * 1024 * 1024,
};

/** Formato real do arquivo a partir da assinatura (magic bytes). */
export function detectLogoKind(buf: Buffer): LogoKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  // PDF: "%PDF-" pode vir depois de alguns bytes de lixo (a especificação tolera até 1 KB).
  if (buf.subarray(0, 1024).includes("%PDF-")) return "pdf";
  const head = buf.subarray(0, 2048).toString("utf8").replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "svg";
  return null;
}

/** Renderiza a primeira página de um PDF em PNG com fundo transparente. */
export async function renderPdfFirstPage(pdf: Buffer, maxSide = LOGO_MAX_SIDE * 1.5): Promise<Buffer> {
  // Imports dinâmicos: só carregam o pdf.js (pesado) quando chega um PDF.
  const [{ getDocument }, { createCanvas }] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("@napi-rs/canvas"),
  ]);
  const task = getDocument({
    data: new Uint8Array(pdf),
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: false,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages < 1) throw new Error("PDF sem páginas");
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(8, maxSide / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: canvas.getContext("2d") as unknown as CanvasRenderingContext2D,
      viewport,
      background: "rgba(0,0,0,0)",
    }).promise;
    return canvas.toBuffer("image/png");
  } finally {
    await task.destroy();
  }
}

/**
 * Converte qualquer formato aceito em PNG (transparência preservada, margens vazias recortadas).
 * `png` vai para o Storage; `analise` é a imagem inteira, antes do recorte, para a extração de
 * cores conseguir enxergar (e descartar) um fundo opaco pela borda.
 */
export async function normalizeLogo(buf: Buffer, kind: LogoKind): Promise<{ png: Buffer; analise: Buffer }> {
  const source = kind === "pdf" ? await renderPdfFirstPage(buf) : buf;
  const full = await sharp(source, { density: kind === "svg" ? 300 : undefined, limitInputPixels: 64_000_000 })
    .rotate()
    .png()
    .toBuffer();
  const analise = await sharp(full).resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  // Recorta margem transparente/uniforme (comum em PDFs com página inteira em volta do logo).
  let png = full;
  try {
    png = await sharp(full).trim({ threshold: 8 }).png().toBuffer();
  } catch {
    // imagem inteiramente uniforme: mantém como está
  }
  png = await sharp(png)
    .resize({ width: LOGO_MAX_SIDE, height: LOGO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();
  return { png, analise };
}
