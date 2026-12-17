// Confere no Supabase o que a migração 20261119000000_studio_gestao.sql criou: tabelas,
// visões e funções existem (via service_role) e estão BLOQUEADAS para a chave anônima.
// Também confere que o telefone da vitrine não é o número do bot do WhatsApp.
// Uso: node scripts/check-studio-schema.mjs
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
let falhas = 0;
const ok = (c, m) => { if (!c) falhas++; console.log(`${c ? "✔" : "✘"} ${m}`); };

const tabelas = ["studio_config", "clientes", "servicos", "campanha_itens", "agendamentos", "lancamentos", "pro_labore", "despesas_pessoais", "metas", "meta_depositos"];
const visoes = ["clientes_resumo", "financeiro_mensal", "metas_saldo"];
for (const t of [...tabelas, ...visoes]) {
  const a = await admin.from(t).select("*", { count: "exact", head: true });
  const b = await anon.from(t).select("*").limit(1);
  const bloqueada = Boolean(b.error) || (b.data ?? []).length === 0;
  ok(!a.error && bloqueada, `${(visoes.includes(t) ? "visão " : "tabela ") + t}: existe (${a.count ?? 0} linha(s)), anon ${b.error ? `bloqueado (${b.error.code})` : "sem linhas visíveis"}${a.error ? " — " + a.error.message : ""}`);
}

const fake = "00000000-0000-0000-0000-000000000000";
for (const [fn, args, existe] of [
  ["finalizar_agendamento", { p_agendamento: fake, p_custo: null }, (e) => /não existe/.test(e?.message ?? "")],
  ["reverter_agendamento", { p_agendamento: fake }, (e) => !e],
  ["depositar_meta", { p_meta: fake, p_valor: 10 }, (e) => /não existe/.test(e?.message ?? "")],
]) {
  const r = await admin.rpc(fn, args);
  const ra = await anon.rpc(fn, args);
  ok(existe(r.error) && Boolean(ra.error), `função ${fn}: existe, anon ${ra.error ? `bloqueado (${ra.error.code})` : "LIBERADO"}`);
}

// Migração 20261120000000_vitrine_agendamento.sql
for (const [t, cols] of [
  ["studio_config", "vitrine_topo_titulo, vitrine_topo_texto, vitrine_rodape, vitrine_foto, vitrine_tema, dias_atendimento, hora_inicio, hora_fim, almoco_inicio, almoco_fim, antecedencia_min_horas, intervalo_horarios_min, janela_dias, whatsapp_notificacao"],
  ["servicos", "imagem_url, descricao"],
  ["clientes", "alergias"],
  ["clientes_resumo", "alergias"],
  ["agendamentos", "origem, alergias, notificado_em, notificacao_erro"],
]) {
  const r = await admin.from(t).select(cols).limit(1);
  ok(!r.error, `${t}: colunas da vitrine/agendamento (${cols.split(",").length})${r.error ? " — FALTA: " + r.error.message : ""}`);
}
{
  const p = { p_brand: fake, p_servico: fake, p_inicio: new Date(Date.now() + 864e5).toISOString(), p_nome: "Teste", p_telefone: "73999990000" };
  const r = await admin.rpc("agendar_pela_vitrine", p);
  const ra = await anon.rpc("agendar_pela_vitrine", p);
  ok(/CONFIG_AUSENTE/.test(r.error?.message ?? "") && Boolean(ra.error), `função agendar_pela_vitrine: existe, anon ${ra.error ? `bloqueado (${ra.error.code})` : "LIBERADO"}`);
}

const { data: cfg } = await admin.from("studio_config").select("vip_limite, dizimo_percentual, moeda");
ok(cfg?.length >= 1 && cfg.every((c) => c.moeda === "BRL"), `configuração do estúdio em R$ (${JSON.stringify(cfg?.[0])})`);

const { data: marca } = await admin.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
const { data: ext } = await admin.storage.from("config").download(`marca/${marca.id}.json`);
const tel = ext ? (JSON.parse(await ext.text()).telefone ?? "").replace(/\D/g, "") : "";
const bot = (env.WHATSAPP_DISPLAY_PHONE_NUMBER ?? "").replace(/\D/g, "");
const sem55 = (d) => (d.startsWith("55") ? d.slice(2) : d);
ok(tel.length >= 10 && sem55(tel) !== sem55(bot), `telefone de agendamento da vitrine (…${tel.slice(-2)}) diferente do número do bot (…${bot.slice(-2)})`);

console.log(falhas ? `\n✘ ${falhas} problema(s)` : "\n✔ banco do estúdio conforme a migração");
process.exit(falhas ? 1 : 0);
