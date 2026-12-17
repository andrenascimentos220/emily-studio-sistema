// QA ULTRA-LEVE do /dashboard/simulador em celular simulado — feito para não pesar o PC:
//  - roda contra uma URL já publicada (Preview Deploy da Vercel), SEM `next dev` local;
//  - 1 navegador, 1 viewport por vez (o contexto fecha antes do próximo), sem paralelismo;
//  - login com a mesma conta TEMPORÁRIA de administradora do scripts/visual-qa.mjs (criada com a
//    service role e apagada no fim).
// Uso: BASE_URL=https://<preview>.vercel.app node --no-warnings scripts/qa-simulador-mobile.mjs
// Preview protegido (Vercel Authentication): rode via `vercel env run -- node ...` para o token OIDC
// de desenvolvimento (VERCEL_OIDC_TOKEN) entrar SÓ nas requisições à origem do preview (nunca no
// CDN do MediaPipe nem no Supabase). O valor nunca é impresso.
// Prints em qa-output/simulador-mobile/. Sai com código 1 se alguma checagem falhar.

import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/+$/, "");
if (!/^https:\/\//.test(BASE_URL)) {
  console.error("Defina BASE_URL com a URL https do Preview Deploy (não sobe servidor local).");
  process.exit(2);
}
const OUT = "qa-output/simulador-mobile";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
// Foto real de atendimento é de perto: recorta o rosto do retrato do repositório (só para o teste).
const FOTO = join(OUT, "_rosto.jpg");
await sharp("public/images/studio/emily-retrato.jpeg").extract({ left: 230, top: 150, width: 360, height: 460 }).jpeg({ quality: 90 }).toFile(FOTO);
// Caso real da galeria: foto DEITADA (tirada na maca) e pesada (~50 MP), para testar abertura,
// redução segura de memória e o Girar -90° com reencaixe automático dos olhos.
const DEITADA = join(OUT, "_deitada-50mp.jpg");
await sharp(FOTO).rotate(90).resize(8000, 6260, { fit: "fill" }).jpeg({ quality: 82 }).toFile(DEITADA);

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
const conta = { email: `qa-simulador-${Date.now()}@example.com`, senha: `Qa!${Math.random().toString(36).slice(2)}A9` };
const { data: criado, error: erroConta } = await sb.auth.admin.createUser({
  email: conta.email,
  password: conta.senha,
  email_confirm: true,
  app_metadata: { role: "studio_admin", brand_id: marca.id },
});
if (erroConta) throw erroConta;

const VIEWPORTS = [
  ["iphone-se", { width: 375, height: 667 }],
  ["iphone-14", { width: 390, height: 844 }],
];
const falhas = [];

/** Checagens de layout do estado atual (todas no navegador, devolvem a lista de problemas). */
const checar = (page) =>
  page.evaluate(() => {
    const p = [];
    const vw = window.innerWidth;
    const de = document.documentElement;
    if (de.scrollWidth > vw) p.push(`estouro horizontal: scrollWidth ${de.scrollWidth} > ${vw}`);
    const dentro = (r, c, folga = 0.5) => r.left >= c.left - folga && r.right <= c.right + folga && r.top >= c.top - folga && r.bottom <= c.bottom + folga;
    const modos = document.querySelector("[data-modos]");
    if (modos) {
      const rm = modos.getBoundingClientRect();
      if (rm.right > vw || rm.left < 0) p.push("barra de modos sai da tela");
      for (const b of modos.querySelectorAll("button")) {
        const r = b.getBoundingClientRect();
        if (!dentro(r, rm)) p.push(`modo "${b.textContent.trim()}" fora da barra`);
        if (b.scrollWidth > b.clientWidth + 1) p.push(`modo "${b.textContent.trim()}" com texto cortado`);
      }
    }
    const abas = document.querySelector("[data-abas]");
    if (abas && getComputedStyle(abas).display !== "none") {
      const ra = abas.getBoundingClientRect();
      if (ra.right > vw + 0.5 || ra.left < -0.5) p.push("barra de abas sai da tela");
      for (const b of abas.querySelectorAll("button")) if (b.scrollWidth > b.clientWidth + 1) p.push(`aba "${b.textContent.trim()}" com texto cortado`);
    }
    const foto = document.querySelector("[data-foto]");
    if (foto) {
      const rf = foto.getBoundingClientRect();
      for (const el of foto.querySelectorAll("[data-rotulo]")) {
        if (!dentro(el.getBoundingClientRect(), rf, 0)) p.push(`etiqueta "${el.textContent.trim()}" cortada na borda da foto`);
      }
      const cv = foto.querySelector("canvas").getBoundingClientRect();
      const visivel = Math.min(cv.bottom, window.innerHeight) - Math.max(cv.top, 0);
      if (cv.height < 120 || visivel < cv.height * 0.95) p.push(`foto fora da tela (visível ${Math.round(visivel)}/${Math.round(cv.height)} px)`);
    } else p.push("foto não encontrada");
    return p;
  });

const browser = await chromium.launch();
try {
  for (const [vp, viewport] of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      locale: "pt-BR",
    });
    // Cabeçalho de acesso só para a origem do preview.
    if (oidc) {
      const origem = new URL(BASE_URL).origin;
      await ctx.route((url) => url.origin === origem, (route) => route.continue({ headers: { ...route.request().headers(), "x-vercel-trusted-oidc-idp-token": oidc } }));
    }
    const page = await ctx.newPage();
    const errosJs = [];
    page.on("pageerror", (e) => errosJs.push(e.message));
    const estado = async (nome) => {
      await page.waitForTimeout(250);
      const p = await checar(page);
      await page.screenshot({ path: join(OUT, `${vp}-${nome}.png`) });
      console.log(`${p.length ? "✗" : "✓"} ${vp} ${nome}${p.map((x) => `\n    ✗ ${x}`).join("")}`);
      for (const x of p) falhas.push(`${vp} ${nome}: ${x}`);
    };
    try {
      await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.fill("#email", conta.email);
      await page.fill("#senha", conta.senha);
      await page.click("button[type=submit]");
      await page.waitForURL(/\/dashboard/, { timeout: 60000 });
      await page.goto(`${BASE_URL}/dashboard/simulador`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector("input[data-entrada=galeria]", { state: "attached", timeout: 60000 });
      const vazio = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      await page.screenshot({ path: join(OUT, `${vp}-00-vazio.png`) });
      if (!vazio) falhas.push(`${vp} vazio: estouro horizontal`);

      const esperarDeteccao = async () => {
        await page.waitForTimeout(150);
        await page.waitForFunction(() => !/Encontrando os olhos|Abrindo a foto/.test(document.body.innerText), null, { timeout: 90000 }).catch(() => {});
      };
      const lerStatus = () => page.evaluate(() => (document.body.innerText.match(/Olhos (encontrados|não encontrados)[^\n]*|Arraste para enquadrar[^\n]*/) ?? ["?"])[0]);
      const tamanhoCanvas = () => page.evaluate(() => { const c = document.querySelector("[data-foto] canvas"); return { w: c.width, h: c.height }; });

      // 1) Foto deitada e pesada da galeria.
      await page.setInputFiles("input[data-entrada=galeria]", DEITADA);
      await page.waitForSelector("[data-foto] canvas", { timeout: 60000 });
      await esperarDeteccao();
      const erroFoto = await page.evaluate(() => document.querySelector(".text-destructive")?.textContent ?? "");
      if (erroFoto) falhas.push(`${vp}: foto pesada não abriu (${erroFoto})`);
      const antesGiro = await tamanhoCanvas();
      console.log(`  ${vp} foto deitada 8000×6260 → ${antesGiro.w}×${antesGiro.h} · ${await lerStatus()}`);
      if (Math.max(antesGiro.w, antesGiro.h) > 1600) falhas.push(`${vp}: foto não foi reduzida (${antesGiro.w}×${antesGiro.h})`);
      await estado("01-foto-deitada");

      // 2) Aba Foto → Girar -90°: a foto fica em pé e os olhos são reencaixados sozinhos.
      await page.getByRole("tab", { name: "Foto", exact: true }).click();
      await page.getByRole("button", { name: /Girar -90/ }).click();
      await esperarDeteccao();
      const depoisGiro = await tamanhoCanvas();
      if (!(depoisGiro.w === antesGiro.h && depoisGiro.h === antesGiro.w)) falhas.push(`${vp}: giro -90° não trocou largura/altura`);
      // +90° desfaz o giro (volta deitada) e -90° de novo deixa em pé, reencaixando os olhos.
      await page.getByRole("button", { name: /Girar \+90/ }).click();
      await esperarDeteccao();
      const volta = await tamanhoCanvas();
      if (!(volta.w === antesGiro.w && volta.h === antesGiro.h)) falhas.push(`${vp}: giro +90° não voltou ao tamanho original`);
      console.log(`  ${vp} após Girar +90°: ${volta.w}×${volta.h}`);
      await page.getByRole("button", { name: /Girar -90/ }).click();
      await esperarDeteccao();
      await page.getByRole("tab", { name: "Técnica", exact: true }).click();
      const aposGiro = await lerStatus();
      console.log(`  ${vp} após Girar -90°: ${depoisGiro.w}×${depoisGiro.h} · ${aposGiro}`);
      if (!aposGiro.startsWith("Olhos encontrados")) falhas.push(`${vp}: reencaixe após girar não achou os olhos (${aposGiro})`);
      await estado("02-foto-girada");

      // 3) Zoom pelo slider, arraste da foto e pinça (2 dedos) na aba Foto.
      await page.getByRole("tab", { name: "Foto", exact: true }).click();
      const zoom = page.getByRole("slider", { name: /Zoom/ });
      await zoom.focus();
      for (let k = 0; k < 60; k++) await page.keyboard.press("ArrowRight");
      await estado("03-foto-zoom");
      const cv = page.locator("[data-foto] canvas");
      const bx = await cv.boundingBox();
      const toque = (tipo, id, fx, fy) => cv.dispatchEvent(tipo, { clientX: bx.x + bx.width * fx, clientY: bx.y + bx.height * fy, pointerId: id, isPrimary: id === 1, pointerType: "touch" });
      await toque("pointerdown", 1, 0.5, 0.5);
      await toque("pointermove", 1, 0.62, 0.56);
      await toque("pointerup", 1, 0.62, 0.56);
      await estado("04-foto-arrastada");
      const zoomAntes = Number(await zoom.inputValue());
      await toque("pointerdown", 1, 0.3, 0.5);
      await toque("pointerdown", 2, 0.7, 0.5);
      await toque("pointermove", 2, 0.85, 0.5);
      await toque("pointermove", 1, 0.15, 0.5);
      await toque("pointerup", 2, 0.85, 0.5);
      await toque("pointerup", 1, 0.15, 0.5);
      const zoomDepois = Number(await zoom.inputValue());
      console.log(`  ${vp} zoom: slider ${zoomAntes.toFixed(2)}x · pinça → ${zoomDepois.toFixed(2)}x`);
      if (!(zoomAntes > 1.3)) falhas.push(`${vp}: slider de zoom não aumentou (${zoomAntes})`);
      // volta o zoom para seguir o roteiro com o rosto inteiro (a pinça pode ter batido no máximo)
      await zoom.focus();
      await page.keyboard.press("Home");
      await page.waitForTimeout(200);
      await estado("05-foto-aba");

      await page.getByRole("tab", { name: "Técnica", exact: true }).click();
      await estado("06-com-cilios-tecnica");
      for (const [aba, nome] of [["Mapping", "07-mapping"], ["Curva", "08-curvatura"], ["Cor", "09-cor"], ["Ajuste", "10-ajuste"]]) {
        await page.getByRole("tab", { name: aba, exact: true }).click();
        if (aba === "Curva") await page.getByRole("button", { name: /^D\s*Bem curvada/ }).click();
        if (aba === "Cor") await page.getByRole("button", { name: "Marrom" }).click();
        await estado(nome);
      }
      // Rolar o painel com o polegar: a foto continua à vista (sticky).
      await page.mouse.wheel(0, 600);
      await page.evaluate(() => window.scrollBy(0, 600));
      await estado("11-ajuste-rolado");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("tab", { name: "Técnica", exact: true }).click();
      await page.getByRole("button", { name: /Volume Russo/ }).click();
      await estado("12-tecnica-russo");

      await page.getByRole("button", { name: "Antes", exact: true }).click();
      await estado("13-antes");
      await page.getByRole("button", { name: "Dividir", exact: true }).click();
      await estado("14-dividir");
      // Arrasta a linha até perto das bordas: as etiquetas não podem cortar.
      const caixa = await page.locator("[data-foto] canvas").boundingBox();
      let linha = 0.5;
      for (const [x, nome] of [[0.08, "15-dividir-esquerda"], [0.92, "16-dividir-direita"]]) {
        // toca EM CIMA da linha atual (tocar fora dela arrasta o olho, não a linha)
        await page.locator("[data-foto] canvas").dispatchEvent("pointerdown", { clientX: caixa.x + caixa.width * linha, clientY: caixa.y + caixa.height * 0.5, pointerId: 1, isPrimary: true });
        await page.locator("[data-foto] canvas").dispatchEvent("pointermove", { clientX: caixa.x + caixa.width * x, clientY: caixa.y + caixa.height * 0.5, pointerId: 1, isPrimary: true });
        await page.locator("[data-foto] canvas").dispatchEvent("pointerup", { clientX: caixa.x + caixa.width * x, clientY: caixa.y + caixa.height * 0.5, pointerId: 1, isPrimary: true });
        linha = x;
        await estado(nome);
      }
      await page.getByRole("button", { name: "Com cílios", exact: true }).click();

      await page.getByRole("button", { name: "Antes e depois", exact: true }).click();
      await page.waitForSelector("dialog[open] img", { timeout: 30000 });
      await page.waitForTimeout(400);
      const modal = await page.evaluate(() => {
        const p = [];
        if (document.documentElement.scrollWidth > window.innerWidth) p.push("estouro horizontal com o modal aberto");
        const d = document.querySelector("dialog[open]").getBoundingClientRect();
        if (d.right > window.innerWidth + 0.5 || d.left < -0.5) p.push("modal sai da tela");
        for (const b of document.querySelectorAll("dialog[open] button")) if (b.scrollWidth > b.clientWidth + 1) p.push(`botão "${b.textContent.trim()}" cortado no modal`);
        return p;
      });
      await page.screenshot({ path: join(OUT, `${vp}-17-antes-e-depois.png`) });
      console.log(`${modal.length ? "✗" : "✓"} ${vp} 17-antes-e-depois${modal.map((x) => `\n    ✗ ${x}`).join("")}`);
      for (const x of modal) falhas.push(`${vp} antes-e-depois: ${x}`);
      if (errosJs.length) falhas.push(`${vp}: erros JS: ${errosJs.slice(0, 3).join(" | ")}`);
    } finally {
      await ctx.close(); // fecha antes do próximo viewport (nunca dois em paralelo)
    }
  }
} finally {
  await browser.close();
  await sb.auth.admin.deleteUser(criado.user.id);
}

console.log(falhas.length ? `\n${falhas.length} falha(s):\n- ${falhas.join("\n- ")}` : "\nTudo certo: zero estouro, nada cortado e foto sempre visível.");
process.exit(falhas.length ? 1 : 0);
