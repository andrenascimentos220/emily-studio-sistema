// Testes leves das edições no Kit Editorial (sem servidor, sem WhatsApp):
//   1. "muda o estilo" / "o estilo" giram arquitetura e/ou atmosfera, sem repetir e sem "não entendi";
//   2. "diminui o zoom da foto" muda o recorte quando há margem e avisa honestamente no limite;
//   3. giro/luz chegam à foto do Kit; rótulo sazonal no lugar da atmosfera.
//   npx tsx --tsconfig tsconfig.json scripts/test-kit-edicao.mts
// A parte de recorte baixa uma foto real do catálogo (lê só a URL pública do .env.local).

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
process.env.RENDER_ENGINE = "takumi";

const sharp = (await import("sharp")).default;
const kit = await import("../lib/design/kit");
const { applyDesign, visualSignature } = await import("../lib/design/engine");
const { aplicarAcoes } = await import("../lib/flow/actions");
const { campanhaDoPedido } = await import("../lib/design/seasonal");
const { prepararFotoReal } = await import("../lib/render/editorial/foto");

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(cond ? "ok    " : "FALHOU", nome, extra === undefined ? "" : JSON.stringify(extra));
};

// ---------------------------------------------------------------------------
// 1. Pedido genérico de estilo
// ---------------------------------------------------------------------------
for (const t of ["Muda o estilo", "O estilo", "troca o estilo", "outro estilo", "muda o visual", "quero outro modelo", "faz outro layout", "estilo diferente"]) {
  ok(kit.pedidoDeEstilo(t), `"${t}" é pedido de outro visual`);
}
for (const t of ["muda a cor do fundo", "troca o texto do título", "ajusta", "deixa mais escuro", "aprovado", "diminui o zoom da foto"]) {
  ok(!kit.pedidoDeEstilo(t), `"${t}" NÃO é troca genérica de estilo`);
}

const promo = { itens: 0, temOferta: true, fotosDoEstudio: 3, mensagem: "promoção de cílios 15% off" };
const d0: import("../lib/design/kit").Direcao = { arquitetura: "promocao_oferta", atmosfera: "soft-marca", cursiva: "Aproveite", serifa: "Extensão de *cílios*", kicker: "", pilulas: [], diferenciais: [], tituloBase: "Extensão de cílios" };
const vistas = [kit.chaveDoVisual(d0)];
let d = d0;
for (let i = 0; i < 2; i++) {
  d = kit.alternarDirecao(d, promo, vistas);
  ok(!vistas.includes(kit.chaveDoVisual(d)), `promoção, troca ${i + 1}: visual novo (${kit.chaveDoVisual(d)})`);
  vistas.push(kit.chaveDoVisual(d));
}
ok(d.arquitetura === "promocao_oferta", "promoção continua promoção (a oferta não some)");
const edu = kit.alternarDirecao({ ...d0, arquitetura: "educativo_callout" }, { itens: 3, temOferta: false, fotosDoEstudio: 3, mensagem: "benefícios dos cílios" });
// Desde 06/12 (94f9c24) o Educativo é um layout de RETRATO: "muda o estilo" troca a composição
// (Degradê Imersivo → Revista → …), mantendo a arquitetura que desenha os benefícios.
const eduBase = { ...d0, arquitetura: "educativo_callout" as const };
ok(edu.arquitetura === "educativo_callout" && kit.chaveDoVisual(edu) !== kit.chaveDoVisual(eduBase),
  "educativo troca de composição (visual novo, benefícios preservados)", `${edu.arquitetura}/${edu.composicao}`);

// Ação "estilo" pelo mesmo caminho do bot: a direção muda E a assinatura visual muda (arte é refeita).
const brand = { paleta: { fundo: "#373F47", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" }, nomeMarca: "Estúdio", instaName: "estudio" };
const dados = { nicho: "cílios", texto_destaque: "Extensão de cílios", subtitulo: "Só até sábado", acao_promocional: "15% off", selo: "15% OFF", servicos: ["Extensão de cílios"], legenda: "", hashtags: [], categoria_imagem: "beleza_cilios_maquiagem" };
const estado = (direcao: typeof d0, enquadramento?: object) =>
  ({ dados, direcao, enquadramento, mensagens: ["promoção 15% off"], historico: [], versao: 2 }) as never;
const spec = (s: { direcao: typeof d0; enquadramento?: object }) =>
  applyDesign({ ...dados, mensagem_original: "promoção 15% off", formato: "feed", fotoSeed: 1, direcao: s.direcao, enquadramento: s.enquadramento as never }, brand as never);
const atual = estado(d0);
const draft = { ...(atual as object) } as { direcao: typeof d0; enquadramento?: object };
const r = aplicarAcoes([{ tipo: "estilo", estilo: "outro" }], { draft: draft as never, atual, marca: { fotosDoEstudio: 3 } });
ok(r.aplicadas.length === 1 && kit.chaveDoVisual(draft.direcao) !== kit.chaveDoVisual(d0), "ação estilo troca a direção", r.aplicadas);
ok(visualSignature(spec(draft)) !== visualSignature(spec({ direcao: d0 })), "assinatura muda (a arte é refeita, nada de 'o que você quer mudar?')");

// ---------------------------------------------------------------------------
// 2. Zoom
// ---------------------------------------------------------------------------
const noLimite = { ...(estado(d0) as object) } as { direcao: typeof d0; enquadramento?: { zoom: number } };
const rz = aplicarAcoes([{ tipo: "zoom_foto", direcao: "afastar" }], { draft: noLimite as never, atual: estado(d0), marca: {} });
ok(rz.avisos.includes(kit.AVISO_FOTO_ABERTA) && !rz.aplicadas.length, "afastar no limite (zoom 1): aviso honesto, nenhuma mudança", rz);
ok(visualSignature(spec(noLimite)) === visualSignature(spec({ direcao: d0 })), "no limite a arte NÃO muda (sem versão falsa)");

const fechado = { ...d0, zoom: 1.4 };
const comMargem = { ...(estado(fechado) as object) } as { direcao: typeof d0; enquadramento?: object };
const rm = aplicarAcoes([{ tipo: "zoom_foto", direcao: "afastar" }], { draft: comMargem as never, atual: estado(fechado), marca: {} });
ok(rm.aplicadas.length === 1 && (comMargem.direcao.zoom ?? 1) < 1.4, "afastar com margem (1.4): zoom diminui", { aplicadas: rm.aplicadas, zoom: comMargem.direcao.zoom });
ok(spec(comMargem).editorial!.foto.zoom! < spec({ direcao: fechado }).editorial!.foto.zoom!, "a spec do Kit leva o zoom novo para a foto");
ok(kit.zoomDoKit(1, 0.85) === 1 && kit.zoomDoKit(1.4, 0.85) === 1.19, "zoom efetivo = direção × pedido, nunca abaixo de 1");

// Recorte real: zoom 1.4 → 1.15 muda os pixels; giro 90° também.
const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos-estudio/${process.env.QA_FOTO_ESTUDIO}`;
const cru = async (zoom: number, enq?: object) => {
  const f = await prepararFotoReal(base, 640, 1350, { x: 0.55, y: 0.65 }, "#F3E6E1", zoom, enq as never);
  return sharp(Buffer.from(f.src.split(",")[1], "base64")).resize(64, 135).raw().toBuffer();
};
const diff = (a: Buffer, b: Buffer) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const [z14, z115, z1, z1b, gir] = await Promise.all([cru(1.4), cru(comMargem.direcao.zoom ?? 1), cru(1), cru(1), cru(1, { zoom: 1, rotacao: 90 })]);
ok(diff(z14, z115) > 4, "recorte com zoom 1.4 × afastado é visivelmente diferente", diff(z14, z115).toFixed(1));
ok(diff(z1, z1b) < 0.5, "mesmo zoom = mesmo recorte (determinístico)", diff(z1, z1b).toFixed(2));
ok(diff(z1, gir) > 4, "girar a foto muda o recorte no Kit", diff(z1, gir).toFixed(1));

// ---------------------------------------------------------------------------
// 3. Rótulo sazonal
// ---------------------------------------------------------------------------
const natal = campanhaDoPedido("promoção de Natal nos cílios");
const sNatal = applyDesign({ ...dados, mensagem_original: "promoção de Natal", formato: "feed", fotoSeed: 1, direcao: d0, sazonal: natal }, brand as never);
ok(Boolean(natal) && Boolean(sNatal.temaPaleta), "Natal ativo: a spec traz o nome da paleta temática", sNatal.temaPaleta);
ok(spec({ direcao: d0 }).temaPaleta === null, "sem tema: rótulo fica a atmosfera");

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
