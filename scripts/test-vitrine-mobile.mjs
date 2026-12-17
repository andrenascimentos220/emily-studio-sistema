// Toque real no botão "Agendar" da vitrine em celular (390x844, touch), acessando por
// localhost, pelo IP da rede local e pelo túnel ngrok. Garante que nenhuma camada
// intercepta o toque, que a gaveta abre e que a Server Action de horários responde.
// O serviço de teste é criado e excluído pelo painel (atualiza o cache da vitrine).
// Uso: node scripts/test-vitrine-mobile.mjs  (servidor ligado; QA_HOSTS opcional, separado por vírgula)
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { chromium, devices } from "playwright";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const BASE = "http://localhost:3000";
let falhas = 0;
const ok = (c, m) => { if (!c) falhas++; console.log(`  ${c ? "✔" : "✘"} ${m}`); };

const ipLocal = Object.values(networkInterfaces()).flat().find((i) => i?.family === "IPv4" && !i.internal && i.address.startsWith("192.168."))?.address;
let tunel = null;
try {
  const t = await (await fetch("http://127.0.0.1:4040/api/tunnels")).json();
  tunel = t.tunnels?.find((x) => x.public_url?.startsWith("https://"))?.public_url ?? null;
} catch { /* ngrok desligado */ }
const hosts = process.env.QA_HOSTS?.split(",") ?? [BASE, ipLocal && `http://${ipLocal}:3000`, tunel].filter(Boolean);

const { data: marca } = await db.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
const conta = { email: `qa-mobile-${Date.now()}@teste.invalid`, senha: `Qa!${Math.random().toString(36).slice(2)}Aa9` };
const { data: u, error } = await db.auth.admin.createUser({ email: conta.email, password: conta.senha, email_confirm: true, app_metadata: { role: "studio_admin", brand_id: marca.id } });
if (error) throw error;

const NOME = "QA Toque Mobile";
const browser = await chromium.launch();
const painel = await browser.newPage();
painel.setDefaultTimeout(60000);
painel.on("dialog", (d) => d.accept());
try {
  await painel.goto(`${BASE}/login?next=/dashboard/catalogo`);
  await painel.fill("#email", conta.email);
  await painel.fill("#senha", conta.senha);
  await painel.click("button[type=submit]");
  await painel.waitForURL(/\/dashboard\/catalogo$/);
  await painel.getByRole("button", { name: /Novo item/ }).click();
  const m = painel.locator("dialog[open]");
  await m.locator("#nome").fill(NOME);
  await m.locator("#preco").fill("100");
  await m.locator("#dur").fill("60");
  await m.getByRole("button", { name: "Salvar" }).click();
  await painel.getByText(NOME, { exact: true }).first().waitFor();

  const iphone = { ...devices["iPhone 13"] };
  delete iphone.defaultBrowserType; // roda no Chromium com tela e toque de iPhone
  for (const host of hosts) {
    console.log(`▸ ${host}`);
    const ctx = await browser.newContext({ ...iphone, locale: "pt-BR", extraHTTPHeaders: { "ngrok-skip-browser-warning": "1" } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const erros = [];
    p.on("pageerror", (e) => erros.push(e.message));
    p.on("console", (c) => c.type() === "error" && erros.push(c.text()));
    await p.goto(`${host}/studio`, { waitUntil: "networkidle" });
    const botao = p.getByRole("button", { name: `Agendar ${NOME}` });
    await botao.scrollIntoViewIfNeeded();
    // Quem recebe o toque no centro do botão? Tem de ser o próprio botão (ou um filho dele).
    const topo = await botao.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return b.contains(el) ? "botão" : `${el?.tagName}.${String(el?.className).slice(0, 80)}`;
    });
    ok(topo === "botão", `nenhuma camada por cima do botão (recebe o toque: ${topo})`);
    await botao.tap();
    const gaveta = p.locator("dialog[open]");
    try {
      await gaveta.getByText("Escolha o horário").waitFor({ timeout: 15000 });
      ok(true, "toque abre a gaveta de agendamento");
      await gaveta.getByRole("option").filter({ hasNotText: "Hoje" }).first().tap();
      const lista = gaveta.getByRole("listbox", { name: "Horários livres" });
      await lista.getByRole("option").first().waitFor({ timeout: 30000 });
      ok(true, `Server Action de horários responde (${(await lista.getByRole("option").allInnerTexts()).slice(0, 3).join(" ")}…)`);
      const r = await gaveta.boundingBox();
      ok(r && r.width <= 391 && r.y >= 0, `gaveta cabe na tela (${Math.round(r?.width ?? 0)}×${Math.round(r?.height ?? 0)})`);
    } catch (e) {
      ok(false, `fluxo no celular: ${e.message.split("\n")[0]}`);
    }
    ok(erros.length === 0, `sem erros no console${erros.length ? ": " + erros.slice(0, 2).join(" | ").slice(0, 200) : ""}`);
    await ctx.close();
  }
} finally {
  try {
    await painel.goto(`${BASE}/dashboard/catalogo`);
    await painel.getByLabel(`Excluir ${NOME}`).click();
    await painel.getByLabel(`Excluir ${NOME}`).waitFor({ state: "detached" });
  } catch { /* cai na limpeza direta */ }
  await browser.close();
  await db.from("servicos").delete().eq("brand_id", marca.id).eq("nome", NOME);
  await db.auth.admin.deleteUser(u.user.id);
  console.log("▸ limpeza: serviço de teste e conta temporária removidos");
}
console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ agendamento pelo celular OK");
process.exit(falhas ? 1 : 0);
