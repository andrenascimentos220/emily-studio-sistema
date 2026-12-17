// Entrada da foto do Simulador Lash: tudo em memória no navegador, nada é enviado.
//
// Por que fotos da galeria do iPhone falhavam e como abrimos agora:
//  - HEIC/HEIF: o Safari recente abre direto no <img>; nos outros navegadores (e iOS antigo)
//    convertemos para JPEG no aparelho com o heic2any, carregado SÓ quando chega um HEIC.
//  - Fotos de 12–48 MP: decodificar em createImageBitmap aloca a foto inteira (até ~190 MB) e o
//    Safari derruba a página. O <img> do WebKit reduz a decodificação de imagens grandes, então ele
//    vem primeiro; desenhamos direto no tamanho de trabalho (máx. LADO_MAX), sem canvas
//    intermediário gigante. A orientação EXIF é respeitada pelo navegador nos dois caminhos.
//  - Foto ainda no iCloud / arquivo ilegível: o File chega vazio ou dá NotReadableError. Agora vira
//    um aviso claro na tela em vez de falhar em silêncio.

export const LADO_MAX = 1600;

/** Erro com mensagem pronta para a profissional (sem jargão). */
export class ErroFoto extends Error {}

const ehHeic = (f: File) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

function comPrazo<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  let id: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, rej) => (id = setTimeout(() => rej(new ErroFoto(msg)), ms)))]).finally(() => clearTimeout(id));
}

type Decodificada = { img: CanvasImageSource; w: number; h: number; liberar: () => void };

async function porImg(blob: Blob): Promise<Decodificada> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  try {
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("vazia");
    return { img, w: img.naturalWidth, h: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

async function porBitmap(blob: Blob): Promise<Decodificada> {
  if (typeof createImageBitmap !== "function") throw new Error("sem createImageBitmap");
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  return { img: bmp, w: bmp.width, h: bmp.height, liberar: () => bmp.close() };
}

async function heicParaJpeg(file: File): Promise<Blob> {
  const { default: heic2any } = await import("heic2any");
  const r = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
  return Array.isArray(r) ? r[0] : r;
}

/** Garante que o arquivo é legível (fotos "só no iCloud" chegam vazias ou ilegíveis). */
async function checarLeitura(file: File) {
  if (file.size === 0) throw new ErroFoto("Esta foto ainda não está no aparelho (iCloud). Abra-a na Galeria para baixar e tente de novo.");
  try {
    await comPrazo(file.slice(0, 64).arrayBuffer(), 15_000, "A foto demorou demais para carregar. Confira a internet (iCloud) e tente de novo.");
  } catch (e) {
    if (e instanceof ErroFoto) throw e;
    throw new ErroFoto("Não consegui ler esta foto. Se ela estiver no iCloud, abra-a na Galeria para baixar e tente de novo.");
  }
}

async function decodificar(file: File): Promise<Decodificada> {
  const tentativas: (() => Promise<Decodificada>)[] = ehHeic(file)
    ? [() => porImg(file), async () => porImg(await heicParaJpeg(file))]
    : [() => porImg(file), () => porBitmap(file)];
  for (const tentar of tentativas) {
    try {
      return await comPrazo(tentar(), 40_000, "A foto demorou demais para abrir. Tente de novo ou escolha outra.");
    } catch (e) {
      if (e instanceof ErroFoto) throw e; // prazo esgotado: não adianta insistir
    }
  }
  throw new ErroFoto(
    ehHeic(file)
      ? "Não consegui abrir esta foto HEIC. Tente outra ou, no iPhone, use Ajustes › Câmera › Formatos › Mais compatível."
      : "Não consegui abrir esta foto. Ela pode estar corrompida: tente outra (JPG, PNG, WebP ou HEIC).",
  );
}

/** Foto pronta para o simulador: um canvas em memória, já em pé e no tamanho de trabalho. */
export async function carregarFoto(file: File): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new ErroFoto("Escolha uma foto (JPG, PNG, WebP ou HEIC).");
  }
  await checarLeitura(file);
  const { img, w, h, liberar } = await decodificar(file);
  try {
    const k = Math.min(1, LADO_MAX / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ErroFoto("Este aparelho não conseguiu preparar a foto. Feche outras abas e tente de novo.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    liberar();
  }
}
