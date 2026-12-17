// Verifica/subscreve a WABA na app e lista os números. Uso: node scripts/meta-subscribe-waba.mjs [--check]
import { readFileSync } from "node:fs";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const G = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_API_VERSION || "v24.0"}`;
const W = env.WHATSAPP_WABA_ID;
if (!W) throw new Error("WHATSAPP_WABA_ID ausente");
const call = async (method, path, q = {}) => {
  const qs = new URLSearchParams({ ...q, access_token: env.WHATSAPP_ACCESS_TOKEN });
  const r = method === "GET" ? await fetch(`${G}/${path}?${qs}`) : await fetch(`${G}/${path}`, { method, body: qs });
  return { status: r.status, body: await r.json() };
};
console.log("antes  GET subscribed_apps:", JSON.stringify(await call("GET", `${W}/subscribed_apps`)));
if (!process.argv.includes("--check")) {
  console.log("POST subscribed_apps:", JSON.stringify(await call("POST", `${W}/subscribed_apps`)));
  console.log("depois GET subscribed_apps:", JSON.stringify(await call("GET", `${W}/subscribed_apps`)));
}
console.log("phone_numbers:", JSON.stringify(await call("GET", `${W}/phone_numbers`, { fields: "id,display_phone_number,verified_name,quality_rating,status" })));
