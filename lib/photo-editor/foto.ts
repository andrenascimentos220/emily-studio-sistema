import type { Tamanho } from "./geometria";
import { tamanhoSeguro } from "./geometria";
import { areaVisivel, retirarFundoLiso } from "./mascara";
import { LADO_MASCARA, LADO_PREVIA } from "./tipos";

// Abrir a foto sem enviar nada. O original fica guardado como arquivo (poucos MB) e não como pixels
// (até 190 MB numa foto de 48 MP): só é decodificado de novo, em tamanho grande, na hora de salvar.
// Mesma ordem de tentativas do Simulador Lash, que resolveu HEIC, iCloud e fotos enormes no iPhone.

/** Erro com mensagem pronta para a tela. */
export class ErroFoto extends Error {}

export interface FotoAberta {
  /** Foto em pé, no tamanho de edição. */
  previa: HTMLCanvasElement;
  /** Arquivo legível para exportar em alta. */
  arquivo: Blob;
}

const ehHeic = (f: File) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

function comPrazo<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  let id: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, nao) => (id = setTimeout(() => nao(new ErroFoto(msg)), ms)))]).finally(() => clearTimeout(id));
}

interface Imagem extends Tamanho {
  img: CanvasImageSource;
  liberar: () => void;
}

async function porImg(blob: Blob): Promise<Imagem> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("imagem vazia");
    return { img, w: img.naturalWidth, h: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

async function porBitmap(blob: Blob): Promise<Imagem> {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  return { img: bmp, w: bmp.width, h: bmp.height, liberar: () => bmp.close() };
}

function paraCanvas({ img, w, h }: Imagem, ladoMax: number): HTMLCanvasElement {
  const t = tamanhoSeguro({ w, h }, ladoMax);
  const cv = document.createElement("canvas");
  cv.width = t.w;
  cv.height = t.h;
  const ctx = cv.getContext("2d");
  if (!ctx) throw new ErroFoto("O aparelho está sem memória para abrir a foto. Feche outros apps e tente de novo.");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // PNG com transparência vira fundo branco, e não preto
  ctx.fillRect(0, 0, t.w, t.h);
  ctx.drawImage(img, 0, 0, t.w, t.h);
  return cv;
}

/** Decodifica um arquivo já validado no maior lado pedido (a orientação EXIF é aplicada pelo navegador). */
export async function decodificar(arquivo: Blob, ladoMax: number): Promise<HTMLCanvasElement> {
  let img: Imagem;
  try {
    img = await porImg(arquivo);
  } catch {
    img = await porBitmap(arquivo);
  }
  try {
    return paraCanvas(img, ladoMax);
  } finally {
    img.liberar();
  }
}

export async function abrirFoto(file: File): Promise<FotoAberta> {
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|hei[cf])$/i.test(file.name)) throw new ErroFoto("Escolha uma foto (JPG, PNG, WebP ou HEIC).");
  if (!file.size) throw new ErroFoto("Esta foto ainda não está no aparelho (iCloud). Abra-a na Galeria para baixar e tente de novo.");
  // Cópia em memória: o arquivo temporário do seletor do iPhone pode sumir antes de salvar.
  let arquivo: Blob;
  try {
    arquivo = new Blob([await comPrazo(file.arrayBuffer(), 40_000, "A foto demorou demais para carregar. Confira a internet (iCloud) e tente de novo.")], { type: file.type });
  } catch (e) {
    if (e instanceof ErroFoto) throw e;
    throw new ErroFoto("Não consegui ler esta foto. Se ela estiver no iCloud, abra-a na Galeria para baixar e tente de novo.");
  }
  const prazo = "A foto demorou demais para abrir. Tente de novo ou escolha outra.";
  try {
    return { previa: await comPrazo(decodificar(arquivo, LADO_PREVIA), 40_000, prazo), arquivo };
  } catch (e) {
    if (e instanceof ErroFoto) throw e;
  }
  if (ehHeic(file)) {
    try {
      const { default: heic2any } = await import("heic2any"); // navegador sem HEIC nativo
      const r = await comPrazo(heic2any({ blob: arquivo, toType: "image/jpeg", quality: 0.94 }), 60_000, prazo);
      const jpeg = Array.isArray(r) ? r[0] : r;
      return { previa: await decodificar(jpeg, LADO_PREVIA), arquivo: jpeg };
    } catch (e) {
      if (e instanceof ErroFoto) throw e;
      throw new ErroFoto("Não consegui abrir esta foto HEIC. No iPhone, use Ajustes › Câmera › Formatos › Mais compatível, ou escolha outra.");
    }
  }
  throw new ErroFoto("Não consegui abrir esta foto. Ela pode estar corrompida: tente outra.");
}

/** Tamanho da máscara para uma foto (mesma proporção, até 1024 px). */
export function tamanhoMascara(foto: Tamanho): Tamanho {
  const k = Math.min(1, LADO_MASCARA / Math.max(foto.w, foto.h));
  return { w: Math.max(1, Math.round(foto.w * k)), h: Math.max(1, Math.round(foto.h * k)) };
}

/** Logo do estúdio num canvas pronto para a GPU. null = sem logo ou endereço que não permite leitura. */
export async function carregarLogo(url: string): Promise<HTMLCanvasElement | null> {
  try {
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) return null;
    const img = await porImg(await r.blob());
    const k = Math.min(1, 1600 / Math.max(img.w, img.h));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.w * k));
    cv.height = Math.max(1, Math.round(img.h * k));
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img.img, 0, 0, cv.width, cv.height);
    img.liberar();
    const pixels = ctx.getImageData(0, 0, cv.width, cv.height);
    if (retirarFundoLiso(pixels.data, cv.width, cv.height)) ctx.putImageData(pixels, 0, 0);
    // Sem a margem vazia do arquivo, o tamanho e a posição escolhidos valem para o que se vê.
    const a = areaVisivel(pixels.data, cv.width, cv.height);
    if (!a) return null;
    if (a.w === cv.width && a.h === cv.height) return cv;
    const justa = document.createElement("canvas");
    justa.width = a.w;
    justa.height = a.h;
    const ctx2 = justa.getContext("2d", { willReadFrequently: true });
    if (!ctx2) return cv;
    ctx2.drawImage(cv, a.x, a.y, a.w, a.h, 0, 0, a.w, a.h);
    cv.width = cv.height = 0;
    return justa;
  } catch {
    return null;
  }
}
