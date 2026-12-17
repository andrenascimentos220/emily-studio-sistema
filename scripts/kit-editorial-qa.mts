// QA ponta a ponta do Kit Editorial (motor Takumi) com a marca e as fotos REAIS do estúdio:
// pedido → extração do post (GPT) → Diretor de Arte (GPT) → applyDesign → renderArt, + a opção 2.
// É o mesmo caminho do bot, sem o WhatsApp. Não sobe servidor nem faz build.
//   npx tsx --tsconfig tsconfig.json scripts/kit-editorial-qa.mts
// Saída: qa-output/kit-editorial/*.png + folha de contato + direções e tempos no terminal.

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.RENDER_ENGINE = "takumi";

const sharp = (await import("sharp")).default;
const { createClient } = await import("@supabase/supabase-js");
const { extractPostData } = await import("../lib/ai/openai");
const { dirigirArte } = await import("../lib/ai/diretor");
const { applyDesign } = await import("../lib/design/engine");
const { alternarDirecao, ARQUITETURA_INFO, ATMOSFERA_INFO } = await import("../lib/design/kit");
const { itensDaArte } = await import("../lib/design/lista");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");
const { renderArt } = await import("../lib/render/art");

const SAIDA = "qa-output/kit-editorial";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kit = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotosEstudio = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const brand = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url, instaName: b!.insta_name, nomeMarca: kit.nomeMarca, logoScale: 1.8, fotosEstudio, servicos: kit.servicos ?? [] };
const comFundo = fotosEstudio.filter((f) => !f.semFundo && f.analise?.tipo !== "recorte").length;

// As 3 frases de teste do WhatsApp (educativo, promoção, agenda) + manutenção e lista.
const PEDIDOS = [
  { nome: "educativo", texto: "Faz um post com os benefícios de ter cílios feitos" },
  { nome: "promocao", texto: "Promoção de extensão de cílios com 20% de desconto só até sábado" },
  { nome: "agenda", texto: "Agenda aberta para dezembro, cílios e sobrancelhas, faz um post" },
  { nome: "manutencao", texto: "Lembrete para as clientes: é dia de manutenção dos cílios" },
  { nome: "lista", texto: "Post com 5 cuidados depois da extensão de cílios: 1. Não molhar nas primeiras 24 horas 2. Escovar os fios todos os dias 3. Evitar rímel à prova d'água 4. Dormir de barriga para cima 5. Fazer a manutenção a cada 15 a 21 dias" },
];

const tempos: number[] = [];
const arquivos: string[] = [];
for (const [i, p] of PEDIDOS.entries()) {
  const dados = await extractPostData(p.texto, { marca: { servicos: brand.servicos } });
  const itens = itensDaArte(dados.itens);
  const conteudo = { itens: itens.length, temOferta: Boolean(dados.selo?.trim() || dados.urgencia?.trim()), fotosDoEstudio: comFundo, mensagem: `${p.texto} ${dados.texto_destaque}` };
  const direcao = await dirigirArte({ mensagem: p.texto, titulo: dados.texto_destaque, subtitulo: dados.subtitulo, servicos: dados.servicos, selo: dados.selo, oferta: dados.acao_promocional, itens, conteudo, seed: i });
  const alternativa = alternarDirecao(direcao, conteudo);
  console.log(`\n${p.nome}: "${p.texto}"`);
  for (const [opcao, d] of [[1, direcao], [2, alternativa]] as const) {
    for (const formato of ["feed", "story"] as const) {
      const t0 = performance.now();
      const spec = applyDesign({ ...dados, mensagem_original: p.texto, formato, fotoSeed: i, direcao: d, textoEditado: false }, brand as never);
      const png = await renderArt(spec, { format: "png" });
      const ms = Math.round(performance.now() - t0);
      tempos.push(ms);
      const nome = `${p.nome}-opcao${opcao}-${formato}`;
      fs.writeFileSync(`${SAIDA}/${nome}.png`, png);
      arquivos.push(nome);
      const e = spec.editorial!;
      console.log(`  opção ${opcao} ${formato}: ${ARQUITETURA_INFO[e.arquitetura].nome} · ${ATMOSFERA_INFO[e.atmosfera].nome} — "${e.cursiva}" + "${e.serifa}" | selo=${e.selo ?? "-"} | ${ms} ms`);
    }
  }
}

// Folhas de contato por pedido (opção 1 e 2, feed e story).
for (const p of PEDIDOS) {
  const lista = arquivos.filter((a) => a.startsWith(`${p.nome}-`));
  const imgs = await Promise.all(lista.map((a) => sharp(`${SAIDA}/${a}.png`).resize({ height: 760 }).toBuffer({ resolveWithObject: true })));
  const largura = imgs.reduce((s, x) => s + x.info.width + 20, 20);
  await sharp({ create: { width: largura, height: 800, channels: 3, background: "#FFFFFF" } })
    .composite(imgs.map((x, n) => ({ input: x.data, left: 20 + imgs.slice(0, n).reduce((s, y) => s + y.info.width + 20, 0), top: 20 })))
    .png().toFile(`${SAIDA}/folha-${p.nome}.png`);
}
console.log(`\nmédia por arte (prep. da foto + Takumi): ${Math.round(tempos.reduce((s, x) => s + x, 0) / tempos.length)} ms em ${tempos.length} artes`);
