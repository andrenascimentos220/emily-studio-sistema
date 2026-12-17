import { CORES, TECNICAS, type Escolha } from "./presets";
import {
  aplicarAjuste,
  caixa,
  contornoFio,
  faixaRaiz,
  gerarFios,
  larguraOlho,
  type Ajuste,
  type Fio,
  type Lado,
  type LinhaOlho,
  type Pt,
} from "./geometria";

// Renderização do Simulador Lash no canvas: foto → camada dos cílios (delineado orgânico na raiz +
// fios em camadas afinando até a ponta) → mescla "multiply" com a pele. Redesenhar inteiro custa
// poucos milissegundos, então cada troca de opção ou slider redesenha na hora.

export interface Cena {
  foto: HTMLCanvasElement;
  olhos: Record<Lado, LinhaOlho>;
  ajustes: Record<Lado, Ajuste>;
  escolha: Escolha;
}

export type Modo = { tipo: "depois" } | { tipo: "antes" } | { tipo: "dividir"; corte: number };

const LADOS: Lado[] = ["esq", "dir"];

export interface Montagem {
  linhas: Record<Lado, LinhaOlho>;
  fios: Record<Lado, Fio[]>;
}

/** Linhas ajustadas e fios dos dois olhos (o que o canvas e o recorte usam). */
export function montar(c: Cena): Montagem {
  const linhas = { esq: aplicarAjuste(c.olhos.esq, c.ajustes.esq), dir: aplicarAjuste(c.olhos.dir, c.ajustes.dir) };
  return { linhas, fios: { esq: gerarFios(linhas.esq, c.escolha, 1), dir: gerarFios(linhas.dir, c.escolha, 2) } };
}

let camada: HTMLCanvasElement | null = null;
function camadaDo(w: number, h: number): CanvasRenderingContext2D {
  camada ??= document.createElement("canvas");
  if (camada.width !== w || camada.height !== h) {
    camada.width = w;
    camada.height = h;
  }
  const ctx = camada.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

function caminho(ctx: CanvasRenderingContext2D, pts: Pt[], fechar: boolean) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (fechar) ctx.closePath();
}

/**
 * Desenha os cílios por cima do que já está no ctx (a foto). Sem blur nem sombra de canvas (pesam
 * e variam entre navegadores, sobretudo no Safari do iPhone): a profundidade vem das camadas de
 * fios sobrepostos e do delineado orgânico da raiz, mesclados em "multiply" com a pele.
 */
export function desenharCilios(ctx: CanvasRenderingContext2D, c: Cena, m: Montagem): void {
  const { width: W, height: H } = c.foto;
  const lay = camadaDo(W, H);
  const [r, g, b] = CORES[c.escolha.cor].rgb;
  const tec = TECNICAS[c.escolha.tecnica];
  for (const lado of LADOS) {
    const linha = m.linhas[lado];
    const w = larguraOlho(linha);
    const alfa = Math.min(1, Math.max(0.15, c.ajustes[lado].intensidade));
    // 1) Delineado da raiz: véu largo e leve + núcleo mais escuro e fino (densidade da técnica).
    lay.fillStyle = `rgba(${r},${g},${b},${(0.1 + 0.16 * tec.raiz) * alfa})`;
    caminho(lay, faixaRaiz(linha, w * (0.018 + 0.016 * tec.raiz)), true);
    lay.fill();
    lay.fillStyle = `rgba(${r},${g},${b},${(0.24 + 0.5 * tec.raiz) * alfa})`;
    caminho(lay, faixaRaiz(linha, w * (0.004 + 0.008 * tec.raiz)), true);
    lay.fill();
    // 2) Fios (camada de baixo e de cima juntas: onde se sobrepõem, a raiz fecha e escurece).
    lay.fillStyle = `rgba(${r},${g},${b},${0.86 * alfa})`;
    for (const f of m.fios[lado]) {
      caminho(lay, contornoFio(f), true);
      lay.fill();
    }
  }
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(lay.canvas, 0, 0);
  ctx.restore();
}

/** Desenha a cena inteira no canvas da tela (mesmo tamanho da foto). */
export function desenharCena(ctx: CanvasRenderingContext2D, c: Cena, m: Montagem, modo: Modo): void {
  const { width: W, height: H } = c.foto;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.drawImage(c.foto, 0, 0);
  if (modo.tipo === "antes") return;
  if (modo.tipo === "dividir") {
    ctx.save();
    ctx.beginPath();
    ctx.rect(W * modo.corte, 0, W * (1 - modo.corte), H);
    ctx.clip();
    desenharCilios(ctx, c, m);
    ctx.restore();
    return;
  }
  desenharCilios(ctx, c, m);
}

/** Recorte focado na faixa dos dois olhos (com folga para os fios e o olho de baixo). */
function recorteDosOlhos(c: Cena, m: Montagem) {
  const { width: W, height: H } = c.foto;
  const pts = [...m.linhas.esq, ...m.linhas.dir, ...m.fios.esq.flatMap((f) => f.pts), ...m.fios.dir.flatMap((f) => f.pts)];
  const bx = caixa(pts);
  const largOlho = Math.max(larguraOlho(m.linhas.esq), larguraOlho(m.linhas.dir));
  let x0 = bx.x0 - largOlho * 0.45;
  let x1 = bx.x1 + largOlho * 0.45;
  let y0 = bx.y0 - largOlho * 0.3;
  let y1 = Math.max(...m.linhas.esq.map((p) => p.y), ...m.linhas.dir.map((p) => p.y)) + largOlho * 0.6;
  // Proporção agradável para celular (nem fita fininha, nem quadrado).
  const minAlt = (x1 - x0) / 2.6;
  if (y1 - y0 < minAlt) {
    const falta = minAlt - (y1 - y0);
    y0 -= falta * 0.5;
    y1 += falta * 0.5;
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(W, x1);
  y1 = Math.min(H, y1);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

function pilula(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, fonte: string, escala: number) {
  ctx.font = `600 ${Math.round(22 * escala)}px ${fonte}`;
  const pad = 16 * escala;
  const larg = ctx.measureText(texto).width + pad * 2;
  const alt = 40 * escala;
  ctx.fillStyle = "rgba(12,10,11,0.62)";
  ctx.beginPath();
  ctx.roundRect(x, y, larg, alt, alt / 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(texto, x + pad, y + alt / 2 + 1);
}

/**
 * Imagem "Antes e depois" em alta: recorte dos dois olhos, Antes em cima e Depois embaixo, e uma
 * faixa com a combinação escolhida e (opcional) o @ do estúdio.
 */
export function gerarAntesDepois(c: Cena, opts: { rotulo: string; arroba: string | null; fonte: string }): HTMLCanvasElement {
  const m = montar(c);
  const rc = recorteDosOlhos(c, m);
  const OUT = 1440;
  const k = OUT / rc.w;
  const painel = Math.round(rc.h * k);
  const gap = 6;
  const faixa = 132;
  const out = document.createElement("canvas");
  out.width = OUT;
  out.height = painel * 2 + gap + faixa;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#0e0c0d";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";

  const depois = document.createElement("canvas");
  depois.width = c.foto.width;
  depois.height = c.foto.height;
  desenharCena(depois.getContext("2d")!, c, m, { tipo: "depois" });

  ctx.drawImage(c.foto, rc.x, rc.y, rc.w, rc.h, 0, 0, OUT, painel);
  ctx.drawImage(depois, rc.x, rc.y, rc.w, rc.h, 0, painel + gap, OUT, painel);
  const esc = 1.3;
  pilula(ctx, "ANTES", 28, 28, opts.fonte, esc);
  pilula(ctx, "DEPOIS", 28, painel + gap + 28, opts.fonte, esc);

  // Faixa inferior: combinação à esquerda, @ do estúdio à direita.
  const yMeio = painel * 2 + gap + faixa / 2;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `500 30px ${opts.fonte}`;
  let rotulo = opts.rotulo;
  const maxLarg = OUT - 56 - (opts.arroba ? 360 : 0);
  while (ctx.measureText(rotulo).width > maxLarg && rotulo.length > 8) rotulo = `${rotulo.slice(0, -2)}…`;
  ctx.fillText(rotulo, 28, yMeio);
  if (opts.arroba) {
    ctx.font = `600 30px ${opts.fonte}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.textAlign = "right";
    ctx.fillText(opts.arroba, OUT - 28, yMeio);
    ctx.textAlign = "left";
  }
  return out;
}
