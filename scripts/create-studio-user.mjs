// Cria (ou atualiza) um login do painel do estúdio no Supabase Auth.
// O papel "studio_admin" vai em app_metadata, que só a service_role consegue gravar:
// contas criadas por fora (cadastro público) NÃO entram no painel.
//
// Uso: node scripts/create-studio-user.mjs <email> <senha>
//      node scripts/create-studio-user.mjs <email> --remover-acesso
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const [email, senha] = process.argv.slice(2);
if (!email || !senha) {
  console.error("Uso: node scripts/create-studio-user.mjs <email> <senha (mín. 8)>");
  process.exit(1);
}
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: marca } = await sb.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).maybeSingle();
if (!marca) throw new Error("Nenhuma marca em brand_settings: salve o Kit da marca primeiro.");

// Procura o usuário pelo e-mail (paginado).
let existente = null;
for (let page = 1; !existente; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  existente = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
  if (data.users.length < 200) break;
}

if (senha === "--remover-acesso") {
  if (!existente) throw new Error("Usuário não encontrado");
  await sb.auth.admin.updateUserById(existente.id, { app_metadata: { role: null, brand_id: null } });
  console.log(`Acesso ao painel removido de ${email}.`);
  process.exit(0);
}
if (senha.length < 8) throw new Error("Use uma senha com pelo menos 8 caracteres.");

const app_metadata = { role: "studio_admin", brand_id: marca.id };
if (existente) {
  const { error } = await sb.auth.admin.updateUserById(existente.id, { password: senha, app_metadata, email_confirm: true });
  if (error) throw error;
  console.log(`Login atualizado: ${email} (administrador do estúdio).`);
} else {
  const { error } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true, app_metadata });
  if (error) throw error;
  console.log(`Login criado: ${email} (administrador do estúdio).`);
}
