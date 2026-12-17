// Idempotência do webhook do WhatsApp (servidor local ligado):
//  1) a mesma notificação ("oi", mesmo message_id) chega 3 vezes — 2 em paralelo e 1 depois,
//     como nos reenvios da Meta -> o bot responde UMA vez
//  2) outro processo (simula reinício/outra instância) tenta reivindicar o mesmo message_id -> recusado
//  3) "oi" de novo logo em seguida (outro message_id) -> responde sem repetir "Oi"
// Usa o telefone fictício 5500000000000 (envios reais ao WhatsApp falham e só vão para o log).
// Uso: node --no-warnings scripts/test-webhook-dedupe.mjs [callback_url]
import "./_ts-alias.mjs";
import { readFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
const { claimMessage, releaseMessages } = await import("../lib/storage/message-claim.ts");

const callback = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000/api/whatsapp";
const FROM = "5500000000000";
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let falhas = 0;
const check = (ok, msg) => { if (!ok) falhas++; console.log(`  ${ok ? "✔" : "✘"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ids = [];

function payload(id, text) {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: env.WHATSAPP_WABA_ID, changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: env.WHATSAPP_DISPLAY_PHONE_NUMBER, phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID },
      contacts: [{ wa_id: FROM, profile: { name: "Teste Dedupe" } }],
      messages: [{ id, from: FROM, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }],
    } }] }],
  });
}
async function post(body) {
  const sig = "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
  const r = await fetch(callback, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body });
  if (r.status !== 200) throw new Error(`webhook HTTP ${r.status}`);
}
async function conversation() {
  const { data } = await sb.storage.from("config").download(`conversas/${FROM}.json`);
  return data ? JSON.parse(await data.text()) : null;
}
async function waitHandled(id, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const c = await conversation();
    if (c?.processadas?.includes(id)) return c;
    await sleep(1000);
  }
  throw new Error(`timeout esperando ${id}`);
}

await sb.storage.from("config").remove([`conversas/${FROM}.json`]);
try {
  console.log("▸ mesma notificação 3 vezes");
  const id = `wamid.TESTE_DEDUPE_${Date.now()}_${randomBytes(3).toString("hex")}`;
  ids.push(id);
  const body = payload(id, "oi");
  await Promise.all([post(body), post(body)]);
  await sleep(1500);
  await post(body);
  let c = await waitHandled(id);
  await sleep(4000); // tempo para uma eventual 2ª resposta aparecer
  c = await conversation();
  const respostas = c.turnos.filter((t) => t.de === "bot");
  check(c.turnos.filter((t) => t.de === "cliente").length === 1, "a mensagem entrou uma vez só na conversa");
  check(respostas.length === 1, `uma única resposta do bot (${respostas.length}): "${respostas[0]?.texto.split("\n")[0].slice(0, 70)}…"`);

  console.log("▸ outro processo (reinício / outra instância)");
  check((await claimMessage(id)) === false, "o mesmo message_id é recusado fora do processo do servidor");
  const novo = `wamid.TESTE_DEDUPE_NOVO_${Date.now()}`;
  ids.push(novo);
  check((await claimMessage(novo)) === true && (await claimMessage(novo)) === false, "um id novo passa uma vez e depois é recusado");

  console.log("▸ \"oi\" de novo logo depois");
  const id2 = `wamid.TESTE_DEDUPE_${Date.now()}_${randomBytes(3).toString("hex")}`;
  ids.push(id2);
  await post(payload(id2, "Fala chat"));
  c = await waitHandled(id2);
  const ultima = [...c.turnos].reverse().find((t) => t.de === "bot")?.texto ?? "";
  check(c.turnos.filter((t) => t.de === "bot").length === 2, "responde à nova saudação (outro message_id)");
  check(!/^(Oi|Olá|E aí)\b/.test(ultima), `sem repetir a saudação: "${ultima}"`);
} catch (e) {
  falhas++;
  console.log(`  ✘ interrompido: ${e.message}`);
} finally {
  await sb.storage.from("config").remove([`conversas/${FROM}.json`]);
  await releaseMessages(ids);
  console.log("▸ limpeza: conversa de teste e reivindicações removidas");
}
console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ webhook idempotente");
process.exit(falhas ? 1 : 0);
