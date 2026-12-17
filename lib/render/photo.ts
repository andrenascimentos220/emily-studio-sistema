// Tratamento fotográfico das artes com sharp, em etapas pequenas e independentes:
//
//   1. orientar    EXIF + rotação pedida pelo cliente
//   2. enquadrar   recorte no tamanho exato (foco por "atenção": rosto, pele, detalhe), zoom e
//                  posição; ao afastar, a sobra vira a própria foto desfocada
//   3. analisar    estatísticas da foto JÁ recortada (o que aparece na arte): luz média,
//                  contraste e saturação
//   4. revelar     correção equilibrada, como um editor faria: exposição puxada só um pouco
//                  para o meio, contraste só se a foto estiver "lavada", cor contida; depois os
//                  ajustes pedidos pela cliente (brilho, contraste, saturação)
//   5. finalizar   nitidez proporcional à redução (sem halo em foto ampliada) e um grão
//                  finíssimo que tira a aparência "plástica" de foto muito lisa
//
// Nada de filtros fortes: os limites são estreitos de propósito — a foto real continua real.

import sharp from "sharp";
import { clampFraming, FRAMING, isDefaultFraming, posicaoNoRecorte, type PhotoFraming } from "@/lib/design/styles";

export interface PhotoAnalysis {
  /** Luminância média (0–255) da área visível. */
  luz: number;
  /** Desvio padrão da luminância (contraste global). */
  contraste: number;
  /** Saturação média aproximada (0–1). */
  saturacao: number;
  /** Escala aplicada no recorte (> 1 = a foto original era menor e foi ampliada). */
  ampliacao: number;
}

export interface Revelacao {
  brilho: number;
  /** Multiplicador linear de contraste em torno do cinza médio. */
  contraste: number;
  saturacao: number;
}

// Limites do tratamento automático (o "revelar" nunca sai disso).
const AUTO = {
  respiro: 1.03,
  cor: 1.04,
  luzBaixa: 112,
  luzAlta: 200,
  brilhoMin: 0.96,
  brilhoMax: 1.14,
  contrasteMax: 1.1,
  contrasteLimiar: 50,
  satMin: 0.98,
  satMax: 1.08,
} as const;

// ---------------------------------------------------------------------------
// 1. Orientar
// ---------------------------------------------------------------------------

export async function orientar(src: Buffer, f: PhotoFraming): Promise<Buffer> {
  // .rotate() sem argumento aplica a orientação EXIF; a rotação pedida vem depois.
  let out = await sharp(src).rotate().toBuffer();
  if (f.rotacao) out = await sharp(out).rotate(f.rotacao).toBuffer();
  return out;
}

/** Proporção a partir da qual uma foto do celular (que quase sempre é em pé) parece ter chegado deitada. */
export const PROPORCAO_DEITADA = 1.2;

/**
 * Checagem leve de orientação: depois de aplicar o EXIF (orientação 5–8 troca largura e altura),
 * a foto ficou bem mais larga que alta? Selfie/procedimento de celular sem EXIF chega assim quando
 * foi enviada deitada. Não gira sozinha (pode ser uma foto horizontal de verdade): o bot oferece.
 */
export function pareceDeitada(meta: { width?: number; height?: number; orientation?: number }): boolean {
  const { width = 0, height = 0, orientation = 1 } = meta;
  if (!width || !height) return false;
  const [w, h] = orientation >= 5 && orientation <= 8 ? [height, width] : [width, height];
  return w / h >= PROPORCAO_DEITADA;
}

/** {@link pareceDeitada} a partir do arquivo (só lê o cabeçalho; falha = não oferece girar). */
export async function fotoPareceDeitada(src: Buffer | ArrayBuffer): Promise<boolean> {
  try {
    return pareceDeitada(await sharp(Buffer.isBuffer(src) ? src : Buffer.from(src)).metadata());
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 2. Enquadrar
// ---------------------------------------------------------------------------

/**
 * Recorte automático com o foco (rosto/assunto, pelo `attention` do sharp) numa altura escolhida
 * pelo layout: focoY = fração da janela onde o ponto de atenção deve ficar (0.34 = no terço de
 * cima, acima do bloco de texto). Só desloca na vertical quando a foto é mais alta que a janela.
 */
async function recorteComFoco(src: Buffer, W: number, H: number, sw: number, sh: number, focoY: number): Promise<Buffer | null> {
  if (sh - H < 8) return null;
  const kernel = { kernel: sharp.kernel.lanczos3 } as const;
  const { info } = await sharp(src).resize(W, H, { fit: "cover", position: sharp.strategy.attention, ...kernel }).toBuffer({ resolveWithObject: true });
  let ay = (info as { attentionY?: number }).attentionY;
  const ax = (info as { attentionX?: number }).attentionX;
  if (typeof ay !== "number") return null;
  ay = await olharNaFaixa(src, W, H, sw, sh, ay);
  const top = Math.round(Math.min(sh - H, Math.max(0, ay - focoY * H)));
  const left = Math.round(Math.min(sw - W, Math.max(0, (ax ?? sw / 2) - W / 2)));
  return sharp(src).resize(sw, sh, kernel).extract({ left, top, width: W, height: H }).toBuffer();
}

/**
 * Janela larga ou quase quadrada sobre um retrato em pé: ela não comporta o rosto inteiro, e o
 * `attention` do sharp costuma cair na boca (a área mais saturada) — a faixa saía com nariz e boca,
 * sem o olhar. Nesse caso o assunto é procurado só nos 60% de cima do retrato (olhos, sobrancelhas).
 * Atenção já no alto, janela de proporção comum ou foto deitada: o ponto fica como veio.
 */
export async function olharNaFaixa(src: Buffer, W: number, H: number, sw: number, sh: number, ay: number): Promise<number> {
  // Janela que não comporta o rosto inteiro (faixa larga ou quase quadrada sobre retrato alto).
  const panoramica = W / H >= 0.9 && sh >= 1.25 * H;
  // Faixa bem larga (≥ 2:1, a do Tipográfico Manchete) sobre retrato de MEIO CORPO: o rosto fica
  // no terço de cima e o `attention` costuma cair no tronco/mãos (roupa saturada, ferramenta) a
  // ~40% da altura — a faixa saía cortando o rosto na boca. Aí os olhos vêm do tom de pele (só em
  // retrato com fundo; close de pele/olho segue a regra de sempre).
  if (!panoramica || sw > sh * 0.87) return ay;
  if (W / H >= 2 && ay > sh * 0.36) {
    const olhos = await olhosPelaPele(src, sh);
    if (olhos !== null && olhos < ay) return olhos;
  }
  if (ay <= sh * 0.55) return ay;
  try {
    const alto = Math.round(sh * 0.6);
    const redimensionada = await sharp(src).resize(sw, sh, { fit: "fill" }).toBuffer();
    const faixa = await sharp(redimensionada).extract({ left: 0, top: 0, width: sw, height: alto }).toBuffer();
    // Mesma escala (largura sw): o ponto volta direto nas coordenadas da foto redimensionada.
    const { info } = await sharp(faixa)
      .resize(sw, Math.min(H, alto), { fit: "cover", position: sharp.strategy.attention })
      .toBuffer({ resolveWithObject: true });
    const y = (info as { attentionY?: number }).attentionY;
    return typeof y === "number" ? Math.min(y, alto) : sh * 0.4;
  } catch {
    return ay;
  }
}

/**
 * Altura dos OLHOS (px na foto de altura sh) estimada pelo tom de pele nos 60% de cima do retrato:
 * a primeira faixa contínua de linhas com pele (testa → queixo) e os olhos logo abaixo do início
 * dela. Mais confiável que o `attention` quando há roupa saturada ou mãos abaixo do rosto.
 * null = pouca pele visível (foto de detalhe, fundo de pele, etc.).
 */
export async function olhosPelaPele(src: Buffer, sh: number): Promise<number | null> {
  try {
    const { data, info } = await sharp(src).rotate().resize(120, null).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const w = info.width, h = info.height, ch = info.channels;
    const limite = Math.round(h * 0.6);
    const porLinha: number[] = [];
    let total = 0;
    for (let y = 0; y < limite; y++) {
      let n = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * ch;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        // Regra clássica de pele (RGB) — cobre peles claras a escuras sob luz de estúdio.
        if (r > 95 && g > 40 && b > 20 && r > g && r > b && r - Math.min(g, b) > 15 && Math.abs(r - g) > 15) n++;
      }
      porLinha.push(n);
      total += n;
    }
    if (total < w * limite * 0.02) return null;
    const pico = Math.max(...porLinha);
    // Close de pele (olho, sobrancelha, rosto deitado ocupando o quadro): não é retrato com fundo —
    // a "faixa de pele" não diz onde estão os olhos. Fica o `attention`.
    if (total > w * limite * 0.35 || pico > w * 0.6) return null;
    const corte = Math.max(2, pico * 0.3);
    const y0 = porLinha.findIndex((n) => n >= corte);
    if (y0 < 0) return null;
    let y1 = y0;
    while (y1 + 1 < limite && porLinha[y1 + 1] >= corte * 0.6) y1++;
    // Olhos: ~35% da faixa de pele (testa → queixo), sem passar de 8% da altura da foto abaixo da testa.
    const olhosLinha = y0 + Math.min((y1 - y0) * 0.35, h * 0.08);
    return Math.round((olhosLinha / h) * sh);
  } catch {
    return null;
  }
}

/** Ponto de atenção (rosto, olho, detalhe) em fração da foto (0 a 1), pelo `attention` do sharp. */
async function pontoDeAtencao(src: Buffer, W: number, H: number, sw: number, sh: number): Promise<{ x: number; y: number } | null> {
  const { info } = await sharp(src).resize(W, H, { fit: "cover", position: sharp.strategy.attention }).toBuffer({ resolveWithObject: true });
  const ay = (info as { attentionY?: number }).attentionY;
  const ax = (info as { attentionX?: number }).attentionX;
  if (typeof ay !== "number" || typeof ax !== "number" || sw <= 0 || sh <= 0) return null;
  return { x: Math.min(1, Math.max(0, ax / sw)), y: Math.min(1, Math.max(0, ay / sh)) };
}

/**
 * Escala da foto para o zoom pedido. Afastar (zoom < 1) numa janela panorâmica com foto alta
 * (close de olho na faixa do Tipográfico) quase não mudava nada: a foto continuava cobrindo a
 * largura e a faixa mostrava a mesma fatia. Aqui o afastamento caminha do "cobrir" até o "caber
 * inteira" na mesma proporção do zoom — o recuo é sempre perceptível; em janelas de proporção
 * parecida com a da foto, o zoom continua exatamente como antes.
 */
export function escalaDoZoom(sw0: number, sh0: number, W: number, H: number, zoom: number): number {
  const cobrir = Math.max(W / sw0, H / sh0);
  if (zoom >= 1) return cobrir * zoom;
  const caber = Math.min(W / sw0, H / sh0);
  const t = Math.min(1, (1 - zoom) / (1 - FRAMING.zoomMin));
  return cobrir * Math.min(zoom, Math.pow(caber / cobrir, t));
}

/**
 * Sobra (px) da foto em cada eixo da janela W×H no zoom pedido: quanto o recorte ainda pode andar.
 * Sem sobra num eixo, "mais pra direita" não tem para onde ir (a foto já mostra a largura toda).
 * sw0/sh0 = tamanho da foto JÁ orientada (EXIF + rotação pedida).
 */
export function folgaDoRecorte(sw0: number, sh0: number, W: number, H: number, zoom: number): { x: number; y: number } {
  if (!sw0 || !sh0) return { x: 0, y: 0 };
  const scale = escalaDoZoom(sw0, sh0, W, H, zoom);
  return { x: Math.max(0, Math.round(sw0 * scale) - W), y: Math.max(0, Math.round(sh0 * scale) - H) };
}

/** Largura × altura da foto depois da orientação (EXIF 5–8 e rotação de 90°/270° trocam os eixos). */
export function tamanhoOrientado(meta: { width?: number; height?: number; orientation?: number }, rotacao?: number): { w: number; h: number } {
  let w = meta.width ?? 0;
  let h = meta.height ?? 0;
  if ((meta.orientation ?? 1) >= 5 && (meta.orientation ?? 1) <= 8) [w, h] = [h, w];
  if (rotacao === 90 || rotacao === 270) [w, h] = [h, w];
  return { w, h };
}

/**
 * Deslocamento do recorte num eixo. Sem posição, o assunto (olho, rosto) fica na altura que o layout
 * indica (`alvo`); "centro" (0) centraliza o ASSUNTO na janela. Posição pedida: anda a partir dessa
 * posição automática em fração da sobra (y > 0 = rosto sobe na arte) — ver posicaoNoRecorte.
 */
export function deslocamento(sobra: number, pos: number | null, foco: number | null | undefined, total: number, janela: number, alvo: number): number {
  if (sobra <= 0) return 0;
  const auto = typeof foco !== "number" ? sobra / 2 : foco * total - (pos === 0 ? 0.5 : alvo) * janela;
  return posicaoNoRecorte(sobra, pos, auto);
}

export async function enquadrar(src: Buffer, W: number, H: number, f: PhotoFraming, focoY?: number): Promise<{ img: Buffer; ampliacao: number }> {
  const meta = await sharp(src).metadata();
  const sw0 = meta.width ?? W;
  const sh0 = meta.height ?? H;
  const cobrir = Math.max(W / sw0, H / sh0);
  // Ampliação acima de 1 suaviza a foto: o "finalizar" usa nitidez mais delicada nesse caso.
  const ampliacao = cobrir * Math.max(1, f.zoom);
  const kernel = { kernel: sharp.kernel.lanczos3 } as const;

  if (isDefaultFraming(f)) {
    // Retrato/selfie: olhos e rosto na zona livre de texto que o layout indica (sem cortar no nariz);
    // sem indicação, o assunto fica no meio da janela (o olhar, não a boca: ver olharNaFaixa).
    const img = await recorteComFoco(src, W, H, Math.max(W, Math.round(sw0 * cobrir)), Math.max(H, Math.round(sh0 * cobrir)), focoY ?? 0.5);
    if (img) return { img, ampliacao };
  }
  if (isDefaultFraming(f)) {
    const img = await sharp(src).resize(W, H, { fit: "cover", position: sharp.strategy.attention, ...kernel }).toBuffer();
    return { img, ampliacao };
  }
  if (f.zoom >= 1 && f.x === null && f.y === null) {
    // Só aproximar: mantém o foco automático e recorta o centro da versão ampliada.
    const zw = Math.round(W * f.zoom);
    const zh = Math.round(H * f.zoom);
    const img = await sharp(src)
      .resize(zw, zh, { fit: "cover", position: sharp.strategy.attention, ...kernel })
      .extract({ left: Math.round((zw - W) / 2), top: Math.round((zh - H) / 2), width: W, height: H })
      .toBuffer();
    return { img, ampliacao };
  }

  const scale = escalaDoZoom(sw0, sh0, W, H, f.zoom);
  const sw = Math.max(1, Math.round(sw0 * scale));
  const sh = Math.max(1, Math.round(sh0 * scale));
  // Parte visível da foto escalada (menor que a área quando afasta).
  const ew = Math.min(sw, W);
  const eh = Math.min(sh, H);
  // O recorte acompanha o assunto (olho/rosto) — nunca volta ao meio geométrico e corta o olho.
  const precisaFoco = (sw > ew && (f.x === null || f.x === 0)) || (sh > eh && (f.y === null || f.y === 0));
  const foco = precisaFoco ? await pontoDeAtencao(src, W, H, Math.round(sw0 * cobrir), Math.round(sh0 * cobrir)) : null;
  const left = deslocamento(sw - ew, f.x, foco?.x, sw, ew, 0.5);
  const top = deslocamento(sh - eh, f.y, foco?.y, sh, eh, focoY ?? 0.5);
  const visivel = await sharp(src).resize(sw, sh, kernel).extract({ left, top, width: ew, height: eh }).toBuffer();
  if (ew === W && eh === H) return { img: visivel, ampliacao };

  // Afastou: a foto inteira fica no centro e se funde, com bordas esfumadas, a uma versão
  // ampliada e bem desfocada dela mesma (sem moldura dura de "foto colada").
  const fundo = await sharp(src).resize(W, H, { fit: "cover" }).blur(45).modulate({ brightness: 0.92 }).toBuffer();
  const F = Math.round(Math.min(ew, eh) * 0.14);
  // Só esfuma as bordas que ficam dentro da área (as que encostam na borda da arte ficam retas).
  const fx = ew < W ? F : 0;
  const fy = eh < H ? F : 0;
  const mask = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${ew}" height="${eh}">` +
        `<rect x="${fx}" y="${fy}" width="${ew - 2 * fx}" height="${eh - 2 * fy}" fill="#fff"/></svg>`,
    ),
  )
    .blur(Math.max(0.3, F / 2.2))
    .extractChannel(0)
    .toBuffer();
  const suave = await sharp(visivel).removeAlpha().joinChannel(mask).png().toBuffer();
  const img = await sharp(fundo)
    .composite([{ input: suave, left: Math.round((W - ew) / 2), top: Math.round((H - eh) / 2) }])
    .toBuffer();
  return { img, ampliacao };
}

// ---------------------------------------------------------------------------
// 3. Analisar
// ---------------------------------------------------------------------------

export async function analisar(img: Buffer, ampliacao = 1): Promise<PhotoAnalysis> {
  // Amostra pequena: rápida e suficiente para médias globais.
  const { data, info } = await sharp(img).resize(96, 96, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let soma = 0, soma2 = 0, sat = 0;
  const n = info.width * info.height;
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    soma += y;
    soma2 += y * y;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    sat += max === 0 ? 0 : (max - min) / max;
  }
  const luz = soma / n;
  return { luz, contraste: Math.sqrt(Math.max(0, soma2 / n - luz * luz)), saturacao: sat / n, ampliacao };
}

// ---------------------------------------------------------------------------
// 4. Revelar
// ---------------------------------------------------------------------------

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Correção automática equilibrada + ajustes pedidos (puro: fácil de testar). */
export function revelacao(a: PhotoAnalysis, f: PhotoFraming): Revelacao {
  // Exposição: um leve "respiro" de luz em toda foto; a foto escura sobe só metade do caminho
  // (mantém o clima) e só a quase estourada desce um pouco. Fundo claro de estúdio (high-key)
  // é estilo, não erro: fica como está.
  const correcao =
    a.luz < AUTO.luzBaixa ? Math.sqrt(AUTO.luzBaixa / Math.max(1, a.luz))
    : a.luz > AUTO.luzAlta ? Math.sqrt(AUTO.luzAlta / a.luz)
    : 1;
  const brilhoAuto = clamp(AUTO.respiro * correcao, AUTO.brilhoMin, AUTO.brilhoMax);
  // Contraste: só quando a foto está lavada (desvio baixo); foto já contrastada fica como está.
  const contrasteAuto = a.contraste < AUTO.contrasteLimiar ? clamp(1 + (AUTO.contrasteLimiar - a.contraste) / 260, 1, AUTO.contrasteMax) : 1;
  // Cor: realça de leve a foto apagada, contém a já saturada (pele natural, sem laranja).
  const satAuto = clamp(AUTO.cor + (0.3 - a.saturacao) * 0.2, AUTO.satMin, AUTO.satMax);
  return {
    brilho: Math.round(brilhoAuto * (f.brilho ?? 1) * 1000) / 1000,
    contraste: Math.round(contrasteAuto * (f.contraste ?? 1) * 1000) / 1000,
    saturacao: Math.round((f.saturacao === 0 ? 0 : satAuto * (f.saturacao ?? 1)) * 1000) / 1000,
  };
}

export async function revelar(img: Buffer, r: Revelacao): Promise<Buffer> {
  let p = sharp(img).modulate({ brightness: r.brilho, saturation: r.saturacao });
  // Contraste linear em torno do cinza médio: y = a·x + 128·(1 − a).
  if (r.contraste !== 1) p = p.linear(r.contraste, 128 * (1 - r.contraste));
  return p.toBuffer();
}

// ---------------------------------------------------------------------------
// 5. Finalizar
// ---------------------------------------------------------------------------

const grainCache = new Map<string, Promise<Buffer>>();

/** Grão monocromático neutro (cinza médio ± ruído) — mesclado em soft-light, quase invisível. */
function grao(W: number, H: number): Promise<Buffer> {
  const k = `${W}x${H}`;
  let g = grainCache.get(k);
  if (!g) {
    g = sharp({ create: { width: W, height: H, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 18 } } })
      .greyscale()
      .blur(0.4)
      .png()
      .toBuffer();
    grainCache.set(k, g);
    if (grainCache.size > 8) grainCache.delete(grainCache.keys().next().value!);
  }
  return g;
}

export async function finalizar(img: Buffer, W: number, H: number, a: PhotoAnalysis): Promise<Buffer> {
  // Redução grande → nitidez normal; foto ampliada → nitidez leve (sem halo nem "crocância").
  const sharpen = a.ampliacao > 1.15 ? { sigma: 0.9, m1: 0.35, m2: 1.2 } : { sigma: 0.6, m1: 0.8, m2: 2.2 };
  const base = await sharp(img).sharpen(sharpen).toBuffer();
  const g = await sharp(await grao(W, H)).ensureAlpha(0.22).png().toBuffer();
  return sharp(base).composite([{ input: g, blend: "soft-light" }]).removeAlpha().jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

// ---------------------------------------------------------------------------
// Tudo junto
// ---------------------------------------------------------------------------

export async function tratarFoto(src: Buffer, w: number, h: number, framing?: Partial<PhotoFraming> | null, focoY?: number): Promise<{ jpeg: Buffer; analise: PhotoAnalysis; revelacao: Revelacao }> {
  const W = Math.round(w);
  const H = Math.round(h);
  const f = clampFraming(framing);
  const orientada = await orientar(src, f);
  const { img, ampliacao } = await enquadrar(orientada, W, H, f, focoY);
  const analise = await analisar(img, ampliacao);
  const rev = revelacao(analise, f);
  const revelada = await revelar(img, rev);
  return { jpeg: await finalizar(revelada, W, H, analise), analise, revelacao: rev };
}
