// Entrada do Kit Editorial para o renderizador (lib/render/art.ts): identidade da marca preparada
// (logo original + versões mono clara/escura para fundos e fotos) e a arte desenhada pelo Takumi.

import type { DesignSpec } from "@/lib/design/engine";
import { prepareLogo, tintLogo, type PreparedLogo } from "@/lib/render/assets";
import { tintaDa } from "@/lib/render/editorial/atmosferas";
import { desenharArte, type Marca } from "@/lib/render/editorial/arquiteturas";

async function logos(url: string | null, paleta: Marca["paleta"]): Promise<Pick<Marca, "logo" | "logoClara" | "logoEscura">> {
  if (!url) return { logo: null };
  const logo = await prepareLogo(url).catch((e): PreparedLogo | null => {
    console.warn(`[render] logo indisponível (${url}) — usando o nome da marca:`, e);
    return null;
  });
  if (!logo) return { logo: null };
  const [logoClara, logoEscura] = await Promise.all([
    tintLogo(logo, tintaDa("luxo-escuro", paleta).titulo),
    tintLogo(logo, tintaDa("editorial-claro", paleta).titulo),
  ]);
  return { logo, logoClara, logoEscura };
}

/** Arte do Kit Editorial (PNG) a partir do spec do motor de design. */
export async function renderEditorial(spec: DesignSpec): Promise<Buffer> {
  if (!spec.editorial) throw new Error("spec sem direção editorial");
  const paleta = { fundo: spec.paleta.fundo, titulo: spec.paleta.titulo, destaque: spec.paleta.destaque, texto: spec.paleta.texto };
  const marca: Marca = { paleta, ...(await logos(spec.logoUrl, paleta)), nome: spec.nomeMarca ?? "", handle: spec.handle };
  return desenharArte(spec.editorial, marca);
}
