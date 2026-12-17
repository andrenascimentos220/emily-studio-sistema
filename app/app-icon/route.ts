import sharp from "sharp";
import { getVitrine } from "@/lib/data/public/vitrine";
import { TEMA_INFO } from "@/lib/studio/temas";

// Ícone do app instalável (PWA) e do atalho na tela inicial do iPhone (apple-touch-icon).
// White-label: a LOGO do Kit da marca centralizada sobre a cor de fundo do tema da vitrine.
// Sem logo (ou se ela não carregar): um anel na cor de destaque do tema — nada de um estúdio fixo.
//   /app-icon?s=192 | 512 | 180      ícone normal
//   /app-icon?s=512&m=1               "maskable" (Android recorta em círculo: logo menor)
// Público de propósito (o celular baixa o ícone antes de qualquer login).

const TAMANHOS = new Set([180, 192, 512]);

async function baixarLogo(url: string | null | undefined): Promise<Buffer | null> {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function anelNeutro(s: number, cor: string): Buffer {
  const r = Math.round(s * 0.26);
  const w = Math.max(2, Math.round(s * 0.012));
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="${cor}" stroke-width="${w}"/><circle cx="${s / 2}" cy="${s / 2}" r="${Math.round(r * 0.82)}" fill="none" stroke="${cor}" stroke-opacity="0.45" stroke-width="${Math.max(1, Math.round(w / 2))}"/></svg>`,
  );
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const pedido = Number(params.get("s"));
  const s = TAMANHOS.has(pedido) ? pedido : 512;
  const maskable = params.get("m") === "1";

  const v = await getVitrine().catch(() => null);
  const tema = TEMA_INFO[v?.tema ?? "grafite-rosa"];

  // Área útil: no maskable a logo (horizontal) precisa caber no círculo seguro de 80%.
  const area = Math.round(s * (maskable ? 0.6 : 0.74));
  let camada: Buffer = anelNeutro(s, tema.destaque);
  const logo = await baixarLogo(v?.logoUrl);
  if (logo) {
    try {
      camada = await sharp(logo).trim().resize(area, area, { fit: "inside", withoutEnlargement: false }).png().toBuffer();
    } catch {
      // Logo em formato que o sharp não lê (ex.: SVG externo inválido): fica o anel neutro.
    }
  }

  const png = await sharp({ create: { width: s, height: s, channels: 4, background: tema.fundo } })
    .composite([{ input: camada, gravity: "center" }])
    .png()
    .toBuffer();

  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
