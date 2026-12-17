// Aplica migrações SQL no Postgres do Supabase (SUPABASE_DB_URL no .env.local).
// Registra cada arquivo aplicado em public._migracoes_aplicadas (pula os já aplicados).
//
// Uso:
//   node scripts/db-migrate.mjs                 -> aplica as pendentes de supabase/migrations
//   node scripts/db-migrate.mjs --status        -> lista aplicadas/pendentes
//   node scripts/db-migrate.mjs --marcar <arq>  -> registra como aplicada sem rodar
//                                                  (para as migrações antigas, já aplicadas à mão)
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
if (!env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL não está no .env.local (Supabase → Project Settings → Database → Connection string).");
  process.exit(1);
}

const DIR = "supabase/migrations";
const args = process.argv.slice(2);
const client = new pg.Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query(`create table if not exists public._migracoes_aplicadas (
    arquivo text primary key, aplicada_em timestamptz not null default now())`);
  await client.query(`alter table public._migracoes_aplicadas enable row level security`);
  await client.query(`revoke all on public._migracoes_aplicadas from anon, authenticated`);
  const aplicadas = new Set((await client.query("select arquivo from public._migracoes_aplicadas")).rows.map((r) => r.arquivo));
  const arquivos = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();

  if (args[0] === "--status") {
    for (const f of arquivos) console.log(`${aplicadas.has(f) ? "✔ aplicada " : "… pendente "} ${f}`);
  } else if (args[0] === "--marcar") {
    for (const f of args.slice(1)) {
      await client.query("insert into public._migracoes_aplicadas (arquivo) values ($1) on conflict do nothing", [f]);
      console.log(`registrada (sem rodar): ${f}`);
    }
  } else {
    const pendentes = arquivos.filter((f) => !aplicadas.has(f));
    if (!pendentes.length) console.log("Nenhuma migração pendente.");
    for (const f of pendentes) {
      const sql = readFileSync(join(DIR, f), "utf8");
      process.stdout.write(`aplicando ${f}… `);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into public._migracoes_aplicadas (arquivo) values ($1)", [f]);
        await client.query("commit");
        console.log("ok");
      } catch (e) {
        await client.query("rollback");
        console.log("FALHOU (nada foi alterado)");
        throw e;
      }
    }
  }
} finally {
  await client.end();
}
