// Testa a extração do GPT + motor de design. Uso: node --no-warnings scripts/test-extract.mjs ["mensagem"]
import "./_ts-alias.mjs";
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  if (l.includes("=") && !l.trim().startsWith("#")) process.env[l.slice(0, l.indexOf("=")).trim()] ??= l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
}
const { extractPostData } = await import("../lib/ai/openai.ts");
const { applyDesign } = await import("../lib/design/engine.ts");
const msgs = process.argv[2] ? [process.argv[2]] : [
  "Cria pra mim um custo de promoção de sem-somicílios.",
  "Oi, trabalho no ramo de estética e preciso que você faça um post de promoção para amanhã de extensão de cílios.",
  "Olá, sou dona de uma pizzaria. Quero divulgar uma promoção. Na compra de uma pizza grande, a segunda sai pela metade do preço. Só nesta sexta-feira.",
];
for (const m of msgs) {
  const d = await extractPostData(m);
  const s = applyDesign({ ...d, mensagem_original: m });
  console.log(`\n> "${m}"\n  GPT: título="${d.texto_destaque}" subtítulo="${d.subtitulo}" categoria=${d.categoria_imagem}\n  acao_promocional: ${d.acao_promocional}`);
  console.log(`  ARTE: título="${s.titulo}" subtítulo="${s.subtitulo}" cta="${s.cta}" cores=${s.cores.fundo}/${s.cores.titulo}/${s.cores.subtitulo}`);
  for (const a of s.ajustes) console.log(`  ajuste: ${a}`);
}
