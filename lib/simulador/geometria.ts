import { CURVATURAS, TECNICAS, perfilMapping, type Escolha } from "./presets";

// Geometria do Simulador Lash: a linha dos cílios de cada olho (canto interno → externo), os
// ajustes manuais e a geração dos fios (modelados em 3D e projetados de frente). Puro (sem DOM): o canvas e as
// miniaturas SVG desenham o mesmo resultado.

export interface Pt {
  x: number;
  y: number;
}

/** Lado do olho NA FOTO (esquerda/direita de quem olha a tela). */
export type Lado = "esq" | "dir";

/** Linha da raiz dos cílios, do canto interno ao externo, em pixels da foto. */
export type LinhaOlho = Pt[];

export interface Ajuste {
  /** Deslocamento do arraste, em pixels da foto. */
  dx: number;
  dy: number;
  /** 0.6–1.8 (peça inteira, em volta do centro do olho). */
  tamanho: number;
  /** -1 a 1: ajuste fino da altura (±25% da largura do olho). */
  altura: number;
  /** Giro em graus (-25 a 25). */
  giro: number;
  /** 0.2–1: opacidade dos cílios. */
  intensidade: number;
}

export const AJUSTE_PADRAO: Ajuste = { dx: 0, dy: 0, tamanho: 1, altura: 0, giro: 0, intensidade: 0.92 };

/** Um fio: linha central (da raiz à ponta) e espessura na raiz. */
export interface Fio {
  pts: Pt[];
  raiz: number;
}

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const soma = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const mult = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const comp = (a: Pt) => Math.hypot(a.x, a.y) || 1;
const unit = (a: Pt): Pt => mult(a, 1 / comp(a));
const lerp = (a: Pt, b: Pt, k: number): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const RAD = Math.PI / 180;

export const larguraOlho = (l: LinhaOlho) => comp(sub(l[l.length - 1], l[0]));
export const centroOlho = (l: LinhaOlho): Pt => lerp(l[0], l[l.length - 1], 0.5);

/** Aplica tamanho, giro, altura e arraste em volta do centro do olho. */
export function aplicarAjuste(linha: LinhaOlho, a: Ajuste): LinhaOlho {
  const c = centroOlho(linha);
  const w = larguraOlho(linha);
  const cos = Math.cos(a.giro * RAD);
  const sin = Math.sin(a.giro * RAD);
  const desl = { x: a.dx, y: a.dy - a.altura * 0.25 * w };
  return linha.map((p) => {
    const v = mult(sub(p, c), a.tamanho);
    return soma(soma(c, { x: v.x * cos - v.y * sin, y: v.x * sin + v.y * cos }), desl);
  });
}

/**
 * Posição inicial quando a detecção não acontece: dois arcos na altura típica dos olhos de uma
 * foto de rosto de frente. A profissional arrasta para o lugar certo.
 */
export function olhosPadrao(W: number, H: number): Record<Lado, LinhaOlho> {
  const largura = W * 0.17;
  const y = H * 0.43;
  const arco = (interno: number, externo: number): LinhaOlho =>
    Array.from({ length: 9 }, (_, i) => {
      const s = i / 8;
      return { x: interno + (externo - interno) * s, y: y - Math.sin(Math.PI * Math.pow(s, 0.85)) * largura * 0.26 };
    });
  return {
    esq: arco(W * 0.45, W * 0.45 - largura),
    dir: arco(W * 0.55, W * 0.55 + largura),
  };
}

/** Catmull-Rom pelos pontos da pálpebra, reamostrado por comprimento de arco. */
export function amostrarCurva(pontos: LinhaOlho, n: number): { p: Pt; tan: Pt }[] {
  const denso: Pt[] = [];
  const P = [pontos[0], ...pontos, pontos[pontos.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const t2 = t * t;
      const t3 = t2 * t;
      denso.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  denso.push(pontos[pontos.length - 1]);
  const acum = [0];
  for (let i = 1; i < denso.length; i++) acum.push(acum[i - 1] + comp(sub(denso[i], denso[i - 1])));
  const total = acum[acum.length - 1] || 1;
  const out: { p: Pt; tan: Pt }[] = [];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const alvo = (i / n) * total;
    while (j < denso.length - 1 && acum[j] < alvo) j++;
    const k = (alvo - acum[j - 1]) / Math.max(1e-6, acum[j] - acum[j - 1]);
    out.push({ p: lerp(denso[j - 1], denso[j], Math.min(1, Math.max(0, k))), tan: unit(sub(denso[j], denso[j - 1])) });
  }
  return out;
}

/** PRNG determinístico: os fios não "pulam" a cada slider. */
function aleatorio(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Projeção dos fios: passos por fio e câmera ~5° acima da linha dos olhos.
const PASSOS = 12;
const COS_CAM = Math.cos(5 * RAD);
const SEN_CAM = Math.sin(5 * RAD);

const suave = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/**
 * Gera os fios de um olho já ajustado, como num olho ABERTO fotografado de frente
 * (acabamento real Nagaraku 0.07 PBT). Cada fio é modelado em 3D e projetado na foto:
 *  - eixos locais: X para o canto externo (têmpora), Y para a sobrancelha, Z para a câmera;
 *  - a raiz nasce na margem da pálpebra apontando para a câmera (+Z), com um leve caimento, e o
 *    fio faz o arco da curvatura subindo (Y) e recuando (-Z). De frente, o trecho que vem para a
 *    câmera encurta (foreshortening): as barrigas se sobrepõem rente à pálpebra numa faixa escura
 *    e aveludada, e a altura total fica contida, como no olho aberto de verdade;
 *  - o "para a frente" acompanha o globo ocular: vira para o nariz no canto interno e para a
 *    têmpora no externo (fluxo lateral natural, sem raios de sol); Fox e Gatinho varrem mais;
 *  - camadas (a de baixo curta e densa), raiz fechada nos leques Y/W e canto interno progressivo.
 */
export function gerarFios(linha: LinhaOlho, e: Escolha, seed = 1): Fio[] {
  const tec = TECNICAS[e.tecnica];
  const curva = CURVATURAS[e.curvatura];
  const rnd = aleatorio(seed * 9973 + e.tecnica.length * 131 + e.tecnica.charCodeAt(0));
  const w = larguraOlho(linha);
  const eixo = unit(sub(linha[linha.length - 1], linha[0]));
  // "Para cima" do olho: perpendicular ao eixo apontando para a sobrancelha (y menor na foto).
  let cima = { x: eixo.y, y: -eixo.x };
  if (cima.y > 0) cima = mult(cima, -1);
  const amostras = amostrarCurva(linha, 120);
  const L0 = w * 0.42 * tec.comprimento;
  const raiz0 = w * 0.0074 * tec.espessura;
  const gatinho = e.mapping === "gatinho";
  const fios: Fio[] = [];

  // Perfil da curvatura ao longo do fio: ângulo entre "para a câmera" (0°) e "para cima" (90°).
  const tabela = (fator: number): [number, number][] =>
    Array.from({ length: PASSOS }, (_, i) => {
      const s = (i + 0.5) / PASSOS;
      const k = s <= curva.reta ? 0 : (s - curva.reta) / (1 - curva.reta);
      const a = (curva.base + (curva.fim - curva.base) * fator * (1 - Math.pow(1 - k, curva.dobra))) * RAD;
      return [Math.cos(a), Math.sin(a)];
    });
  const tabCima = tabela(1);
  const tabBaixa = tabela(0.84); // camada de baixo: curva um pouco menos, fica rente à raiz

  const naPalpebra = (t: number) => {
    const a = amostras[Math.round(Math.min(1, Math.max(0, t)) * 120)];
    let tan = a.tan;
    if (tan.x * eixo.x + tan.y * eixo.y < 0) tan = mult(tan, -1);
    let n = { x: tan.y, y: -tan.x };
    if (n.x * cima.x + n.y * cima.y < 0) n = mult(n, -1);
    // quanto a pálpebra local inclina em relação ao "para cima" do olho (+ = para o canto externo)
    return { p: a.p, beta: Math.atan2(n.x * eixo.x + n.y * eixo.y, n.x * cima.x + n.y * cima.y) / RAD };
  };

  /**
   * Um fio da raiz (t na pálpebra) à ponta. `desvio` (graus) abre o fio dentro do leque; `haste`
   * (0–1) mantém o começo do leque unido e solta a abertura só no alto.
   */
  const fio = (t: number, desvio: number, comprimento: number, espessura: number, haste = 0, baseExtra = 0, tab = tabCima): Fio => {
    const { p, beta } = naPalpebra(t + baseExtra);
    // Giro do "para a frente" no globo (yaw) e fluxo lateral no plano da foto (roll).
    let yaw = -20 + 68 * Math.pow(t, 1.2) + curva.lateral * suave(0.3, 1, t);
    let roll = 0.45 * beta - 4 + 26 * Math.pow(t, 1.2);
    if (tec.puxadoFora) {
      roll += 16 * suave(0.45, 1, t);
    }
    if (gatinho) {
      yaw += 12 * suave(0.5, 1, t);
      roll += 9 * suave(0.55, 1, t);
    }
    // o globo não vira mais que ~50° no canto externo: o resto do puxado vem do fluxo diagonal
    yaw = Math.min(tec.puxadoFora ? 32 : 50, yaw);
    // e o fio que sobe não deita além de ~40° (Fox: asa diagonal para cima, nunca chapada)
    roll = Math.max(-30, Math.min(40, roll));
    const sy = Math.sin(yaw * RAD);
    const cy = Math.cos(yaw * RAD);
    // Canto externo aplicado mais erguido (como a lash faz), mais ainda onde a pálpebra desce:
    // a asa sobe para fora e nunca escorre abaixo da linha do olho.
    const ergue = (14 * suave(0.6, 1, t) + 0.45 * Math.max(0, beta - 15) * suave(0.5, 1, t)) * RAD;
    const ce = Math.cos(ergue);
    const se = Math.sin(ergue);
    const ds = comprimento / PASSOS;
    let X = 0;
    let Y = 0;
    let Z = 0;
    const pts: Pt[] = [p];
    for (let i = 0; i < PASSOS; i++) {
      const [c0, s0] = tab[i];
      const ca = c0 * ce - s0 * se;
      const sa = s0 * ce + c0 * se;
      X += ca * sy * ds;
      Y += sa * ds;
      Z += ca * cy * ds;
      // projeção na foto (câmera um pouco acima: o trecho que vem para a frente cai rente à linha)
      const x = X;
      const y = Y * COS_CAM - Z * SEN_CAM;
      const s = (i + 1) / PASSOS;
      const g = haste > 0 ? (s <= haste ? (0.12 * s) / haste : 0.12 + (0.88 * (s - haste)) / (1 - haste)) : s;
      // o fluxo lateral inclina só a parte que sobe (o trecho que vai para a têmpora não "cai")
      const r = (roll + desvio * g) * RAD;
      pts.push(soma(p, soma(mult(eixo, x + y * Math.sin(r)), mult(cima, y * Math.cos(r * 0.6)))));
    }
    return { pts, raiz: espessura };
  };

  const comprimentoEm = (t: number) => {
    let k = perfilMapping(e.mapping, t);
    // Fox: interno e centro baixos e discretos; o terço externo cresce forte.
    if (tec.puxadoFora) k *= 0.6 + 0.72 * suave(0.4, 1, t);
    // Canto interno progressivo: começa curtinho e cresce sem degrau.
    k *= 0.3 + 0.7 * suave(0, 0.26, t);
    return L0 * k;
  };

  for (let i = 0; i < tec.bases; i++) {
    const t = Math.min(0.985, Math.max(0.02, 0.02 + (0.965 * (i + (rnd() - 0.5) * 0.7)) / (tec.bases - 1)));
    const canto = suave(0, 0.22, t); // 0 no canto interno → 1 a partir de ~1/5 do olho
    const len = comprimentoEm(t) * (1 + (rnd() - 0.5) * 0.1);
    const raizT = raiz0 * (0.55 + 0.45 * canto);

    // Camada de baixo: curta (~58–72%), densa e mais rente, sustenta a de cima.
    for (let nb = tec.baixa * (0.35 + 0.65 * canto); nb > 0; nb -= 1) {
      if (nb < 1 && rnd() > nb) break;
      fios.push(fio(Math.min(0.99, t + (rnd() - 0.5) * 0.012), (rnd() - 0.5) * 16, len * (0.58 + rnd() * 0.14), raizT * 0.78, 0, 0, tabBaixa));
    }

    if (tec.soFeixes) {
      // Efeito molhado: entre os feixes, só um fio fino e curto aqui e ali (respiros claros).
      if (rnd() < 0.3) fios.push(fio(t, (rnd() - 0.5) * 6, len * 0.6, raizT * 0.55, 0, 0, tabBaixa));
    } else if (tec.fios === 1) {
      fios.push(fio(t, (rnd() - 0.5) * 6, len * (1 - rnd() * tec.respiro), raizT));
    } else {
      // Leque (Y = 2 pontas, W = 3–5, russo = 7): menos pontas junto ao canto interno.
      const n = tec.fios === 2 ? 2 : Math.max(2, Math.round(tec.fios * (0.5 + 0.5 * canto)));
      const abre = tec.abertura * (0.6 + 0.4 * canto);
      const fofo = tec.fios >= 7 ? 7 : 3; // russo: pontas mais soltas (fluffy)
      for (let k = 0; k < n; k++) {
        const off = (k / (n - 1) - 0.5) * abre;
        const topo = 1 - Math.abs(off) / (abre * 5 || 1) - rnd() * tec.respiro;
        fios.push(fio(t, off + (rnd() - 0.5) * fofo, len * topo, raizT, tec.haste));
      }
    }

    // Spikes (Wispy) e feixes (Efeito molhado): fios de raízes vizinhas com as pontas unidas,
    // seguindo a mesma curva 3D (nascem na faixa da raiz e curvam, nunca espetados retos).
    const sp = tec.spikes;
    if (sp && i % sp.cada === Math.floor(sp.cada / 2) && t > 0.12) {
      const lenSp = comprimentoEm(t) * sp.comprimento * (1 + (rnd() - 0.5) * 0.08);
      const centro = fio(t, (rnd() - 0.5) * 3, lenSp, raizT * 1.1);
      const ponta = centro.pts[centro.pts.length - 1];
      fios.push(centro);
      for (let k = 0; k < sp.fios - 1; k++) {
        const deslocT = (k / Math.max(1, sp.fios - 2) - 0.5) * 0.022;
        const f = fio(t, (rnd() - 0.5) * 8, lenSp * (0.93 + rnd() * 0.07), raizT * 0.9, 0, deslocT);
        const m = f.pts.length - 1;
        // puxa o fio para a linha do feixe até a ponta comum (colado = quão fechado)
        f.pts = f.pts.map((q, j) => lerp(q, lerp(centro.pts[j] ?? q, ponta, j / m), Math.pow(j / m, 0.8) * sp.colado));
        fios.push(f);
      }
    }
  }
  return fios;
}

/** Contorno de um fio: corpo cheio até ~1/4 e afinando forte até a ponta ultrafina. */
export function contornoFio(f: Fio): Pt[] {
  const n = f.pts.length;
  const esq: Pt[] = [];
  const dir: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = f.pts[Math.max(0, i - 1)];
    const b = f.pts[Math.min(n - 1, i + 1)];
    const t = unit(sub(b, a));
    const nrm = { x: -t.y, y: t.x };
    const s = i / (n - 1);
    const corpo = s < 0.22 ? 1 : Math.pow(1 - (s - 0.22) / 0.78, 1.7);
    const meia = (f.raiz / 2) * corpo + f.raiz * 0.02;
    esq.push(soma(f.pts[i], mult(nrm, meia)));
    dir.push(soma(f.pts[i], mult(nrm, -meia)));
  }
  return [...esq, ...dir.reverse()];
}

/**
 * Faixa da raiz (delineado orgânico): fina no canto interno, encorpa no centro e afina de novo no
 * externo, levemente acima da linha. Polígono para preencher (sem blur, igual em todo navegador).
 */
export function faixaRaiz(linha: LinhaOlho, espessura: number): Pt[] {
  const am = amostrarCurva(linha, 48);
  const eixo = unit(sub(linha[linha.length - 1], linha[0]));
  let cima = { x: eixo.y, y: -eixo.x };
  if (cima.y > 0) cima = mult(cima, -1);
  const baixo: Pt[] = [];
  const alto: Pt[] = [];
  am.forEach(({ p }, i) => {
    const t = i / 48;
    const h = espessura * (0.15 + 0.85 * suave(0, 0.3, t)) * (1 - 0.45 * suave(0.82, 1, t));
    baixo.push(soma(p, mult(cima, -h * 0.25)));
    alto.push(soma(p, mult(cima, h * 0.75)));
  });
  return [...baixo, ...alto.reverse()];
}

/** Caixa que envolve pontos (para o recorte do Antes e depois). */
export function caixa(pts: Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}
