// Teste de integração do fluxo completo (servidor local + Supabase + Meta + render):
//   1) foto sem legenda          -> guardada como pendente no Storage
//   2) pedido em texto            -> post v1 "aguardando_aprovacao" usando a foto do cliente
//   3) ajuste                     -> v2 com preço novo e formato story
//   4) APROVAR                    -> "aprovado" (ou "publicado" se o Instagram estiver configurado)
//   5) APROVAR de novo            -> nenhum post novo (não há arte pendente)
// Usa o telefone fictício 5500000000000 (os envios no
// WhatsApp para ele falham e só aparecem no log). Limpeza: node scripts/delete-test-posts.mjs --yes
// Uso: node scripts/test-approval.mjs [callback_url]
import { readFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
const callback = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000/api/whatsapp";
const G = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_API_VERSION || "v24.0"}`;
const FROM = "5500000000000";
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const t0 = Date.now();
const log = (m) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);
let falhas = 0;
const check = (ok, msg) => { if (!ok) falhas++; console.log(`    ${ok ? "✔" : "✘"} ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendWebhook(message) {
  const id = `wamid.TESTE_APROV_${Date.now()}_${randomBytes(3).toString("hex")}`;
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: env.WHATSAPP_WABA_ID, changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: env.WHATSAPP_DISPLAY_PHONE_NUMBER, phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID },
      contacts: [{ wa_id: FROM, profile: { name: "Teste Aprovação" } }],
      messages: [{ id, from: FROM, timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
    } }] }],
  });
  const sig = "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
  const r = await fetch(callback, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body });
  if (r.status !== 200) throw new Error(`webhook HTTP ${r.status}`);
  return id;
}

async function uploadPhotoToMeta() {
  const img = await fetch("https://images.pexels.com/photos/7755531/pexels-photo-7755531.jpeg?auto=compress&cs=tinysrgb&w=1200");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "image/jpeg");
  form.append("file", new Blob([await img.arrayBuffer()], { type: "image/jpeg" }), "foto.jpg");
  const r = await fetch(`${G}/${env.WHATSAPP_PHONE_NUMBER_ID}/media`, {
    method: "POST", headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` }, body: form,
  });
  const j = await r.json();
  if (!j.id) throw new Error(`upload Meta: ${JSON.stringify(j)}`);
  return j.id;
}

async function latestPost() {
  const { data } = await sb.from("posts").select("*").eq("telefone_cliente", FROM)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function state(postId) {
  const { data } = await sb.storage.from("posts-estado").download(`${postId}.json`);
  return data ? JSON.parse(await data.text()) : null;
}
async function waitFor(desc, fn, timeoutMs = 90_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout esperando: ${desc}`);
    await sleep(2000);
  }
}

const { count: antes } = await sb.from("posts").select("id", { count: "exact", head: true }).eq("telefone_cliente", FROM);

log("1) foto sem legenda");
const mediaId = await uploadPhotoToMeta();
await sendWebhook({ type: "image", image: { id: mediaId, mime_type: "image/jpeg" } });
const pendentes = await waitFor("foto pendente no Storage", async () => {
  const { data } = await sb.storage.from("fotos-clientes").list(FROM, { search: "pendente" });
  return data?.length ? data : null;
});
check(pendentes.length === 1, `foto pendente salva: fotos-clientes/${FROM}/${pendentes[0].name}`);

log("2) pedido em texto");
await sendWebhook({ type: "text", text: { body: "Sou lash designer. Quero divulgar extensão de cílios fio a fio por 35 reais." } });
const v1 = await waitFor("post v1 aguardando aprovação", async () => {
  const p = await latestPost();
  return p?.status === "aguardando_aprovacao" ? p : p?.status === "erro" ? Promise.reject(new Error("post com erro")) : null;
});
const s1 = await state(v1.id);
check(s1?.versao === 1, `post ${v1.id} v1 aguardando aprovação`);
check(s1?.fotoPropria && s1.fotoUrl.includes("/fotos-clientes/"), `arte usa a foto do cliente: ${s1?.fotoUrl}`);
const { data: aindaPendente } = await sb.storage.from("fotos-clientes").list(FROM, { search: "pendente" });
check(!aindaPendente?.length, "foto pendente consumida (movida para o post)");
check(Boolean(v1.image_url) && s1?.legenda.includes("#"), "arte e legenda geradas");
console.log(`    arte v1: ${v1.image_url}`);

log("3) ajuste: preço e formato");
await sendWebhook({ type: "text", text: { body: "mude o preço para 40 reais e faz em story" } });
const s2 = await waitFor("versão 2", async () => { const s = await state(v1.id); return s?.versao === 2 ? s : null; });
const v2 = await latestPost();
check(v2.id === v1.id && v2.status === "aguardando_aprovacao", "mesmo post, de volta a aguardando aprovação");
check(/40/.test(s2.dados.acao_promocional) && !/35/.test(s2.dados.acao_promocional), `preço atualizado: "${s2.dados.acao_promocional}"`);
check(s2.formato === "story", "formato mudou para story");
check(s2.fotoUrl === s1.fotoUrl, "manteve a foto do cliente");
check(v2.image_url !== v1.image_url, "arte refeita");
console.log(`    arte v2: ${v2.image_url}`);

log("4) APROVAR");
await sendWebhook({ type: "text", text: { body: "APROVAR" } });
const v3 = await waitFor("aprovado", async () => { const p = await latestPost(); return ["aprovado", "publicado"].includes(p?.status) ? p : null; });
check(true, `status final: ${v3.status}`);

log("5) APROVAR de novo (nada pendente)");
await sendWebhook({ type: "text", text: { body: "aprovar" } });
await sleep(8000);
const { count: depois } = await sb.from("posts").select("id", { count: "exact", head: true }).eq("telefone_cliente", FROM);
check(depois === (antes ?? 0) + 1, `nenhum post extra criado (${antes} → ${depois})`);
check((await latestPost()).status === v3.status, "status do post aprovado inalterado");

console.log(falhas ? `\n✘ ${falhas} falha(s)` : "\n✅ fluxo de aprovação OK");
process.exit(falhas ? 1 : 0);
