// Máscara do corretivo: 1 byte por ponto (0 = foto original, 255 = corretivo inteiro). Fica na memória
// comum, e não num canvas, porque assim a pincelada não exige ler a GPU de volta, o desfazer guarda só
// bytes e as contas são testáveis. A GPU recebe apenas o pedaço que mudou.

export interface Mascara {
  w: number;
  h: number;
  dados: Uint8Array;
}

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function novaMascara(w: number, h: number): Mascara {
  return { w, h, dados: new Uint8Array(w * h) };
}

export const mascaraVazia = (m: Mascara) => m.dados.every((v) => v === 0);

/** 1 no centro, 0 na borda do pincel; `dureza` é a fração do raio totalmente opaca. */
export function perfilDoPincel(dist: number, raio: number, dureza: number): number {
  if (dist >= raio) return 0;
  const miolo = raio * dureza;
  if (dist <= miolo) return 1;
  const t = 1 - (dist - miolo) / (raio - miolo);
  return t * t * (3 - 2 * t);
}

/**
 * Pincelada de (x0,y0) a (x1,y1). Usa a distância até o segmento e o MAIOR valor entre o que já existe
 * e o novo: passar duas vezes no mesmo lugar não endurece a borda nem deixa marcas de carimbo.
 * Devolve a área alterada (null = fora da foto).
 */
export function pintarSegmento(m: Mascara, x0: number, y0: number, x1: number, y1: number, raio: number, o: { apagar?: boolean; dureza?: number } = {}): Area | null {
  const r = Math.max(0.75, raio);
  const dureza = o.dureza ?? 0.35;
  const xi = Math.max(0, Math.floor(Math.min(x0, x1) - r));
  const yi = Math.max(0, Math.floor(Math.min(y0, y1) - r));
  const xf = Math.min(m.w, Math.ceil(Math.max(x0, x1) + r) + 1);
  const yf = Math.min(m.h, Math.ceil(Math.max(y0, y1) + r) + 1);
  if (xi >= xf || yi >= yf) return null;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const comp2 = dx * dx + dy * dy;
  const r2 = r * r;
  for (let y = yi; y < yf; y++) {
    for (let x = xi; x < xf; x++) {
      const px = x + 0.5 - x0;
      const py = y + 0.5 - y0;
      const t = comp2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / comp2)) : 0;
      const ex = px - t * dx;
      const ey = py - t * dy;
      const d2 = ex * ex + ey * ey;
      if (d2 >= r2) continue;
      const v = Math.round(perfilDoPincel(Math.sqrt(d2), r, dureza) * 255);
      const i = y * m.w + x;
      if (o.apagar) {
        if (255 - v < m.dados[i]) m.dados[i] = 255 - v;
      } else if (v > m.dados[i]) m.dados[i] = v;
    }
  }
  return { x: xi, y: yi, w: xf - xi, h: yf - yi };
}

export function unirAreas(a: Area | null, b: Area | null): Area | null {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export interface Ponto {
  x: number;
  y: number;
}

/** Preenche um polígono (regra par-ímpar) com `valor`. */
export function preencherPoligono(m: Mascara, pts: readonly Ponto[], valor = 255): void {
  if (pts.length < 3) return;
  const ys = pts.map((p) => p.y);
  const yi = Math.max(0, Math.floor(Math.min(...ys)));
  const yf = Math.min(m.h - 1, Math.ceil(Math.max(...ys)));
  for (let y = yi; y <= yf; y++) {
    const c = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (a.y <= c !== b.y <= c) xs.push(a.x + ((c - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const de = Math.max(0, Math.ceil(xs[i] - 0.5));
      const ate = Math.min(m.w - 1, Math.ceil(xs[i + 1] - 0.5) - 1);
      if (ate >= de) m.dados.fill(valor, y * m.w + de, y * m.w + ate + 1);
    }
  }
}

/** Preenche e engorda o polígono em `margem` px para todos os lados. */
export function preencherComMargem(m: Mascara, pts: readonly Ponto[], margem: number): void {
  preencherPoligono(m, pts);
  if (margem <= 0) return;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    pintarSegmento(m, p.x, p.y, q.x, q.y, margem, { dureza: 0.96 });
  });
}

/** Borda suave: três médias móveis seguidas, praticamente um desfoque gaussiano, em tempo linear. */
export function suavizar(m: Mascara, raio: number): Mascara {
  const r = Math.round(raio / 1.75);
  if (r < 1) return { ...m, dados: m.dados.slice() };
  const a = Float32Array.from(m.dados);
  const b = new Float32Array(a.length);
  const n = 2 * r + 1;
  for (let vez = 0; vez < 3; vez++) {
    for (let y = 0; y < m.h; y++) {
      const l = y * m.w;
      let s = a[l] * r;
      for (let x = 0; x <= r; x++) s += a[l + Math.min(x, m.w - 1)];
      for (let x = 0; x < m.w; x++) {
        b[l + x] = s / n;
        s += a[l + Math.min(x + r + 1, m.w - 1)] - a[l + Math.max(x - r, 0)];
      }
    }
    for (let x = 0; x < m.w; x++) {
      let s = b[x] * r;
      for (let y = 0; y <= r; y++) s += b[Math.min(y, m.h - 1) * m.w + x];
      for (let y = 0; y < m.h; y++) {
        a[y * m.w + x] = s / n;
        s += b[Math.min(y + r + 1, m.h - 1) * m.w + x] - b[Math.max(y - r, 0) * m.w + x];
      }
    }
  }
  const dados = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) dados[i] = Math.min(255, Math.max(0, Math.round(a[i])));
  return { w: m.w, h: m.h, dados };
}

/** Compacta em pares [valor, repetições]: a máscara é quase toda 0 ou 255, e o desfazer fica leve. */
export function compactar(m: Mascara): Uint8Array {
  const saida: number[] = [];
  const d = m.dados;
  for (let i = 0; i < d.length; ) {
    const v = d[i];
    let n = 1;
    while (n < 65535 && i + n < d.length && d[i + n] === v) n++;
    saida.push(v, n & 255, n >> 8);
    i += n;
  }
  return Uint8Array.from(saida);
}

export function descompactar(bytes: Uint8Array, w: number, h: number): Mascara {
  const m = novaMascara(w, h);
  let i = 0;
  for (let j = 0; j + 2 < bytes.length; j += 3) {
    const n = bytes[j + 1] | (bytes[j + 2] << 8);
    m.dados.fill(bytes[j], i, i + n);
    i += n;
  }
  return m;
}

/**
 * Logo com fundo liso (JPG branco, quadrado preto): torna o fundo transparente, senão a marca d'água vira um
 * quadrado sobre a foto. Só age quando os quatro cantos são opacos e da mesma cor. Altera `rgba` no lugar.
 */
export function retirarFundoLiso(rgba: Uint8ClampedArray, w: number, h: number): boolean {
  const cantos = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => rgba.slice(i * 4, i * 4 + 4));
  const [f] = cantos;
  if (cantos.some((c) => c[3] < 250 || Math.max(Math.abs(c[0] - f[0]), Math.abs(c[1] - f[1]), Math.abs(c[2] - f[2])) > 14)) return false;
  for (let i = 0; i < rgba.length; i += 4) {
    const d = Math.max(Math.abs(rgba[i] - f[0]), Math.abs(rgba[i + 1] - f[1]), Math.abs(rgba[i + 2] - f[2]));
    const a = Math.min(1, Math.max(0, (d - 14) / 70));
    if (a > 0 && a < 1) for (let c = 0; c < 3; c++) rgba[i + c] = (rgba[i + c] - f[c] * (1 - a)) / a; // tira a cor do fundo da borda
    rgba[i + 3] *= a;
  }
  return true;
}

/** Parte da logo que tem desenho, sem a margem transparente do arquivo. null = imagem toda vazia. */
export function areaVisivel(rgba: Uint8ClampedArray, w: number, h: number, minimo = 12): Area | null {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] < minimo) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Luminosidade média (0 a 255) da parte visível da logo. */
export function lumaDaLogo(rgba: Uint8ClampedArray): number {
  let soma = 0;
  let peso = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    soma += (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) * rgba[i + 3];
    peso += rgba[i + 3];
  }
  return peso ? soma / peso : 255;
}
