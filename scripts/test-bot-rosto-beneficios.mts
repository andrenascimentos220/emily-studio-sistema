// Testes do bot de posts (Kit Editorial / Takumi) para o atendimento real de Brow Lamination:
//   1. rosto COMPLETO: a foto da cliente entra inteira (retrato), sem texto/pílula sobre ela;
//   2. benefícios pedidos = benefícios DESENHADOS (e o resumo só afirma o que está na arte);
//   3. "tire os benefícios" / "coloque os benefícios" reconhecidos;
//   4. foto da cliente nunca vira trio do banco; o giro sobrevive à troca de estilo; reply = snapshot completo;
//   5. sem "afasta a foto" quando a foto já está no mais aberto; digitação rápida ("sua só mais um pouquinho").
// Sem servidor, sem navegador e sem GPT. Lê a marca real (paleta + logo) do Supabase só para o render.
//   npx tsx --tsconfig tsconfig.json scripts/test-bot-rosto-beneficios.mts
// Saída: qa-output/bot-rosto/*.png + folha de contato.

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
const ctx = await import("../lib/flow/context");
const { MSG } = await import("../lib/flow/messages");
const { renderArt } = await import("../lib/render/art");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");

const SAIDA = "qa-output/bot-rosto";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(cond ? "ok    " : "FALHOU", nome, extra === undefined ? "" : JSON.stringify(extra));
};

type Direcao = import("../lib/design/kit").Direcao;

// ---------------------------------------------------------------------------
// 1. Regras do Kit: benefícios e foto da cliente
// ---------------------------------------------------------------------------
const base = { temOferta: false, fotosDoEstudio: 6, mensagem: "post de brow lamination" };
const comBenef = kit.arquiteturasPossiveis({ ...base, itens: 4 });
ok(!comBenef.includes("impacto_lembrete") && !comBenef.includes("agenda_vitrine"), "com benefícios: só arquiteturas que os desenham", comBenef);
ok(comBenef.every((a) => kit.ARQUITETURAS_COM_BENEFICIOS.includes(a)), "toda arquitetura possível desenha benefícios");
const comFoto = kit.arquiteturasPossiveis({ ...base, itens: 0, fotoPropria: true, mensagem: "agenda aberta" });
ok(!comFoto.includes("agenda_vitrine"), "foto da cliente: nunca a Agenda & Vitrine (trio do banco)", comFoto);
ok(kit.arquiteturaQueCabe("agenda_vitrine", { ...base, itens: 0, fotoPropria: true }) !== "agenda_vitrine", "agenda pedida com a foto dela cai numa arquitetura que mostra a foto");
ok(kit.arquiteturaQueCabe("impacto_lembrete", { ...base, itens: 4 }) === "educativo_callout", "impacto + benefícios → educativo (desenha os benefícios)");

// ---------------------------------------------------------------------------
// 2. Comandos do WhatsApp
// ---------------------------------------------------------------------------
for (const t of ["Tire os benefícios", "sem benefícios", "tira as frases da foto", "remove os tópicos", "apaga a lista"]) {
  ok(ctx.pedidoTirarBeneficios(t), `"${t}" = tirar os benefícios`);
}
for (const t of ["coloque os benefícios", "adiciona os benefícios", "Faz um post de brow lamination com os benefícios", "os benefícios"]) {
  ok(ctx.pedidoDeBeneficios(t), `"${t}" = colocar os benefícios`);
}
ok(!ctx.pedidoDeBeneficios("tira os benefícios") && !ctx.pedidoTirarBeneficios("coloca os benefícios"), "colocar ≠ tirar");
ok(!ctx.pedidoTirarBeneficios("tira a legenda"), '"tira a legenda" não mexe nos benefícios');
const digitado = ctx.corrigirDigitacaoDePosicao("sua só mais um pouquinho", "suba a foto");
ok(Boolean(digitado) && ctx.pedidoDePosicaoFoto(digitado!)?.vertical === "subir", '"sua só mais um pouquinho" depois de "suba a foto" = subir', digitado);
ok(ctx.corrigirDigitacaoDePosicao("mais um pouquinho", "mais pra direita") === "mais pra direita", '"mais um pouquinho" repete o ajuste anterior');
ok(ctx.corrigirDigitacaoDePosicao("sua foto ficou linda", "muda o título") === null, "fora do contexto de posição, nada é corrigido");
ok(ctx.pedeOutraFotoPropria("usa outra foto") && !ctx.pedeOutraFotoPropria("usa outra foto do banco"), '"usa outra foto" (dela) ≠ "foto do banco"');
ok(ctx.outraFotoPropria({ fotoUrl: "a.jpg", historico: [] }, "a.jpg") === null, "sem outra foto dela: null (resposta objetiva, sem versão duplicada)");
ok(ctx.outraFotoPropria({ fotoUrl: "a.jpg", historico: [] }, "b.jpg") === "b.jpg", "outra foto recente dela é usada de fato");

// Limite do enquadramento: no mais aberto, nunca "afasta a foto".
const limite = MSG.fotoNoLimite(["de cima"], true, true);
ok(!/afasta/i.test(limite) && /girar/i.test(limite), "no zoom mínimo o aviso não sugere afastar (sugere girar/estilo/outra foto)", limite);
ok(!/afasta/i.test(MSG.fotoJaAberta), "fotoJaAberta sem sugerir afastar");

// ---------------------------------------------------------------------------
// 3. Marca real + foto de rosto local
// ---------------------------------------------------------------------------
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kitMarca = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotosEstudio = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const brand = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url, instaName: b!.insta_name, nomeMarca: kitMarca.nomeMarca, logoScale: 1.8, fotosEstudio, servicos: kitMarca.servicos ?? [] };

const rosto = fs.readFileSync("public/images/studio/emily-retrato.jpeg");
const fotoUrl = `data:image/jpeg;base64,${rosto.toString("base64")}`;
// A mesma foto "deitada" (como chega sem EXIF): girar 90° no bot a põe em pé.
const deitada = await sharp(rosto).rotate(-90).jpeg({ quality: 90 }).toBuffer();
const fotoDeitada = `data:image/jpeg;base64,${deitada.toString("base64")}`;

const dados = {
  nicho: "design de sobrancelhas", texto_destaque: "Brow Lamination", subtitulo: "Fios alinhados por semanas", acao_promocional: "",
  selo: "", servicos: ["Brow lamination"], legenda: "", hashtags: [], categoria_imagem: "sobrancelhas",
};
const BENEF = ["Fios alinhados e penteados", "Volume natural", "Efeito duradouro", "Rotina mais prática"];
const dir = (arquitetura: Direcao["arquitetura"], atmosfera: Direcao["atmosfera"] = "soft-marca"): Direcao => ({
  arquitetura, atmosfera, cursiva: "o segredo do", serifa: "Brow *Lamination*", kicker: "Design de sobrancelhas", pilulas: [], diferenciais: [], tituloBase: "Brow Lamination",
});
const spec = (o: { direcao: Direcao; itens?: string[]; formato?: "feed" | "story"; url?: string; enquadramento?: object; subtitulo?: string; selo?: string }) =>
  applyDesign({
    ...dados, itens: o.itens ?? [], subtitulo: o.subtitulo ?? dados.subtitulo, selo: o.selo ?? "", mensagem_original: o.selo ? `promoção de brow lamination com ${o.selo}` : "post de brow lamination com os benefícios",
    formato: o.formato ?? "feed", fotoSeed: 1, fotoUrl: o.url ?? fotoUrl, direcao: o.direcao, enquadramento: o.enquadramento as never, textoEditado: true,
  } as never, brand as never);

// Benefícios pedidos num estilo que não os desenha (Impacto) → arquitetura que desenha, com os 4 itens.
const sImp = spec({ direcao: dir("impacto_lembrete"), itens: BENEF });
ok(sImp.editorial!.arquitetura === "educativo_callout", "benefícios ativos no Impacto → Educativo", sImp.editorial!.arquitetura);
ok(kit.beneficiosDesenhados(sImp.editorial).length === 4, "os 4 benefícios vão para a arte", kit.beneficiosDesenhados(sImp.editorial));
const resumo = ctx.resumoDoTextoReal('título "Brow lamination", subtítulo "x" e 5 tópicos na arte', sImp);
ok(/4 benefícios na arte/.test(resumo) && !/Editorial List|5 tópicos/.test(resumo), "resumo fiel: anuncia só os benefícios desenhados", resumo);
ok(/título "o segredo do Brow Lamination"/.test(resumo), "resumo usa a manchete desenhada (cursiva + serifa)", resumo);
// Benefícios da direção (sem tópicos no post) também são a fonte; "tira" zera os dois.
const sPil = spec({ direcao: { ...dir("educativo_callout"), pilulas: ["Fios *alinhados*", "Volume *natural*"] } });
ok(sPil.editorial!.itens.length === 2, "sem tópicos no post, os benefícios da direção são desenhados");
const sLimpo = spec({ direcao: dir("educativo_callout"), itens: [] });
ok(kit.beneficiosDesenhados(sLimpo.editorial).length === 0 && /sem benefícios na arte|sem os benefícios/.test(ctx.resumoDoTextoReal("sem a lista de tópicos", sLimpo)), '"tire os benefícios": arte limpa e resumo honesto');

// Foto da cliente: retrato (rosto inteiro), nunca o trio do banco.
const sAg = spec({ direcao: dir("agenda_vitrine", "editorial-claro") });
ok(sAg.editorial!.arquitetura !== "agenda_vitrine" && sAg.editorial!.foto.url === fotoUrl, "agenda pedida com a foto dela: a arte mantém a foto dela", sAg.editorial!.arquitetura);
ok(sAg.editorial!.trio.length === 0, "nenhuma foto do banco entra no lugar da dela");
ok(kit.fotoEmRetrato(sAg.editorial!) && sAg.editorial!.foto.alvos.length === 0, "foto dela em retrato, sem setas/pílulas sobre o rosto");

// Subtítulo que repete a manchete sai.
const sRep = spec({ direcao: dir("impacto_lembrete"), subtitulo: "Brow lamination" });
ok(!/brow lamination/i.test(sRep.editorial!.subtitulo), "subtítulo que repete o título não é desenhado", sRep.editorial!.subtitulo);

// Giro (v4) sobrevive à troca de estilo (v5) e à conversão para story.
const estado = (direcao: Direcao, enquadramento?: object) =>
  ({ dados: { ...dados, itens: [] }, direcao, enquadramento, fotoUrl: fotoDeitada, fotoPropria: true, mensagens: ["post de brow lamination"], historico: [], versao: 4 }) as never;
const v4 = estado(dir("impacto_lembrete", "luxo-escuro"), { zoom: 1, x: null, y: null, rotacao: 90 });
const draft = { ...(v4 as object) } as { direcao: Direcao; enquadramento?: { rotacao?: number } };
aplicarAcoes([{ tipo: "estilo", estilo: "outro" }], { draft: draft as never, atual: v4, marca: { fotosDoEstudio: 6 } });
ok(draft.enquadramento?.rotacao === 90, "troca de estilo mantém o giro de 90° da foto", draft.enquadramento);
ok(draft.direcao.arquitetura !== "agenda_vitrine", "troca de estilo com a foto dela não cai no trio do banco", draft.direcao.arquitetura);
const comStory = { ...(draft as object) } as { formato?: string; enquadramento?: { rotacao?: number } };
aplicarAcoes([{ tipo: "formato", formato: "story" }], { draft: comStory as never, atual: draft as never, marca: {} });
ok(comStory.formato === "story" && comStory.enquadramento?.rotacao === 90, "feed → story mantém o giro");

// Reply: snapshot completo da versão citada.
const snap = { dados: { ...dados, itens: BENEF }, formato: "feed", fotoUrl: fotoDeitada, fotoPropria: true, fotoSeed: 1, enquadramento: { zoom: 1, x: null, y: null, rotacao: 90 }, direcao: dir("educativo_callout"), versao: 4, imageUrl: "v4.jpg", assinatura: "x" };
const campos = ctx.estadoDaArteCitada(snap as never);
ok(campos.fotoUrl === fotoDeitada && (campos.enquadramento as { rotacao?: number }).rotacao === 90 && campos.direcao?.arquitetura === "educativo_callout" && campos.dados?.itens?.length === 4,
  "reply restaura foto, giro, direção, textos e benefícios da versão citada");
ok(!("imageUrl" in campos) && !("versao" in campos), "reply não reaproveita a imagem/número da versão antiga");

// ---------------------------------------------------------------------------
// 4. Render real (Takumi) — feed e story
// ---------------------------------------------------------------------------
const CENARIOS: { nome: string; s: ReturnType<typeof spec> }[] = [
  { nome: "educativo-beneficios-feed", s: spec({ direcao: dir("educativo_callout"), itens: BENEF }) },
  { nome: "educativo-beneficios-story", s: spec({ direcao: dir("educativo_callout"), itens: BENEF, formato: "story" }) },
  { nome: "impacto-sem-beneficios-feed", s: spec({ direcao: dir("impacto_lembrete", "luxo-escuro") }) },
  { nome: "impacto-sem-beneficios-story", s: spec({ direcao: dir("impacto_lembrete", "luxo-escuro"), formato: "story" }) },
  { nome: "lista-feed", s: spec({ direcao: dir("lista_editorial", "editorial-claro"), itens: [...BENEF, "Resultado em uma sessão"] }) },
  { nome: "promocao-feed", s: spec({ direcao: dir("promocao_oferta", "luxo-escuro"), selo: "20% OFF" }) },
  { nome: "agenda-pedida-com-foto-dela-feed", s: spec({ direcao: dir("agenda_vitrine", "editorial-claro") }) },
  { nome: "girada-v5-troca-estilo-feed", s: spec({ direcao: draft.direcao, url: fotoDeitada, enquadramento: draft.enquadramento }) },
  { nome: "girada-v5-story", s: spec({ direcao: draft.direcao, url: fotoDeitada, enquadramento: draft.enquadramento, formato: "story" }) },
];
const arquivos: string[] = [];
for (const c of CENARIOS) {
  const t0 = performance.now();
  const png = await renderArt(c.s, { format: "png" });
  fs.writeFileSync(`${SAIDA}/${c.nome}.png`, png);
  arquivos.push(c.nome);
  const meta = await sharp(png).metadata();
  const e = c.s.editorial!;
  ok(meta.width === 1080 && meta.height === (e.formato === "story" ? 1920 : 1350), `render ${c.nome} (${kit.ARQUITETURA_INFO[e.arquitetura].nome} · ${kit.ATMOSFERA_INFO[e.atmosfera].nome}, ${Math.round(performance.now() - t0)} ms)`);
}
// A foto girada fica EM PÉ (mais alta que larga) no cartão do retrato: confere pelo recorte real.
const { prepararRetrato } = await import("../lib/render/editorial/foto");
const emPe = await prepararRetrato(fotoDeitada, 968, 860, undefined, "#FFFFFF", 1, { zoom: 1, x: null, y: null, rotacao: 90 });
ok(emPe.h > emPe.w, "foto deitada + giro 90° = cartão em pé", { w: emPe.w, h: emPe.h });
const inteira = await prepararRetrato(fotoUrl, 968, 860);
const meta0 = await sharp(rosto).rotate().metadata();
ok(Math.abs(inteira.w / inteira.h - meta0.width! / meta0.height!) < 0.01, "retrato = foto INTEIRA (mesma proporção, nada cortado)", { cartao: inteira.w / inteira.h, foto: meta0.width! / meta0.height! });

// Folha de contato (feed e story lado a lado).
const imgs = await Promise.all(arquivos.map((a) => sharp(`${SAIDA}/${a}.png`).resize({ height: 760 }).toBuffer({ resolveWithObject: true })));
const largura = imgs.reduce((s, x) => s + x.info.width + 20, 20);
await sharp({ create: { width: largura, height: 800, channels: 3, background: "#FFFFFF" } })
  .composite(imgs.map((x, n) => ({ input: x.data, left: 20 + imgs.slice(0, n).reduce((s, y) => s + y.info.width + 20, 0), top: 20 })))
  .png().toFile(`${SAIDA}/folha.png`);

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
