import { decodificar } from "./foto";
import { escalar, tamanhoSaida, tamanhoSeguro } from "./geometria";
import { refazerLimpezas } from "./limpeza";
import type { Mascara } from "./mascara";
import { Motor } from "./motor";
import { LADO_EXPORTACAO, LADO_PREVIA, type Estado } from "./tipos";

// Arquivo final: refaz a conta inteira na foto original (até 3200 px) num canvas descartável, com o mesmo
// shader da tela. Se o aparelho não aguentar o tamanho grande, tenta menor em vez de falhar.

export interface Exportada {
  arquivo: File;
  w: number;
  h: number;
  /** Saiu menor que o normal por limite do aparelho. */
  reduzida: boolean;
}

const paraBlob = (cv: HTMLCanvasElement, tipo: string, q: number) =>
  new Promise<Blob>((sim, nao) => cv.toBlob((b) => (b && b.size > 0 ? sim(b) : nao(new Error("arquivo vazio"))), tipo, q));

/** Repete as limpezas na foto em alta, com os mesmos trechos escolhidos na tela. */
function limpar(foto: HTMLCanvasElement, { limpezas }: Estado) {
  if (!limpezas.length) return;
  const ctx = foto.getContext("2d");
  if (!ctx) throw new Error("sem memória para as limpezas");
  const pixels = ctx.getImageData(0, 0, foto.width, foto.height);
  pixels.data.set(refazerLimpezas({ w: foto.width, h: foto.height, dados: pixels.data }, limpezas).dados);
  ctx.putImageData(pixels, 0, 0);
}

async function renderizar(original: Blob, estado: Estado, mascara: Mascara, logo: HTMLCanvasElement | null, lado: number, formato: "jpeg" | "png") {
  const cv = document.createElement("canvas");
  const motor = new Motor(cv);
  let foto: HTMLCanvasElement | null = null;
  try {
    foto = await decodificar(original, Math.min(lado, motor.ladoMax));
    limpar(foto, estado);
    const saida = tamanhoSaida({ w: foto.width, h: foto.height }, estado.geometria);
    const t = tamanhoSeguro(saida, Math.min(lado, motor.ladoMax));
    cv.width = t.w;
    cv.height = t.h;
    motor.definirFoto(foto);
    motor.definirMascara(mascara);
    motor.definirLogo(logo);
    motor.desenhar({ estado, saidaParaDestino: escalar(t.w / saida.w, t.h / saida.h), comCorte: true, recortar: false });
    if (motor.contextoPerdido || cv.width !== t.w) throw new Error("sem memória de vídeo");
    // toBlob na mesma tarefa do desenho: o WebGL apaga o quadro depois dela.
    return { blob: await paraBlob(cv, `image/${formato}`, 0.94), ...t };
  } finally {
    motor.descartar(true);
    if (foto) foto.width = foto.height = 0;
  }
}

export async function exportar(original: Blob, estado: Estado, mascara: Mascara, logo: HTMLCanvasElement | null, formato: "jpeg" | "png" = "jpeg"): Promise<Exportada> {
  const lados = [LADO_EXPORTACAO, 2400, LADO_PREVIA];
  let erro: unknown;
  for (const [i, lado] of lados.entries()) {
    try {
      const { blob, w, h } = await renderizar(original, estado, mascara, logo, lado, formato);
      const nome = `foto-editada-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.${formato === "jpeg" ? "jpg" : "png"}`;
      return { arquivo: new File([blob], nome, { type: blob.type }), w, h, reduzida: i > 0 };
    } catch (e) {
      erro = e;
      console.warn(`[retoque] exportação em ${lado}px falhou:`, e instanceof Error ? e.message : e);
    }
  }
  throw erro;
}

export type ResultadoCompartilhar = "compartilhado" | "baixado" | "cancelado";

/**
 * Menu nativo do iPhone ("Salvar Imagem"). Chamar direto do toque, com o arquivo já pronto: o Safari só
 * aceita o compartilhamento logo depois do gesto. Só `files`: com título ou texto junto ele pode recusar.
 */
export async function compartilhar(arquivo: File): Promise<ResultadoCompartilhar> {
  if (typeof navigator.share === "function" && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] });
      return "compartilhado";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
    }
  }
  baixar(arquivo);
  return "baixado";
}

export function baixar(arquivo: File): void {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
