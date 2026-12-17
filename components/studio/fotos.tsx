// Fotos da Emily (public/images/studio) usadas na identidade do painel, login e vitrine.
// Importação estática: o next/image gera versões otimizadas e um placeholder desfocado.
import Image, { type StaticImageData } from "next/image";
import pinceis from "@/public/images/studio/emily-pinceis.jpg";
import retrato from "@/public/images/studio/emily-retrato.jpeg";
import tablet from "@/public/images/studio/emily-tablet.jpg";
import { cn } from "@/lib/utils";

export const FOTOS = { pinceis, retrato, tablet } as const;

/**
 * Fundo de ambientação: foto desfocada + camada escura (≥ 80%) + vinheta (globals.css,
 * .studio-ambiente). "sutil" quase só deixa a cor da foto (painel); "vitrine" é mais presente.
 */
export function FotoAmbiente({ foto, intensidade = "vitrine" }: { foto: StaticImageData; intensidade?: "vitrine" | "sutil" }) {
  return (
    <div aria-hidden className={cn("studio-ambiente", intensidade === "sutil" && "studio-ambiente--sutil")}>
      <Image src={foto} alt="" fill sizes="100vw" placeholder="blur" className="object-cover object-top" />
    </div>
  );
}
