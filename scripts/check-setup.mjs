// Diagnóstico do ambiente: node scripts/check-setup.mjs
// Não imprime valores de segredos, apenas presença/formato e resultados de chamadas.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnv(path) {
  const env = {};
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = { ...loadEnv(".env.local"), ...process.env };
const ok = (m) => console.log("  OK   " + m);
const bad = (m) => console.log("  FALHA " + m);

console.log("\n[env]");
const required = [
  "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "OPENAI_API_KEY",
  "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_ACCESS_TOKEN",
];
for (const k of required) (env[k] ? ok : bad)(`${k} ${env[k] ? "definida" : "ausente"}`);
if (env.OPENAI_API_KEY && !env.OPENAI_API_KEY.startsWith("sk-")) bad("OPENAI_API_KEY parece placeholder (não começa com sk-)");
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (url && !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url)) bad("NEXT_PUBLIC_SUPABASE_URL com formato inesperado");
const srk = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (srk && !(srk.startsWith("sb_secret_") || srk.startsWith("eyJ"))) bad("SUPABASE_SERVICE_ROLE_KEY com formato inesperado (esperado sb_secret_... ou JWT eyJ...)");
if (srk.startsWith("sb_publishable_")) bad("SUPABASE_SERVICE_ROLE_KEY é uma chave PUBLISHABLE, não a secret/service_role");

console.log("\n[supabase]");
if (url && srk) {
  const sb = createClient(url, srk, { auth: { persistSession: false, autoRefreshToken: false } });
  for (const [table, cols] of [
    ["posts", "id,telefone_cliente,nicho,acao_promocional,texto_destaque,paleta_cores_sugerida,whatsapp_message_id,status,image_url,created_at"],
    ["brand_settings", "id,insta_name,nicho_padrao,brand_colors,logo_url,created_at,updated_at"],
  ]) {
    const { error, count } = await sb.from(table).select(cols, { count: "exact", head: true });
    if (error) bad(`${table}: ${error.code ?? ""} ${error.message}`);
    else ok(`${table}: acessível com todas as colunas (${count} linhas)`);
  }
} else bad("sem URL/chave — teste ignorado");

console.log("\n[openai]");
if (env.OPENAI_API_KEY) {
  const r = await fetch("https://api.openai.com/v1/models/whisper-1", { headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` } });
  (r.ok ? ok : bad)(`whisper-1: HTTP ${r.status}`);
}

console.log("\n[meta]");
if (env.WHATSAPP_ACCESS_TOKEN) {
  const v = env.WHATSAPP_GRAPH_API_VERSION || "v24.0";
  const r = await fetch(`https://graph.facebook.com/${v}/me?fields=id,name`, { headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` } });
  const body = await r.json().catch(() => ({}));
  (r.ok ? ok : bad)(`token: HTTP ${r.status}${body.error ? " — " + body.error.message : ""}`);
}
console.log();
