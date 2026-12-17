// Testes do acabamento depois do teste real no WhatsApp (legenda × agenda, assunto, hashtags, zoom e arte):
//   1. durante a edição do post, "Coloque que os horários da semana estão disponíveis no link da bio"
//      edita a legenda e NUNCA cai na agenda (nem vira a cliente "Estão Link Bio");
//   2. "Fala sobre sobrancelhas mais definidas e preenchidas" mantém Brow Lamination (sem "Advanced
//      Brow") e nenhuma anotação interna vaza;
//   3. hashtags da categoria (zero de cílios em post de sobrancelha), "Brow Lamination" capitalizado,
//      CTA do link da bio e clichês de anúncio barrados;
//   4. "Centralize o rosto dela mais próximo…" aproxima (zoom progressivo) em vez de dizer "já está aberto";
//   5. kicker sem repetir a manchete, 3 benefícios em 3 colunas e o rótulo "feed (4:5)";
//   6. 2 PNGs do feed 4:5 em qa-output/bot-acabamento/ (normal e depois do "mais próximo").
// Sem servidor, sem navegador e sem GPT. Lê a marca real (paleta + logo) do Supabase só para o render.
//   npx tsx --tsconfig tsconfig.json scripts/test-bot-acabamento.mts

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.RENDER_ENGINE = "takumi";

const sharp = (await import("sharp")).default;
const { createClient } = await import("@supabase/supabase-js");
const kit = await import("../lib/design/kit");
const caption = await import("../lib/design/caption");
const { applyDesign } = await import("../lib/design/engine");
const { aplicarAcoes } = await import("../lib/flow/actions");
const { renderArt } = await import("../lib/render/art");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");
const agenda = await import("../lib/agenda/intencao");
const roteador = await import("../lib/flow/roteador-agenda");
const assunto = await import("../lib/flow/assunto-legenda");

const SAIDA = "qa-output/bot-acabamento";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(cond ? "ok    " : "FALHOU", nome, extra === undefined ? "" : JSON.stringify(extra));
};

// ---------------------------------------------------------------------------
// 1. Roteador: edição do post × agenda
// ---------------------------------------------------------------------------
const REAIS = [
  "Coloque que os horários da semana estão disponíveis no link da bio",
  "Coloque no texto que os horário da semana estão disponíveis no link da minha bio",
];
for (const t of REAIS) {
  ok(roteador.edicaoDoPostAntesDaAgenda(t, true), `post em andamento: "${t}" → editor do post`);
  ok(agenda.lerComandoAgenda(t) === null, `"${t}" nunca vira comando de agenda`, agenda.lerComandoAgenda(t));
}
ok(agenda.nomeNoPedido("coloque no texto que os horario da semana estao disponiveis no link da minha bio") === "", 'nada de cliente "Estão Link Bio"',
  agenda.nomeNoPedido("coloque no texto que os horario da semana estao disponiveis no link da minha bio"));
for (const t of ["Escreva na legenda que tem horário sábado", "Fala sobre sobrancelhas mais definidas e preenchidas", "muda o texto pra falar dos horários da semana", "tira a parte dos horários"]) {
  ok(roteador.edicaoDoPostAntesDaAgenda(t, true), `edição: "${t}"`);
}
for (const t of ["minha agenda", "horários de amanhã", "agendar a Lorena às 15h", "cancelar horário das 14h", "o que tenho amanhã"]) {
  ok(roteador.comandoInequivocoDeAgenda(t) && !roteador.edicaoDoPostAntesDaAgenda(t, true), `agenda inequívoca interrompe o post: "${t}"`);
}
ok(!roteador.edicaoDoPostAntesDaAgenda(REAIS[0], false), "sem post em andamento o roteador não interfere");
// A agenda de verdade continua funcionando.
ok(agenda.lerComandoAgenda("marca a Lorena amanhã às 15h")?.tipo === "agendar", 'agenda intacta: "marca a Lorena amanhã às 15h" = agendar');
ok(agenda.lerComandoAgenda("o que tenho amanhã")?.tipo === "consultar", 'agenda intacta: "o que tenho amanhã" = consultar');
ok(agenda.nomeNoPedido("marca a lorena prado") === "Lorena Prado", "extrator de nome intacto para nomes reais");

// ---------------------------------------------------------------------------
// 2. Assunto do post: refinar o ângulo ≠ trocar de procedimento
// ---------------------------------------------------------------------------
const CATALOGO = ["Brow Lamination", "Design de sobrancelhas", "Extensão de cílios", "Advanced Brow"];
const FALA = "Fala sobre sobrancelhas mais definidas e preenchidas";
ok(assunto.refinaMesmoAssunto(FALA, ["Brow Lamination"], CATALOGO), `"${FALA}" refina o MESMO assunto (Brow Lamination)`);
ok(!assunto.refinaMesmoAssunto("na verdade é de extensão de cílios", ["Brow Lamination"], CATALOGO), "correção explícita de assunto ainda funciona");
ok(!assunto.refinaMesmoAssunto("o post é sobre extensão de cílios", ["Brow Lamination"], CATALOGO), "outro serviço do catálogo citado = troca de verdade");
const doCorretor = assunto.servicosDoCatalogo(["Brow Lamination", "Advanced Brow"], CATALOGO, { atuais: ["Brow Lamination"], pedido: FALA });
ok(JSON.stringify(doCorretor) === JSON.stringify(["Brow Lamination"]), '"Advanced Brow" não citado pela cliente nunca entra', doCorretor);
ok(assunto.servicosDoCatalogo(["Sobrancelha Ultra Fios"], ["Brow Lamination"], { atuais: ["Brow Lamination"], pedido: "fala de sobrancelha ultra fios" }) === null, "serviço fora do catálogo = ignorado");
const msg = assunto.semAnotacoesInternas("✍️ Legenda ajustada (Assunto correto: Brow Lamination, Advanced Brow) 👇");
ok(!/assunto correto|advanced/i.test(msg), "anotação interna nunca vai para a cliente", msg);

// ---------------------------------------------------------------------------
// 3. Hashtags, capitalização, CTA e tom
// ---------------------------------------------------------------------------
ok(caption.categoriaDoProcedimento("Brow Lamination") === "sobrancelhas" && caption.categoriaDoProcedimento("Volume Brasileiro") === "cilios" &&
  caption.categoriaDoProcedimento("Lash Lifting e Brow Lamination") === "combo", "categoria: sobrancelhas × cílios × combo");
const TAGS = ["browlamination", "sobrancelhasperfeitas", "cuidadoscomocilios", "lashdesigner", "cilios", "belezanatural"];
const soSobr = caption.hashtagsDaCategoria(TAGS, "sobrancelhas");
ok(!soSobr.some((t) => /cilio|lash/.test(t)) && soSobr.includes("browlamination"), "post de sobrancelha: zero hashtag de cílios", soSobr);
ok(caption.hashtagsDaCategoria(TAGS, "combo").length === TAGS.length, "combo cílios + sobrancelhas mantém as duas");
ok(caption.clichesNaLegenda("Venha experimentar essa maravilha e arrasar em qualquer ocasião!").length >= 2, "clichês de anúncio barrados");

// ---------------------------------------------------------------------------
// 4. Zoom: aproximar × afastar
// ---------------------------------------------------------------------------
const CENTRALIZE = "Centralize o rosto dela mais próximo o destaque são as sobrancelhas dela";
ok(kit.aproximacaoPedida(CENTRALIZE) === "aproximar" && kit.focoPedido(CENTRALIZE) === "olho", `"${CENTRALIZE}" = aproximar no olhar`);
for (const t of ["mais perto", "aproxima a foto", "dá um zoom", "destaque nas sobrancelhas", "foca nos olhos"]) ok(kit.aproximacaoPedida(t) === "aproximar", `"${t}" = aproximar`);
for (const t of ["afasta a foto", "mais longe", "deixa mais aberto", "tira o zoom"]) ok(kit.aproximacaoPedida(t) === "afastar", `"${t}" = afastar`);
ok(kit.aproximacaoPedida("muda a cor") === null, "sem falso zoom");

type Direcao = import("../lib/design/kit").Direcao;
const dados = {
  nicho: "design de sobrancelhas", texto_destaque: "Brow Lamination", subtitulo: "", acao_promocional: "",
  selo: "", servicos: ["Brow Lamination"], legenda: "", hashtags: [], categoria_imagem: "sobrancelhas",
};
const BENEF3 = ["Fios alinhados e *disciplinados*", "Sobrancelhas mais *preenchidas*", "Efeito natural por *semanas*"];
// Caso real: kicker "Brow Lamination" em cima da cursiva "Brow Lamination".
const direcao: Direcao = {
  arquitetura: "educativo_callout", atmosfera: "soft-marca", composicao: "degrade_imersivo", cursiva: "Brow Lamination",
  serifa: "Sobrancelhas *alinhadas* e definidas", kicker: "Brow Lamination", pilulas: [], diferenciais: [], tituloBase: dados.texto_destaque,
};
const fotoUrl = "https://exemplo.invalid/rosto.jpg";
type Estado = { dados: typeof dados & { itens: string[] }; direcao: Direcao; enquadramento: { zoom: number; x: null; y: null; rotacao: number }; fotoUrl: string; fotoPropria: boolean; formato: "feed" };
const estado0: Estado = { dados: { ...dados, itens: BENEF3 }, direcao, enquadramento: { zoom: 1, x: null, y: null, rotacao: 0 }, fotoUrl, fotoPropria: true, formato: "feed" };
const passo1 = structuredClone(estado0);
const r1 = aplicarAcoes([{ tipo: "foco_foto", alvo: "olho" }], { draft: passo1 as never, atual: estado0 as never, marca: {} });
ok(passo1.direcao.zoom === 1.3, '"mais próximo" #1: zoom 1 → 1,3 (sem o aviso "já está no mais aberto")', { zoom: passo1.direcao.zoom, r: r1.porGrupo?.visual ?? r1 });
const passo2 = structuredClone(passo1);
aplicarAcoes([{ tipo: "foco_foto", alvo: "olho" }], { draft: passo2 as never, atual: passo1 as never, marca: {} });
ok(passo2.direcao.zoom === 1.6, '"mais próximo" #2: progressivo (1,3 → 1,6)', passo2.direcao.zoom);
const passo3 = structuredClone(passo2);
aplicarAcoes([{ tipo: "foco_foto", alvo: "olho" }], { draft: passo3 as never, atual: passo2 as never, marca: {} });
ok(passo3.direcao.zoom === kit.ZOOM_KIT.max, `"mais próximo" #3: teto seguro de nitidez (${kit.ZOOM_KIT.max}x)`, passo3.direcao.zoom);
const fmt = structuredClone(estado0);
const rf = aplicarAcoes([{ tipo: "formato", formato: "feed" }], { draft: fmt as never, atual: { ...estado0, formato: "story" } as never, marca: {} });
ok(JSON.stringify(rf).includes("4:5") && !JSON.stringify(rf).includes("1:1"), 'rótulo "feed (4:5)"', rf.porGrupo?.visual ?? rf);
ok(/feed \(4:5\)/.test(fs.readFileSync("lib/flow/messages.ts", "utf8")) && !/feed \(1:1\)/.test(fs.readFileSync("lib/flow/messages.ts", "utf8")), 'mensagem do WhatsApp: "feed (4:5)"');

// ---------------------------------------------------------------------------
// 5. Kicker × manchete
// ---------------------------------------------------------------------------
ok(kit.kickerSemRepetir("Brow Lamination", "Brow Lamination Sobrancelhas alinhadas", { servicos: ["Brow Lamination"] }) === "Design de sobrancelhas", 'kicker repetido → "Design de sobrancelhas"');
ok(kit.kickerSemRepetir("Design de sobrancelhas", "Brow Lamination", { servicos: ["Brow Lamination"] }) === "Design de sobrancelhas", "kicker complementar fica como está");
ok(kit.kickerSemRepetir("Volume Brasileiro", "Volume Brasileiro", { servicos: ["Volume Brasileiro"] }) === "Beleza do olhar", "cílios: rótulo da categoria");

// ---------------------------------------------------------------------------
// 6. Render real (Takumi) — feed 4:5
// ---------------------------------------------------------------------------
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kitMarca = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotosEstudio = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const brand = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url, instaName: b!.insta_name, nomeMarca: kitMarca.nomeMarca, logoScale: 1.8, fotosEstudio };

const rosto = fs.readFileSync("public/images/studio/emily-retrato.jpeg");
const fotoReal = `data:image/jpeg;base64,${rosto.toString("base64")}`;
const spec = (d: Direcao, itens: string[]) =>
  applyDesign({
    ...dados, itens, mensagem_original: "post do brow lamination", formato: "feed", fotoSeed: 1, fotoUrl: fotoReal, direcao: d, textoEditado: true,
  } as never, brand as never);

const s0 = spec(direcao, BENEF3);
const e0 = s0.editorial!;
ok(normalizeKicker(e0.kicker) !== "brow lamination" && Boolean(e0.kicker), `arte: kicker "${e0.kicker}" não repete a cursiva "${e0.cursiva}"`);
ok(kit.beneficiosDesenhados(e0).length === 3, "arte: os 3 benefícios desenhados");

// Legenda final real (spec da arte): título capitalizado, zero hashtag de cílios e CTA do link da bio.
const leg = caption.buildInstagramCaption(s0, {
  legenda: "Sobrancelhas alinhadas desde o primeiro olhar no espelho. O brow lamination organiza os fios e deixa o desenho mais preenchido.",
  hashtags: TAGS, texto_destaque: "BROW LAMINATION", servicos: ["Brow Lamination"],
});
const tagsLeg = leg.match(/#\w+/g) ?? [];
ok(!tagsLeg.some((t) => /cilio|lash/.test(t)), "legenda final: zero hashtag de cílios", tagsLeg);
ok(/Brow Lamination/.test(leg) && !/Brow lamination|brow lamination/.test(leg), 'legenda final: "Brow Lamination" capitalizado');
ok(/link da bio/i.test(leg), "legenda final: CTA com o link da bio");

const s1 = spec({ ...direcao, zoom: passo1.direcao.zoom }, BENEF3);
ok(s1.editorial!.foto.zoom === 1.3, "arte depois do \"mais próximo\": zoom 1,3 chega ao render");

const zoomDaFoto = async (png: Buffer) => {
  // Mede a largura do rosto pela variação de luz numa faixa da altura dos olhos (aprox.): mais zoom = mais detalhe.
  const { data, info } = await sharp(png).extract({ left: 0, top: 200, width: 1080, height: 200 }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let soma = 0;
  for (let i = 1; i < data.length; i++) if (i % info.width) soma += Math.abs(data[i] - data[i - 1]);
  return soma / data.length;
};
const arquivos: [string, Buffer][] = [];
for (const [nome, s] of [["feed-normal", s0], ["feed-mais-proximo", s1]] as const) {
  const png = await renderArt(s, { format: "png" });
  fs.writeFileSync(`${SAIDA}/${nome}.png`, png);
  arquivos.push([nome, png]);
  const meta = await sharp(png).metadata();
  ok(meta.width === 1080 && meta.height === 1350, `render ${nome} (1080×1350, 4:5)`);
}
// O recorte aproximado é diferente do normal (a foto mudou de verdade).
const [a, c] = await Promise.all(arquivos.map(([, p]) => sharp(p).extract({ left: 0, top: 0, width: 1080, height: 700 }).resize(108, 70).greyscale().raw().toBuffer()));
let dif = 0;
for (let i = 0; i < a.length; i++) dif += Math.abs(a[i] - c[i]);
ok(dif / a.length > 6, "o \"mais próximo\" muda o recorte da foto de verdade", { diferencaMedia: Math.round(dif / a.length), detalhe: [await zoomDaFoto(arquivos[0][1]), await zoomDaFoto(arquivos[1][1])].map((x) => x.toFixed(1)) });

// Prancha lado a lado (inspeção visual).
const imgs = await Promise.all(arquivos.map(([, p]) => sharp(p).resize({ height: 900 }).toBuffer({ resolveWithObject: true })));
const largura = imgs.reduce((s, x) => s + x.info.width + 28, 28);
await sharp({ create: { width: largura, height: 956, channels: 3, background: "#FFFFFF" } })
  .composite(imgs.map((x, n) => ({ input: x.data, left: 28 + imgs.slice(0, n).reduce((s, y) => s + y.info.width + 28, 0), top: 28 })))
  .png().toFile(`${SAIDA}/prancha-acabamento.png`);

function normalizeKicker(k: string) {
  return k.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
}

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
