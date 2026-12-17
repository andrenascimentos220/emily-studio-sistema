// Os 7 layouts profissionais das artes, como árvores de elementos para o satori (flexbox),
// cada um com composições alternativas (mesma identidade, outra disposição) para os posts
// não saírem todos com a mesma cara.
// Cada layout declara primeiro o tamanho exato da foto (photoBox), para o sharp recortá-la
// com foco no rosto, e depois monta a arte com as imagens já preparadas.
//
//  editorial  foto full-bleed, degradês no topo e na base, selo circular, título serifado
//  luxury     moldura metálica dupla, foto em arco, logo em destaque
//  magazine   foto ampla no topo + card inferior arredondado com selo, título e logo
//  minimal    fundo da marca, foto com sombra suave, detalhes finos de luxo
//  atelier    papel off-white, foto em passe-partout, grade tipográfica assimétrica
//  tipografico manchete gigante + faixa panorâmica de foto (pôster de revista)
//  bloco      campos de cor da paleta, foto atravessando a costura, texto no campo liso

import { adaptToBackground, contrastRatio, ensureContrast, MIN_CONTRAST, mixColors, tituloLegivel, adaptarMantendoMatiz, luminance } from "@/lib/design/color";
import { fundoAtrasDoTexto, surfaceColor, type DesignSpec } from "@/lib/design/engine";
import type { PreparedLogo } from "@/lib/render/assets";
import { FONT_METRICS, type FontKey } from "@/lib/render/font-metrics";
import { normalizeText } from "@/lib/design/copy";

/**
 * Teto da escala da logo DENTRO da composição. O painel aceita até 3.0×, mas acima disto a logo
 * invade a foto, o selo e a margem segura nos layouts de coluna; o pedido continua valendo como
 * "logo bem grande" (2.4× ≈ 33% maior que o padrão 1.8×).
 */
export const LOGO_ESCALA_MAX_ARTE = 2.4;
const escalaDaLogo = (s: DesignSpec) => Math.min(s.logoScale, LOGO_ESCALA_MAX_ARTE);

// ---------------------------------------------------------------------------
// Elementos
// ---------------------------------------------------------------------------

type Style = Record<string, string | number>;
export interface El {
  type: string;
  props: { style?: Style; src?: string; width?: number; height?: number; children?: Child | Child[] };
}
type Child = El | string | null | false | undefined;

function h(type: string, style: Style, ...children: Child[]): El {
  const kids = children.filter((c): c is El | string => Boolean(c));
  return { type, props: { style, children: kids.length === 1 ? kids[0] : kids } };
}
const div = (style: Style, ...children: Child[]) =>
  h("div", { display: "flex", ...style }, ...children);
const img = (src: string, w: number, height: number, style: Style = {}): El => ({
  type: "img",
  props: { src, width: Math.round(w), height: Math.round(height), style: { width: w, height, ...style } },
});

function rgba(hex: string, a: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${a})`;
}

// ---------------------------------------------------------------------------
// Tipografia: tamanho máximo que cabe em N linhas, com a largura REAL de cada glifo
// (lib/render/font-metrics.ts, medida no navegador com as mesmas fontes da arte).
// ---------------------------------------------------------------------------

/** Folga contra diferenças de kerning/arredondamento entre o navegador e o satori. */
/**
 * Luz de estúdio sobre um fundo liso: um brilho difuso no alto (como uma janela à esquerda) e uma
 * leve queda de luz na base, tudo DENTRO da própria cor do fundo. Tira o aspecto de bloco chapado
 * sem criar uma cor nova nem mexer na leitura (variação de luz ≤ ~6%).
 */
function luzDeEstudio(fundo: string, W: number, H: number, area?: { left: number; top: number; width: number; height: number }): El[] {
  const escuro = luminance(fundo) < 0.3;
  const box = area ?? { left: 0, top: 0, width: W, height: H };
  const brilho = escuro ? mixColors(fundo, "#FFFFFF", 0.5) : "#FFFFFF";
  const sombra = escuro ? mixColors(fundo, "#000000", 0.7) : mixColors(fundo, "#000000", 0.5);
  return [
    div({
      position: "absolute", ...box,
      backgroundImage: `radial-gradient(ellipse at 24% 12%, ${rgba(brilho, escuro ? 0.16 : 0.5)} 0%, ${rgba(brilho, 0)} 62%)`,
    }),
    div({
      position: "absolute", ...box,
      backgroundImage: `linear-gradient(180deg, ${rgba(sombra, 0)} 52%, ${rgba(sombra, escuro ? 0.32 : 0.07)} 100%)`,
    }),
  ];
}

/** Sombra difusa de estúdio (tingida pelo fundo, nunca preta dura) para foto/cartão. */
function sombraSuave(fundo: string, forte = 1): string {
  const tom = mixColors(fundo, "#000000", 0.75);
  const escuro = luminance(fundo) < 0.3;
  return `0 ${Math.round(26 * forte)}px ${Math.round(56 * forte)}px -${Math.round(22 * forte)}px ${rgba(tom, escuro ? 0.55 : 0.28)}`;
}

/** Luz de estúdio dentro de um cartão (o brilho desce do topo e some no meio). */
function luzDoCartao(fundo: string): string {
  const escuro = luminance(fundo) < 0.3;
  const brilho = escuro ? mixColors(fundo, "#FFFFFF", 0.5) : "#FFFFFF";
  return `radial-gradient(ellipse at 20% 0%, ${rgba(brilho, escuro ? 0.14 : 0.45)} 0%, ${rgba(brilho, 0)} 70%)`;
}

const FIT_SAFETY = 0.98;
const UNKNOWN_GLYPH_EM = 0.7;

function textWidthEm(text: string, font: FontKey): number {
  const m = FONT_METRICS[font] as Record<string, number>;
  let w = 0;
  for (const ch of text) w += m[ch] ?? UNKNOWN_GLYPH_EM;
  return w;
}

function fitSize(
  text: string,
  maxWidth: number,
  maxLines: number,
  maxSize: number,
  minSize: number,
  font: FontKey,
  /** letterSpacing em px (somado a cada caractere, como no satori). */
  tracking = 0,
): number {
  const words = text.split(/\s+/).filter(Boolean);
  const limit = maxWidth * FIT_SAFETY;
  const spaceEm = textWidthEm(" ", font);
  for (let size = maxSize; size > minSize; size -= 2) {
    const wordW = (w: string) => textWidthEm(w, font) * size + [...w].length * tracking;
    const space = spaceEm * size + tracking;
    let lines = 1;
    let line = 0;
    for (const w of words) {
      const ww = wordW(w);
      if (ww > limit) {
        lines = Infinity;
        break;
      }
      if (line === 0) line = ww;
      else if (line + space + ww <= limit) line += space + ww;
      else {
        lines++;
        line = ww;
      }
    }
    if (lines <= maxLines) return size;
  }
  return minSize;
}

const SERIF = { fontFamily: "Playfair", fontWeight: 700 } as const;
const SANS = { fontFamily: "Montserrat" } as const;

// ---------------------------------------------------------------------------
// Peças comuns
// ---------------------------------------------------------------------------

export interface Assets {
  photo: string;
  logo: PreparedLogo | null;
  /** Versão monocromática da logo (só existe quando a original some sobre o fundo). */
  logoMono?: PreparedLogo | null;
}

/**
 * Contraste mínimo entre a cor média da logo e o fundo onde ela fica. Abaixo disso a logo
 * "some" (ex.: logo rosé claro sobre off-white) e a arte usa a versão monocromática.
 */
export const LOGO_MIN_CONTRAST = 3; // WCAG 1.4.11: contraste mínimo de elementos gráficos
/**
 * Abaixo deste contraste (6:1, folga para a luz de estúdio e traços finos) a logo original ainda "aparece", mas sem leitura imediata (logo malva
 * fina sobre bordô/grafite): a arte usa a versão monocromática na cor clara da marca.
 */
export const LOGO_CONTRASTE_DESTAQUE = 6;

interface Ctx {
  s: DesignSpec;
  a: Assets;
  W: number;
  H: number;
  story: boolean;
  /** Composição dentro do estilo (0 = clássica). */
  comp: number;
}

/**
 * Logo (ou nome da marca). Se a logo original tiver pouco contraste com o fundo onde fica,
 * usa a versão monocromática. Em fundo escuro ganha um halo claro bem suave; em fundo claro,
 * nenhum halo (o halo escuro virava uma mancha cinza).
 */
function logoBlock(c: Ctx, baseHeight: number, maxWidth: number, sobreFundo: string, maxHeight?: number): El {
  const { s, a } = c;
  const logo =
    a.logo && a.logoMono && contrastRatio(a.logo.cor, sobreFundo) < LOGO_CONTRASTE_DESTAQUE &&
    // A mono foi tingida para o fundo da paleta: sobre o véu da foto (Editorial) ela só entra se
    // de fato ler melhor ali do que a original.
    (contrastRatio(a.logo.cor, sobreFundo) < LOGO_MIN_CONTRAST || contrastRatio(a.logoMono.cor, sobreFundo) > contrastRatio(a.logo.cor, sobreFundo))
      ? a.logoMono
      : a.logo;
  if (logo) {
    // Os tetos valem para a caixa inteira (logo + respiro de 0.45·lh dos lados e 0.22·lh em cima
    // e embaixo): com a logo grande, o respiro não pode empurrar a caixa para fora da coluna.
    let lh = baseHeight * escalaDaLogo(s);
    if (lh * logo.aspect + lh * 0.9 > maxWidth) lh = maxWidth / (logo.aspect + 0.9);
    if (maxHeight && lh * 1.44 > maxHeight) lh = maxHeight / 1.44;
    const lw = lh * logo.aspect;
    const fundoEscuro = ensureContrast(undefined, sobreFundo) === "#FFFFFF";
    return div(
      {
        alignItems: "center",
        justifyContent: "center",
        padding: `${Math.round(lh * 0.22)}px ${Math.round(lh * 0.45)}px`,
        ...(fundoEscuro
          ? { backgroundImage: `radial-gradient(ellipse at center, ${rgba("#FFFFFF", 0.12)} 0%, ${rgba("#FFFFFF", 0)} 70%)` }
          : {}),
      },
      img(logo.src, lw, lh),
    );
  }
  const nome = s.nomeMarca ?? s.handle ?? "";
  return div(
    {
      ...{ fontFamily: "Playfair", fontStyle: "italic", fontWeight: 500 },
      fontSize: Math.round(baseHeight * 0.55 * escalaDaLogo(s)),
      color: ensureContrast(s.paleta.titulo, sobreFundo),
      letterSpacing: 1,
    },
    nome,
  );
}

/**
 * Teto de fonte que NÃO cresce com "aumenta o texto" (só diminui) — para pilhas de altura fixa
 * (cartão do Magazine no feed, colunas empilhadas do story), onde crescer empurraria o botão
 * para fora da arte ou para a faixa da interface do Instagram.
 */
function semCrescer(s: DesignSpec, base: number): number {
  return (base * Math.min(1, s.escalaTexto)) / s.escalaTexto;
}

/** Cor do título: a exata da cliente, se ela escolheu; senão legível sobre o fundo (texto grande). */
function corDoTitulo(s: DesignSpec, fundo: string, min?: number): string {
  if (s.coresExatas.includes("titulo")) return s.paleta.titulo;
  return min ? adaptarMantendoMatiz(s.paleta.titulo, fundo, min) : tituloLegivel(s.paleta.titulo, fundo);
}
/** Cor dos textos secundários: a exata da cliente, se ela escolheu; senão com contraste AA. */
function corDoTexto(s: DesignSpec, fundo: string): string {
  return s.coresExatas.includes("texto") ? s.paleta.texto : ensureContrast(s.paleta.texto, fundo);
}

/** Selo circular da oferta ("20%" + "OFF", ou "POR" + "R$ 35"). */
function badgeCircle(c: Ctx, d: number): El | null {
  const { s } = c;
  if (!s.badge) return null;
  const bg = s.paleta.destaque;
  const fg = ensureContrast(s.paleta.fundo, bg);
  const pct = /^(\d{1,3}%)\s*(OFF)?$/.exec(s.badge);
  const preco = /^R\$\s?(.+)$/.exec(s.badge);
  const [top, big, bottom] = pct
    ? [null, pct[1], pct[2] ?? "OFF"]
    : preco
      ? ["POR", `R$${preco[1]}`, null]
      : [null, s.badge, null];
  const bigSize = fitSize(big!, d * 0.78, 1, d * 0.34, d * 0.14, "sans800");
  return div(
    {
      width: d,
      height: d,
      borderRadius: d,
      backgroundColor: bg,
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      border: `${Math.round(d * 0.025)}px solid ${rgba(fg, 0.35)}`,
      boxShadow: `0 ${Math.round(d * 0.06)}px ${Math.round(d * 0.16)}px rgba(0,0,0,0.35)`,
      color: fg,
      ...SANS,
    },
    top && div({ fontSize: Math.round(d * 0.11), fontWeight: 700, letterSpacing: 3 }, top),
    div({ fontSize: bigSize, fontWeight: 800, lineHeight: 1 }, big!),
    bottom && div({ fontSize: Math.round(d * 0.13), fontWeight: 700, letterSpacing: 4 }, bottom),
  );
}

/** Selo em pílula (layout magazine). */
function badgePill(c: Ctx, height: number): El | null {
  const { s } = c;
  if (!s.badge) return null;
  const bg = s.paleta.destaque;
  return div(
    {
      height,
      padding: `0 ${Math.round(height * 0.55)}px`,
      borderRadius: height,
      backgroundColor: bg,
      color: ensureContrast(s.paleta.fundo, bg),
      alignItems: "center",
      fontSize: Math.round(height * 0.46),
      fontWeight: 800,
      letterSpacing: 2,
      ...SANS,
    },
    s.badge,
  );
}

/**
 * Botão em pílula, SEMPRE numa linha: em colunas estreitas o respiro lateral e depois a letra
 * diminuem (até 80% do tamanho base) para o texto caber — nunca quebra "AGENDE SEU / HORÁRIO".
 */
function ctaPill(c: Ctx, height: number, variant: "solid" | "outline", sobreFundo: string, maxWidth = c.W - 128): El {
  const { s } = c;
  // Botão escondido a pedido da cliente: nada é desenhado (o @ e o resto seguem no lugar).
  if (!s.cta) return div({ width: 0, height: 0 });
  const solid = variant === "solid";
  const bg = s.paleta.destaque;
  const color = solid ? ensureContrast(s.paleta.fundo, bg) : ensureContrast(bg, sobreFundo);
  const base = Math.round(height * 0.32);
  const tracking = 3;
  // Largura do texto em px (métrica do peso 800, um pouco mais larga que a do 700: margem segura).
  const larguraTexto = (size: number) => (textWidthEm(s.cta, "sans800") * size + [...s.cta].length * tracking) / FIT_SAFETY;
  let pad = Math.round(height * 0.7);
  let size = base;
  if (larguraTexto(size) + 2 * pad > maxWidth) pad = Math.max(Math.round(height * 0.4), Math.floor((maxWidth - larguraTexto(size)) / 2));
  while (size > Math.round(base * 0.8) && larguraTexto(size) + 2 * pad > maxWidth) size--;
  return div(
    {
      height,
      padding: `0 ${pad}px`,
      borderRadius: height,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      backgroundColor: solid ? bg : "transparent",
      border: solid ? "0px solid transparent" : `2px solid ${color}`,
      color,
      fontSize: size,
      fontWeight: 700,
      letterSpacing: tracking,
      whiteSpace: "nowrap",
      ...SANS,
    },
    s.cta,
  );
}

function titleText(c: Ctx, text: string, width: number, maxLines: number, maxSize: number, color: string, serif: boolean, align: "left" | "center"): El {
  // "aumenta/diminui o texto": a escala muda o teto do tamanho; o ajuste à coluna continua valendo.
  const size = fitSize(text, width, maxLines, Math.round(maxSize * c.s.escalaTexto), 26, serif ? "serif700" : "sans800", serif ? 0.5 : 1);
  return div(
    {
      width,
      flexShrink: 0,
      justifyContent: align === "center" ? "center" : "flex-start",
      textAlign: align,
      fontSize: size,
      lineHeight: 1.08,
      color,
      letterSpacing: serif ? 0.5 : 1,
      ...(serif ? SERIF : { ...SANS, fontWeight: 800 }),
    },
    text,
  );
}

function subtitleText(c: Ctx, text: string, width: number, color: string, align: "left" | "center" | "right", size: number): El {
  const fit = fitSize(text.toLocaleUpperCase("pt-BR"), width, 2, Math.round(size * c.s.escalaTexto), 16, "sans500", 3);
  return div(
    {
      width,
      flexShrink: 0,
      justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
      textAlign: align,
      fontSize: fit,
      lineHeight: 1.3,
      color,
      letterSpacing: 3,
      fontWeight: 500,
      ...SANS,
    },
    text.toLocaleUpperCase("pt-BR"),
  );
}

function handleText(c: Ctx, color: string, size: number): El | null {
  if (!c.s.handle) return null;
  return div({ fontSize: size, color, letterSpacing: 2, fontWeight: 600, ...SANS }, c.s.handle);
}

/** Linha fina metálica (gradiente) com losango central. */
function ornament(c: Ctx, width: number, color: string): El {
  const line = (dir: string) =>
    div({ width: width / 2 - 14, height: 2, backgroundImage: `linear-gradient(${dir}, ${rgba(color, 0)}, ${color})` });
  return div(
    { alignItems: "center", justifyContent: "center", width },
    line("90deg"),
    div({ width: 10, height: 10, backgroundColor: color, transform: "rotate(45deg)", margin: "0 9px" }),
    line("270deg"),
  );
}

// ---------------------------------------------------------------------------
// Layouts (cada um com suas composições: lib/design/styles COMPOSICOES)
// ---------------------------------------------------------------------------

interface LayoutDef {
  photoBox: (W: number, H: number, comp?: number) => { w: number; h: number };
  build: (c: Ctx) => El;
  /** Cor sobre a qual a logo fica (ausente = o fundo da paleta): decide a versão monocromática. */
  logoSobre?: (s: DesignSpec, comp: number, story: boolean) => string;
  /**
   * Altura (fração da janela da foto) onde o rosto/assunto deve ficar, para olhos e rosto caírem
   * na zona livre de texto (retratos e selfies). Ausente = foco automático centralizado.
   */
  focoY?: (W: number, H: number, comp: number) => number | undefined;
}

/**
 * Logo sobre FOTO: véu radial escuro e suave atrás dela (não um halo claro, que apagaria uma
 * logo rosada sobre testa, céu ou fundo colorido) — leitura garantida sem caixa dura.
 */
/**
 * Fundo EFETIVO atrás da logo sobre a foto: o véu escuro sobre pele clara/testa fica bem mais claro
 * que a cor do véu. A logo (e a versão mono) é escolhida contra esse tom, para ler de verdade.
 */
function fundoDaLogoNaFoto(escuro: string): string {
  return mixColors(escuro, "#C8B4A8", 0.45);
}

function logoSobreFoto(escuro: string, logo: El): El {
  return div(
    {
      padding: "24px 64px",
      // Sem "mancha" atrás da logo: quem dá a leitura é a faixa de topo (degradê de capa de revista).
      // Aqui só um sopro radial bem largo, que some muito antes da borda da caixa.
      backgroundImage: `radial-gradient(ellipse at center, ${rgba(escuro, 0.3)} 0%, ${rgba(escuro, 0)} 60%)`,
    },
    logo,
  );
}

/** Bloco de texto alinhado (título, subtítulo, CTA e @) — um único eixo por bloco. */
function textBlock(
  c: Ctx,
  o: {
    width: number;
    align: "left" | "center";
    fundo: string;
    titleMax: number;
    titleLines: number;
    subSize: number;
    ctaH: number;
    handleSize: number;
    gapTitle: number;
    gapCta: number;
    /** CTA e @ empilhados (coluna estreita) em vez de lado a lado. */
    empilhar?: boolean;
    serif?: boolean;
    variant?: "solid" | "outline";
    /** Filete de destaque acima do título. */
    filete?: boolean;
    titleColor?: string;
    textColor?: string;
  },
): El {
  const { s } = c;
  const titulo = o.titleColor ?? corDoTitulo(s, o.fundo);
  const texto = o.textColor ?? corDoTexto(s, o.fundo);
  const center = o.align === "center";
  const items = center ? "center" : "flex-start";
  const handle = handleText(c, texto, o.handleSize);
  return div(
    { flexDirection: "column", alignItems: items, width: o.width },
    o.filete && (center ? ornament(c, Math.min(220, o.width), s.paleta.destaque) : div({ width: 72, height: 3, backgroundColor: s.paleta.destaque })),
    o.filete && div({ height: 24 }),
    titleText(c, s.titulo, o.width, o.titleLines, o.titleMax, titulo, o.serif ?? true, o.align),
    div({ height: o.gapTitle }),
    subtitleText(c, s.subtitulo, o.width, texto, o.align, o.subSize),
    div({ height: o.gapCta }),
    o.empilhar || center
      ? div(
          { flexDirection: "column", alignItems: items },
          ctaPill(c, o.ctaH, o.variant ?? "solid", o.fundo, o.width),
          handle && div({ height: 16 }),
          handle,
        )
      : div(
          { alignItems: "center", justifyContent: "space-between", width: o.width },
          ctaPill(c, o.ctaH, o.variant ?? "solid", o.fundo, Math.round(o.width * 0.62)),
          handle,
        ),
  );
}

/** Editorial: foto em evidência e tipografia de revista (3 composições). */
const editorial: LayoutDef = {
  photoBox: (W, H, comp = 0) => {
    if (comp === 1) return H > W ? { w: W, h: 1240 } : { w: 600, h: H };
    return { w: W, h: H };
  },
  // Logo sobre a foto (composições 0 e 2): a versão mono é tingida para o véu escuro, não para a cor da marca.
  logoSobre: (s, comp, story) =>
    comp === 1 ? (story ? fundoDaLogoNaFoto(s.paleta.fundo) : s.paleta.fundo) : fundoDaLogoNaFoto(fundoAtrasDoTexto({ ...s, composicao: 0 })),
  // Foto inteira atrás do texto da base: rosto no terço de cima (abaixo da logo, acima do título).
  focoY: (W, H, comp) => (comp === 1 ? (H > W ? 0.36 : 0.42) : H > W ? 0.4 : 0.36),
  build(c) {
    const { s, W, H, story } = c;
    // Véu da foto inteira (o mesmo fundo que mede a leitura do texto no aviso de cor suave).
    const escuro = fundoAtrasDoTexto({ ...s, composicao: 0 });
    const P = 64;
    const top = story ? 210 : 56;
    const bottom = story ? 300 : 70;
    // Título sobre FOTO (o fundo varia por baixo do véu): 4.5:1, mantendo a matiz da cor do título.
    const tituloCor = corDoTitulo(s, escuro, MIN_CONTRAST);

    // 1 · Coluna lateral: foto num lado, texto numa coluna sólida na cor da marca.
    if (c.comp === 1) {
      const f = s.paleta.fundo;
      const { w: pw, h: ph } = this.photoBox(W, H, 1);
      if (story) {
        return div(
          { position: "relative", width: W, height: H, backgroundColor: f },
          img(c.a.photo, pw, ph, { position: "absolute", left: 0, top: 0 }),
          div({
            position: "absolute", left: 0, top: 0, width: W, height: 520,
            backgroundImage: `linear-gradient(180deg, ${rgba(f, 0.95)} 0%, ${rgba(f, 0.78)} 50%, ${rgba(f, 0)} 100%)`,
          }),
          div({
            position: "absolute", left: 0, top: ph - 520, width: W, height: 520,
            backgroundImage: `linear-gradient(180deg, ${rgba(f, 0)} 0%, ${rgba(f, 0.85)} 70%, ${rgba(f, 1)} 100%)`,
          }),
          div({ position: "absolute", left: 72, top }, logoBlock(c, 70, W * 0.5, fundoDaLogoNaFoto(f))),
          s.badge && div({ position: "absolute", right: 72, top: top + 8 }, badgeCircle(c, 210)),
          div(
            { position: "absolute", left: 72, bottom },
            textBlock(c, { width: W - 144, align: "left", fundo: f, titleMax: 92, titleLines: 3, subSize: 32, ctaH: 82, handleSize: 28, gapTitle: 20, gapCta: 40, filete: true }),
          ),
        );
      }
      const colW = W - pw;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f },
        img(c.a.photo, pw, ph, { position: "absolute", right: 0, top: 0 }),
        // Costura suave entre a coluna e a foto (sem corte seco).
        div({
          position: "absolute", left: colW, top: 0, width: 120, height: H,
          backgroundImage: `linear-gradient(90deg, ${rgba(f, 1)} 0%, ${rgba(f, 0)} 100%)`,
        }),
        s.badge && div({ position: "absolute", right: 48, top: 48 }, badgeCircle(c, 170)),
        div(
          {
            position: "absolute", left: 0, top: 0, width: colW, height: H, flexDirection: "column",
            justifyContent: "space-between", padding: "64px 48px 64px 64px",
          },
          div({ justifyContent: "flex-start" }, logoBlock(c, 50, colW - 160, f)),
          textBlock(c, { width: colW - 112, align: "left", fundo: f, titleMax: 62, titleLines: 4, subSize: 22, ctaH: 58, handleSize: 22, gapTitle: 16, gapCta: 32, empilhar: true, filete: true }),
        ),
      );
    }

    const gradientes = (base: number) => [
      div({
        position: "absolute", left: 0, top: 0, width: W, height: Math.round(H * (story ? 0.38 : 0.38)),
        backgroundImage: `linear-gradient(180deg, ${rgba(escuro, 0.92)} 0%, ${rgba(escuro, 0.72)} 40%, ${rgba(escuro, 0.3)} 72%, ${rgba(escuro, 0)} 100%)`,
      }),
      div({
        position: "absolute", left: 0, bottom: 0, width: W, height: Math.round(H * base),
        backgroundImage: `linear-gradient(0deg, ${rgba(escuro, 0.97)} 0%, ${rgba(escuro, 0.86)} 38%, ${rgba(escuro, 0.4)} 70%, ${rgba(escuro, 0)} 100%)`,
      }),
    ];

    // 2 · Capa centralizada: filete de moldura fino, tudo no eixo central, como capa de revista.
    if (c.comp === 2) {
      const inset = story ? 40 : 32;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: escuro },
        img(c.a.photo, W, H, { position: "absolute", left: 0, top: 0 }),
        ...gradientes(story ? 0.58 : 0.68),
        div({
          position: "absolute", left: inset, top: inset, width: W - 2 * inset, height: H - 2 * inset,
          border: `1px solid ${rgba(ensureContrast(s.paleta.destaque, escuro), 0.6)}`,
        }),
        div({ position: "absolute", left: 0, top, width: W, justifyContent: "center" }, logoSobreFoto(escuro, logoBlock(c, story ? 70 : 56, W * 0.56, fundoDaLogoNaFoto(escuro)))),
        s.badge && div({ position: "absolute", right: P + 8, top: story ? top + 190 : top + 150 }, badgeCircle(c, story ? 220 : 170)),
        div(
          { position: "absolute", left: 96, bottom, width: W - 192, justifyContent: "center" },
          textBlock(c, {
            width: W - 192, align: "center", fundo: escuro, titleMax: story ? 90 : 72, titleLines: 3, subSize: story ? 32 : 24,
            ctaH: story ? 80 : 62, handleSize: story ? 28 : 22, gapTitle: 16, gapCta: story ? 40 : 26, filete: true, titleColor: tituloCor,
          }),
        ),
      );
    }

    // 0 · Texto na base (clássica).
    return div(
      { position: "relative", width: W, height: H, backgroundColor: escuro },
      img(c.a.photo, W, H, { position: "absolute", left: 0, top: 0 }),
      ...gradientes(story ? 0.55 : 0.64),
      div(
        { position: "absolute", left: 0, top: top - 18, width: W, justifyContent: "center" },
        logoSobreFoto(escuro, logoBlock(c, story ? 70 : 58, W * 0.62, fundoDaLogoNaFoto(escuro))),
      ),
      s.badge && div(
        { position: "absolute", right: P - 10, top: story ? top + 180 : top + 150 },
        badgeCircle(c, story ? 230 : 190),
      ),
      div(
        { position: "absolute", left: P, bottom, width: W - 2 * P, flexDirection: "column", alignItems: "flex-start" },
        div({ width: 90, height: 3, backgroundColor: s.paleta.destaque, marginBottom: 26 }),
        titleText(c, s.titulo, W - 2 * P, 3, story ? 92 : 80, tituloCor, true, "left"),
        div({ height: 18 }),
        subtitleText(c, s.subtitulo, W - 2 * P, corDoTexto(s, escuro), "left", story ? 34 : 28),
        div(
          { marginTop: story ? 44 : 32, alignItems: "center", width: W - 2 * P, justifyContent: "space-between" },
          ctaPill(c, story ? 84 : 70, "solid", escuro),
          handleText(c, corDoTexto(s, escuro), story ? 30 : 26),
        ),
      ),
    );
  },
};

/** Luxury Frame: moldura metálica dupla e foto em janela nobre (arco ou oval). */
const luxury: LayoutDef = {
  photoBox: (W, H, comp = 0) => {
    if (comp === 2) return H > W ? { w: 660, h: 800 } : { w: 470, h: 640 };
    if (comp === 1 && H > W) return { w: 760, h: 760 };
    return H > W ? { w: 760, h: 740 } : { w: 440, h: 760 };
  },
  build(c) {
    const { s, W, H, story } = c;
    const f = s.paleta.fundo;
    const metal = s.paleta.destaque;
    const frame = (inset: number, width: number, alpha: number) =>
      div({
        position: "absolute", left: inset, top: inset, width: W - 2 * inset, height: H - 2 * inset,
        border: `${width}px solid ${rgba(metal, alpha * 0.75)}`,
      });
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);
    const oval = c.comp === 2;
    const luz = luzDeEstudio(f, W, H);
    // Janela da foto: arco (topo arredondado) ou oval com anel fino externo.
    const janela = oval
      ? div(
          { padding: 12, borderRadius: pw, border: `1px solid ${rgba(metal, 0.45)}` },
          img(c.a.photo, pw, ph, { borderRadius: pw, border: `2px solid ${rgba(metal, 0.85)}`, boxShadow: sombraSuave(f) }),
        )
      : img(c.a.photo, pw, ph, {
          borderTopLeftRadius: pw / 2, borderTopRightRadius: pw / 2,
          border: `2px solid ${rgba(metal, 0.85)}`, boxShadow: sombraSuave(f),
        });
    const tituloCor = corDoTitulo(s, f);
    const textoCor = s.paleta.texto;

    if (story && c.comp === 1) {
      // Espelhado no story: texto em cima, arco ancorado embaixo (a base fica só com a foto).
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f, flexDirection: "column", alignItems: "center" },
        ...luz, frame(34, 2, 0.9), frame(50, 1, 0.45),
        div({ height: 190 }),
        logoBlock(c, 70, W * 0.62, f),
        div({ height: 24 }),
        ornament(c, 280, metal),
        div({ height: 36 }),
        textBlock(c, { width: W - 220, align: "center", fundo: f, titleMax: 78, titleLines: 3, subSize: 30, ctaH: 76, handleSize: 26, gapTitle: 16, gapCta: 32, variant: "outline", titleColor: tituloCor, textColor: textoCor }),
        div(
          { position: "absolute", left: (W - pw) / 2, bottom: 120 },
          janela,
          s.badge && div({ position: "absolute", right: -60, top: 40 }, badgeCircle(c, 200)),
        ),
      );
    }

    if (story) {
      // Pilha centralizada DENTRO da zona segura do story (210 px no topo, 300 px na base): o
      // botão nunca cai na faixa da interface do Instagram, nem com a logo grande.
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f, flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "210px 0 300px" },
        ...luz, frame(34, 2, 0.9), frame(50, 1, 0.45),
        logoBlock(c, 66, W * 0.62, f, 66 * 1.8 * 1.44),
        div({ height: 20 }),
        ornament(c, 280, metal),
        div({ height: 28 }),
        div({ position: "relative" }, janela,
          s.badge && div({ position: "absolute", right: -60, bottom: 40 }, badgeCircle(c, 200))),
        div({ height: 32 }),
        titleText(c, s.titulo, W - 200, 2, semCrescer(s, 80), tituloCor, true, "center"),
        div({ height: 14 }),
        subtitleText(c, s.subtitulo, W - 220, textoCor, "center", semCrescer(s, 30)),
        div({ height: 28 }),
        ctaPill(c, 76, "outline", f, W - 220),
      );
    }

    // Feed: janela de um lado, coluna centralizada do outro (comp 1 espelha).
    const janelaW = oval ? pw + 26 : pw;
    const colW = W - janelaW - 96 - 70 - 40;
    const espelhado = c.comp === 1;
    const foto = div(
      { position: "relative", marginTop: oval ? 40 : 90 },
      janela,
      // Arco: o selo pousa no "ombro" EXTERNO do arco (lado da moldura, longe da coluna com a
      // logo), mordendo a curva — nunca colado na logo, mesmo com ela grande. Na janela oval o
      // selo entra na foto pelo lado da coluna, embaixo (a coluna fica a ≥ 24 px dele).
      s.badge &&
        div(
          {
            position: "absolute",
            ...(oval
              ? { ...(espelhado ? { left: -30 } : { right: -30 }), bottom: 30 }
              : { ...(espelhado ? { right: -24 } : { left: -24 }), top: 24 }),
          },
          badgeCircle(c, 170),
        ),
    );
    const coluna = div(
      { flexDirection: "column", alignItems: "center", width: colW, ...(espelhado ? { marginRight: 40 } : { marginLeft: 40 }) },
      logoBlock(c, 64, colW, f),
      div({ height: 22 }),
      ornament(c, Math.min(260, colW), metal),
      div({ height: 34 }),
      titleText(c, s.titulo, colW, 4, 66, tituloCor, true, "center"),
      div({ height: 18 }),
      subtitleText(c, s.subtitulo, colW, textoCor, "center", 24),
      div({ height: 34 }),
      ctaPill(c, 64, "outline", f, colW),
      div({ height: 22 }),
      handleText(c, textoCor, 22),
    );
    return div(
      { position: "relative", width: W, height: H, backgroundColor: f, alignItems: "center", padding: espelhado ? "0 96px 0 70px" : "0 70px 0 96px" },
      ...luz, frame(28, 2, 0.9), frame(42, 1, 0.45),
      ...(espelhado ? [coluna, foto] : [foto, coluna]),
    );
  },
};

/** Magazine Split: foto ampla + card arredondado (foto no topo ou na base). */
const magazine: LayoutDef = {
  photoBox: (W, H, comp = 0) =>
    comp === 1 ? { w: W, h: H > W ? 1000 : 600 } : { w: W, h: Math.round(H * (H > W ? 0.5 : 0.62)) },
  // O cartão cobre 64 px da foto (embaixo na clássica, em cima na invertida): rosto longe dele.
  focoY: (_W, _H, comp) => (comp === 1 ? 0.56 : 0.42),
  build(c) {
    const { s, W, H, story } = c;
    const f = s.paleta.fundo;
    const { h: ph } = this.photoBox(W, H, c.comp);
    const overlap = 64;
    const cardH = H - ph + overlap;
    const P = story ? 72 : 60;
    const logoH = story ? 66 : 50;
    const cabecalho = div(
      { alignItems: "center", justifyContent: "space-between", width: W - 2 * P },
      badgePill(c, story ? 76 : 62) ?? div({ width: 40, height: 6, backgroundColor: s.paleta.destaque, borderRadius: 6 }),
      // O cartão tem altura fixa — a logo não passa do tamanho padrão (senão o botão e o @ saem
      // pela base da arte no feed, ou entram na faixa da interface no story).
      logoBlock(c, logoH, W * 0.42, f, logoH * 1.8 * 1.44),
    );
    // Feed: o cartão tem altura fixa e já vai justo — o texto pode diminuir, mas não crescer
    // (senão o botão e o @ saem pela base). No story há folga para crescer.
    const tetoTitulo = story ? semCrescer(s, 88) : semCrescer(s, 62);
    const textos = [
      titleText(c, s.titulo, W - 2 * P, story ? 3 : 2, tetoTitulo, s.paleta.titulo, false, "left"),
      div({ height: story ? 24 : 18 }),
      subtitleText(c, s.subtitulo, W - 2 * P, s.paleta.texto, "left", story ? semCrescer(s, 32) : semCrescer(s, 24)),
      div(
        { marginTop: story ? 40 : 22, alignItems: "center", justifyContent: "space-between", width: W - 2 * P },
        ctaPill(c, story ? 80 : 60, "solid", f),
        handleText(c, s.paleta.texto, story ? 28 : 22),
      ),
    ];

    if (c.comp === 1) {
      // Foto na base: o card com a mensagem abre a peça; a foto fecha, sangrando até a borda.
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f },
        img(c.a.photo, W, ph, { position: "absolute", left: 0, bottom: 0 }),
        div(
          {
            position: "absolute", left: 0, top: 0, width: W, height: cardH,
            backgroundColor: f, borderBottomLeftRadius: 56, borderBottomRightRadius: 56,
            backgroundImage: luzDoCartao(f),
            flexDirection: "column", padding: `${story ? 220 : 48}px ${P}px ${story ? 56 : 40}px`,
            boxShadow: sombraSuave(f, 0.8),
          },
          cabecalho,
          div({ height: story ? 34 : 20 }),
          ...textos,
        ),
      );
    }

    return div(
      { position: "relative", width: W, height: H, backgroundColor: f },
      img(c.a.photo, W, ph, { position: "absolute", left: 0, top: 0 }),
      div({
        position: "absolute", left: 0, top: ph - 220, width: W, height: 220,
        backgroundImage: `linear-gradient(180deg, ${rgba(f, 0)} 0%, ${rgba(f, 0.55)} 100%)`,
      }),
      div(
        {
          position: "absolute", left: 0, top: H - cardH, width: W, height: cardH,
          backgroundColor: f, borderTopLeftRadius: 56, borderTopRightRadius: 56,
          backgroundImage: luzDoCartao(f),
          flexDirection: "column", padding: `${story ? 56 : 40}px ${P}px ${story ? 250 : 40}px`,
          boxShadow: `0 -18px 44px -10px ${rgba(mixColors(f, "#000000", 0.75), 0.3)}`,
        },
        cabecalho,
        div({ height: story ? 34 : 20 }),
        ...textos,
      ),
    );
  },
};

/** Minimalist Clean: fundo da marca, foto com sombra suave e detalhes finos. */
const minimal: LayoutDef = {
  photoBox: (W, H, comp = 0) => {
    if (comp === 1) return H > W ? { w: 820, h: 760 } : { w: 480, h: 700 };
    return H > W ? { w: 820, h: 800 } : { w: 780, h: 500 };
  },
  // Olhar um pouco acima do meio da janela (o recorte de faixa busca os olhos: ver olharNaFaixa).
  focoY: (W, H, comp) => (comp === 0 && W >= H ? 0.42 : 0.4),
  build(c) {
    const { s, W, H, story } = c;
    const f = s.paleta.fundo;
    const sup = surfaceColor(s);
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);
    const corner = (left: boolean, topSide: boolean) =>
      div({
        position: "absolute",
        ...(left ? { left: 40 } : { right: 40 }),
        ...(topSide ? { top: 40 } : { bottom: 40 }),
        width: 70, height: 70,
        ...(topSide ? { borderTop: `2px solid ${s.paleta.destaque}` } : { borderBottom: `2px solid ${s.paleta.destaque}` }),
        ...(left ? { borderLeft: `2px solid ${s.paleta.destaque}` } : { borderRight: `2px solid ${s.paleta.destaque}` }),
      });
    const cantos = [corner(true, true), corner(false, true), corner(true, false), corner(false, false)];
    const luz = luzDeEstudio(f, W, H);
    // Foto integrada ao fundo: passe-partout fino na cor da superfície, sombra difusa tingida e
    // um fio do destaque deslocado atrás (moldura editorial), nada de "foto colada".
    const photo = (badgeD: number, badgeOff: number) =>
      div(
        { position: "relative", padding: 8, backgroundColor: rgba(sup, 0.9), borderRadius: 30, boxShadow: sombraSuave(f, 1.1) },
        div({ position: "absolute", left: 22, top: 22, width: pw + 16, height: ph + 16, borderRadius: 30, border: `1px solid ${rgba(s.paleta.destaque, 0.55)}` }),
        img(c.a.photo, pw, ph, { borderRadius: 24 }),
        s.badge && div({ position: "absolute", right: -badgeOff, top: -badgeOff }, badgeCircle(c, badgeD)),
      );

    if (c.comp === 1) {
      if (story) {
        // Tudo num eixo à esquerda: logo, foto, título e chamada.
        const x = (W - (pw + 16)) / 2;
        return div(
          { position: "relative", width: W, height: H, backgroundColor: f, flexDirection: "column", alignItems: "flex-start", padding: `200px ${x}px 0` },
          ...luz, ...cantos,
          logoBlock(c, 66, W * 0.5, f),
          div({ height: 32 }),
          photo(190, 40),
          div({ height: 48 }),
          textBlock(c, { width: pw + 16, align: "left", fundo: f, titleMax: 78, titleLines: 2, subSize: 30, ctaH: 76, handleSize: 26, gapTitle: 18, gapCta: 34, serif: false }),
        );
      }
      // Feed lado a lado: foto à esquerda, coluna de texto alinhada à esquerda.
      const colW = W - 72 - (pw + 16) - 48 - 80;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f, alignItems: "center", padding: "0 80px 0 72px" },
        ...luz, ...cantos,
        photo(150, 46),
        div(
          { flexDirection: "column", alignItems: "flex-start", width: colW, marginLeft: 48 },
          logoBlock(c, 58, colW, f),
          div({ height: 32 }),
          textBlock(c, { width: colW, align: "left", fundo: f, titleMax: 54, titleLines: 4, subSize: 21, ctaH: 54, handleSize: 20, gapTitle: 14, gapCta: 28, serif: false, empilhar: true, filete: true }),
        ),
      );
    }

    return div(
      // Story: a pilha é centralizada DENTRO da zona segura (210 px no topo, 300 px na base).
      { position: "relative", width: W, height: H, backgroundColor: f, flexDirection: "column", alignItems: "center", justifyContent: "center", ...(story ? { padding: "210px 0 300px" } : {}) },
      ...luz, ...cantos,
      // Coluna empilhada de altura fixa — teto da logo para o botão não colar na margem/faixa da UI.
      logoBlock(c, story ? 68 : 58, W * 0.6, f, story ? 68 * 1.8 * 1.44 : 58 * 1.9 * 1.44),
      div({ height: story ? 28 : 22 }),
      photo(story ? 200 : 160, 50),
      div({ height: story ? 40 : 30 }),
      titleText(c, s.titulo, W - (story ? 160 : 180), 2, story ? semCrescer(s, 76) : 54, s.paleta.titulo, false, "center"),
      div({ height: story ? 16 : 12 }),
      div({ width: 60, height: 3, backgroundColor: s.paleta.destaque }),
      div({ height: story ? 16 : 12 }),
      subtitleText(c, s.subtitulo, W - 220, s.paleta.texto, "center", story ? semCrescer(s, 30) : 22),
      div({ height: story ? 32 : 20 }),
      div(
        { alignItems: "center" },
        ctaPill(c, story ? 78 : 54, "solid", f),
        s.handle && div({ width: 28 }),
        handleText(c, s.paleta.texto, story ? 28 : 20),
      ),
    );
  },
};

// ---------------------------------------------------------------------------
// Estilos editoriais de papel claro, tipografia e blocos de cor
// ---------------------------------------------------------------------------

/**
 * Tons do papel off-white do Atelier, derivados da paleta da marca: o papel (o próprio fundo se
 * já for claro, senão um off-white levemente tingido pelo destaque), a tinta (a cor da marca mais
 * escura que lê bem sobre ele), o texto suave e o acento dos fios.
 */
function papelDaMarca(s: DesignSpec): { papel: string; tinta: string; suave: string; acento: string } {
  const papel = s.tema === "claro" ? s.paleta.fundo : mixColors(s.paleta.destaque, "#FBFAF9", 0.9);
  const candidatas = [s.tema === "escuro" ? s.paleta.fundo : "", s.paleta.titulo, s.paleta.texto, s.paleta.destaque].filter(Boolean);
  const tinta =
    candidatas.find((c) => contrastRatio(c, papel) >= 7) ??
    candidatas.find((c) => contrastRatio(c, papel) >= MIN_CONTRAST) ??
    adaptToBackground(s.paleta.titulo, papel, 7);
  const titulo = s.coresExatas.includes("titulo") || contrastRatio(s.paleta.titulo, papel) >= MIN_CONTRAST ? s.paleta.titulo : tinta;
  return {
    papel,
    tinta: titulo,
    suave: s.coresExatas.includes("texto") ? s.paleta.texto : adaptToBackground(mixColors(tinta, papel, 0.28), papel),
    acento: adaptToBackground(s.paleta.destaque, papel, 3),
  };
}

/** Contexto com a paleta trocada (selo, botão e bloco de texto passam a ler sobre o novo fundo). */
function comPaleta(c: Ctx, paleta: Partial<DesignSpec["paleta"]>): Ctx {
  return { ...c, s: { ...c.s, paleta: { ...c.s.paleta, ...paleta } } };
}

/** Fio de passe-partout: retângulo fino deslocado atrás da foto (galeria, não moldura). */
function passePartout(left: number, top: number, w: number, h: number, cor: string): El {
  return div({ position: "absolute", left, top, width: w, height: h, border: `2px solid ${cor}` });
}

/** Atelier: papel off-white, foto em passe-partout e grade tipográfica assimétrica. */
const atelier: LayoutDef = {
  logoSobre: (s) => papelDaMarca(s).papel,
  photoBox: (W, H, comp = 0) => {
    if (comp === 1) return H > W ? { w: 820, h: 820 } : { w: 470, h: 900 };
    return H > W ? { w: 936, h: 1040 } : { w: 952, h: 560 };
  },
  build(c) {
    const { s, W, H, story } = c;
    const t = papelDaMarca(s);
    const ca = comPaleta(c, { fundo: t.papel, titulo: t.tinta, texto: t.suave });
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);
    const fundo = (...kids: Child[]) => div({ position: "relative", width: W, height: H, backgroundColor: t.papel }, ...kids);

    // 1 · Retrato com respiro: foto vertical num lado (feed) ou no eixo (story), passe-partout deslocado.
    if (c.comp === 1) {
      if (story) {
        const left = (W - pw) / 2;
        const top = 400;
        return fundo(
          passePartout(left + 22, top + 22, pw, ph, t.acento),
          img(c.a.photo, pw, ph, { position: "absolute", left, top }),
          // Logo grande não chega na foto: a caixa dela termina ≥ 24 px antes do passe-partout.
          div({ position: "absolute", left: 0, top: 210, width: W, justifyContent: "center" }, logoBlock(ca, 62, W * 0.5, t.papel, top - 210 - 24)),
          s.badge && div({ position: "absolute", right: 80, top: top + ph - 150 }, badgeCircle(ca, 190)),
          div(
            { position: "absolute", left: 120, bottom: 300, width: W - 240, justifyContent: "center" },
            textBlock(ca, { width: W - 240, align: "center", fundo: t.papel, titleMax: 66, titleLines: 2, subSize: 28, ctaH: 70, handleSize: 24, gapTitle: 14, gapCta: 24, variant: "outline" }),
          ),
        );
      }
      const left = W - 64 - pw;
      const colW = left - 18 - 48 - 64;
      return fundo(
        passePartout(left - 18, 64 + 18, pw, ph, t.acento),
        img(c.a.photo, pw, ph, { position: "absolute", left, top: 64 }),
        s.badge && div({ position: "absolute", right: 34, top: 34 }, badgeCircle(ca, 150)),
        div(
          { position: "absolute", left: 64, top: 64, width: colW, height: H - 64 - 56, flexDirection: "column", justifyContent: "space-between" },
          logoBlock(ca, 46, colW, t.papel),
          textBlock(ca, { width: colW, align: "left", fundo: t.papel, titleMax: 58, titleLines: 4, subSize: 21, ctaH: 54, handleSize: 20, gapTitle: 14, gapCta: 28, empilhar: true, filete: true, variant: "outline" }),
        ),
      );
    }

    // 0 · Galeria: foto larga no alto com passe-partout; embaixo, manchete numa coluna larga e
    // marca + chamada numa coluna estreita, separadas por um fio vertical.
    const M = story ? 72 : 64;
    const topFoto = story ? 120 : 64;
    const y0 = topFoto + ph + (story ? 60 : 40);
    const colA = 560;
    const gap = 48;
    const colB = W - 2 * M - colA - gap;
    return fundo(
      passePartout(M + 20, topFoto + 20, pw, ph, t.acento),
      img(c.a.photo, pw, ph, { position: "absolute", left: M, top: topFoto }),
      // Story: o selo morde o canto de BAIXO da foto (no topo ele cairia na faixa da interface).
      s.badge && div({ position: "absolute", right: story ? 40 : 34, top: story ? topFoto + ph - 150 : topFoto - 30 }, badgeCircle(ca, story ? 190 : 150)),
      div(
        { position: "absolute", left: M, top: y0, flexDirection: "column", width: colA },
        titleText(ca, s.titulo, colA, 3, story ? 86 : 64, t.tinta, true, "left"),
        div({ height: story ? 18 : 14 }),
        subtitleText(ca, s.subtitulo, colA, t.suave, "left", story ? 28 : 21),
      ),
      div({ position: "absolute", left: M + colA + gap / 2, top: y0 + 6, width: 1, height: story ? 300 : 236, backgroundColor: rgba(t.acento, 0.7) }),
      div(
        { position: "absolute", left: M + colA + gap, top: y0, flexDirection: "column", alignItems: "flex-start", width: colB },
        logoBlock(ca, story ? 52 : 44, colB, t.papel),
        div({ height: story ? 28 : 20 }),
        ctaPill(ca, story ? 70 : 54, "outline", t.papel, colB),
        div({ height: story ? 18 : 14 }),
        handleText(ca, t.suave, story ? 24 : 19),
      ),
    );
  },
};

/** Tipográfico: a manchete domina a peça; a foto entra como faixa panorâmica. */
const tipografico: LayoutDef = {
  photoBox: (W, H, comp = 0) => {
    if (comp === 1) return H > W ? { w: W, h: 980 } : { w: W, h: 480 };
    return H > W ? { w: W - 144, h: 870 } : { w: W - 128, h: 394 };
  },
  // Faixa panorâmica: o ponto de atenção (olhos) um pouco acima do meio — olhos, nariz e boca na
  // faixa, sem cortar o rosto na altura do nariz.
  // (no feed a faixa é bem larga — mais de 2:1 —, então os olhos sobem para 26%: cabem boca e
  // queixo de um retrato de meio corpo; cortar o alto do cabelo é editorial, cortar a boca não)
  focoY: (W, H, comp) => (H > W ? 0.4 : comp === 1 ? 0.3 : 0.26),
  build(c) {
    const { s, W, H, story } = c;
    const f = s.paleta.fundo;
    const tituloCor = corDoTitulo(s, f);
    const textoCor = corDoTexto(s, f);
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);

    // 1 · Manchete invertida: foto sangrando no alto; embaixo, manchete à esquerda e
    // marca + chamada numa coluna à direita (feed) ou empilhadas (story).
    if (c.comp === 1) {
      if (story) {
        const M = 72;
        return div(
          { position: "relative", width: W, height: H, backgroundColor: f },
          ...luzDeEstudio(f, W, H),
          img(c.a.photo, pw, ph, { position: "absolute", left: 0, top: 0 }),
          s.badge && div({ position: "absolute", right: 64, top: ph - 105 }, badgeCircle(c, 210)),
          div(
            { position: "absolute", left: M, top: ph + 70, width: W - 2 * M - 250, flexDirection: "column", alignItems: "flex-start" },
            logoBlock(c, 52, W * 0.48, f),
          ),
          div(
            { position: "absolute", left: M, bottom: 300, width: W - 2 * M },
            textBlock(c, { width: W - 2 * M, align: "left", fundo: f, titleMax: 84, titleLines: 2, subSize: 30, ctaH: 76, handleSize: 26, gapTitle: 16, gapCta: 30 }),
          ),
        );
      }
      const M = 64;
      const y0 = ph + 120;
      const colA = 580;
      const colB = W - 2 * M - colA - 56;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f },
        ...luzDeEstudio(f, W, H),
        img(c.a.photo, pw, ph, { position: "absolute", left: 0, top: 0 }),
        s.badge && div({ position: "absolute", right: M, top: ph - 75 }, badgeCircle(c, 150)),
        div(
          { position: "absolute", left: M, top: y0, width: colA, flexDirection: "column" },
          div({ width: 72, height: 3, backgroundColor: s.paleta.destaque, marginBottom: 22 }),
          titleText(c, s.titulo, colA, 3, 70, tituloCor, true, "left"),
        ),
        div(
          { position: "absolute", left: M + colA + 56, top: y0, width: colB, flexDirection: "column", alignItems: "flex-start" },
          logoBlock(c, 40, colB, f),
          div({ height: 18 }),
          subtitleText(c, s.subtitulo, colB, textoCor, "left", 19),
          div({ height: 22 }),
          ctaPill(c, 52, "solid", f, colB),
          div({ height: 14 }),
          handleText(c, textoCor, 18),
        ),
      );
    }

    // 0 · Manchete: logo e selo no alto, título gigante, subtítulo + chamada, faixa de foto embaixo.
    const M = story ? 72 : 64;
    const topo = story ? 210 : 56;
    const topoTitulo = story ? 400 : 200;
    const fotoTop = story ? H - 120 - ph : H - 56 - ph;
    const linha = W - 2 * M;
    return div(
      { position: "relative", width: W, height: H, backgroundColor: f },
      ...luzDeEstudio(f, W, H),
      div(
        { position: "absolute", left: M, top: topo, width: linha, alignItems: "center", justifyContent: "space-between" },
        logoBlock(c, story ? 58 : 44, linha * 0.5, f),
        badgePill(c, story ? 70 : 54),
      ),
      div(
        { position: "absolute", left: M, top: topoTitulo, width: linha, flexDirection: "column" },
        titleText(c, s.titulo, linha, 3, story ? 110 : 84, tituloCor, true, "left"),
        div({ height: story ? 26 : 18 }),
        div(
          { width: linha, alignItems: "flex-start", justifyContent: "space-between" },
          div(
            { flexDirection: "column", width: linha - (story ? 380 : 330) - 32 },
            subtitleText(c, s.subtitulo, linha - (story ? 380 : 330) - 32, textoCor, "left", story ? 30 : 22),
            div({ height: 10 }),
            handleText(c, textoCor, story ? 26 : 19),
          ),
          ctaPill(c, story ? 76 : 56, "solid", f, story ? 380 : 330),
        ),
      ),
      img(c.a.photo, pw, ph, { position: "absolute", left: M, top: fotoTop, borderRadius: 28 }),
    );
  },
};

/** Bloco de cor: campos geométricos da paleta, foto atravessando a costura, texto no campo liso. */
/** Campo de cor do Bloco: um tom da marca que se distingue do fundo sem gritar (rosé sobre grafite, p.ex.). */
// No fundo escuro: o destaque clareado com creme (dourado → champanhe, rosé → blush), com um toque
// do fundo para casar — nunca o dourado puro (mostarda) contra verde/grafite.
const campoDe = (s: DesignSpec) =>
  s.tema === "escuro" ? mixColors(mixColors(s.paleta.destaque, "#F6EFE6", 0.38), s.paleta.fundo, 0.08) : s.paleta.destaque;

const bloco: LayoutDef = {
  photoBox: (W, H) => (H > W ? { w: W - 144, h: 760 } : { w: 500, h: 760 }),
  focoY: () => 0.38,
  // A logo fica no campo de cor (no story invertido, no fundo liso).
  logoSobre: (s, comp, story) => (story && comp === 1 ? s.paleta.fundo : campoDe(s)),
  build(c) {
    const { s, W, H, story } = c;
    const f = s.paleta.fundo;
    const campo = campoDe(s);
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);
    const espelhado = c.comp === 1;

    if (story) {
      const M = 72;
      const fotoTop = 420;
      // 0: campo de cor em cima (logo nele), texto no fundo liso embaixo.
      // 1: campo de cor embaixo, com o texto nele; logo no fundo liso em cima.
      const costura = espelhado ? fotoTop + ph - 260 : 900;
      const textoSobre = espelhado ? campo : f;
      const logoSobre = espelhado ? f : campo;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: f },
        ...luzDeEstudio(f, W, H),
        div({ position: "absolute", left: 0, top: espelhado ? costura : 0, width: W, height: espelhado ? H - costura : costura, backgroundColor: campo }),
        ...luzDeEstudio(campo, W, H, { left: 0, top: espelhado ? costura : 0, width: W, height: espelhado ? H - costura : costura }),
        div({ position: "absolute", left: M, top: 210 }, logoBlock(c, 68, W * 0.5, logoSobre)),
        img(c.a.photo, pw, ph, { position: "absolute", left: M, top: fotoTop, boxShadow: sombraSuave(f) }),
        s.badge && div({ position: "absolute", right: 40, top: fotoTop - 90 }, badgeCircle(c, 200)),
        div(
          { position: "absolute", left: M, bottom: 300, width: W - 2 * M },
          textBlock(c, { width: W - 2 * M, align: "left", fundo: textoSobre, titleMax: 80, titleLines: 2, subSize: 30, ctaH: 76, handleSize: 26, gapTitle: 16, gapCta: 30, variant: espelhado ? "outline" : "solid" }),
        ),
      );
    }

    // Feed: campo de cor no alto (logo nele); foto de um lado atravessando a costura; texto do
    // outro lado, inteiro no fundo liso. A composição 1 espelha os lados.
    const M = 64;
    const costura = 520;
    const fotoLeft = espelhado ? M : W - M - pw;
    const colW = W - 2 * M - pw - 40;
    const colLeft = espelhado ? M + pw + 40 : M;
    return div(
      { position: "relative", width: W, height: H, backgroundColor: f },
      ...luzDeEstudio(f, W, H),
      div({ position: "absolute", left: 0, top: 0, width: W, height: costura, backgroundColor: campo }),
      ...luzDeEstudio(campo, W, H, { left: 0, top: 0, width: W, height: costura }),
      div({ position: "absolute", left: colLeft, top: 56 }, logoBlock(c, 60, colW, campo)),
      img(c.a.photo, pw, ph, { position: "absolute", left: fotoLeft, top: 100, boxShadow: sombraSuave(f) }),
      s.badge && div({ position: "absolute", ...(espelhado ? { left: 40 } : { right: 40 }), top: 100 + ph - 110 }, badgeCircle(c, 150)),
      div(
        { position: "absolute", left: colLeft, bottom: 56, width: colW },
        textBlock(c, { width: colW, align: "left", fundo: f, titleMax: 56, titleLines: 4, subSize: 21, ctaH: 54, handleSize: 20, gapTitle: 14, gapCta: 26, empilhar: true, filete: true }),
      ),
    );
  },
};

// ---------------------------------------------------------------------------
// Campanha Pro: pôster promocional de alto impacto (Black Friday, lançamento de formação)
// ---------------------------------------------------------------------------

/**
 * Paleta do Campanha Pro: fundo escuro PROFUNDO ancorado na paleta da marca (ou da data) — o tom
 * mais escuro dela levado quase ao preto, mantendo a matiz —, destaque da marca com brilho, título
 * quase branco aquecido pelo destaque e textos com contraste AA (≥ 4.5:1).
 */
export function paletaDaCampanha(s: Pick<DesignSpec, "paleta"> & { corTituloPedida?: string | null }): { fundo: string; destaque: string; titulo: string; texto: string; numero: string } {
  const p = s.paleta;
  // Fundo: o tom mais escuro da paleta ativa (marca ou data), sem a cor de título que a cliente pediu.
  const cores = [p.fundo, s.corTituloPedida ? null : p.titulo, p.destaque, p.texto].filter((c): c is string => Boolean(c));
  const base = [...cores].sort((a, b) => luminance(a) - luminance(b))[0];
  let fundo = base;
  for (let t = 0.35; luminance(fundo) > 0.035 && t <= 0.95; t += 0.05) fundo = mixColors(base, "#09080B", t);
  // Destaque: o DESTAQUE da paleta ativa (o dourado do "Ônix & Ouro" na Black Friday, o rosé da
  // marca no dia a dia) — nunca a cor secundária; só um destaque acinzentado cede à cor mais viva.
  const vivo = saturacao(p.destaque) >= 0.12 ? p.destaque : [p.titulo, p.texto].sort((a, b) => saturacao(b) - saturacao(a))[0];
  const destaque = adaptarMantendoMatiz(vivo, fundo, 4.6);
  // Título: a cor que a cliente pediu (com contraste garantido no fundo escuro); senão quase branco.
  const titulo = s.corTituloPedida ? adaptarMantendoMatiz(s.corTituloPedida, fundo, 4.6) : mixColors("#FFFFFF", destaque, 0.06);
  const texto = ensureContrast(mixColors("#FFFFFF", fundo, 0.16), fundo);
  const numero = adaptarMantendoMatiz(mixColors(destaque, "#FFFFFF", 0.3), fundo, 7);
  return { fundo, destaque, titulo, texto, numero };
}

function saturacao(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** Ícone SVG limpo (traço único, estilo lucide) como data URI. */
function icone(nome: "calendario" | "relogio" | "estrela" | "trofeu" | "pin", cor: string, tam: number): El {
  const desenho = {
    calendario: "<rect x='3' y='4.5' width='18' height='16' rx='2.5'/><path d='M8 2.5v4M16 2.5v4M3 9.5h18'/>",
    relogio: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3.2 2'/>",
    estrela: "<path d='M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z'/>",
    trofeu: "<path d='M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z'/><path d='M7 6H4.5a2.5 2.5 0 0 0 2.5 4M17 6h2.5a2.5 2.5 0 0 1-2.5 4'/>",
    pin: "<path d='M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z'/><circle cx='12' cy='10' r='2.4'/>",
  }[nome];
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${cor}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'>${desenho}</svg>`;
  return img(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, tam, tam, { flexShrink: 0 });
}

/** Selo "%" translúcido (desenho, não texto) para os cantos livres de um pôster de desconto. */
function seloPorcento(cor: string, tam: number, pos: Style): El {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' fill='none' stroke='${cor}' stroke-width='3.2'><circle cx='30' cy='28' r='15'/><circle cx='70' cy='72' r='15'/><path d='M78 14 22 86' stroke-linecap='round'/></svg>`;
  return img(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, tam, tam, { position: "absolute", ...pos });
}

/** Marcações discretas de campanha: cantoneiras finas nos 4 cantos (registro de pôster). */
function cantoneiras(W: number, H: number, cor: string, inset: number, braco: number): El[] {
  const linha = (pos: Style, w: number, hgt: number) => div({ position: "absolute", width: w, height: hgt, backgroundColor: rgba(cor, 0.55), ...pos });
  const out: El[] = [];
  for (const [v, hz] of [["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]] as const) {
    out.push(linha({ [v]: inset, [hz]: inset }, braco, 2), linha({ [v]: inset, [hz]: inset }, 2, braco));
  }
  return out;
}

/** Eixo da vitrine: à esquerda (Palco Lateral, Manchete Topo) ou à direita (Palco Invertido). */
type Eixo = "esq" | "dir";

/** Título de impacto (Anton, caixa alta) que cabe em até N linhas na coluna. */
function tituloDisplay(texto: string, largura: number, linhas: number, max: number, min: number, cor: string, escala: number, eixo: Eixo = "esq"): El {
  const t = texto.toLocaleUpperCase("pt-BR");
  const size = fitSize(t, largura, linhas, Math.round(max * escala), min, "display400", 1);
  // Respiro embaixo do tamanho da descendente (cedilha do Ç, vírgula): nunca encosta no subtítulo.
  return div({ width: largura, flexShrink: 0, justifyContent: eixo === "dir" ? "flex-end" : "flex-start", textAlign: eixo === "dir" ? "right" : "left", fontFamily: "Anton", fontWeight: 400, fontSize: size, lineHeight: 1.02, letterSpacing: 1, color: cor, paddingBottom: Math.round(size * 0.22) }, t);
}

/**
 * Complemento curto em script elegante ("das Formações", "Advanced Brow"), numa linha. Segue o
 * "aumenta o texto" (escalaTexto) e o ajuste só do nome do curso (escalaScript), com teto na largura
 * da coluna e respiro vertical proporcional (as hastes da letra cursiva não encostam na manchete).
 */
function tituloScript(texto: string, largura: number, max: number, cor: string, escala = 1, eixo: Eixo = "esq"): El {
  const size = fitSize(texto, largura, 1, Math.round(max * escala), 34, "script400", 0);
  const respiro = escala > 1 ? Math.round(size * 0.06) : 0;
  return div({ width: largura, flexShrink: 0, justifyContent: eixo === "dir" ? "flex-end" : "flex-start", textAlign: eixo === "dir" ? "right" : "left", fontFamily: "GreatVibes", fontWeight: 400, fontSize: size, lineHeight: 1.22, color: cor, paddingTop: respiro, paddingBottom: respiro }, texto);
}

/** Escala do nome do curso: o "aumenta o texto" geral × o ajuste só do script. */
const escalaDoScript = (s: DesignSpec) => (s.escalaTexto ?? 1) * (s.escalaScript ?? 1);

/** Card de oferta: borda luminosa fina, fundo translúcido escuro e o número gigante. */
function cardDeOferta(o: { nome: string; numero: string; complemento: string }, largura: number, numMax: number, cp: ReturnType<typeof paletaDaCampanha>, eixo: Eixo = "esq"): El {
  const pad = Math.round(numMax * 0.3);
  const interno = largura - 2 * pad - 4;
  const complemento = o.complemento;
  // Número e complemento lado a lado quando cabem; senão o complemento desce.
  const numSize = fitSize(o.numero, interno * (complemento ? 0.56 : 1), 1, numMax, 34, "display400", 1);
  const larguraNum = textWidthEm(o.numero, "display400") * numSize + o.numero.length;
  const ladoALado = complemento && interno - larguraNum - 16 >= 120;
  const compW = ladoALado ? interno - larguraNum - 16 : interno;
  const compSize = complemento ? fitSize(complemento, compW, 2, Math.round(numMax * 0.3), 13, "sans800", 2) : 0;
  const dir = eixo === "dir";
  return div(
    {
      width: largura,
      flexDirection: "column",
      alignItems: dir ? "flex-end" : "flex-start",
      padding: `${Math.round(pad * 0.75)}px ${pad}px`,
      borderRadius: 22,
      border: `1.5px solid ${rgba(cp.destaque, 0.85)}`,
      backgroundColor: rgba(mixColors(cp.fundo, "#FFFFFF", 0.07), 0.74),
      // Brilho interno suave vindo do canto (o card parece aceso por dentro) + halo fino por fora.
      backgroundImage: `radial-gradient(ellipse at ${dir ? 88 : 12}% 0%, ${rgba(cp.destaque, 0.2)} 0%, ${rgba(cp.destaque, 0)} 62%)`,
      boxShadow: `0 0 30px ${rgba(cp.destaque, 0.32)}`,
      flexShrink: 0,
    },
    o.nome && div({ ...SANS, fontWeight: 700, fontSize: Math.max(14, Math.round(numMax * 0.2)), letterSpacing: 3, color: cp.texto, marginBottom: 4 }, o.nome),
    div(
      // A leitura continua "50% DE DESCONTO" também no Palco Invertido (só o alinhamento vai para a direita).
      { flexDirection: ladoALado ? "row" : "column", justifyContent: dir ? "flex-end" : "flex-start", alignItems: ladoALado ? "center" : dir ? "flex-end" : "flex-start" },
      // Número gigante com realce: luz da cor de destaque em volta dos algarismos.
      div({ fontFamily: "Anton", fontWeight: 400, fontSize: numSize, lineHeight: 1.05, color: cp.numero, letterSpacing: 1, flexShrink: 0, textShadow: `0 0 ${Math.round(numSize * 0.3)}px ${rgba(cp.destaque, 0.55)}` }, o.numero),
      complemento && div({ ...(ladoALado ? {} : { width: compW }), maxWidth: compW, marginLeft: ladoALado ? 16 : 0, textAlign: dir ? "right" : "left", ...SANS, fontWeight: 800, fontSize: compSize, lineHeight: 1.15, letterSpacing: 2, color: cp.titulo }, complemento),
    ),
  );
}

/** Blocos opcionais (modalidade, agenda, local, urgência): só os que a cliente citou. */
function blocosOpcionais(c: Ctx, largura: number, cp: ReturnType<typeof paletaDaCampanha>, escala: number, eixo: Eixo = "esq"): El[] {
  const k = c.s.campanha;
  if (!k) return [];
  const dir = eixo === "dir";
  const out: El[] = [];
  const fs = Math.round(20 * escala);
  // Ícone e texto: espelhados no Palco Invertido (o ícone encosta na margem direita).
  const linha = (icon: El, texto: El) => div({ alignItems: "center", flexShrink: 0, flexDirection: dir ? "row-reverse" : "row" }, icon, texto);
  const gap = (px: number): Style => (dir ? { marginRight: px } : { marginLeft: px });
  if (k.modalidade) {
    out.push(div(
      { alignItems: "center", flexDirection: dir ? "row-reverse" : "row", height: Math.round(48 * escala), padding: `0 ${Math.round(20 * escala)}px`, borderRadius: 999, border: `1.5px solid ${rgba(cp.destaque, 0.85)}`, backgroundColor: rgba(cp.destaque, 0.1), flexShrink: 0 },
      icone("estrela", cp.destaque, Math.round(21 * escala)),
      div({ ...gap(10), ...SANS, fontWeight: 700, fontSize: fitSize(k.modalidade.toLocaleUpperCase("pt-BR"), largura - 80, 1, fs, 12, "sans800", 2), letterSpacing: 2, color: cp.titulo }, k.modalidade.toLocaleUpperCase("pt-BR")),
    ));
  }
  const textoDeLinha = (t: string) => div({ ...gap(12), maxWidth: largura - 44, justifyContent: dir ? "flex-end" : "flex-start", textAlign: dir ? "right" : "left", ...SANS, fontWeight: 600, fontSize: fitSize(t, largura - 44, 1, Math.round(22 * escala), 14, "sans500", 0.5), color: cp.texto }, t);
  if (k.agenda) out.push(linha(icone("calendario", cp.destaque, Math.round(27 * escala)), textoDeLinha(k.agenda)));
  if (k.local) {
    const horario = /\d{1,2}\s*h|\d{1,2}:\d{2}|hor[aá]rio/i.test(k.local);
    out.push(linha(icone(horario ? "relogio" : "pin", cp.destaque, Math.round(27 * escala)), textoDeLinha(k.local)));
  }
  if (k.urgencia) {
    out.push(div(
      {
        width: largura, alignItems: "center", flexDirection: dir ? "row-reverse" : "row", padding: `${Math.round(13 * escala)}px ${Math.round(18 * escala)}px`, flexShrink: 0,
        backgroundImage: `linear-gradient(${dir ? 270 : 90}deg, ${rgba(cp.destaque, 0.24)} 0%, ${rgba(cp.destaque, 0.06)} 100%)`,
        ...(dir ? { borderRight: `4px solid ${cp.destaque}` } : { borderLeft: `4px solid ${cp.destaque}` }), borderRadius: 10,
      },
      icone("relogio", cp.titulo, Math.round(25 * escala)),
      div({ ...gap(12), ...SANS, fontWeight: 800, fontSize: fitSize(k.urgencia.toLocaleUpperCase("pt-BR"), largura - 90, 1, fs, 13, "sans800", 2), letterSpacing: 2, color: cp.titulo }, k.urgencia.toLocaleUpperCase("pt-BR")),
    ));
  }
  return out;
}

/**
 * Bônus/diferencial em faixa elegante (troféu): "Inclui apostila e certificado". Frase longa
 * ("Certificado, apostila, todo material incluso") quebra em até 2 linhas curtas — nunca corta palavra.
 */
function faixaBonus(texto: string, largura: number, cp: ReturnType<typeof paletaDaCampanha>, escala: number, eixo: Eixo = "esq"): El {
  const t = texto.toLocaleUpperCase("pt-BR");
  const dir = eixo === "dir";
  const larguraTexto = largura - Math.round(84 * escala);
  const ideal = Math.round(19 * escala);
  const umaLinha = fitSize(t, larguraTexto, 1, ideal, 11, "sans800", 2);
  const duas = umaLinha < Math.round(ideal * 0.84);
  const size = duas ? fitSize(t, larguraTexto, 2, ideal, 12, "sans800", 2) : umaLinha;
  return div(
    {
      width: largura, alignItems: "center", flexDirection: dir ? "row-reverse" : "row", flexShrink: 0,
      padding: `${Math.round((duas ? 12 : 14) * escala)}px ${Math.round(20 * escala)}px`, borderRadius: duas ? 22 : 999,
      border: `1px solid ${rgba(cp.destaque, 0.6)}`,
      backgroundImage: `linear-gradient(${dir ? 270 : 90}deg, ${rgba(cp.destaque, 0.22)} 0%, ${rgba(cp.destaque, 0.05)} 70%, ${rgba(cp.destaque, 0)} 100%)`,
    },
    icone("trofeu", cp.destaque, Math.round(25 * escala)),
    div({ ...(dir ? { marginRight: 14 } : { marginLeft: 14 }), width: larguraTexto, justifyContent: dir ? "flex-end" : "flex-start", textAlign: dir ? "right" : "left", ...SANS, fontWeight: 700, fontSize: size, lineHeight: 1.25, letterSpacing: 2, color: cp.titulo }, t),
  );
}

/** Story com foto recortada: a pessoa termina nesta fração da janela (o texto entra abaixo, longe dos rostos). */
export const CAMPANHA_STORY_CORTE = 0.8;

/** Composição do Campanha Pro: 0 Palco Lateral · 1 Manchete Topo · 2 Palco Invertido. */
const compCampanha = (comp: number | undefined) => (comp === 1 || comp === 2 ? comp : 0);

/**
 * Janela da foto por composição: Palco Lateral (direita, altura toda), Manchete Topo (canto inferior
 * direito, abaixo da manchete) e Palco Invertido (esquerda). No story a foto ocupa o alto (0 e 2) ou
 * o canto inferior direito (1).
 */
function janelaDaCampanha(W: number, H: number, comp: number): { w: number; h: number; left: number; top: number } {
  const c = compCampanha(comp);
  if (H > W) {
    if (c === 1) return { w: 660, h: H - 620, left: W - 660, top: 620 };
    return { w: W, h: 1240, left: 0, top: 0 };
  }
  if (c === 1) return { w: 560, h: H - 330, left: W - 560, top: 330 };
  if (c === 2) return { w: 640, h: H, left: 0, top: 0 };
  return { w: 640, h: H, left: W - 640, top: 0 };
}

/** Como a foto recortada entra na janela de cada composição (art.ts → prepareCutout). */
export function recorteDaCampanha(spec: Pick<DesignSpec, "width" | "height" | "composicao">): { larguraMax: number; alturaMax?: number; alinhar: "direita" | "esquerda" } {
  const story = spec.height > spec.width;
  const c = compCampanha(spec.composicao);
  if (c === 1) return { larguraMax: story ? 0.86 : 0.92, alinhar: "direita" };
  const alinhar = c === 2 ? "esquerda" : "direita";
  return story ? { larguraMax: 0.82, alturaMax: CAMPANHA_STORY_CORTE, alinhar } : { larguraMax: 0.8, alinhar };
}

const campanha: LayoutDef = {
  photoBox: (W, H, comp = 0) => {
    const j = janelaDaCampanha(W, H, comp);
    return { w: j.w, h: j.h };
  },
  focoY: (W, H, comp) => (compCampanha(comp) === 1 && W >= H ? 0.28 : 0.3),
  logoSobre: (s) => paletaDaCampanha(s).fundo,
  build(c) {
    const { s, W, H, story } = c;
    const comp = compCampanha(c.comp);
    const eixo: Eixo = comp === 2 ? "dir" : "esq";
    const dir = eixo === "dir";
    const cp = paletaDaCampanha(s);
    const k = s.campanha ?? { kicker: null, titulo: null, tituloScript: null, ofertas: [], modalidade: null, agenda: null, urgencia: null, bonus: null, local: null };
    const jan = janelaDaCampanha(W, H, comp);
    const { w: pw, h: ph } = jan;
    const recorte = s.fotoSemFundo;
    const nBlocos = [k.modalidade, k.agenda, k.urgencia, k.local, k.bonus].filter(Boolean).length;
    const densidade = k.ofertas.length + nBlocos + (k.tituloScript ? 1 : 0);
    // Vitrine completa (5+ peças) fica mais compacta; 2–3 peças ganham respiro e tamanho.
    const escalaBloco = densidade >= 7 ? 0.82 : densidade >= 5 ? 0.9 : 1;
    const porcento = k.ofertas.some((o) => /%/.test(o.numero));
    const ctx: Ctx = { ...c, s: { ...s, paleta: { ...s.paleta, fundo: cp.fundo, destaque: cp.destaque, titulo: cp.titulo, texto: cp.texto } } };

    // Fundo: escuro profundo + brilho radial na cor de destaque atrás da pessoa + luz baixa no canto.
    // Com foto recortada o brilho fica ATRÁS da pessoa; com foto comum ele passa por cima da foto e
    // da fusão (mais suave), para não deixar costura entre o fundo iluminado e a borda da foto.
    const focoDoBrilho = story ? ["62% 30%", "72% 72%", "38% 30%"][comp] : ["74% 40%", "76% 68%", "26% 40%"][comp];
    const brilho = (forca: number) => [
      div({
        position: "absolute", left: 0, top: 0, width: W, height: H,
        backgroundImage: `radial-gradient(ellipse at ${focoDoBrilho}, ${rgba(cp.destaque, 0.42 * forca)} 0%, ${rgba(cp.destaque, 0)} ${story ? 58 : 56}%)`,
      }),
      div({
        position: "absolute", left: 0, top: 0, width: W, height: H,
        backgroundImage: `radial-gradient(ellipse at ${dir ? 94 : 6}% 100%, ${rgba(cp.destaque, 0.16)} 0%, ${rgba(cp.destaque, 0)} 46%)`,
      }),
    ];
    // Selos "%" translúcidos bem discretos nos cantos livres (só em pôster de desconto %).
    const selos = !porcento
      ? []
      : story
        ? comp === 1
          ? [seloPorcento(rgba(cp.destaque, 0.12), 240, { right: -40, top: 660 })]
          : [seloPorcento(rgba(cp.destaque, 0.12), 280, { [dir ? "left" : "right"]: -50, top: 600 }), seloPorcento(rgba(cp.destaque, 0.08), 150, { [dir ? "right" : "left"]: 30, top: 560 })]
        : comp === 1
          ? [seloPorcento(rgba(cp.destaque, 0.12), 230, { right: -70, top: -70 })]
          : [seloPorcento(rgba(cp.destaque, 0.12), 260, { [dir ? "left" : "right"]: -30, top: 24 })];
    const fundoBase = [div({ position: "absolute", left: 0, top: 0, width: W, height: H, backgroundColor: cp.fundo }), ...(recorte ? brilho(1) : []), ...selos];
    const marcas = [
      ...(recorte ? [] : brilho(0.45)),
      // Story com a logo sobre a foto (0 e 2): véu escuro largo atrás dela (leitura sem caixa dura).
      ...(story && comp !== 1 ? [div({ position: "absolute", left: 0, top: 0, width: W, height: 640, backgroundImage: `radial-gradient(ellipse at ${dir ? 80 : 20}% 42%, ${rgba(cp.fundo, 0.9)} 0%, ${rgba(cp.fundo, 0.55)} 30%, ${rgba(cp.fundo, 0)} 62%)` })] : []),
      ...cantoneiras(W, H, cp.destaque, story ? 40 : 28, story ? 44 : 34),
    ];
    // Nome do card que só repete o subtítulo/título já na arte: sai (sem eco).
    // Título que já traz o complemento do script ("BLACK FRIDAY DAS FORMAÇÕES" + "das Formações"): o pôster
    // mostra só "BLACK FRIDAY" em letra de impacto e o complemento em script (sem repetir).
    const palavrasTitulo = s.titulo.split(/\s+/);
    const nScript = k.tituloScript ? k.tituloScript.split(/\s+/).length : 0;
    const tituloPoster = k.titulo ?? (nScript && palavrasTitulo.length > nScript && normalizeText(palavrasTitulo.slice(-nScript).join(" ")) === normalizeText(k.tituloScript ?? "")
      ? palavrasTitulo.slice(0, -nScript).join(" ")
      : s.titulo);
    const naArte = normalizeText(`${s.titulo} ${k.tituloScript ? "" : s.subtitulo}`);
    const ofertas = k.ofertas.map((o) => (o.nome && naArte.includes(normalizeText(o.nome)) ? { ...o, nome: "" } : o));
    const kickerTexto = k.kicker && !normalizeText(s.titulo).includes(normalizeText(k.kicker)) ? k.kicker : null;

    // Foto: recortada (PNG com brilho de contorno já aplicado) ou comum com fusão suave nas bordas.
    const fl = jan.left, ft = jan.top;
    const g = (x: number, y: number, w: number, h: number, ang: number, paradas: string) =>
      div({ position: "absolute", left: x, top: y, width: w, height: h, backgroundImage: `linear-gradient(${ang}deg, ${paradas})` });
    const some = (a: number) => rgba(cp.fundo, a);
    let fusao: El[];
    if (recorte) {
      // O recorte do story (0 e 2) some sozinho na base (prepareCutout); no Manchete Topo e no feed, base esfumada.
      fusao = story && comp !== 1 ? [] : [g(fl, ft + ph - (story ? 260 : 140), pw, story ? 260 : 140, 180, `${some(0)} 0%, ${some(story ? 0.8 : 0.7)} 100%`)];
    } else if (story && comp === 1) {
      fusao = [
        g(fl, ft, Math.round(pw * 0.55), ph, 90, `${cp.fundo} 0%, ${some(0.75)} 30%, ${some(0)} 100%`),
        g(fl, ft, pw, 300, 180, `${cp.fundo} 0%, ${some(0.6)} 40%, ${some(0)} 100%`),
        g(fl, ft + ph - 320, pw, 320, 180, `${some(0)} 0%, ${some(0.85)} 100%`),
      ];
    } else if (story) {
      fusao = [
        g(0, ph - 520, W, 520, 180, `${some(0)} 0%, ${some(0.86)} 62%, ${cp.fundo} 100%`),
        g(0, 0, W, 420, 180, `${some(0.78)} 0%, ${some(0)} 100%`),
        dir ? g(W - 420, 0, 420, ph, 270, `${some(0.7)} 0%, ${some(0)} 100%`) : g(0, 0, 420, ph, 90, `${some(0.7)} 0%, ${some(0)} 100%`),
      ];
    } else if (comp === 1) {
      fusao = [
        g(fl, ft, Math.round(pw * 0.5), ph, 90, `${cp.fundo} 0%, ${some(0.75)} 30%, ${some(0)} 100%`),
        g(fl, ft, pw, 200, 180, `${cp.fundo} 0%, ${some(0.55)} 40%, ${some(0)} 100%`),
        g(fl, ft + ph - 220, pw, 220, 180, `${some(0)} 0%, ${some(0.85)} 100%`),
        g(fl + pw - 120, ft, 120, ph, 270, `${some(0.55)} 0%, ${some(0)} 100%`),
      ];
    } else {
      // Palco Lateral (foto à direita) e Palco Invertido (à esquerda): a borda voltada para o texto funde no fundo.
      const borda = Math.round(pw * 0.55);
      fusao = [
        dir ? g(fl + pw - borda, 0, borda, H, 270, `${cp.fundo} 0%, ${some(0.75)} 30%, ${some(0)} 100%`) : g(fl, 0, borda, H, 90, `${cp.fundo} 0%, ${some(0.75)} 30%, ${some(0)} 100%`),
        g(fl, H - 260, pw, 260, 180, `${some(0)} 0%, ${some(0.85)} 100%`),
        g(fl, 0, pw, 180, 180, `${some(0.6)} 0%, ${some(0)} 100%`),
        dir ? g(fl, 0, 140, H, 90, `${some(0.55)} 0%, ${some(0)} 100%`) : g(fl + pw - 140, 0, 140, H, 270, `${some(0.55)} 0%, ${some(0)} 100%`),
      ];
    }
    const foto = [img(c.a.photo, pw, ph, { position: "absolute", left: fl, top: ft }), ...fusao];

    const kicker = kickerTexto && div(
      { alignItems: "center", flexDirection: dir ? "row-reverse" : "row", flexShrink: 0 },
      div({ width: 34, height: 2, backgroundColor: cp.destaque, ...(dir ? { marginLeft: 12 } : { marginRight: 12 }) }),
      div({ ...SANS, fontWeight: 700, fontSize: story ? 22 : 16, letterSpacing: 5, color: cp.destaque }, kickerTexto),
    );
    const cta = (larg: number) => div(
      { flexDirection: "column", alignItems: dir ? "flex-end" : "flex-start", flexShrink: 0 },
      ctaPill(ctx, story ? 74 : 54, "solid", cp.fundo, larg),
      div({ height: story ? 14 : 10 }),
      handleText(ctx, cp.texto, story ? 24 : 18),
    );
    const subtitulo = (larg: number, size: number) => subtitleText(ctx, s.subtitulo, larg, cp.texto, dir ? "right" : "left", size);
    const alinhar = dir ? "flex-end" : "flex-start";
    const pilha = (itens: (El | null | false)[], gapPx: number, primeiro: number) =>
      itens.filter(Boolean).flatMap((b, i) => [div({ height: i ? gapPx : primeiro }), b as El]);

    // -------------------------------------------------------------------------------------------
    // Manchete Topo: manchete + nome do curso em largura cheia no alto; cards e blocos à esquerda,
    // abaixo do cabeçalho; a profissional no canto inferior direito.
    // -------------------------------------------------------------------------------------------
    if (comp === 1) {
      const M = story ? 72 : 64;
      const larg = W - 2 * M;
      const col = story ? 420 : 430;
      const tMax = story ? (densidade >= 6 ? 150 : 168) : densidade >= 6 ? 108 : 120;
      const tUma = fitSize(tituloPoster.toLocaleUpperCase("pt-BR"), larg, 1, Math.round(tMax * s.escalaTexto), 40, "display400", 1);
      // Manchete longa demais para 1 linha: 2 linhas menores (o cabeçalho nunca desce até a foto).
      const titulo = tUma >= (story ? 96 : 72)
        ? tituloDisplay(tituloPoster, larg, 1, tMax, 40, cp.titulo, s.escalaTexto)
        : tituloDisplay(tituloPoster, larg, 2, story ? 100 : 72, 40, cp.titulo, 1);
      const duas = ofertas.length === 2;
      const escala = story ? 1.2 * Math.max(escalaBloco, 0.9) : escalaBloco * (densidade >= 5 ? 0.92 : 1);
      const numMax = story ? (duas ? (nBlocos >= 3 ? 60 : 68) : 84) : duas ? (nBlocos >= 3 ? 40 : 46) : nBlocos >= 3 ? 58 : 68;
      const gap = story ? (densidade >= 6 ? 14 : 18) : densidade >= 6 ? 8 : 11;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: cp.fundo },
        ...fundoBase,
        ...foto,
        ...marcas,
        div(
          { position: "absolute", left: M, top: story ? 220 : 48, bottom: story ? 300 : 48, width: larg, flexDirection: "column" },
          div(
            { flexDirection: "column", alignItems: "flex-start", flexShrink: 0 },
            div({ alignItems: "center" }, logoBlock(ctx, story ? 46 : 34, story ? W * 0.46 : 280, cp.fundo), kicker && div({ width: 24 }), kicker),
            div({ height: story ? 22 : 12 }),
            titulo,
            k.tituloScript ? tituloScript(k.tituloScript, Math.round(larg * 0.62), story ? 96 : 64, cp.destaque, escalaDoScript(s)) : subtitulo(Math.round(larg * 0.62), story ? 28 : 19),
          ),
          div(
            { width: col, flexGrow: 1, flexDirection: "column", justifyContent: "space-between", marginTop: story ? 30 : 14 },
            div(
              { flexDirection: "column", alignItems: "flex-start", flexShrink: 0 },
              ...pilha(ofertas.map((o) => cardDeOferta(o, col, numMax, cp)), gap, 0),
              ...pilha(blocosOpcionais(ctx, col, cp, escala), gap, ofertas.length ? gap + 4 : 0),
            ),
            div(
              { flexDirection: "column", alignItems: "flex-start", flexShrink: 0 },
              k.bonus && faixaBonus(k.bonus, col, cp, escala),
              k.bonus && div({ height: story ? 22 : 12 }),
              cta(col),
            ),
          ),
        ),
      );
    }

    // -------------------------------------------------------------------------------------------
    // Palco Lateral (0) e Palco Invertido (2) — story: a foto no alto, a vitrine na base.
    // -------------------------------------------------------------------------------------------
    if (story) {
      const M = 72;
      const larg = W - 2 * M;
      const duas = ofertas.length === 2;
      const tituloMax = densidade >= 6 ? 100 : densidade >= 4 ? 110 : 140;
      // Vitrine cheia: as 2 ofertas lado a lado (o texto não sobe até o rosto); senão empilhadas.
      const ladoALado = duas && densidade >= 5;
      const cards = ofertas.length
        ? div(
            { width: larg, flexDirection: ladoALado ? "row" : "column", justifyContent: "space-between", flexShrink: 0 },
            ...ofertas.flatMap((o, i) => [i && !ladoALado ? div({ height: 16 }) : null, cardDeOferta(o, ladoALado ? Math.floor((larg - 20) / 2) : larg, ladoALado ? 72 : duas ? (nBlocos >= 2 ? 70 : 80) : 96, cp, eixo)]),
          )
        : null;
      // No story a vitrine cheia continua legível no celular (encolhe menos que no feed).
      const escalaStory = 1.3 * Math.max(escalaBloco, 0.92);
      const blocos = blocosOpcionais(ctx, larg, cp, escalaStory, eixo);
      const bonus = k.bonus ? faixaBonus(k.bonus, larg, cp, escalaStory, eixo) : null;
      return div(
        { position: "relative", width: W, height: H, backgroundColor: cp.fundo },
        ...fundoBase,
        ...foto,
        ...marcas,
        div({ position: "absolute", [dir ? "right" : "left"]: M, top: 220, flexDirection: "column", alignItems: alinhar }, logoBlock(ctx, 46, W * 0.46, cp.fundo)),
        div(
          { position: "absolute", left: M, bottom: 300, width: larg, flexDirection: "column", alignItems: alinhar },
          kicker,
          kicker && div({ height: 14 }),
          tituloDisplay(tituloPoster, larg, 2, tituloMax, 64, cp.titulo, s.escalaTexto, eixo),
          k.tituloScript ? tituloScript(k.tituloScript, larg, 92, cp.destaque, escalaDoScript(s), eixo) : subtitulo(larg, 28),
          cards && div({ height: 26 }),
          cards,
          ...blocos.flatMap((b) => [div({ height: densidade >= 6 ? 14 : 18 }), b]),
          bonus && div({ height: 22 }),
          bonus,
          div({ height: 30 }),
          cta(larg),
        ),
      );
    }

    // Feed: coluna da vitrine (logo no alto; título, script, cards e blocos no meio; botão na base) do
    // lado oposto à foto — à esquerda no Palco Lateral, à direita no Palco Invertido.
    const M = 64;
    const larg = dir ? 480 : 500;
    const tituloMax = densidade >= 7 ? 80 : densidade >= 5 ? 88 : densidade >= 3 ? 100 : 124;
    const numMax = ofertas.length === 2 ? (nBlocos >= 4 ? 44 : nBlocos >= 2 ? 50 : 58) : nBlocos >= 4 ? 66 : 80;
    const gapBloco = densidade >= 7 ? 9 : 12;
    return div(
      { position: "relative", width: W, height: H, backgroundColor: cp.fundo },
      ...fundoBase,
      ...foto,
      ...marcas,
      div(
        { position: "absolute", left: dir ? W - M - larg : M, top: 52, bottom: 52, width: larg, flexDirection: "column", justifyContent: "space-between" },
        div(
          { flexDirection: "column", alignItems: alinhar, flexShrink: 0 },
          logoBlock(ctx, 36, 300, cp.fundo),
          kicker && div({ height: 12 }),
          kicker,
        ),
        div(
          { flexDirection: "column", alignItems: alinhar, flexShrink: 0 },
          tituloDisplay(tituloPoster, larg, 2, tituloMax, 52, cp.titulo, s.escalaTexto, eixo),
          k.tituloScript ? tituloScript(k.tituloScript, larg, densidade >= 5 ? 58 : 70, cp.destaque, escalaDoScript(s), eixo) : div({ height: 8 }),
          !k.tituloScript && subtitulo(larg, 19),
          ...ofertas.flatMap((o, i) => [div({ height: i ? gapBloco : densidade >= 7 ? 16 : 22 }), cardDeOferta(o, larg, numMax, cp, eixo)]),
          ...blocosOpcionais(ctx, larg, cp, escalaBloco, eixo).flatMap((b, i) => [div({ height: i ? gapBloco : densidade >= 7 ? 14 : 20 }), b]),
        ),
        div(
          { flexDirection: "column", alignItems: alinhar, flexShrink: 0 },
          k.bonus && faixaBonus(k.bonus, larg, cp, escalaBloco, eixo),
          k.bonus && div({ height: densidade >= 7 ? 14 : 18 }),
          cta(larg),
        ),
      ),
    );
  },
};

// ---------------------------------------------------------------------------
// Editorial List: post educativo (3 a 5 tópicos) — foto real, título curto e lista numerada
// ---------------------------------------------------------------------------

/** Linhas que o texto ocupa numa largura (mesma quebra do fitSize). */
function linhasDoTexto(text: string, maxWidth: number, size: number, font: FontKey, tracking = 0): number {
  const limit = maxWidth * FIT_SAFETY;
  const space = textWidthEm(" ", font) * size + tracking;
  let lines = 1;
  let line = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const ww = textWidthEm(w, font) * size + [...w].length * tracking;
    if (line === 0) line = ww;
    else if (line + space + ww <= limit) line += space + ww;
    else {
      lines++;
      line = ww;
    }
  }
  return lines;
}

interface MedidasDaLista {
  tituloSize: number;
  tituloLinhas: number;
  itemSize: number;
  numeroSize: number;
  gap: number;
}

/**
 * Tamanhos que fazem título + TODOS os tópicos caberem na altura disponível: o título primeiro (até 3
 * linhas), depois o maior corpo de item em que cada tópico ocupa no máximo 2 linhas e a pilha cabe.
 * Nada é cortado: se não couber nem no mínimo, o espaçamento é que diminui.
 */
function medirLista(s: DesignSpec, itens: string[], largura: number, altura: number, base: { titulo: number; item: number; minItem: number; gap: number }): MedidasDaLista {
  const larguraItem = largura - Math.round(base.item * 2.2);
  const tituloSize = fitSize(s.titulo, largura, 3, Math.round(base.titulo * s.escalaTexto), 26, "serif700", 0.5);
  const tituloLinhas = linhasDoTexto(s.titulo, largura, tituloSize, "serif700", 0.5);
  const alturaTitulo = tituloLinhas * tituloSize * 1.08 + 36;
  for (let size = Math.round(base.item * Math.min(1.12, s.escalaTexto)); size >= base.minItem; size--) {
    const linhas = itens.map((i) => linhasDoTexto(i, larguraItem, size, "sans500", 0.2));
    if (linhas.some((l) => l > 2)) continue;
    const gap = Math.max(10, Math.round(base.gap * (size / base.item)));
    const alturaItens = linhas.reduce((t, l) => t + l * size * 1.32, 0) + gap * 2 * Math.max(0, itens.length - 1);
    if (alturaTitulo + alturaItens <= altura) return { tituloSize, tituloLinhas, itemSize: size, numeroSize: Math.round(size * 1.18), gap };
  }
  const size = base.minItem;
  return { tituloSize, tituloLinhas, itemSize: size, numeroSize: Math.round(size * 1.18), gap: 10 };
}

/** Título + fio + tópicos numerados (número serifado no acento, texto na tinta, fio fino entre eles). */
function blocoDaLista(c: Ctx, t: ReturnType<typeof papelDaMarca>, largura: number, m: MedidasDaLista, align: "left" | "center"): El {
  const { s } = c;
  const larguraNumero = Math.round(m.itemSize * 2.2);
  const itens = s.itens.length ? s.itens : [s.subtitulo];
  return div(
    { flexDirection: "column", width: largura, alignItems: align === "center" ? "center" : "flex-start" },
    div(
      { width: largura, justifyContent: align === "center" ? "center" : "flex-start", textAlign: align, fontSize: m.tituloSize, lineHeight: 1.08, color: corDoTitulo(s, t.papel), letterSpacing: 0.5, ...SERIF },
      s.titulo,
    ),
    div({ height: 18 }),
    div({ width: 56, height: 3, backgroundColor: t.acento }),
    div({ height: 18 }),
    ...itens.map((item, i) =>
      div(
        { flexDirection: "column", width: largura },
        i > 0 && div({ height: m.gap }),
        i > 0 && div({ width: largura, height: 1, backgroundColor: rgba(t.acento, 0.35) }),
        i > 0 && div({ height: m.gap }),
        div(
          { width: largura, alignItems: "flex-start" },
          div(
            { width: larguraNumero, flexShrink: 0, fontSize: m.numeroSize, lineHeight: 1.1, color: t.acento, ...SERIF },
            s.itens.length ? String(i + 1).padStart(2, "0") : "—",
          ),
          div(
            { width: largura - larguraNumero, fontSize: m.itemSize, lineHeight: 1.32, color: corDoTexto(s, t.papel), fontWeight: 500, letterSpacing: 0.2, ...SANS },
            item,
          ),
        ),
      ),
    ),
  );
}

const lista: LayoutDef = {
  logoSobre: (s) => papelDaMarca(s).papel,
  photoBox: (W, H) => (H > W ? { w: 936, h: 560 } : { w: 440, h: 800 }),
  // Feed: foto alta e estreita (rosto no terço de cima); story: faixa larga com o assunto no meio.
  focoY: (W, H) => (H > W ? 0.45 : 0.38),
  build(c) {
    const { s, W, H, story } = c;
    const t = papelDaMarca(s);
    const ca = comPaleta(c, { fundo: t.papel, titulo: t.tinta, texto: t.suave });
    const { w: pw, h: ph } = this.photoBox(W, H, c.comp);
    const fundo = (...kids: Child[]) => div({ position: "relative", width: W, height: H, backgroundColor: t.papel }, ...luzDeEstudio(t.papel, W, H), ...kids);

    if (story) {
      // Story: logo no alto (fora da faixa da interface), foto larga com passe-partout, título e
      // tópicos alinhados à esquerda, chamada acima da área do "Enviar mensagem".
      const M = 72;
      const topFoto = 300;
      const largura = W - 2 * M - 24;
      const topTexto = topFoto + ph + 64;
      const alturaRodape = 150;
      const baseRodape = 250;
      const m = medirLista(s, s.itens, largura, H - topTexto - baseRodape - alturaRodape - 24, { titulo: 68, item: 34, minItem: 24, gap: 18 });
      return fundo(
        div({ position: "absolute", left: 0, top: 120, width: W, justifyContent: "center" }, logoBlock(ca, 68, W * 0.55, t.papel, topFoto - 120 - 28)),
        passePartout(M + 20, topFoto + 20, pw, ph, t.acento),
        img(c.a.photo, pw, ph, { position: "absolute", left: M, top: topFoto, ...(c.comp === 1 ? { borderRadius: 28 } : {}) }),
        s.badge && div({ position: "absolute", right: 40, top: topFoto + ph - 140 }, badgeCircle(ca, 180)),
        div({ position: "absolute", left: M + 12, top: topTexto }, blocoDaLista(ca, t, largura, m, "left")),
        div(
          { position: "absolute", left: M + 12, bottom: baseRodape, width: largura, height: alturaRodape, flexDirection: "column", justifyContent: "flex-end", alignItems: "flex-start" },
          ctaPill(ca, 68, "outline", t.papel, largura),
          div({ height: 16 }),
          handleText(ca, t.suave, 24),
        ),
      );
    }

    // Feed: foto num lado (proporção de retrato, com passe-partout) e, embaixo dela, a chamada e o @;
    // no outro lado a logo no alto e título + tópicos ocupando a coluna inteira. Composição 1 = espelhada.
    const M = 64;
    const espelho = c.comp === 1;
    const gapCol = 56;
    const fotoLeft = espelho ? W - M - pw : M;
    const colLeft = espelho ? M : M + pw + gapCol;
    const colW = W - pw - gapCol - 2 * M;
    const topo = 64;
    const alturaLogo = 128;
    const m = medirLista(s, s.itens, colW, H - 2 * topo - alturaLogo - 40, { titulo: 48, item: 24, minItem: 17, gap: 12 });
    return fundo(
      passePartout(fotoLeft + (espelho ? -18 : 18), topo + 18, pw, ph, t.acento),
      img(c.a.photo, pw, ph, { position: "absolute", left: fotoLeft, top: topo }),
      s.badge && div({ position: "absolute", left: espelho ? fotoLeft - 36 : fotoLeft + pw - 114, top: topo - 26 }, badgeCircle(ca, 140)),
      div(
        { position: "absolute", left: fotoLeft, top: topo + ph + 36, width: pw, flexDirection: "column", alignItems: espelho ? "flex-end" : "flex-start" },
        ctaPill(ca, 50, "outline", t.papel, pw),
        div({ height: 12 }),
        handleText(ca, t.suave, 18),
      ),
      div(
        { position: "absolute", left: colLeft, top: topo, width: colW, height: H - 2 * topo, flexDirection: "column" },
        div({ height: alturaLogo, alignItems: "flex-start" }, logoBlock(ca, 44, colW, t.papel, alturaLogo)),
        div({ flexGrow: 1, alignItems: "center" }, blocoDaLista(ca, t, colW, m, "left")),
      ),
    );
  },
};

export const LAYOUTS: Record<DesignSpec["layoutStyle"], LayoutDef> = { editorial, luxury, magazine, minimal, atelier, tipografico, bloco, campanha, lista };

/** Caixa da foto do spec (o sharp recorta exatamente neste tamanho). */
export function photoBoxFor(spec: DesignSpec): { w: number; h: number } {
  return LAYOUTS[spec.layoutStyle].photoBox(spec.width, spec.height, spec.composicao ?? 0);
}

/** Altura do foco (rosto) na janela da foto, se o layout pede (retratos fora da zona de texto). */
export function focoFor(spec: DesignSpec): number | undefined {
  return LAYOUTS[spec.layoutStyle].focoY?.(spec.width, spec.height, spec.composicao ?? 0);
}

/** Cor do fundo atrás da logo nesta arte (papel do Atelier, campo do Bloco, ou o fundo da paleta). */
export function logoBackgroundFor(spec: DesignSpec): string {
  const def = LAYOUTS[spec.layoutStyle];
  return def.logoSobre?.(spec, spec.composicao ?? 0, spec.height > spec.width) ?? spec.paleta.fundo;
}

/**
 * Cor da logo monocromática sobre um fundo: a primeira cor da marca (título primeiro, como
 * sempre foi) com contraste de texto; sem nenhuma, o título adaptado até ler.
 */
export function monoLogoColor(spec: DesignSpec, fundo: string): string {
  const cores = [spec.paleta.titulo, spec.paleta.fundo, spec.paleta.texto, spec.paleta.destaque];
  return (
    // Folga de leitura primeiro (6:1: a logo lê de longe e sobre foto), depois o mínimo de texto.
    cores.find((c) => contrastRatio(c, fundo) >= 6) ??
    cores.find((c) => contrastRatio(c, fundo) >= MIN_CONTRAST) ??
    cores.find((c) => contrastRatio(c, fundo) >= LOGO_MIN_CONTRAST) ??
    adaptToBackground(spec.paleta.titulo, fundo)
  );
}

export function buildArtTree(spec: DesignSpec, assets: Assets): El {
  const story = spec.height > spec.width;
  return LAYOUTS[spec.layoutStyle].build({ s: spec, a: assets, W: spec.width, H: spec.height, story, comp: spec.composicao ?? 0 });
}
