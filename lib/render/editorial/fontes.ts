// Kit Editorial (PROVA DE CONCEITO, motor Takumi): as 3 famílias da arte em .woff2 (licença OFL,
// subconjunto latino com os acentos do português), registradas UMA vez por instância.
//  - Playfair Display: serifa editorial dos títulos;
//  - Pinyon Script: cursiva refinada só para a palavra de ênfase ("é dia de", "Agenda");
//  - Montserrat: subtítulos, pílulas, detalhes e CTA.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Renderer } from "takumi-js/node";

export const FONTE = {
  serifa: "Playfair Display",
  cursiva: "Pinyon Script",
  sans: "Montserrat",
} as const;

const ARQUIVOS: [string, string, number, "normal" | "italic"][] = [
  [FONTE.serifa, "playfair-display-600-normal.woff2", 600, "normal"],
  [FONTE.serifa, "playfair-display-700-normal.woff2", 700, "normal"],
  [FONTE.serifa, "playfair-display-500-italic.woff2", 500, "italic"],
  [FONTE.sans, "montserrat-500-normal.woff2", 500, "normal"],
  [FONTE.sans, "montserrat-600-normal.woff2", 600, "normal"],
  [FONTE.sans, "montserrat-700-normal.woff2", 700, "normal"],
  [FONTE.cursiva, "pinyon-script-400-normal.woff2", 400, "normal"],
];

let renderer: Promise<Renderer> | null = null;

/** Renderer do Takumi com as fontes do kit (reaproveitado entre artes na mesma instância). */
export function rendererEditorial(): Promise<Renderer> {
  renderer ??= (async () => {
    const r = new Renderer();
    const dir = join(process.cwd(), "assets", "fonts", "editorial");
    for (const [name, arquivo, weight, style] of ARQUIVOS) {
      await r.registerFont({ name, data: await readFile(join(dir, arquivo)), weight, style });
    }
    return r;
  })();
  renderer.catch(() => (renderer = null));
  return renderer;
}
