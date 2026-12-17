// Renderiza artes de exemplo (4 layouts × feed/story) localmente, sem gastar créditos.
// Uso: node --no-warnings scripts/render-samples.mjs [pasta_saida] [layout]
import "./_ts-alias.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { applyDesign, LAYOUT_STYLES } = await import("../lib/design/engine.ts");
const { LOGO_QA } = await import("./_logo-qa.mjs");
const { renderArt } = await import("../lib/render/art.ts");
const { PALETTE_PRESETS } = await import("../lib/design/styles.ts");

const out = process.argv[2] ?? "render-samples";
const only = process.argv[3];
mkdirSync(out, { recursive: true });
const brand = {
  paleta: PALETTE_PRESETS.find((p) => p.id === "rose-veludo").paleta,
  logoUrl: LOGO_QA,
  instaName: "emilymatos.beauty",
  nomeMarca: "Emily Matos Studio",
};
const input = {
  nicho: "lash designer",
  categoria_imagem: "beleza_cilios_maquiagem",
  texto_destaque: "Extensão de cílios e sobrancelhas",
  subtitulo: "Somente neste sábado",
  acao_promocional: "20% de desconto em extensão de cílios e design de sobrancelhas neste sábado",
  servicos: ["extensão de cílios", "design de sobrancelhas"],
  selo: "20% OFF",
  mensagem_original: "quero divulgar extensão de cílios e sobrancelhas com 20% de desconto neste sábado",
  fotoSeed: 1,
};
for (const layoutStyle of LAYOUT_STYLES) {
  if (only && only !== layoutStyle) continue;
  for (const formato of ["feed", "story"]) {
    const spec = applyDesign({ ...input, layoutStyle, formato }, brand);
    const t = Date.now();
    const buf = await renderArt(spec);
    const file = join(out, `${layoutStyle}-${formato}.jpg`);
    writeFileSync(file, buf);
    console.log(`${file}  ${(buf.length / 1024).toFixed(0)} KB  ${Date.now() - t}ms  título="${spec.titulo}" sub="${spec.subtitulo}" selo=${spec.badge}`);
  }
}
