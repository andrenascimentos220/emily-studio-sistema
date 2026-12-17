// Renderização das artes no próprio servidor (satori + resvg via next/og, e sharp):
// sem custo por arte, e o mesmo código gera a arte do WhatsApp e a prévia ao vivo do painel.

import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import sharp from "sharp";
import { contrastRatio } from "@/lib/design/color";
import type { DesignSpec } from "@/lib/design/engine";
import { prepareCutout, preparePhoto, prepareLogo, tintLogo, loadFonts, type PreparedLogo } from "@/lib/render/assets";
import { renderEditorial } from "@/lib/render/editorial";
import { buildArtTree, focoFor, LOGO_CONTRASTE_DESTAQUE, logoBackgroundFor, monoLogoColor, paletaDaCampanha, photoBoxFor, recorteDaCampanha, type Assets } from "@/lib/render/layouts";

export interface RenderOptions {
  /** "jpeg" para publicar (WhatsApp/Instagram), "png" para a prévia. */
  format?: "jpeg" | "png";
  /** Largura final (a prévia usa menos pixels). Padrão: tamanho real (1080). */
  outputWidth?: number;
}

/** Foto recortada, logo e (se o fundo pedir) a versão monocromática da logo. */
export async function prepareArtAssets(spec: DesignSpec): Promise<Assets> {
  const box = photoBoxFor(spec);
  // Campanha Pro com foto recortada: a pessoa com brilho de contorno, sem a caixa da foto.
  const recorte = spec.layoutStyle === "campanha" && spec.fotoSemFundo;
  const [photo, logo] = await Promise.all([
    recorte
      ? prepareCutout(spec.fotoUrl, box.w, box.h, paletaDaCampanha(spec).destaque, recorteDaCampanha(spec))
      : preparePhoto(spec.fotoUrl, box.w, box.h, spec.enquadramento, focoFor(spec), spec.paleta.fundo),
    spec.logoUrl
      ? prepareLogo(spec.logoUrl).catch((e): PreparedLogo | null => {
          console.warn(`[render] logo indisponível (${spec.logoUrl}) — usando o nome da marca:`, e);
          return null;
        })
      : Promise.resolve(null),
  ]);
  // A logo some sobre o fundo onde o layout a coloca (fundo da paleta, papel do Atelier, campo
  // do Bloco)? Versão monocromática na cor da marca que lê sobre esse fundo.
  const sobre = logoBackgroundFor(spec);
  const logoMono =
    logo && contrastRatio(logo.cor, sobre) < LOGO_CONTRASTE_DESTAQUE
      ? await tintLogo(logo, monoLogoColor(spec, sobre))
      : null;
  return { photo, logo, logoMono };
}

/** Layouts antigos (satori + resvg do next/og). */
async function renderLegado(spec: DesignSpec): Promise<Buffer> {
  const [fonts, assets] = await Promise.all([loadFonts(), prepareArtAssets(spec)]);
  const tree = buildArtTree(spec, assets);
  return Buffer.from(await new ImageResponse(tree as unknown as ReactElement, { width: spec.width, height: spec.height, fonts }).arrayBuffer());
}

/** Renderiza a arte do spec e devolve a imagem pronta. */
export async function renderArt(spec: DesignSpec, opts: RenderOptions = {}): Promise<Buffer> {
  // Kit Editorial (RENDER_ENGINE=takumi): as arquiteturas novas pelo Takumi. Sem ele, os layouts
  // antigos (satori/next/og) — plano B dormente, só se a flag for desligada.
  const png = spec.editorial ? await renderEditorial(spec) : await renderLegado(spec);

  let out = sharp(png);
  if (opts.outputWidth && opts.outputWidth < spec.width) out = out.resize({ width: opts.outputWidth });
  return opts.format === "png"
    ? out.png().toBuffer()
    : out.flatten({ background: spec.paleta.fundo }).jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
}
