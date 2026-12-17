// Gera lib/render/font-metrics.ts: largura real (em em) de cada caractere nas fontes da arte,
// medida no Chromium (Playwright) com os mesmos arquivos de assets/fonts. O renderizador usa
// a tabela para escolher o tamanho do título sem estourar a coluna.
// Uso: node scripts/gen-font-metrics.mjs   (rodar de novo se as fontes mudarem)
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const FONTS = [
  ["serif700", "Playfair", "playfair-display-700-normal.woff", 700],
  ["sans800", "Montserrat", "montserrat-800-normal.woff", 800],
  ["sans500", "Montserrat", "montserrat-500-normal.woff", 500],
  // Campanha Pro: display ultra-bold (título de impacto) e script elegante (complemento curto).
  ["display400", "Anton", "anton-400-normal.woff", 400],
  ["script400", "GreatVibes", "great-vibes-400-normal.woff", 400],
];
const CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZÁÀÂÃÉÊÍÓÔÕÚÜÇ" +
  "abcdefghijklmnopqrstuvwxyzáàâãéêíóôõúüç" +
  "0123456789 %$,.!?-&+/:;'\"()@#*–—";

const faces = FONTS.map(([, fam, file, w]) => {
  const b64 = readFileSync(`assets/fonts/${file}`).toString("base64");
  return `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff;base64,${b64}) format("woff")}`;
}).join("\n");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<style>${faces}</style><div style="font-family:Playfair;font-weight:700">a</div>
  <div style="font-family:Montserrat;font-weight:800">a</div><div style="font-family:Montserrat;font-weight:500">a</div>
  <div style="font-family:Anton;font-weight:400">a</div><div style="font-family:GreatVibes;font-weight:400">a</div>`);
await page.evaluate(() => document.fonts.ready);
const tables = {};
for (const [key, fam, , w] of FONTS) {
  tables[key] = await page.evaluate(
    ({ fam, w, chars }) => {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = `${w} 1000px ${fam}`;
      return Object.fromEntries([...chars].map((ch) => [ch, Math.round(ctx.measureText(ch).width) / 1000]));
    },
    { fam, w, chars: CHARS },
  );
}
await browser.close();

const body = Object.entries(tables)
  .map(([k, t]) => `  ${k}: ${JSON.stringify(t)},`)
  .join("\n");
writeFileSync(
  "lib/render/font-metrics.ts",
  `// GERADO por scripts/gen-font-metrics.mjs — não editar à mão.\n` +
    `// Largura de avanço de cada caractere, em em (1 = tamanho da fonte), nas fontes da arte.\n\n` +
    `export const FONT_METRICS = {\n${body}\n} as const satisfies Record<string, Record<string, number>>;\n\n` +
    `export type FontKey = keyof typeof FONT_METRICS;\n`,
);
console.log("lib/render/font-metrics.ts gerado:", Object.keys(tables).map((k) => `${k} (M=${tables[k].M}em, I=${tables[k].I}em)`).join(", "));
