import type { Mascara, Ponto } from "./mascara";
import { mascaraDePele, PONTOS_MINIMOS } from "./rosto";

// "Automático": acha o rosto no próprio aparelho e devolve a máscara de pele. O MediaPipe só é baixado no
// primeiro toque no botão (import dinâmico); a foto não é enviada a lugar nenhum. Motor e modelo vêm dos
// mesmos endereços do Simulador Lash, então quem já usou um tem o outro em cache.
// CPU de propósito: é uma foto parada, e a GPU do MediaPipe tem falhas conhecidas no Safari do iPhone.

export const VERSAO_MEDIAPIPE = "1.2.3"; // a mesma do package.json (conferida no teste)
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSAO_MEDIAPIPE}/wasm`;
const MODELO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const PRAZO_MS = 60_000;
const LADO_DETECCAO = 1024;

export type MotivoFalha = "rede" | "sem-rosto" | "aparelho";

export class ErroAutomatico extends Error {
  readonly motivo: MotivoFalha;
  constructor(motivo: MotivoFalha, mensagem: string) {
    super(mensagem);
    this.motivo = motivo;
  }
}

type Detector = { detect: (img: HTMLCanvasElement) => { faceLandmarks: Ponto[][] }; close: () => void };
type Giro = 0 | 90 | 180 | 270;

let carregando: Promise<Detector> | null = null;
let pronto = false;

export const automaticoPronto = () => pronto;

async function criar(): Promise<Detector> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
  const arquivos = await FilesetResolver.forVisionTasks(WASM);
  return (await FaceLandmarker.createFromOptions(arquivos, {
    baseOptions: { modelAssetPath: MODELO, delegate: "CPU" },
    runningMode: "IMAGE",
    numFaces: 4,
    minFaceDetectionConfidence: 0.4,
    minFacePresenceConfidence: 0.4,
  })) as unknown as Detector;
}

function carregar(): Promise<Detector> {
  carregando ??= criar().then(
    (d) => {
      pronto = true;
      return d;
    },
    (e) => {
      carregando = null; // a próxima tentativa baixa de novo
      throw e;
    },
  );
  return carregando;
}

/** Devolve a memória do motor (dezenas de MB) ao sair do editor. */
export function liberarAutomatico(): void {
  const p = carregando;
  carregando = null;
  pronto = false;
  p?.then((d) => d.close()).catch(() => {});
}

export interface Tentativa {
  giro: Giro;
  /** Fração do quadro ocupada pela foto: com respiro em volta, rostos muito fechados são encontrados. */
  escala: number;
}

/** Clientes de cílios quase sempre estão deitadas: depois da posição da tela, tenta os outros lados. */
export function tentativas(giro: Giro): Tentativa[] {
  const mais = (g: number) => ((giro + g) % 360) as Giro;
  return [
    { giro, escala: 1 },
    { giro, escala: 0.6 },
    { giro: mais(180), escala: 1 },
    { giro: mais(90), escala: 1 },
    { giro: mais(270), escala: 1 },
    { giro: mais(180), escala: 0.6 },
  ];
}

/** Ponto achado no quadro da tentativa → posição na foto (0 a 1). */
export function paraFoto(p: Ponto, t: Tentativa): Ponto {
  const x = (p.x - 0.5) / t.escala;
  const y = (p.y - 0.5) / t.escala;
  const [u, v] = t.giro === 0 ? [x, y] : t.giro === 90 ? [y, -x] : t.giro === 180 ? [-x, -y] : [-y, x];
  return { x: u + 0.5, y: v + 0.5 };
}

function desenharTentativa(cv: HTMLCanvasElement, foto: HTMLCanvasElement, t: Tentativa) {
  const k = Math.min(1, LADO_DETECCAO / Math.max(foto.width, foto.height));
  const w = foto.width * k;
  const h = foto.height * k;
  const deitado = t.giro % 180 !== 0;
  cv.width = Math.round((deitado ? h : w) / t.escala);
  cv.height = Math.round((deitado ? w : h) / t.escala);
  const ctx = cv.getContext("2d");
  if (!ctx) throw new ErroAutomatico("aparelho", "Este aparelho está sem memória para o Automático. Feche outras abas ou use o pincel.");
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.translate(cv.width / 2, cv.height / 2);
  ctx.rotate((t.giro * Math.PI) / 180);
  ctx.drawImage(foto, -w / 2, -h / 2, w, h);
}

const respiro = () => new Promise<void>((r) => setTimeout(r, 30)); // deixa a tela mostrar o progresso

export interface ResultadoAutomatico {
  mascara: Mascara;
  raio: number;
  rostos: number;
}

/** Encontra os rostos da foto e devolve a máscara no tamanho pedido. Falha sempre com `ErroAutomatico`. */
export async function detectarPele(
  foto: HTMLCanvasElement,
  tamanho: { w: number; h: number },
  o: { giro?: Giro; aoMudarEtapa?: (e: "baixando" | "analisando") => void } = {},
): Promise<ResultadoAutomatico> {
  if (!pronto) o.aoMudarEtapa?.("baixando");
  let detector: Detector;
  let id: ReturnType<typeof setTimeout> | undefined;
  try {
    detector = await Promise.race([carregar(), new Promise<never>((_, nao) => (id = setTimeout(() => nao(new Error("tempo esgotado")), PRAZO_MS)))]);
  } catch (e) {
    console.warn("[retoque] automático indisponível:", e instanceof Error ? e.message : e);
    if (typeof WebAssembly === "undefined") throw new ErroAutomatico("aparelho", "Este aparelho não suporta o Automático. O pincel funciona normalmente.");
    throw new ErroAutomatico("rede", "Não consegui baixar o Automático. Confira a internet e tente de novo, ou use o pincel.");
  } finally {
    clearTimeout(id);
  }

  o.aoMudarEtapa?.("analisando");
  const quadro = document.createElement("canvas");
  try {
    for (const t of tentativas(o.giro ?? 0)) {
      await respiro();
      desenharTentativa(quadro, foto, t);
      const rostos = (detector.detect(quadro).faceLandmarks ?? []).filter((r) => r.length >= PONTOS_MINIMOS).map((r) => r.map((p) => paraFoto(p, t)));
      if (!rostos.length) continue;
      await respiro();
      quadro.width = tamanho.w;
      quadro.height = tamanho.h;
      const ctx = quadro.getContext("2d", { willReadFrequently: true });
      ctx?.drawImage(foto, 0, 0, tamanho.w, tamanho.h);
      const r = mascaraDePele(rostos, tamanho.w, tamanho.h, ctx?.getImageData(0, 0, tamanho.w, tamanho.h).data);
      if (r) return r;
    }
  } catch (e) {
    if (e instanceof ErroAutomatico) throw e;
    console.warn("[retoque] falha ao analisar a foto:", e instanceof Error ? e.message : e);
    liberarAutomatico();
    throw new ErroAutomatico("aparelho", "O Automático falhou nesta foto. Tente de novo ou use o pincel.");
  } finally {
    quadro.width = quadro.height = 0;
  }
  throw new ErroAutomatico("sem-rosto", "Não encontrei um rosto inteiro nesta foto. Em closes, pinte a pele com o pincel.");
}
