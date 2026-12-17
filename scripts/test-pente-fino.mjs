// Testes leves dos bugs corrigidos na auditoria de 11/12 (sem servidor, sem banco, sem chaves reais):
//   1. falha ao LER um JSON do Storage nunca vira "lista vazia" regravada por cima (folgas, galeria, fotos);
//   2. assinatura do webhook: recusa corpo alterado e ambiente de produção sem App Secret;
//   3. o servidor só baixa logo do próprio Storage (SSRF);
//   4. a segunda-feira da semana sai do fuso do estúdio, não do UTC do servidor;
//   5. falha de rede ou de plataforma nunca aparece com o texto técnico do navegador.
// Uso: node --no-warnings scripts/test-pente-fino.mjs
import "./_ts-alias.mjs";
import { createHmac } from "node:crypto";

const BASE = "https://projeto-de-teste.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-de-teste";

// Storage de mentira: arquivos em memória e um modo "fora do ar" só para leituras.
const arquivos = new Map();
let leituraFora = false;
let gravacoes = 0;
const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
globalThis.fetch = async (entrada, init = {}) => {
  const url = new URL(typeof entrada === "string" ? entrada : entrada.url ?? String(entrada));
  const metodo = (init.method ?? "GET").toUpperCase();
  if (url.pathname.startsWith("/storage/v1/bucket/")) return json({ id: "config", name: "config", public: false });
  const caminho = decodeURIComponent(url.pathname.replace(/^\/storage\/v1\/object\//, ""));
  if (metodo === "GET") {
    if (leituraFora) return json({ statusCode: "503", error: "unavailable", message: "Service Unavailable" }, 503);
    return arquivos.has(caminho) ? new Response(arquivos.get(caminho), { status: 200 }) : json({ statusCode: "404", error: "not_found", message: "Object not found" }, 400);
  }
  if (metodo === "DELETE") return json([]);
  gravacoes++;
  const corpo = init.body instanceof FormData ? await [...init.body.values()].find((v) => v instanceof Blob).text() : String(init.body);
  arquivos.set(caminho, corpo);
  return json({ Key: caminho, Id: "1" });
};

let falhas = 0;
const ok = (cond, nome, extra) => {
  console.log(`  ${cond ? "✔" : "✘"} ${nome}${cond || extra === undefined ? "" : ` — ${JSON.stringify(extra)}`}`);
  if (!cond) falhas++;
};
const rejeita = (p) => p.then(() => false, () => true);
const calado = async (fn) => {
  const { error, warn } = console;
  console.error = console.warn = () => {};
  try { return await fn(); } finally { Object.assign(console, { error, warn }); }
};

console.log("▸ Folgas, galeria e fotos sobrevivem a uma oscilação do Storage");
const MARCA = "00000000-0000-4000-8000-000000000001";
const { criarBloqueio, listarBloqueios, removerBloqueios } = await import("../lib/agenda/bloqueios.ts");
const { salvarExtrasItem } = await import("../lib/data/studio/catalogo-extras.ts");
const { carregarFotosEstudio } = await import("../lib/data/studio-photos.ts");
const amanha = (h) => new Date(Date.now() + 86_400_000 + h * 3_600_000).toISOString();

ok((await listarBloqueios(MARCA)).length === 0, "arquivo que ainda não existe = nenhuma folga");
const primeira = await criarBloqueio(MARCA, { inicio: amanha(0), fim: amanha(1) });
await criarBloqueio(MARCA, { inicio: amanha(2), fim: amanha(3) });
ok((await listarBloqueios(MARCA)).length === 2, "duas folgas gravadas");

leituraFora = true;
const antes = gravacoes;
await calado(async () => {
  ok(await rejeita(criarBloqueio(MARCA, { inicio: amanha(4), fim: amanha(5) })), "criar folga com o Storage fora falha, em vez de gravar");
  ok(await rejeita(removerBloqueios(MARCA, [primeira.id])), "remover folga também");
  ok(await rejeita(salvarExtrasItem(MARCA, "item", { fotos: ["x"], exibirValor: false })), "galeria do catálogo também");
  ok(await rejeita(carregarFotosEstudio(MARCA)), "catálogo de fotos não volta vazio");
  ok((await listarBloqueios(MARCA)).length === 0, "para exibir, a leitura segue tolerante (não derruba a vitrine)");
});
ok(gravacoes === antes, "nada foi gravado por cima", { antes, depois: gravacoes });
leituraFora = false;
ok((await listarBloqueios(MARCA)).length === 2, "as duas folgas continuam lá");

console.log("▸ Assinatura do webhook da Meta");
const { conferirAssinatura, iguais } = await import("../lib/whatsapp/assinatura.ts");
const corpo = '{"object":"whatsapp_business_account"}';
const assinar = (c, s) => `sha256=${createHmac("sha256", s).update(c).digest("hex")}`;
const prod = { segredo: "segredo-de-teste", producao: true };
ok(conferirAssinatura(corpo, assinar(corpo, prod.segredo), prod) === "ok", "assinatura correta passa");
ok(conferirAssinatura(`${corpo} `, assinar(corpo, prod.segredo), prod) === "nao-confere", "corpo alterado é recusado");
ok(conferirAssinatura(corpo, assinar(corpo, "outro"), prod) === "nao-confere", "segredo errado é recusado");
ok(conferirAssinatura(corpo, null, prod) === "cabecalho-invalido", "sem cabeçalho é recusado");
ok(conferirAssinatura(corpo, null, { segredo: undefined, producao: true }) === "sem-segredo-producao", "produção sem App Secret recusa tudo");
ok(conferirAssinatura(corpo, null, { segredo: undefined, producao: false }) === "sem-segredo-dev", "desenvolvimento sem App Secret segue");
ok(iguais("abc", "abc") && !iguais("abc", "abd") && !iguais("abc", "abcd"), "comparação do token de verificação");

console.log("▸ Só baixa imagem do próprio Storage");
const { imagemDoNossoStorage } = await import("../lib/net/imagem-permitida.ts");
ok(imagemDoNossoStorage(`${BASE}/storage/v1/object/public/logos/logo.png`, BASE), "logo do painel");
for (const u of [
  "http://169.254.169.254/latest/meta-data", "http://localhost:3000/api", "https://outro.supabase.co/storage/v1/object/public/logos/a.png",
  `${BASE}.malicioso.com/storage/v1/object/public/a.png`, `${BASE}/rest/v1/clientes`, `${BASE}/storage/v1/object/public/../../../rest/v1/clientes`, "nada", "", null,
]) ok(!imagemDoNossoStorage(u, BASE), `recusa ${u || "vazio"}`);

console.log("▸ Segunda-feira no fuso do estúdio");
const { mondayOf } = await import("../lib/planning/weekly.ts");
ok(mondayOf(new Date("2026-12-14T01:00:00Z")) === "2026-12-07", "domingo 13/12 às 22h (14/12 em UTC) ainda é a semana do dia 7", mondayOf(new Date("2026-12-14T01:00:00Z")));
ok(mondayOf(new Date("2026-12-14T03:00:00Z")) === "2026-12-14", "segunda 00h já é a semana nova");
ok(mondayOf(new Date("2026-12-11T12:00:00Z")) === "2026-12-07", "sexta volta para a segunda");

console.log("▸ Logs sem dados pessoais");
const { conteudo, semTelefone } = await import("../lib/whatsapp/registro.ts");
ok(!conteudo({ cliente: "Lorena", telefone: "5573999990123" }, {}).match(/Lorena|0123/), "comando de agenda não vai para o log");
ok(conteudo("oi", { WHATSAPP_LOG_BODY: "1" }) === "oi", "a depuração explícita mostra o conteúdo");
ok(!semTelefone(`${BASE}/storage/v1/object/public/fotos-clientes/5573999990123/a.jpg`).includes("5573999990123"), "telefone fora do caminho da foto");

console.log("▸ Mensagens de erro do envio de fotos");
const { SEM_CONEXAO, caberEm, lerResposta, mensagemDeErro } = await import("../lib/studio/envio.ts");
const erroDe = async (r) => lerResposta(r, "padrão").then(() => null, (e) => mensagemDeErro(e, "padrão"));
ok(mensagemDeErro(new TypeError("Failed to fetch"), "padrão") === SEM_CONEXAO, "sem rede vira frase em português");
ok((await erroDe(json({ error: "Envie JPG." }, 400))) === "Envie JPG.", "a mensagem da rota é mantida");
ok((await erroDe(new Response("Request Entity Too Large", { status: 413 })))?.includes("grande demais"), "413 da Vercel (sem JSON) é explicado");
ok((await erroDe(new Response("<html>", { status: 502 }))) === "padrão", "resposta que não é JSON usa a frase padrão");
ok((await lerResposta(json({ url: "x" }), "padrão")).url === "x", "resposta boa passa");
const vertical = caberEm(3024, 4032, 2400);
ok(vertical.w === 1800 && vertical.h === 2400, "foto vertical mantém a proporção");
ok(caberEm(800, 600, 2400).w === 800, "foto pequena não é ampliada");

// Erro da Meta: vai para o log e para o banco (notificacao_erro), então não pode levar o telefone.
{
  const { sendWhatsAppText } = await import("@/lib/whatsapp/send");
  const antes = { fetch: globalThis.fetch, token: process.env.WHATSAPP_ACCESS_TOKEN, id: process.env.WHATSAPP_PHONE_NUMBER_ID };
  process.env.WHATSAPP_ACCESS_TOKEN = "teste";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "1";
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 100, message: "to 5500900001234 inválido" } }), { status: 400 });
  const erro = await sendWhatsAppText("5500900001234", "oi").then(() => null, (e) => e);
  globalThis.fetch = antes.fetch;
  if (antes.token === undefined) delete process.env.WHATSAPP_ACCESS_TOKEN; else process.env.WHATSAPP_ACCESS_TOKEN = antes.token;
  if (antes.id === undefined) delete process.env.WHATSAPP_PHONE_NUMBER_ID; else process.env.WHATSAPP_PHONE_NUMBER_ID = antes.id;
  ok(erro && !erro.message.includes("5500900001234") && erro.message.includes("…1234"), "erro de envio da Meta sai sem o telefone");
  ok(erro?.code === 100 && erro?.status === 400, "código e status da Meta continuam no erro");
}

// Datas que não existem (o JavaScript rolaria 31/02 para março).
{
  const { isDataISO } = await import("@/lib/studio/format");
  ok(["2026-02-31", "2026-04-31", "2027-02-29", "2026-13-01", "2026-1-1", "", null].every((d) => !isDataISO(d)), "data impossível é recusada");
  ok(["2026-12-31", "2027-01-01", "2028-02-29"].every((d) => isDataISO(d)), "virada de ano e 29/02 bissexto passam");
}

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
