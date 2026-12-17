// Testes das correções de 10/12 (gravação real da Emily + aviso da vitrine que não chegou):
//   1. "sobe o rosto" SOBE o rosto na arte (Y do recorte aumenta) e "desce" desce — em passos de 15%;
//   2. "Agora cria um para storie" herda o post aprovado (Brow Lamination) sem CURSO ADVANCED BROW /
//      GARANTA SUA VAGA; curso só quando ela fala de curso;
//   3. "tira o nome Curso Advanced Brow" remove a etiqueta (kicker) de verdade;
//   4. "desce o degradê"/"mais foto"/"meio a meio" mexe na divisão foto × texto sem trocar o estilo;
//   5. foto paisagem das duas sobrancelhas + "mostre as duas sobrancelhas": largura inteira, sem cortar as pontas;
//   6. Frente 1: statuses da Meta (131047/failed) viram "aviso não entregue" e o template sai no formato da Meta.
// PNGs em qa-output/bot-correcoes-v2/ (fora do git). Sem servidor, navegador nem GPT.
//   npx tsx --tsconfig tsconfig.json scripts/test-bot-correcoes-v2.mts

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.RENDER_ENGINE = "takumi";

const sharp = (await import("sharp")).default;
const { createClient } = await import("@supabase/supabase-js");
const contexto = await import("../lib/flow/context");
const { aplicarAcoes } = await import("../lib/flow/actions");
const styles = await import("../lib/design/styles");
const textos = await import("../lib/flow/textos-da-arte");
const fotoPedidos = await import("../lib/flow/foto-pedidos");
const aviso = await import("../lib/whatsapp/aviso-template");
const envio = await import("../lib/whatsapp/send");
const caption = await import("../lib/design/caption");
const { applyDesign } = await import("../lib/design/engine");
const { renderArt } = await import("../lib/render/art");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");
const fotoEditorial = await import("../lib/render/editorial/foto");
const kit = await import("../lib/design/kit");

const SAIDA = "qa-output/bot-correcoes-v2";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(cond ? "ok    " : "FALHOU", nome, extra === undefined ? "" : JSON.stringify(extra));
};
const secao = (t: string) => console.log(`\n— ${t}`);

// ---------------------------------------------------------------------------
secao("1. Direção do rosto: sobe = PARA CIMA na arte, desce = PARA BAIXO");
// ---------------------------------------------------------------------------
for (const t of ["sobe um pouco mais o rosto da foto", "Suba o rosto da cliente", "mais pra cima a foto", "sobe a foto"]) {
  ok(contexto.pedidoDePosicaoFoto(t)?.vertical === "subir", `"${t}" → subir`, contexto.pedidoDePosicaoFoto(t));
}
for (const t of ["Desce mais o rosto dela", "desce a foto", "mais pra baixo o rosto"]) {
  ok(contexto.pedidoDePosicaoFoto(t)?.vertical === "descer", `"${t}" → descer`, contexto.pedidoDePosicaoFoto(t));
}
ok(contexto.pedidoDePosicaoFoto("mostra mais o topo da foto")?.vertical === "topo", '"mostra mais o topo da foto" → topo (revelar, não mover)');
ok(contexto.pedidoDePosicaoFoto("desce o fundo rosa") === null, '"desce o fundo rosa" não é posição da foto');

type Est = { enquadramento: { zoom: number; x: number | null; y: number | null } };
const passo = (atual: Est, vertical: string) => {
  const draft = structuredClone(atual);
  const r = aplicarAcoes([{ tipo: "posicao_foto", horizontal: "manter", vertical }], { draft: draft as never, atual: atual as never, marca: {} });
  return { draft, resumo: JSON.stringify(r.porGrupo?.visual ?? []) };
};
const e0: Est = { enquadramento: { zoom: 1, x: null, y: null } };
const s1 = passo(e0, "subir");
const s2 = passo(s1.draft, "subir");
const d1 = passo(e0, "descer");
ok(s1.draft.enquadramento.y === 0.15 && s2.draft.enquadramento.y === 0.3, '"sobe" aumenta Y em passos de 15% (0 → 0,15 → 0,30)', [s1.draft.enquadramento.y, s2.draft.enquadramento.y]);
ok(d1.draft.enquadramento.y === -0.15, '"desce" diminui Y (0 → −0,15)', d1.draft.enquadramento.y);
ok(/mais para cima/.test(s1.resumo) && /mais para baixo/.test(d1.resumo), "feedback fiel: “rosto/foto movido mais para cima/baixo”", [s1.resumo, d1.resumo]);
let topo: Est = { enquadramento: { zoom: 1, x: null, y: 0.95 } };
topo = passo(topo, "subir").draft;
ok(topo.enquadramento.y === 1, "limite: Y nunca passa de 100%", topo.enquadramento.y);
// Recorte: Y maior → janela mais baixa na foto original → o conteúdo (rosto) SOBE na arte.
const sobra = 400, auto = 100;
const yPct = (p: number | null) => styles.posicaoNoRecorte(sobra, p, auto) / sobra;
ok(yPct(0.15) > yPct(null) && yPct(null) > yPct(-0.15), "object-position Y%: sobe ↑ (40% > 25% > 10%) / desce ↓", [yPct(0.15), yPct(null), yPct(-0.15)]);
ok(yPct(-1) === 0 && yPct(1) === 1, "recorte sempre dentro da foto (0%..100%)");

// ---------------------------------------------------------------------------
secao("2. Story herdando o post aprovado (nada de curso inventado)");
// ---------------------------------------------------------------------------
for (const t of ["Agora cria um para storie", "faz um story desse", "e pro stories?", "agora cria um story com o mesmo tema"]) {
  ok(textos.pedeStoryDoPostAprovado(t), `"${t}" → story do post aprovado`);
}
for (const t of ["faz um story de natal com 20% off", "agora cria um story sobre volume brasileiro", "cria um post de cílios"]) {
  ok(!textos.pedeStoryDoPostAprovado(t), `"${t}" → tema novo (não herda)`);
}
ok(textos.pedeMesmoTemaDoPost("no mesmo tema do brow lamination que vc fez o post, com os benefícios"), '"no mesmo tema … que vc fez o post" → refaz a partir do aprovado');

const aprovado = {
  nicho: "design de sobrancelhas", texto_destaque: "Brow Lamination", subtitulo: "Fios alinhados e naturais", acao_promocional: "",
  selo: "", servicos: ["Brow Lamination"], legenda: "", hashtags: [], categoria_imagem: "sobrancelhas" as const,
  itens: ["Fios *alinhados*", "Mais *preenchidas*", "Efeito *natural*", "Dura *semanas*"],
};
// O que o GPT inventou no vídeo: curso + "GARANTA SUA VAGA".
const inventado = { ...aprovado, texto_destaque: "Desperte sua criatividade na sobrancelha", servicos: ["Curso Advanced Brow"], acao_promocional: "Curso Advanced Brow — garanta sua vaga" };
const limpo = textos.semCursoInventado(inventado as never, ["Agora cria um para storie"]);
ok(limpo.mudou && !caption.ehPostDeCurso(limpo.dados), "curso inventado sai dos dados quando ela não falou de curso", limpo.dados);
ok(!textos.semCursoInventado(inventado as never, ["quero divulgar a turma do curso advanced brow"]).mudou, "ela falou de curso/turma: fica curso");
ok(!textos.semCursoInventado(inventado as never, ["post do Advanced Brow"], { cursos: ["Curso Advanced Brow"] }).mudou, "citou o curso da marca pelo nome: fica curso");
ok(textos.ctaDeCurso("GARANTA SUA VAGA") && !textos.ctaDeCurso("AGENDE PELO LINK DA BIO"), "CTA de curso reconhecido");
ok(textos.temaMudou(inventado, aprovado), "curso → Brow Lamination = tema mudou (recalcula etiqueta/botão/foto)");
ok(textos.kickerDoTema(aprovado) === "Design de sobrancelhas", 'etiqueta do tema: "Design de sobrancelhas"', textos.kickerDoTema(aprovado));

// ---------------------------------------------------------------------------
secao("3. \"tira o nome Curso Advanced Brow\" remove a etiqueta");
// ---------------------------------------------------------------------------
const naArte = { kicker: "CURSO ADVANCED BROW", titulo: "Brow Lamination", subtitulo: "Desperte sua criatividade na sobrancelha", cta: "GARANTA SUA VAGA" };
for (const t of ["tira o nome Curso Advanced Brow", "tira o nome ali advanced brow pq não é sobre curso", "retire o nome Curso Advanced Brow", "remove o advanced brow"]) {
  const r = textos.pedidoDeRemoverTexto(t, naArte);
  ok(r?.campo === "kicker", `"${t}" → etiqueta`, r);
}
ok(textos.pedidoDeRemoverTexto("tira o nome ali advanced brow pq não é sobre curso", naArte)?.naoECurso === true, '"não é sobre curso" reconhecido');
ok(textos.pedidoDeRemoverTexto("tira o garanta sua vaga", naArte)?.campo === "cta", '"tira o garanta sua vaga" → botão');
ok(textos.pedidoDeRemoverTexto("tira os benefícios", naArte) === null, "benefícios têm ação própria (não é texto da arte)");

type Direcao = import("../lib/design/kit").Direcao;
const direcaoCurso: Direcao = {
  arquitetura: "educativo_callout", atmosfera: "soft-marca", composicao: "degrade_imersivo", cursiva: "Brow Lamination",
  serifa: "Sobrancelhas *alinhadas* e definidas", kicker: "CURSO ADVANCED BROW", pilulas: [], diferenciais: [], tituloBase: aprovado.texto_destaque,
};
const comEtiqueta = { dados: aprovado, direcao: direcaoCurso, ocultar: [] as string[] };
const semEtiqueta = structuredClone(comEtiqueta);
aplicarAcoes([{ tipo: "etiqueta", texto: "remover" }], { draft: semEtiqueta as never, atual: comEtiqueta as never, marca: {} });
ok(semEtiqueta.ocultar.includes("kicker"), "ação etiqueta=remover esconde o kicker", semEtiqueta.ocultar);

// ---------------------------------------------------------------------------
secao("4. Divisão foto × degradê, sem trocar o estilo");
// ---------------------------------------------------------------------------
const DIV: [string, string | null][] = [
  ["desce o degradê", "mais_foto"], ["mais foto", "mais_foto"], ["desça mais esse fundo rosa gradiente", "mais_foto"],
  ["meio a meio ou mais da foto do que da sombra", "mais_foto"], ["meio a meio", "meio"], ["menos texto", "mais_foto"],
  ["sobe o degradê", "menos_foto"], ["muda o fundo para rosa claro", null], ["desce o rosto", null],
];
for (const [t, esperado] of DIV) ok(fotoPedidos.pedidoDeDivisao(t) === esperado, `"${t}" → ${esperado}`, fotoPedidos.pedidoDeDivisao(t));
ok(fotoPedidos.proximaDivisao(undefined, "story", "mais_foto") === 0.58 && fotoPedidos.proximaDivisao(undefined, "story", "meio") === 0.5, "story: 52% → 58% (mais foto) / 50% (meio a meio)");
ok(fotoPedidos.proximaDivisao(0.68, "story", "mais_foto") === 0.68, "teto da foto (68%): o texto continua legível");

// ---------------------------------------------------------------------------
secao("5. Foto paisagem das duas sobrancelhas");
// ---------------------------------------------------------------------------
for (const t of ["mostre as duas sobrancelhas", "mostra a foto inteira", "não corta dos lados", "tá cortando as pontas da sobrancelha"]) {
  ok(fotoPedidos.pedidoFotoInteira(t), `"${t}" → foto inteira na largura`);
}
ok(!fotoPedidos.pedidoFotoInteira("aproxima a foto"), '"aproxima a foto" não é foto inteira');
// Foto REAL em paisagem: close das duas sobrancelhas recortado do retrato (2,2 : 1).
const retratoBuf = fs.readFileSync("public/images/studio/emily-retrato.jpeg");
const paisagemBuf = await sharp(retratoBuf).extract({ left: 262, top: 236, width: 308, height: 140 }).resize(1320, 600, { kernel: "lanczos3" }).jpeg({ quality: 94 }).toBuffer();
fs.writeFileSync(`${SAIDA}/_foto-paisagem-original.jpg`, paisagemBuf);
const paisagem = `data:image/jpeg;base64,${paisagemBuf.toString("base64")}`;
const fw = Math.round(1080 * 0.9);
const hInteira = await fotoEditorial.alturaParaFotoInteira({ url: paisagem, inteira: true }, fw);
ok(hInteira === Math.round(fw / 2.2), `pedido: janela ${fw}×${hInteira} = proporção da foto (100% da largura, pontas preservadas)`);
ok((await fotoEditorial.alturaParaFotoInteira({ url: paisagem }, fw)) === hInteira, "automático: foto paisagem já entra inteira (sem precisar pedir)");
ok((await fotoEditorial.alturaParaFotoInteira({ url: paisagem, inteira: false }, fw)) === null, "pediu para aproximar: volta ao recorte");
ok((await fotoEditorial.alturaParaFotoInteira({ url: `data:image/jpeg;base64,${retratoBuf.toString("base64")}` }, fw)) === null, "foto em pé: recorte normal");

// ---------------------------------------------------------------------------
secao("6. Frente 1 — aviso de agendamento: statuses e template");
// ---------------------------------------------------------------------------
const falhou = aviso.lerStatusDaMeta({ status: "failed", errors: [{ code: 131047, title: "Re-engagement message" }] });
ok(falhou.status === "falhou" && falhou.foraDaJanela && /24 h/.test(falhou.erro ?? ""), "failed 131047 → falhou (janela de 24 h fechada)", falhou);
const outra = aviso.lerStatusDaMeta({ status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] });
ok(outra.status === "falhou" && !outra.foraDaJanela && /131026/.test(outra.erro ?? ""), "failed 131026 → falhou com o código");
ok(aviso.lerStatusDaMeta({ status: "delivered" }).status === "entregue" && aviso.lerStatusDaMeta({ status: "read" }).status === "lido", "delivered/read → entregue/lido");
ok(aviso.statusAvanca("aceito", "falhou") && aviso.statusAvanca("aceito", "entregue") && !aviso.statusAvanca("lido", "entregue") && !aviso.statusAvanca("entregue", "falhou"), "status fora de ordem nunca rebaixa");
const selo = (s: Parameters<typeof aviso.seloDoAviso>[0]) => aviso.seloDoAviso(s);
ok(selo({ notificado_em: "2026-12-10T14:31:24Z", notificacao_erro: falhou.erro, notificacao_status: "falhou" })?.tom === "warning", "Meta devolveu falha → selo de alerta (nunca verde)");
ok(selo({ notificado_em: "2026-12-10T14:31:24Z", notificacao_erro: null, notificacao_status: "aceito" })?.tom === "default", "só aceito pela Meta → “aviso a caminho” (não verde)");
ok(selo({ notificado_em: "2026-12-10T14:31:24Z", notificacao_erro: null })?.tom === "default", "linha antiga (sem rastreio) → “aviso sem confirmação” (não verde)");
ok(selo({ notificado_em: "x", notificacao_erro: null, notificacao_status: "entregue" })?.tom === "success", "entregue → verde");
ok(aviso.templateNovoAgendamento({}) === null && aviso.templateNovoAgendamento({ WHATSAPP_TEMPLATE_NOVO_AGENDAMENTO: "novo_agendamento_vitrine" })?.idioma === "pt_BR", "template via env (idioma padrão pt_BR)");
const params = aviso.parametrosNovoAgendamento({
  cliente: "Marcela", telefone: "(73) 99999-0000", servico: "Design com Henna", valor: 45, dia: "2026-12-22", hora: "08:00", horaFim: "09:00",
  alergias: "", observacoes: "Primeira vez\nchego 10 min antes",
});
ok(params.length === 7 && params.every((p) => p && !/[\n\t]| {5,}/.test(p)), "7 parâmetros, nenhum vazio, sem quebra de linha (regra da Meta)", params);
ok((aviso.CORPO_TEMPLATE_NOVO_AGENDAMENTO.match(/\{\{\d\}\}/g) ?? []).length === 7, "corpo do template com {{1}}…{{7}}");

// Envio do template: payload no formato da Cloud API (fetch interceptado, nada sai daqui).
const fetchReal = globalThis.fetch;
const tokenReal = process.env.WHATSAPP_ACCESS_TOKEN;
const idReal = process.env.WHATSAPP_PHONE_NUMBER_ID;
let corpo: Record<string, unknown> | null = null;
process.env.WHATSAPP_ACCESS_TOKEN = "token-de-teste";
process.env.WHATSAPP_PHONE_NUMBER_ID = "000000";
globalThis.fetch = (async (_url: string, init?: { body?: string }) => {
  corpo = JSON.parse(init?.body ?? "{}");
  return new Response(JSON.stringify({ messages: [{ id: "wamid.TESTE" }] }), { status: 200 });
}) as typeof fetch;
const wamid = await envio.sendWhatsAppTemplate("5573999990000", { nome: "novo_agendamento_vitrine", idioma: "pt_BR" }, params, { quickReplyPayloads: ["ag_dia:2026-12-22", "ag_remarcar:abc", "ag_cancelar:abc"] });
globalThis.fetch = fetchReal;
process.env.WHATSAPP_ACCESS_TOKEN = tokenReal;
process.env.WHATSAPP_PHONE_NUMBER_ID = idReal;
const tpl = (corpo as unknown as { type: string; template: { name: string; language: { code: string }; components: { type: string; sub_type?: string; index?: string; parameters: unknown[] }[] } }) ?? null;
ok(wamid === "wamid.TESTE" && tpl?.type === "template" && tpl.template.name === "novo_agendamento_vitrine" && tpl.template.language.code === "pt_BR", "envio type=template com nome e idioma");
ok(tpl?.template.components.filter((c) => c.type === "body")[0]?.parameters.length === 7, "body com os 7 parâmetros");
ok(tpl?.template.components.filter((c) => c.type === "button" && c.sub_type === "quick_reply").map((c) => c.index).join(",") === "0,1,2", "3 botões quick_reply com payload (Agenda do dia, Remarcar, Cancelar)");

// ---------------------------------------------------------------------------
secao("Render real (Takumi) — PNGs para inspeção");
// ---------------------------------------------------------------------------
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kitMarca = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotosEstudio = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const brand = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url, instaName: b!.insta_name, nomeMarca: kitMarca.nomeMarca, logoScale: 1.8, fotosEstudio };
const fotoRosto = `data:image/jpeg;base64,${retratoBuf.toString("base64")}`;
const direcaoBrow: Direcao = { ...direcaoCurso, kicker: "Design de sobrancelhas" };

const design = (extra: Record<string, unknown>) =>
  applyDesign({
    ...aprovado, mensagem_original: "post do brow lamination com os benefícios", formato: "feed", fotoSeed: 1, fotoUrl: fotoRosto, fotoPropria: true,
    direcao: direcaoBrow, textoEditado: true, ...extra,
  } as never, brand as never);

// 01 × 02: mesmo feed, "sobe o rosto" 2× (y +0,30) × "desce o rosto" 2× (y −0,30).
const spSobe = design({ enquadramento: { zoom: 1, x: null, y: s2.draft.enquadramento.y } });
const spDesce = design({ enquadramento: { zoom: 1, x: null, y: passo(d1.draft, "descer").draft.enquadramento.y } });
const pngSobe = await renderArt(spSobe, { format: "png" });
const pngDesce = await renderArt(spDesce, { format: "png" });
fs.writeFileSync(`${SAIDA}/01-feed-sobe-rosto.png`, pngSobe);
fs.writeFileSync(`${SAIDA}/02-feed-desce-rosto.png`, pngDesce);
// Deslocamento vertical do conteúdo entre as duas: perfil de luz por linha na faixa da foto.
const perfil = async (png: Buffer) => {
  const { data } = await sharp(png).extract({ left: 240, top: 0, width: 600, height: 640 }).greyscale().resize(60, 640, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  return Array.from({ length: 640 }, (_, y) => data.subarray(y * 60, y * 60 + 60).reduce((s, v) => s + v, 0) / 60);
};
const [pa, pb] = await Promise.all([perfil(pngSobe), perfil(pngDesce)]);
let melhor = { d: 0, erro: Infinity };
for (let d = -300; d <= 300; d++) {
  let erro = 0, n = 0;
  for (let y = 60; y < 580; y++) {
    const y2 = y + d;
    if (y2 < 0 || y2 >= 640) continue;
    erro += Math.abs(pa[y] - pb[y2]);
    n++;
  }
  if (n > 300 && erro / n < melhor.erro) melhor = { d, erro: erro / n };
}
ok(melhor.d > 20, `PNG: o rosto do 01 (sobe) está ${melhor.d}px ACIMA do 02 (desce)`, melhor);

// 03: story Degradê Imersivo com "meio a meio ou mais da foto", benefícios do aprovado, sem curso.
const div = fotoPedidos.proximaDivisao(undefined, "story", fotoPedidos.pedidoDeDivisao("meio a meio ou mais da foto do que da sombra")!);
const sp3 = design({ formato: "story", divisaoFoto: div });
const e3 = sp3.editorial!;
ok(e3.composicao === "degrade_imersivo" && e3.foto.divisao === div, `story mantém o Degradê Imersivo com a divisão ${div}`, { composicao: e3.composicao, divisao: e3.foto.divisao });
ok(!/curso/i.test(e3.kicker) && !/vaga/i.test(e3.cta), `story: etiqueta "${e3.kicker}" e botão "${e3.cta}" (sem curso)`);
const png3 = await renderArt(sp3, { format: "png" });
fs.writeFileSync(`${SAIDA}/03-story-degrade-meio-a-meio.png`, png3);
// Altura da foto visível: até onde a faixa lateral (sem texto) ainda difere da cor de fundo da arte.
const fotoVisivel = async (png: Buffer, fundoHex: string) => {
  const { data, info } = await sharp(png).extract({ left: 0, top: 0, width: 44, height: 1920 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [r, g, bl] = [1, 3, 5].map((i) => parseInt(fundoHex.slice(i, i + 2), 16));
  let ultimo = 0;
  for (let y = 0; y < info.height; y++) {
    let dist = 0;
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      dist += Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - bl);
    }
    if (dist / info.width > 60) ultimo = y;
  }
  return ultimo / info.height;
};
const fundo3 = await sharp(png3).extract({ left: 4, top: 1900, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
const hex3 = `#${[...fundo3].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const prop = await fotoVisivel(png3, hex3);
ok(prop >= 0.5, `story: a foto ocupa ~${Math.round(prop * 100)}% da altura (≥ 50%)`, { prop: prop.toFixed(2), fundo: hex3 });
const sp3padrao = design({ formato: "story" });
const prop0 = await fotoVisivel(await renderArt(sp3padrao, { format: "png" }), hex3);
ok(prop0 >= 0.48, `story padrão (sem pedido): foto em ~${Math.round(prop0 * 100)}% da altura`, prop0.toFixed(2));

// 04: story Revista com a foto paisagem das duas sobrancelhas + "mostre as duas sobrancelhas".
const sp4 = design({
  formato: "story", fotoUrl: paisagem, fotoInteira: true, enquadramento: { zoom: 1, x: null, y: null },
  direcao: { ...direcaoBrow, composicao: "revista_lista" },
});
ok(sp4.editorial!.composicao === "revista_lista" && sp4.editorial!.foto.inteira === true, "story Revista com foto inteira");
const png4 = await renderArt(sp4, { format: "png" });
fs.writeFileSync(`${SAIDA}/04-story-foto-horizontal-duas-sobrancelhas.png`, png4);
for (const [nome, png, w, h] of [["01", pngSobe, 1080, 1350], ["02", pngDesce, 1080, 1350], ["03", png3, 1080, 1920], ["04", png4, 1080, 1920]] as const) {
  const meta = await sharp(png).metadata();
  ok(meta.width === w && meta.height === h, `render ${nome} (${w}×${h})`);
}
void kit;

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
