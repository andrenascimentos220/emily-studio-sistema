// Apaga posts de teste (telefone 5500000000000), com estado e fotos no Storage. Uso: node scripts/delete-test-posts.mjs [--yes]
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const TEST_PHONE = "5500000000000";
const { data: all, error } = await sb.from("posts").select("id,telefone_cliente,status,texto_destaque,created_at").order("created_at");
if (error) throw error;
console.log("posts atuais:"); for (const p of all) console.log(" ", p.telefone_cliente, p.status, p.id, `"${p.texto_destaque}"`);
if (!process.argv.includes("--yes")) { console.log(`\n(dry-run) apagaria ${all.filter((p) => p.telefone_cliente === TEST_PHONE).length} posts. Use --yes.`); process.exit(0); }
const { data: del, error: e2 } = await sb.from("posts").delete().eq("telefone_cliente", TEST_PHONE).select("id");
if (e2) throw e2;
console.log(`\napagados: ${del.length}`);
// Estado (bucket privado) e fotos do telefone de teste no Storage.
if (del.length) await sb.storage.from("posts-estado").remove(del.map((p) => `${p.id}.json`));
const { data: fotos } = await sb.storage.from("fotos-clientes").list(TEST_PHONE);
if (fotos?.length) await sb.storage.from("fotos-clientes").remove(fotos.map((f) => `${TEST_PHONE}/${f.name}`));
console.log(`storage: ${del.length} estados e ${fotos?.length ?? 0} fotos removidos`);
const { count } = await sb.from("posts").select("id", { count: "exact", head: true });
console.log(`restantes: ${count}`);
