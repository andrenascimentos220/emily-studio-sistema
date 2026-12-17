import type { Lado, LinhaOlho } from "./geometria";

// Detecção dos olhos com o FaceLandmarker do MediaPipe, carregado SÓ no navegador e só quando a
// primeira foto entra (import dinâmico: não pesa o bundle nem roda no servidor). A foto é
// analisada no próprio aparelho; da internet vêm apenas o motor (WASM) e o modelo, públicos.
// Qualquer falha (sem rede, sem rosto, aparelho sem suporte) devolve null e a tela segue no
// ajuste manual.

const VERSAO = "1.2.3"; // a mesma do package.json
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSAO}/wasm`;
const MODELO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// Pálpebra superior na malha de 478 pontos, do canto interno ao externo.
// "esq"/"dir" = lado na foto: o olho direito da cliente aparece à esquerda da tela.
const PALPEBRA: Record<Lado, number[]> = {
  esq: [133, 173, 157, 158, 159, 160, 161, 246, 33],
  dir: [362, 398, 384, 385, 386, 387, 388, 466, 263],
};

type Detector = { detect: (img: HTMLCanvasElement) => { faceLandmarks: { x: number; y: number }[][] }; close: () => void };

let carregando: Promise<Detector> | null = null;

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("tempo esgotado")), ms))]);
}

async function criar(): Promise<Detector> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const opcoes = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: MODELO, delegate },
    runningMode: "IMAGE" as const,
    numFaces: 1,
    minFaceDetectionConfidence: 0.4,
    minFacePresenceConfidence: 0.4,
  });
  try {
    return (await FaceLandmarker.createFromOptions(fileset, opcoes("GPU"))) as unknown as Detector;
  } catch {
    // Alguns celulares não têm WebGL2 utilizável: CPU é mais lento, mas funciona.
    return (await FaceLandmarker.createFromOptions(fileset, opcoes("CPU"))) as unknown as Detector;
  }
}

/** Começa a baixar o motor antes da primeira foto (ex.: ao abrir a tela). */
export function preCarregarDetector(): void {
  if (typeof window === "undefined") return;
  carregando ??= criar().catch((e) => {
    carregando = null;
    throw e;
  });
  carregando.catch(() => {});
}

/**
 * Linha da raiz dos cílios dos dois olhos, em pixels da foto. null = sem rosto ou sem motor.
 * A malha marca a borda da pálpebra; a raiz fica um tiquinho acima dela.
 */
export async function detectarOlhos(foto: HTMLCanvasElement): Promise<Record<Lado, LinhaOlho> | null> {
  try {
    preCarregarDetector();
    const detector = await comPrazo(carregando!, 25_000);
    const r = detector.detect(foto);
    const rosto = r.faceLandmarks?.[0];
    if (!rosto || rosto.length < 468) return null;
    const W = foto.width;
    const H = foto.height;
    const linha = (lado: Lado): LinhaOlho => PALPEBRA[lado].map((i) => ({ x: rosto[i].x * W, y: rosto[i].y * H }));
    const olhos = { esq: linha("esq"), dir: linha("dir") };
    // Sobe a linha ~2% da largura do olho para cair na raiz, não sobre o olho.
    for (const lado of ["esq", "dir"] as const) {
      const l = olhos[lado];
      const w = Math.hypot(l[l.length - 1].x - l[0].x, l[l.length - 1].y - l[0].y);
      if (w < 8) return null;
      olhos[lado] = l.map((p) => ({ x: p.x, y: p.y - w * 0.02 }));
    }
    return olhos;
  } catch (e) {
    console.warn("[simulador] detecção indisponível:", e instanceof Error ? e.message : e);
    return null;
  }
}
