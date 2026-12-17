// Teste de integração do fluxo conversacional (servidor local + Supabase + OpenAI + render local):
//   saudação e dúvida (sem post) -> pedido (só a ARTE) -> reclamação vaga (outro estilo) -> fundo,
//   zoom e título (ações específicas) -> pedido de legenda na etapa da arte (anotado) -> 2 mensagens
//   seguidas (1 versão) -> pedido não suportado (aviso) -> desfazer -> logo + story -> cancelar ->
//   "faz de novo" -> APROVAR (legenda final) -> legenda mais curta -> APROVAR (final)
//   + memória da conversa gravada com as falas do cliente e do bot
//   + 2º post com a FOTO DA CLIENTE: "usa a minha foto" (post novo, outra composição) -> "troca a
//   foto" (mantém a dela e pede a nova) -> clarear (foto dela continua) -> correção do título
//   ("na verdade é…") -> outra disposição; sem avisos de áudio/"recebi" colados nas respostas
// Usa o telefone fictício 5500000000000 (os envios do WhatsApp falham e só aparecem no log).
// Uso: node scripts/test-conversation.mjs [callback_url]
import { readFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const callback = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000/api/whatsapp";
const FROM = "5500000000000";
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const t0 = Date.now();
const log = (m) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
let falhas = 0;
const check = (ok, msg) => { if (!ok) falhas++; console.log(`    ${ok ? "✔" : "✘"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Mensagem de texto, ou toque num botão do bot (botao = { id, title }). */
/** citada = wamid de uma mensagem do bot que a cliente está respondendo (reply / context.id). */
async function send(text, botao, citada) {
  const id = `wamid.TESTE_CONV_${Date.now()}_${randomBytes(3).toString("hex")}`;
  const conteudo = botao
    ? { type: "interactive", interactive: { type: "button_reply", button_reply: botao } }
    : { type: "text", text: { body: text } };
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: env.WHATSAPP_WABA_ID, changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: env.WHATSAPP_DISPLAY_PHONE_NUMBER, phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID },
      contacts: [{ wa_id: FROM, profile: { name: "Teste Conversa" } }],
      messages: [{ id, from: FROM, timestamp: String(Math.floor(Date.now() / 1000)), ...conteudo, ...(citada ? { context: { from: env.WHATSAPP_DISPLAY_PHONE_NUMBER, id: citada } } : {}) }],
    } }] }],
  });
  const sig = "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
  const r = await fetch(callback, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body });
  if (r.status !== 200) throw new Error(`webhook HTTP ${r.status}`);
  log(botao ? `cliente tocou: [${botao.title}]` : `cliente: "${text}"`);
  return id;
}

async function posts() {
  const { data } = await sb.from("posts").select("id, status, created_at").eq("telefone_cliente", FROM).order("created_at", { ascending: false });
  return data ?? [];
}
async function state(id) {
  const { data } = await sb.storage.from("posts-estado").download(`${id}.json`);
  return data ? JSON.parse(await data.text()) : null;
}
async function conversation() {
  const { data } = await sb.storage.from("config").download(`conversas/${FROM}.json`);
  return data ? JSON.parse(await data.text()) : null;
}
/** Espera até a mensagem constar como tratada na memória da conversa (o fluxo terminou). */
async function waitHandled(id, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const c = await conversation();
    if (c?.processadas?.includes(id)) return c;
    await sleep(1500);
  }
  throw new Error(`timeout esperando a mensagem ${id}`);
}
async function lastBot(c) {
  return [...(c?.turnos ?? [])].reverse().find((t) => t.de === "bot")?.texto ?? "";
}

// Limpeza do telefone de teste.
for (const p of await posts()) {
  await sb.storage.from("posts-estado").remove([`${p.id}.json`]);
  await sb.from("posts").delete().eq("id", p.id);
}
await sb.storage.from("config").remove([`conversas/${FROM}.json`]);
log("telefone de teste limpo");

let c, id, ps, s;

id = await send("oi, tudo bem?");
c = await waitHandled(id);
ps = await posts();
console.log(`    bot: ${(await lastBot(c)).slice(0, 80)}…`);
check(ps.length === 0, "saudação não cria post");

id = await send("como funciona? quanto tempo demora pra ficar pronta?");
c = await waitHandled(id);
ps = await posts();
console.log(`    bot: ${(await lastBot(c)).slice(0, 100)}…`);
check(ps.length === 0, "dúvida não cria post");

id = await send("quero divulgar extensão de cílios com 20% de desconto neste sábado");
c = await waitHandled(id);
ps = await posts();
s = ps[0] && (await state(ps[0].id));
check(ps.length === 1 && ps[0].status === "aguardando_aprovacao", `pedido cria post v1 aguardando (${ps[0]?.status})`);
check(s?.versao === 1 && s?.imageUrl?.includes("/artes/"), `arte v1 renderizada localmente (${s?.imageUrl})`);
const estilo1 = s?.layoutStyle;
console.log(`    v1: estilo=${s?.layoutStyle} logo=${s?.logoScale} formato=${s?.formato} título="${s?.dados?.texto_destaque}"`);

id = await send("não gostei, tá muito simples");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 2, `reclamação gera v2 (v${s?.versao})`);
check(s?.layoutStyle && s.layoutStyle !== estilo1, `v2 com outro estilo (${estilo1} → ${s?.layoutStyle})`);
const estilo2 = s?.layoutStyle;

// Casos do teste real: ajustes específicos NÃO trocam o estilo.
id = await send("tira esse marrom do fundo");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 3 && /^#[0-9A-F]{6}$/i.test(s?.corFundo ?? ""), `fundo novo sem trocar a arte (v${s?.versao}, fundo ${s?.corFundo})`);
check(s?.layoutStyle === estilo2, `"tira o marrom" mantém o estilo (${estilo2} → ${s?.layoutStyle})`);

id = await send("A imagem ficou desalinhada tira um pouco o zoom");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 4 && (s?.enquadramento?.zoom ?? 1) < 1, `zoom reduzido (v${s?.versao}, ${JSON.stringify(s?.enquadramento)})`);
check(s?.layoutStyle === estilo2, `"tira o zoom" mantém o estilo (${s?.layoutStyle})`);
const fundoV3 = s?.corFundo;

id = await send("Não gostei do nome, coloca promoção extensão de sios");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 5 && /promo/i.test(s?.dados?.texto_destaque ?? ""), `título trocado (v${s?.versao}, "${s?.dados?.texto_destaque}")`);
check(/c[ií]lios/i.test(s?.dados?.texto_destaque ?? "") && !/sios/i.test(s?.dados?.texto_destaque ?? ""), `"sios" normalizado para cílios`);
check(s?.layoutStyle === estilo2 && s?.corFundo === fundoV3, `reclamação específica mantém estilo e fundo (${s?.layoutStyle}, ${s?.corFundo})`);

// Pedido de legenda durante a etapa da arte: anotado, sem legenda enviada e sem nova arte.
const v5 = s;
id = await send("deixa a legenda mais divertida e curtinha");
c = await waitHandled(id);
s = await state(ps[0].id);
console.log(`    bot: ${await lastBot(c)}`);
check(s?.versao === 5 && s?.imageUrl === v5?.imageUrl && !s?.legenda, `pedido de legenda na etapa da arte: anotado, sem legenda e sem nova arte (v${s?.versao})`);
check((s?.instrucoesLegenda ?? []).some((i) => /divert|curt/i.test(i)), `instrução guardada para a legenda final (${JSON.stringify(s?.instrucoesLegenda)})`);
check(!c.turnos.some((t) => t.de === "bot" && t.texto.startsWith("[legenda]")), "nenhuma legenda enviada antes da aprovação da arte");

id = await send("oi");
c = await waitHandled(id);
const oi = await lastBot(c);
console.log(`    bot: ${oi}`);
check(oi.length < 160 && !/Como você prefere começar|Com uma foto real/.test(oi), `saudação curta com arte pendente (${oi.length} caracteres)`);
check(c.turnos.filter((t) => t.de === "bot" && /Exemplos:/.test(t.texto)).length <= 1, "instruções longas enviadas no máximo uma vez");

// Duas mensagens em sequência rápida = um pedido só, uma versão só.
const idA = await send("deixa o título dourado");
await sleep(600);
id = await send("e gira a foto pra direita");
c = await waitHandled(id);
s = await state(ps[0].id);
check(c.processadas.includes(idA), "as duas mensagens foram tratadas");
check(s?.versao === 6 && s?.corTitulo && s?.enquadramento?.rotacao === 90, `2 mensagens seguidas → 1 versão com os 2 ajustes (v${s?.versao}, título ${s?.corTitulo}, rotação ${s?.enquadramento?.rotacao}°)`);
check(c.turnos.filter((t) => t.de === "bot" && t.texto.startsWith("[arte v")).every((t) => !t.texto.startsWith("[arte v7]")), "sem versão duplicada/conflitante");

// Fora do escopo: resposta transparente, sem inventar outra mudança.
id = await send("aumenta a margem da arte");
c = await waitHandled(id);
s = await state(ps[0].id);
const naoDa = await lastBot(c);
console.log(`    bot: ${naoDa}`);
check(s?.versao === 6 && /não consigo|não consegui/i.test(naoDa), `pedido não suportado: avisa e não cria versão (v${s?.versao})`);

id = await send("desfaz, prefiro como estava antes");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 7 && s?.imageUrl === v5?.imageUrl && !s?.corTitulo && !s?.enquadramento?.rotacao, `desfazer volta à arte anterior sem renderizar (v${s?.versao})`);

id = await send("aumenta a logo e faz em story");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.versao === 8 && s?.formato === "story", `v8 em story (v${s?.versao}, ${s?.formato})`);
check((s?.logoScale ?? 0) >= 2.4, `logo maior (${s?.logoScale})`);
check(/20%/.test(s?.dados?.selo ?? ""), `oferta mantida (selo "${s?.dados?.selo}")`);

id = await send("cancela esse post");
c = await waitHandled(id);
ps = await posts();
check(ps[0]?.status === "cancelado", `cancelar → cancelado (${ps[0]?.status})`);

id = await send("pensando bem, faz de novo");
c = await waitHandled(id);
ps = await posts();
s = await state(ps[0].id);
check(ps.length === 1 && ps[0].status === "aguardando_aprovacao" && s?.versao === 9, `"faz de novo" retoma o post (v${s?.versao}, ${ps[0]?.status}, ${ps.length} post)`);

// Aprovação da arte pelo botão → legenda final (com o pedido anotado), aguardando a aprovação final.
id = await send("", { id: "aprovar_arte", title: "✅ Aprovar arte" });
c = await waitHandled(id);
ps = await posts();
s = await state(ps[0].id);
console.log((s?.legenda ?? "").split("\n").map((l) => "      | " + l).join("\n"));
check(ps[0]?.status === "aguardando_aprovacao" && s?.etapa === "legenda" && s?.legenda?.length > 80, `arte aprovada → legenda final enviada (etapa ${s?.etapa})`);
check(/\(\d{2}\) \d{4,5}-\d{4}/.test(s?.legenda ?? ""), "telefone formatado na legenda");
check(!/aproveite nossa promo|sua chance|realçar ainda mais|beleza e autoestima/i.test(s?.legenda ?? ""), "legenda sem os clichês antigos");
const legenda1 = s?.legenda ?? "";

id = await send("deixa a legenda mais curta");
c = await waitHandled(id);
s = await state(ps[0].id);
check(s?.etapa === "legenda" && s?.legenda && s.legenda.length < legenda1.length && s?.versao === 9, `ajuste da legenda na etapa final: mais curta, mesma arte (${legenda1.length} → ${s?.legenda?.length} caracteres)`);

// Toque atrasado no botão antigo "Aprovar arte": não aprova duas vezes nem publica.
id = await send("", { id: "aprovar_arte", title: "✅ Aprovar arte" });
c = await waitHandled(id);
ps = await posts();
check(ps[0]?.status === "aguardando_aprovacao" && /já foi aprovada/.test(await lastBot(c)), "toque repetido no botão antigo não aprova de novo");

id = await send("APROVAR");
c = await waitHandled(id);
ps = await posts();
check(["aprovado", "publicado"].includes(ps[0]?.status), `aprovação final → ${ps[0]?.status}`);

const turnos = c?.turnos ?? [];
// A memória guarda as últimas 20 falas: precisa ter as do cliente e do bot, em ordem.
const ultimaCliente = [...turnos].reverse().find((t) => t.de === "cliente")?.texto;
check(
  turnos.length >= 10 && turnos.some((t) => t.de === "bot") && ultimaCliente === "APROVAR" && turnos.some((t) => t.texto === "pensando bem, faz de novo"),
  `memória da conversa: ${turnos.length} falas (cliente + bot, em ordem)`,
);

// ---------------------------------------------------------------------------
// 2º post: foto da própria cliente (simulada: foto no Storage + memória "última foto enviada";
// baixar mídia de verdade exigiria a Meta) e correção do título.
const st1 = await state(ps[0].id);
const composicao1 = st1?.composicao ?? 0;
const estiloPost1 = st1?.layoutStyle;
const fotoBytes = Buffer.from(await (await fetch("https://images.pexels.com/photos/5128228/pexels-photo-5128228.jpeg?auto=compress&cs=tinysrgb&w=1200")).arrayBuffer());
const fotoPath = `${FROM}/teste-foto-cliente.jpg`;
await sb.storage.from("fotos-clientes").upload(fotoPath, fotoBytes, { contentType: "image/jpeg", upsert: true });
const fotoCliente = sb.storage.from("fotos-clientes").getPublicUrl(fotoPath).data.publicUrl;
{
  const conv = await conversation();
  conv.ultimaFoto = { url: fotoCliente, em: new Date().toISOString() };
  await sb.storage.from("config").upload(`conversas/${FROM}.json`, JSON.stringify(conv), { contentType: "application/json", upsert: true });
}

id = await send("agora faz um post de design de sobrancelha por 50 reais usando a minha foto");
c = await waitHandled(id);
ps = await posts();
s = ps[0] && (await state(ps[0].id));
check(ps.length === 2 && s?.fotoPropria && s?.fotoUrl === fotoCliente, `post novo com a foto da cliente (${s?.fotoPropria ? "foto dela" : "banco"})`);
// Com a foto da cliente a composição pode pular para a que a mostra maior: basta ser outra.
// Outro estilo já é outra disposição (o número da composição é por estilo).
check(typeof s?.composicao === "number" && (s.composicao !== composicao1 || s.layoutStyle !== estiloPost1), `post novo nasce com outra disposição (${estiloPost1} c${composicao1} → ${s?.layoutStyle} c${s?.composicao})`);
const post2 = ps[0].id;

id = await send("troca a foto");
c = await waitHandled(id);
s = await state(post2);
const resposta = await lastBot(c);
console.log(`    bot: ${resposta}`);
check(s?.fotoPropria && s?.fotoUrl === fotoCliente && s?.versao === 1, `"troca a foto" não põe foto do banco no lugar da dela (v${s?.versao})`);
check(/manda a nova|me manda/i.test(resposta), "pede a nova foto em vez de trocar por conta própria");

id = await send("clareia um pouco a foto");
c = await waitHandled(id);
s = await state(post2);
check(s?.versao === 2 && s?.fotoPropria && s?.fotoUrl === fotoCliente && (s?.enquadramento?.brilho ?? 1) > 1, `ajuste seguinte mantém a foto dela (v${s?.versao}, brilho ${s?.enquadramento?.brilho})`);

id = await send("na verdade é design de sobrancelha com henna");
c = await waitHandled(id);
s = await state(post2);
const corr = await lastBot(c);
check(s?.versao === 3 && /henna/i.test(s?.dados?.texto_destaque ?? ""), `correção do título aplicada (v${s?.versao}, "${s?.dados?.texto_destaque}")`);
check(!/não consegui entender|não entendi/i.test(corr), "correção de texto não recebe \"não entendi\"");
check(s?.fotoPropria && s?.fotoUrl === fotoCliente, "foto dela continua depois da correção");

id = await send("mantém o estilo mas muda a disposição, foto do outro lado");
c = await waitHandled(id);
const antes = s;
s = await state(post2);
check(s?.versao === 4 && s?.composicao !== antes?.composicao && s?.layoutStyle === antes?.layoutStyle, `outra composição no mesmo estilo (${antes?.layoutStyle} ${antes?.composicao} → ${s?.composicao})`);

const botFalas = (c?.turnos ?? []).filter((t) => t.de === "bot").map((t) => t.texto);
check(!botFalas.some((t) => /🎧|ouvindo seu áudio|Recebi seu pedido/i.test(t)), "sem aviso de áudio nem \"recebi seu pedido\" atrasado");

// ---------------------------------------------------------------------------
// 3º post: imagem mandada sozinha e depois "faz nesse estilo" = REFERÊNCIA (nunca colada na arte).
// Simulada como a foto pendente do Storage: um post vertical rosado com um card e faixas de texto.
const sharp = (await import("sharp")).default;
const refSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920"><rect width="1080" height="1920" fill="#F7DDE7"/>` +
  `<rect x="140" y="420" width="800" height="900" rx="40" fill="#FFFFFF"/><rect x="240" y="1420" width="600" height="60" rx="30" fill="#B0466E"/>` +
  `<rect x="300" y="1520" width="480" height="40" rx="20" fill="#B0466E" opacity=".6"/><circle cx="540" cy="260" r="80" fill="#B0466E"/></svg>`;
const refBytes = await sharp(Buffer.from(refSvg)).jpeg({ quality: 85 }).toBuffer();
const refPath = `${FROM}/pendente.jpg`;
await sb.storage.from("fotos-clientes").upload(refPath, refBytes, { contentType: "image/jpeg", upsert: true });

id = await send("faz um post de natal de lash lifting nesse estilo, pegando o formato, sem fundir as duas imagens");
c = await waitHandled(id);
ps = await posts();
s = ps[0] && (await state(ps[0].id));
// O aviso vai na legenda da arte (a última fala pode ser o convite para aprovar).
const iRef = (c?.turnos ?? []).map((t) => t.texto).lastIndexOf((c?.turnos ?? []).filter((t) => t.de === "cliente").pop()?.texto);
const respRef = (c?.turnos ?? []).slice(iRef + 1).filter((t) => t.de === "bot").map((t) => t.texto).join(" / ");
console.log(`    bot: ${respRef}`);
console.log(`    v1: estilo=${s?.layoutStyle} composição=${s?.composicao} formato=${s?.formato} variante=${s?.variantePaleta} fundo=${s?.corFundo ?? "da paleta"} título="${s?.dados?.texto_destaque}"`);
check(ps.length === 3 && ps[0].id !== post2, "referência cria um post novo");
check(s && !s.fotoPropria && !String(s.fotoUrl).includes("pendente") && !String(s.fotoUrl).includes(ps[0].id), "a imagem de referência NÃO entra na arte (foto do banco)");
check(s?.referencia?.resumo && s?.formato === "story", `estilo aproveitado: ${s?.referencia?.resumo} (formato ${s?.formato})`);
check(typeof s?.variantePaleta === "number" || Boolean(s?.corFundo), "cores vindas da referência (variação da marca ou cor suavizada)");
check(/só como referência/.test(respRef), "a cliente fica sabendo que a imagem foi usada só como referência");
const { data: restantes } = await sb.storage.from("fotos-clientes").list(FROM, { search: "pendente" });
check(!(restantes ?? []).some((f) => f.name.startsWith("pendente.")), "a referência não fica guardada como foto para o próximo post");

await sb.storage.from("fotos-clientes").remove([fotoPath, refPath]);

// --- Primeira arte em 2 opções de estilo (rodízio automático com as 2 opções ligadas no painel) ---
console.log("▸ primeira arte em 2 opções: escolher com ajuste junto e pelo botão");
id = await send("faz um post de promoção de brow lamination por 89 reais");
c = await waitHandled(id);
ps = await posts();
s = ps[0] && (await state(ps[0].id));
if (s?.alternativa) {
  const alt = s.alternativa;
  check(alt.layoutStyle !== s.layoutStyle && alt.imageUrl && alt.imageUrl !== s.imageUrl, `2 opções geradas (${s.layoutStyle} | ${alt.layoutStyle})`);
  check(/Opção 1/.test(JSON.stringify(c.turnos.slice(-4))) && /Opção 2/.test(JSON.stringify(c.turnos.slice(-4))), "as duas artes foram enviadas com o rótulo de cada opção");
  id = await send("a 2, mas com o título em branco");
  await waitHandled(id);
  s = await state(ps[0].id);
  check(s?.layoutStyle === alt.layoutStyle && s?.versao === 2 && !s?.alternativa && (s?.etapa ?? "arte") === "arte",
    `"a 2, mas…" → opção 2 ajustada (estilo ${s?.layoutStyle}, v${s?.versao}), ainda na etapa da arte`);

  id = await send("agora um post de lash lifting com 15% off");
  await waitHandled(id);
  ps = await posts();
  s = await state(ps[0].id);
  const alt2 = s?.alternativa;
  id = await send(null, { id: "opcao_2", title: "2️⃣ Quero a 2" });
  await waitHandled(id, 180_000);
  s = await state(ps[0].id);
  check(alt2 && s?.layoutStyle === alt2.layoutStyle && s?.imageUrl === alt2.imageUrl && s?.etapa === "legenda" && s?.legenda,
    `botão "Quero a 2" → arte da opção 2 aprovada e legenda escrita (estilo ${s?.layoutStyle})`);
} else {
  console.log("    (marca com estilo fixo ou 2 opções desligadas no painel — cenário pulado)");
}

// --- Edição real (vídeo): a cliente CITA a arte da opção 1 e pede "a minha foto nesse estilo" ---
console.log('▸ arte do bot citada + "coloca a minha foto nesse estilo" (sem referência externa) e "pega a versão 2"');
{
  id = await send("cria um post de promoção de design de sobrancelhas por 60 reais");
  await waitHandled(id);
  ps = await posts();
  const pid = ps[0].id;
  id = await send("troca o estilo");
  await waitHandled(id);
  s = await state(pid);
  const v1 = s.historico?.[0];
  // A cliente já tinha mandado a foto dela numa versão anterior; o envio real teria gravado o wamid da imagem.
  const fotoDela = "https://images.pexels.com/photos/3992874/pexels-photo-3992874.jpeg";
  s.historico[0] = { ...v1, fotoPropria: true, fotoUrl: fotoDela };
  s.artesEnviadas = [{ wamid: "wamid.TESTE_ARTE_V1", versao: 1, opcao: 1, snapshot: { ...v1 } }];
  await sb.storage.from("posts-estado").upload(`${pid}.json`, JSON.stringify(s), { contentType: "application/json", upsert: true });
  const conv0 = await conversation();
  delete conv0.ultimaFoto;
  await sb.storage.from("config").upload(`conversas/${FROM}.json`, JSON.stringify(conv0), { contentType: "application/json", upsert: true });
  console.log(`    v1=${v1.layoutStyle} · atual v${s.versao}=${s.layoutStyle}`);
  id = await send("Coloca a minha foto nesse estilo. Só troca pela minha foto", null, "wamid.TESTE_ARTE_V1");
  c = await waitHandled(id);
  const depois = await state(pid);
  const fala = (c?.turnos ?? []).slice(-3).filter((t) => t.de === "bot").map((t) => t.texto).join(" / ");
  console.log(`    bot: ${fala.slice(0, 200)}`);
  check(depois.layoutStyle === v1.layoutStyle && depois.versao === s.versao + 1, `estilo da arte citada restaurado (${depois.layoutStyle}, v${depois.versao})`);
  check(depois.fotoPropria && depois.fotoUrl === fotoDela, "a foto DELA entrou (veio do histórico do post; nada de foto do banco)");
  check(!depois.referencia && !/referência/i.test(fala) && !/Me manda a foto/.test(fala), 'nada de "imagem de referência" nem pedido de foto de novo');

  // A v2 (estilo trocado, foto do banco) é diferente da atual: volta inteira como versão nova.
  const v2 = depois.historico?.find((h) => h.versao === 2);
  id = await send("pega a versão 2");
  await waitHandled(id);
  const v1de = await state(pid);
  check(v2 && v1de.layoutStyle === v2.layoutStyle && v1de.fotoUrl === v2.fotoUrl && v1de.versao === depois.versao + 1 && (v1de.historico ?? []).length >= (depois.historico ?? []).length,
    `"pega a versão 2" restaura a v2 como versão nova (v${v1de.versao}, ${v1de.layoutStyle}) sem apagar o histórico`);

  // Teste real do WhatsApp: foto girada + "mais pra direita" repetido até a borda, sem "Não entendi".
  console.log('▸ foto girada + "puxa mais para a direita" / "Mais para direita" / "A foto mais para direita"');
  id = await send("gira a foto");
  await waitHandled(id);
  let antes = await state(pid);
  console.log(`    girada: v${antes.versao} rotação ${antes.enquadramento?.rotacao}° (${antes.layoutStyle})`);
  let chegouNaBorda = false;
  for (const frase of ["puxa mais para a direita", "Mais para direita", "A foto mais para direita"]) {
    id = await send(frase);
    c = await waitHandled(id);
    const agora = await state(pid);
    const resp = await lastBot(c);
    const x = agora.enquadramento?.x ?? null;
    const limite = /limite|ponta a ponta/.test(resp) && /afasta a foto/.test(resp);
    console.log(`    "${frase}": v${agora.versao} x=${x} rotação ${agora.enquadramento?.rotacao}° · bot: ${resp.slice(0, 120)}`);
    check(!/Não entendi|o que você quer mudar/i.test(resp) &&
      ((agora.versao === antes.versao + 1 && x !== null && x > (antes.enquadramento?.x ?? 0)) || (limite && agora.versao === antes.versao)) &&
      agora.enquadramento?.rotacao === antes.enquadramento?.rotacao,
      `"${frase}": ${limite ? "avisa o limite da borda (sem versão repetida)" : `foto mais à direita (x ${antes.enquadramento?.x ?? "auto"} → ${x})`}`);
    chegouNaBorda ||= limite || x === 1;
    antes = agora;
  }
  check(chegouNaBorda, "insistindo no mesmo lado, a foto vai até a borda real (x = 1) ou avisa o limite");
  // Nos outros eixos o recorte anda em passos até a borda (−0.6 → −1), mantendo a rotação.
  const ysReais = [];
  for (const frase of ["sobe mais", "sobe mais", "sobe mais"]) {
    id = await send(frase);
    c = await waitHandled(id);
    const agora = await state(pid);
    const resp = await lastBot(c);
    ysReais.push(`${agora.enquadramento?.y ?? "auto"}${agora.versao === antes.versao ? " (aviso)" : ""}`);
    check(!/Não entendi|o que você quer mudar/i.test(resp) && agora.enquadramento?.rotacao === antes.enquadramento?.rotacao, `"${frase}" → y ${agora.enquadramento?.y ?? "auto"} · bot: ${resp.slice(0, 90)}`);
    antes = agora;
  }
  check(/^-0\.6, -1, -1 \(aviso\)$/.test(ysReais.join(", ")) || ysReais.every((y) => y.endsWith("(aviso)")),
    `"sobe mais" ×3 no fluxo real: ${ysReais.join(" → ")}`);
}

console.log(`\n${falhas ? `✘ ${falhas} verificação(ões) falharam` : "✔ fluxo conversacional OK"} em ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(falhas ? 1 : 0);
