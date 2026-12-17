// Testes das 4 composições do retrato (Degradê Imersivo, Revista, Degradê Invertido, Hero com Cartão):
//   1. "muda o estilo" / "muda o estilo completo" / "muda tudo" / "só mudou a cor" = troca de esqueleto
//      (próxima composição ainda não vista), "muda a cor" / "mais escuro" / "rosé" = só o clima;
//   2. opção 2 = outra composição (nunca a opção 1 em outra cor);
//   3. foto, giro e benefícios preservados no ciclo; zero item órfão (grade só com número par);
//   4. nome do procedimento com grafia editorial ("Benefícios do Brow Lamination");
//   5. prancha real (Takumi) em qa-output/bot-estilos/ com a foto de rosto do repositório.
// Sem servidor, sem navegador e sem GPT. Lê a marca real (paleta + logo) do Supabase só para o render.
//   npx tsx --tsconfig tsconfig.json scripts/test-bot-estilos-degrade.mts

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.RENDER_ENGINE = "takumi";

const sharp = (await import("sharp")).default;
const { createClient } = await import("@supabase/supabase-js");
const kit = await import("../lib/design/kit");
const { applyDesign } = await import("../lib/design/engine");
const { aplicarAcoes } = await import("../lib/flow/actions");
const { renderArt } = await import("../lib/render/art");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");

const SAIDA = "qa-output/bot-estilos";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(cond ? "ok    " : "FALHOU", nome, extra === undefined ? "" : JSON.stringify(extra));
};

type Direcao = import("../lib/design/kit").Direcao;

// ---------------------------------------------------------------------------
// 1. Roteamento: estilo (esqueleto) × cor (clima)
// ---------------------------------------------------------------------------
for (const t of ["Muda o estilo", "muda o estilo completo", "outro layout", "quero outro modelo", "muda tudo", "só mudou a cor",
  "Só mudou a cor, muda o estilo completo", "mudou só a cor", "ficou o mesmo layout", "troca o estilo"]) {
  ok(kit.pedidoDeEstilo(t), `"${t}" = troca de arquitetura visual`);
}
for (const t of ["muda a cor", "só muda a cor", "mais escuro", "mantém o mesmo layout e muda a cor", "muda o título", "deixa claro"]) {
  ok(!kit.pedidoDeEstilo(t), `"${t}" ≠ troca de estilo`);
}
const atm = (t: string) => kit.atmosferaPedida(t, "soft-marca");
ok(atm("muda a cor") === "luxo-escuro", '"muda a cor" = só o clima (o próximo)', atm("muda a cor"));
ok(atm("mais escuro") === "luxo-escuro" && atm("escuro") === "luxo-escuro", '"mais escuro"/"escuro" = Luxo Escuro');
ok(atm("claro") === "editorial-claro" && atm("deixa mais claro") === "editorial-claro", '"claro"/"mais claro" = Editorial Claro');
ok(atm("rosé") === "soft-marca", '"rosé" = Soft Marca');
ok(atm("claro, pode ser") === null && atm("a foto ficou escura") === null && atm("muda o estilo") === null, "sem falso clima (\"claro, pode ser\", \"a foto ficou escura\")");

// ---------------------------------------------------------------------------
// 2. Capitalização editorial dos procedimentos
// ---------------------------------------------------------------------------
const cap = (t: string, s: string[] = []) => kit.capitalizarProcedimentos(t, s);
ok(cap("Benefícios do brow lamination") === "Benefícios do Brow Lamination", "Brow Lamination", cap("Benefícios do brow lamination"));
ok(cap("Benefícios do brow *lamination*") === "Benefícios do Brow *Lamination*", "destaque preservado", cap("Benefícios do brow *lamination*"));
ok(cap("o segredo do volume brasileiro") === "o segredo do Volume Brasileiro" && cap("olhar fox eyes") === "olhar Fox Eyes" && cap("lash lifting perfeito") === "Lash Lifting perfeito", "Volume Brasileiro, Fox Eyes, Lash Lifting");
ok(cap("BROW LAMINATION") === "BROW LAMINATION", "caixa alta fica como está");
ok(cap("Volume natural") === "Volume natural", "\"Volume natural\" não vira nome de procedimento");
ok(cap("o melhor da micropigmentação labial", ["micropigmentação labial"]) === "o melhor da Micropigmentação Labial", "serviço do post também ganha a grafia", cap("o melhor da micropigmentação labial", ["micropigmentação labial"]));
const dn = kit.normalizarDirecao(
  { arquitetura: "educativo_callout", atmosfera: "soft-marca", cursiva: "", serifa: "Benefícios do brow lamination", kicker: "Sobrancelhas", pilulas: [], diferenciais: [] },
  { conteudo: { itens: 4, temOferta: false, fotosDoEstudio: 6, mensagem: "beneficios do brow lamination", fotoPropria: true }, titulo: "Benefícios do brow lamination", mensagem: "benefícios do brow lamination", seed: 1 },
);
ok(/Brow \*?Lamination\*?/.test(dn.serifa), "manchete do Diretor sai \"Benefícios do Brow Lamination\"", dn.serifa);

// ---------------------------------------------------------------------------
// 3. Ciclo de "muda o estilo" (4 esqueletos), opção 2 e preservação
// ---------------------------------------------------------------------------
ok(kit.beneficiosEmGrade(4) && kit.beneficiosEmGrade(2) && !kit.beneficiosEmGrade(5) && !kit.beneficiosEmGrade(3), "grade só com número par (4 → 2×2; 5 → lista)");
const dados = {
  nicho: "design de sobrancelhas", texto_destaque: "Benefícios do brow lamination", subtitulo: "Fios alinhados por semanas", acao_promocional: "",
  selo: "", servicos: ["Brow lamination"], legenda: "", hashtags: [], categoria_imagem: "sobrancelhas",
};
const BENEF4 = ["Fios alinhados e *penteados*", "Volume *natural*", "Efeito *duradouro*", "Rotina mais *prática*"];
const BENEF5 = [...BENEF4, "Resultado em *uma sessão*"];
const dir = (atmosfera: Direcao["atmosfera"], composicao?: Direcao["composicao"], arquitetura: Direcao["arquitetura"] = "educativo_callout"): Direcao => ({
  arquitetura, atmosfera, composicao, cursiva: "", serifa: "Benefícios do brow *lamination*", kicker: "Design de sobrancelhas", pilulas: [], diferenciais: [], tituloBase: dados.texto_destaque,
});
const conteudo = { itens: 4, temOferta: false, fotosDoEstudio: 6, mensagem: "beneficios do brow lamination", fotoPropria: true };
const op2 = kit.alternarDirecao(dir("soft-marca"), conteudo, [], { clima: true });
ok((op2.composicao ?? "degrade_imersivo") !== "degrade_imersivo" && op2.atmosfera !== "soft-marca", "opção 2 = outra composição (e outro clima)", op2.composicao);

const fotoUrl = "https://exemplo.invalid/rosto.jpg";
type Estado = { dados: typeof dados & { itens: string[] }; direcao: Direcao; enquadramento: { zoom: number; x: null; y: null; rotacao: number }; fotoUrl: string; fotoPropria: boolean; mensagens: string[]; historico: { direcao: Direcao }[]; versao: number };
let atual: Estado = {
  dados: { ...dados, itens: BENEF4 }, direcao: dir("soft-marca"), enquadramento: { zoom: 1, x: null, y: null, rotacao: 90 },
  fotoUrl, fotoPropria: true, mensagens: ["benefícios do brow lamination"], historico: [], versao: 2,
};
const vistas = [kit.chaveDoVisual(atual.direcao)];
const comps: string[] = [atual.direcao.composicao ?? kit.COMPOSICAO_PADRAO];
const resumos: string[] = [];
for (let i = 0; i < 4; i++) {
  const draft = structuredClone(atual) as Estado;
  const r = aplicarAcoes([{ tipo: "estilo", estilo: "outro" }], { draft: draft as never, atual: atual as never, marca: { fotosDoEstudio: 6 } });
  resumos.push(JSON.stringify(r.porGrupo?.visual ?? r));
  const chave = kit.chaveDoVisual(draft.direcao);
  ok(!vistas.includes(chave), `"muda o estilo" #${i + 1}: visual nunca repetido (${draft.direcao.composicao} · ${draft.direcao.atmosfera})`);
  ok(draft.enquadramento.rotacao === 90 && draft.fotoUrl === fotoUrl && draft.dados.itens.length === 4 && draft.direcao.arquitetura === "educativo_callout",
    `"muda o estilo" #${i + 1}: foto, giro de 90° e os 4 benefícios preservados`);
  vistas.push(chave);
  comps.push(draft.direcao.composicao ?? kit.COMPOSICAO_PADRAO);
  atual = { ...draft, historico: [...atual.historico, { direcao: atual.direcao }], versao: atual.versao + 1 };
}
ok(new Set(comps.slice(0, 4)).size === 4, "as 3 primeiras trocas passam pelas 4 composições (esqueletos diferentes)", comps);
ok(comps[1] !== comps[0] && comps.slice(0, 4).every((c, i, a) => i === 0 || c !== a[i - 1]), "nenhuma troca repete o esqueleto anterior");
ok(/Revista|Degradê|Hero/.test(resumos[0]), "resumo fala do estilo novo (não só da cor)", resumos[0]);
const soCor = structuredClone(atual) as Estado;
aplicarAcoes([{ tipo: "atmosfera", atmosfera: "outra" }], { draft: soCor as never, atual: atual as never, marca: {} });
ok(soCor.direcao.composicao === atual.direcao.composicao && soCor.direcao.atmosfera !== atual.direcao.atmosfera, '"muda a cor" troca só o clima (o esqueleto fica)');

// ---------------------------------------------------------------------------
// 4. Prancha real (Takumi) — story 9:16 + feed 4:5
// ---------------------------------------------------------------------------
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kitMarca = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotosEstudio = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const brand = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url, instaName: b!.insta_name, nomeMarca: kitMarca.nomeMarca, logoScale: 1.8, fotosEstudio };

const rosto = fs.readFileSync("public/images/studio/emily-retrato.jpeg");
const fotoReal = `data:image/jpeg;base64,${rosto.toString("base64")}`;
const spec = (o: { direcao: Direcao; itens: string[]; formato: "feed" | "story" }) =>
  applyDesign({
    ...dados, itens: o.itens, mensagem_original: "post dos benefícios do brow lamination", formato: o.formato, fotoSeed: 1, fotoUrl: fotoReal,
    direcao: o.direcao, textoEditado: true,
  } as never, brand as never);

const CENARIOS: { nome: string; direcao: Direcao; itens: string[]; formato: "feed" | "story" }[] = [
  { nome: "arq-1-degrade-claro", direcao: dir("editorial-claro", "degrade_imersivo"), itens: BENEF4, formato: "story" },
  { nome: "arq-1-degrade-escuro", direcao: dir("luxo-escuro", "degrade_imersivo"), itens: BENEF4, formato: "story" },
  { nome: "arq-2-degrade-invertido", direcao: dir("soft-marca", "degrade_invertido"), itens: BENEF4, formato: "story" },
  { nome: "arq-3-revista-lista", direcao: dir("editorial-claro", "revista_lista"), itens: BENEF5, formato: "story" },
  { nome: "arq-4-hero-cartao", direcao: dir("luxo-escuro", "hero_cartao"), itens: BENEF4, formato: "story" },
  { nome: "arq-1-degrade-feed", direcao: dir("soft-marca", "degrade_imersivo"), itens: BENEF4, formato: "feed" },
  { nome: "extra-degrade-5-beneficios", direcao: dir("soft-marca", "degrade_imersivo"), itens: BENEF5, formato: "story" },
];
const arquivos: string[] = [];
for (const c of CENARIOS) {
  const s = spec(c);
  const e = s.editorial!;
  ok(e.composicao === c.direcao.composicao && e.foto.url === fotoReal, `${c.nome}: composição ${e.composicao} com a foto dela`);
  ok(/Brow \*?Lamination/.test(e.serifa), `${c.nome}: manchete "${e.serifa.replace(/\*/g, "")}"`);
  ok(kit.beneficiosDesenhados(e).length === c.itens.length, `${c.nome}: ${c.itens.length} benefícios desenhados (sem perder nenhum)`);
  const t0 = performance.now();
  const png = await renderArt(s, { format: "png" });
  fs.writeFileSync(`${SAIDA}/${c.nome}.png`, png);
  arquivos.push(c.nome);
  const meta = await sharp(png).metadata();
  ok(meta.width === 1080 && meta.height === (c.formato === "story" ? 1920 : 1350), `render ${c.nome} (${Math.round(performance.now() - t0)} ms)`);
}

// Prancha: as 5 do story lado a lado + o feed.
const doStory = arquivos.filter((a) => a.startsWith("arq-") && !a.endsWith("-feed"));
const imgs = await Promise.all([...doStory, "arq-1-degrade-feed"].map((a) => sharp(`${SAIDA}/${a}.png`).resize({ height: 960 }).toBuffer({ resolveWithObject: true })));
const largura = imgs.reduce((s, x) => s + x.info.width + 28, 28);
await sharp({ create: { width: largura, height: 1016, channels: 3, background: "#FFFFFF" } })
  .composite(imgs.map((x, n) => ({ input: x.data, left: 28 + imgs.slice(0, n).reduce((s, y) => s + y.info.width + 28, 0), top: 28 })))
  .png().toFile(`${SAIDA}/prancha-estilos-degrade.png`);

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
