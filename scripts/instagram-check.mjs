// Diagnóstico da publicação no Instagram: permissões do token e contas IG acessíveis.
// Uso: node scripts/instagram-check.mjs
// Se encontrar exatamente uma conta Instagram Business, mostra o id para colocar em
// INSTAGRAM_BUSINESS_ACCOUNT_ID no .env.local.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
const T = env.INSTAGRAM_ACCESS_TOKEN || env.WHATSAPP_ACCESS_TOKEN;
const G = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_API_VERSION || "v24.0"}`;
const get = async (path) => (await fetch(`${G}/${path}`, { headers: { Authorization: `Bearer ${T}` } })).json();

const NEEDED = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"];
const perms = (await get("me/permissions")).data ?? [];
const granted = new Set(perms.filter((p) => p.status === "granted").map((p) => p.permission));
console.log("Permissões necessárias:");
for (const p of NEEDED) console.log(`  ${granted.has(p) ? "✔" : "✘"} ${p}`);

const pages = (await get("me/accounts?fields=name,instagram_business_account{id,username}")).data ?? [];
const contas = pages.filter((p) => p.instagram_business_account).map((p) => ({
  pagina: p.name, id: p.instagram_business_account.id, username: p.instagram_business_account.username,
}));
console.log(`\nPáginas acessíveis: ${pages.length} | contas Instagram vinculadas: ${contas.length}`);
for (const c of contas) console.log(`  @${c.username}  id=${c.id}  (página: ${c.pagina})`);

const configured = env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
console.log(`\nINSTAGRAM_BUSINESS_ACCOUNT_ID no .env.local: ${configured || "(não definido)"}`);
if (configured) {
  const info = await get(`${configured}?fields=username,media_count`);
  console.log(info.error ? `  ✘ ${info.error.message}` : `  ✔ @${info.username} (${info.media_count} publicações)`);
  const limit = await get(`${configured}/content_publishing_limit?fields=quota_usage,config`);
  if (!limit.error) console.log(`  limite de publicação (24h): ${JSON.stringify(limit.data?.[0] ?? limit)}`);
}

const pronto = NEEDED.slice(0, 2).every((p) => granted.has(p)) && (configured || contas.length === 1);
console.log(pronto ? "\n✔ Pronto para publicar." : "\n✘ Publicação automática ainda não disponível (veja os itens ✘ acima).");
