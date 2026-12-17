// Diagnostica/configura o webhook da app Meta via Graph API (sem imprimir segredos).
// Uso: node scripts/meta-webhook.mjs            -> só diagnóstico
//      node scripts/meta-webhook.mjs <callback> -> regista o callback e subscreve a WABA
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const V = env.WHATSAPP_GRAPH_API_VERSION || "v24.0";
const G = `https://graph.facebook.com/${V}`;
const T = env.WHATSAPP_ACCESS_TOKEN;
const call = async (method, path, params = {}, token = T) => {
  const u = new URL(`${G}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const r = method === "GET"
    ? await fetch(`${u}?${body}`)
    : await fetch(u, { method, body });
  return r.json();
};

const dbg = (await call("GET", "debug_token", { input_token: T })).data;
if (!dbg) throw new Error("debug_token falhou");
console.log("token: app_id=", dbg.app_id, "válido=", dbg.is_valid, "tipo=", dbg.type,
  "expira=", dbg.expires_at ? new Date(dbg.expires_at * 1000).toISOString() : "nunca");
const wabas = [...new Set((dbg.granular_scopes ?? [])
  .filter((s) => s.scope.startsWith("whatsapp_business")).flatMap((s) => s.target_ids ?? []))];
console.log("WABAs no token:", wabas);

const appToken = `${dbg.app_id}|${env.WHATSAPP_APP_SECRET}`;
const callback = process.argv[2];
if (callback) {
  const res = await call("POST", `${dbg.app_id}/subscriptions`, {
    object: "whatsapp_business_account", callback_url: callback,
    verify_token: env.WHATSAPP_VERIFY_TOKEN, fields: "messages", include_values: "true",
  }, appToken);
  console.log("POST /subscriptions:", res);
  for (const w of wabas) console.log(`POST /${w}/subscribed_apps:`, await call("POST", `${w}/subscribed_apps`));
}
console.log("subscrições da app:", JSON.stringify((await call("GET", `${dbg.app_id}/subscriptions`, {}, appToken)), null, 1));
for (const w of wabas) {
  console.log(`apps subscritas na WABA ${w}:`, JSON.stringify(await call("GET", `${w}/subscribed_apps`)));
  console.log(`números da WABA ${w}:`, JSON.stringify(await call("GET", `${w}/phone_numbers`, { fields: "id,display_phone_number,verified_name" })));
}
