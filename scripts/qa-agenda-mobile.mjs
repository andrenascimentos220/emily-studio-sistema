// QA ULTRA-LEVE do /dashboard/agenda em celular simulado (selo do aviso da vitrine), no mesmo padrão
// do scripts/qa-simulador-mobile.mjs: contra o Preview Deploy (sem `next dev`), 1 viewport por vez,
// conta TEMPORÁRIA de administradora (service role) apagada no fim.
// Uso: BASE_URL=https://<preview>.vercel.app [DIA=2026-12-22] node --no-warnings scripts/qa-agenda-mobile.mjs
// Preview protegido: rode via `vercel env run -- node ...` (o token OIDC só vai para a origem do preview).
// Prints em qa-output/agenda-mobile/. Sai com código 1 se alguma checagem falhar.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/+$/, "");
if (!/^https:\/\//.test(BASE_URL)) {
  console.error("Defina BASE_URL com a URL https do Preview Deploy (não sobe servidor local).");
  process.exit(1);
}
const DIA = /^\d{4}-\d{2}-\d{2}$/.test(process.env.DIA ?? "") ? process.env.DIA : new Date().toISOString().slice(0, 10);
const OUT = "qa-output/agenda-mobile";
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const oidc = process.env.VERCEL_OIDC_TOKEN;
const { createClient } = await import("@supabase/supabase-js");
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: marca } = await sb.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
const conta = { email: `qa-agenda-${Date.now()}@example.com`, senha: `Qa!${Math.random().toString(36).slice(2)}A9` };
const { data: criado, error: erroConta } = await sb.auth.admin.createUser({
  email: conta.email, password: conta.senha, email_confirm: true, app_metadata: { role: "studio_admin", brand_id: marca.id },
});
if (erroConta) throw erroConta;

const VIEWPORTS = [["iphone-se", { width: 375, height: 667 }], ["iphone-14", { width: 390, height: 844 }]];
const falhas = [];
const browser = await chromium.launch();
try {
  for (const [vp, viewport] of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "pt-BR" });
    if (oidc) {
      const origem = new URL(BASE_URL).origin;
      await ctx.route((url) => url.origin === origem, (route) => route.continue({ headers: { ...route.request().headers(), "x-vercel-trusted-oidc-idp-token": oidc } }));
    }
    const page = await ctx.newPage();
    const errosJs = [];
    page.on("pageerror", (e) => errosJs.push(e.message));
    try {
      await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.fill("#email", conta.email);
      await page.fill("#senha", conta.senha);
      await page.click("button[type=submit]");
      await page.waitForURL(/\/dashboard/, { timeout: 60000 });
      await page.goto(`${BASE_URL}/dashboard/agenda?dia=${DIA}`, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(600);
      const p = await page.evaluate(() => {
        const r = [];
        const vw = window.innerWidth;
        if (document.documentElement.scrollWidth > vw) r.push(`estouro horizontal: scrollWidth ${document.documentElement.scrollWidth} > ${vw}`);
        const selos = [...document.querySelectorAll("span")].filter((s) => /^(aviso |pela vitrine)/.test(s.textContent.trim()) && s.children.length <= 2);
        for (const s of selos) {
          const b = s.getBoundingClientRect();
          if (b.right > vw + 0.5 || b.left < -0.5) r.push(`selo "${s.textContent.trim()}" sai da tela`);
          if (s.scrollWidth > s.clientWidth + 1) r.push(`selo "${s.textContent.trim()}" com texto cortado`);
        }
        return { problemas: r, selos: selos.map((s) => s.textContent.trim()) };
      });
      await page.screenshot({ path: join(OUT, `${vp}-agenda-${DIA}.png`), fullPage: true });
      const lista = [...p.problemas, ...errosJs.map((e) => `erro JS: ${e}`)];
      console.log(`${lista.length ? "✗" : "✓"} ${vp} agenda ${DIA} — selos: ${JSON.stringify([...new Set(p.selos)])}${lista.map((x) => `\n    ✗ ${x}`).join("")}`);
      for (const x of lista) falhas.push(`${vp}: ${x}`);
    } finally {
      await ctx.close(); // fecha antes do próximo viewport (nunca dois em paralelo)
    }
  }
} finally {
  await browser.close();
  await sb.auth.admin.deleteUser(criado.user.id);
}
console.log(falhas.length ? `\n${falhas.length} problema(s)` : "\nAGENDA OK NO CELULAR (375 e 390)");
process.exit(falhas.length ? 1 : 0);
