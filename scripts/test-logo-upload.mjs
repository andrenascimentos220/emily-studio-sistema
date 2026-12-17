// Testa o upload direto de logo (PNG e PDF) e a extração automática das cores da marca.
//  1) Unidade: detecção do formato pelos bytes, PDF → PNG transparente, recorte de margem,
//     cores dominantes ignorando transparência e fundo opaco, logo monocromático.
//  2) Ponta a ponta (navegador real + Storage real): conta TEMPORÁRIA de administradora,
//     envia PDF e PNG em /dashboard/settings, confere a URL no bucket "logos", a paleta
//     aplicada (com ajuste manual e "Desfazer") e a rota sem login. Não salva o kit da marca;
//     no fim apaga os arquivos enviados e as contas de teste.
//
// Uso: node --no-warnings scripts/test-logo-upload.mjs [BASE_URL]   (padrão http://localhost:3000)
//      --unit  só a parte 1 (não precisa do servidor)
import "./_ts-alias.mjs";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { chromium } from "playwright";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const BASE = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000";
const SO_UNIDADE = process.argv.includes("--unit");

let falhas = 0;
const ok = (c, m) => { if (!c) falhas++; console.log(`  ${c ? "✔" : "✘"} ${m}`); };
const etapa = (m) => console.log(`\n▸ ${m}`);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const perto = (a, b, tol = 40) => rgb(a).reduce((s, v, i) => s + Math.abs(v - rgb(b)[i]), 0) <= tol;

const VINHO = "#8E4A5C";
const DOURADO = "#C9A66B";
const tmp = mkdtempSync(join(tmpdir(), "logo-qa-"));
const svgLogo = (fundo = "") => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">${fundo}<circle cx="100" cy="100" r="80" fill="${VINHO}"/><rect x="200" y="40" width="160" height="120" fill="${DOURADO}"/></svg>`,
);

// Arquivos de teste: PNG transparente, JPG com fundo branco, PNG preto e PDF vetorial sem fundo.
const pngTransparente = await sharp(svgLogo()).png().toBuffer();
const jpgFundoBranco = await sharp(svgLogo('<rect width="400" height="200" fill="#FFFFFF"/>')).jpeg({ quality: 92 }).toBuffer();
const pngPreto = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><text x="10" y="90" font-size="90" font-family="Arial" font-weight="700" fill="#111111">EMS</text></svg>')).png().toBuffer();
const pdfPath = join(tmp, "logo-teste.pdf");
const pngPath = join(tmp, "logo-teste.png");
writeFileSync(pngPath, pngTransparente);
{
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(`<html><body style="margin:0">${svgLogo().toString()}</body></html>`);
  await p.pdf({ path: pdfPath, width: "600px", height: "400px", printBackground: false });
  await b.close();
}
const pdf = readFileSync(pdfPath);

try {
  etapa("Unidade: formato, PDF → PNG e cores");
  const { detectLogoKind, normalizeLogo } = await import("../lib/brand/logo-file.ts");
  const { dominantColors, palettesFromColors } = await import("../lib/brand/colors.ts");

  ok(detectLogoKind(pngTransparente) === "png", "PNG reconhecido pelos bytes");
  ok(detectLogoKind(jpgFundoBranco) === "jpeg", "JPG reconhecido pelos bytes");
  ok(detectLogoKind(pdf) === "pdf", "PDF reconhecido pelos bytes");
  ok(detectLogoKind(svgLogo()) === "svg", "SVG reconhecido pelo conteúdo");
  ok(detectLogoKind(Buffer.from("texto qualquer, não é imagem")) === null, "arquivo desconhecido é recusado");

  const { png: dePdf, analise: anPdf } = await normalizeLogo(pdf, "pdf");
  const metaPdf = await sharp(dePdf).metadata();
  const statsPdf = await sharp(dePdf).stats();
  ok(metaPdf.format === "png" && metaPdf.hasAlpha && !statsPdf.isOpaque, "PDF vira PNG com fundo transparente");
  ok(Math.abs(metaPdf.width / metaPdf.height - 2) < 0.15, `margem vazia da página recortada (proporção ${(metaPdf.width / metaPdf.height).toFixed(2)} ≈ 2 do logo)`);
  ok(Math.max(metaPdf.width, metaPdf.height) <= 1600, "lado maior limitado a 1600 px");

  const { png: dePng } = await normalizeLogo(pngTransparente, "png");
  ok(!(await sharp(dePng).stats()).isOpaque, "PNG mantém a transparência");

  const coresPdf = await dominantColors(anPdf, 5, { logo: true });
  ok(coresPdf.some((c) => perto(c, VINHO)) && coresPdf.some((c) => perto(c, DOURADO)), `cores do PDF: ${coresPdf.join(" ")}`);
  const coresJpg = await dominantColors((await normalizeLogo(jpgFundoBranco, "jpeg")).analise, 5, { logo: true });
  ok(coresJpg.length >= 2 && coresJpg.every((c) => !perto(c, "#FFFFFF", 60)), `fundo branco opaco ignorado: ${coresJpg.join(" ")}`);
  const coresPreto = await dominantColors((await normalizeLogo(pngPreto, "png")).analise, 5, { logo: true });
  ok(coresPreto.length >= 1 && palettesFromColors(coresPreto) !== null, `logo monocromático gera paleta (${coresPreto.join(" ")})`);
  const pal = palettesFromColors(coresPdf);
  ok(pal && Object.values({ ...pal.escura, ...pal.clara }).every((h) => /^#[0-9A-F]{6}$/.test(h)), "paletas sugeridas em #RRGGBB");
  // Comportamento antigo preservado para a referência de estilo do WhatsApp.
  const fundoCor = await sharp(svgLogo('<rect width="400" height="200" fill="#E8D5C4"/>')).png().toBuffer();
  ok((await dominantColors(fundoCor, 5)).some((c) => perto(c, "#E8D5C4")), "sem { logo: true } o fundo continua contando (referências)");

  if (SO_UNIDADE) throw "fim";

  etapa("Ponta a ponta: painel /dashboard/settings");
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: marca } = await db.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
  const admin = { email: `qa-logo-${randomBytes(3).toString("hex")}@example.com`, senha: `Qa!${randomBytes(9).toString("base64url")}` };
  const { data: criado, error } = await db.auth.admin.createUser({ email: admin.email, password: admin.senha, email_confirm: true, app_metadata: { role: "studio_admin", brand_id: marca.id } });
  if (error) throw error;
  const enviados = [];

  const semLogin = await fetch(`${BASE}/api/brand/logo`, { method: "POST", body: new FormData(), redirect: "manual" });
  ok(semLogin.status === 401 || (semLogin.status >= 300 && semLogin.status < 400), `rota de upload exige login (HTTP ${semLogin.status})`);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, locale: "pt-BR" });
  page.setDefaultTimeout(90000);
  const errosJs = [];
  page.on("pageerror", (e) => errosJs.push(e.message));
  try {
    await page.goto(`${BASE}/dashboard/settings`);
    await page.fill("#email", admin.email);
    await page.fill("#senha", admin.senha);
    await page.click("button[type=submit]");
    await page.waitForURL(/\/dashboard\/settings$/);
    const fundoInput = page.getByLabel("Fundo (hexadecimal)");
    await fundoInput.waitFor();
    const fundoAntes = await fundoInput.inputValue();

    const enviar = async (arquivo) => {
      const resp = page.waitForResponse((r) => r.url().includes("/api/brand/logo") && r.request().method() === "POST");
      await page.getByLabel("Arquivo do logo").setInputFiles(arquivo);
      const r = await resp;
      const j = await r.json();
      if (j.url) enviados.push(j.url.split("/logos/")[1]);
      return { status: r.status(), j };
    };

    const rPdf = await enviar(pdfPath);
    ok(rPdf.status === 200 && rPdf.j.formato === "pdf", `PDF enviado direto do computador (HTTP ${rPdf.status})`);
    ok(/\/storage\/v1\/object\/public\/logos\/logo-.*\.png$/.test(rPdf.j.url ?? ""), "URL pública do Storage gerada automaticamente (PNG)");
    const baixado = await fetch(rPdf.j.url);
    ok(baixado.ok && !(await sharp(Buffer.from(await baixado.arrayBuffer())).stats()).isOpaque, "logo salvo no bucket com transparência");
    await page.getByText("Cores encontradas no logo").waitFor();
    ok(await page.locator(`img[alt="Logo"][src="${rPdf.j.url}"]`).count() === 2, "prévias (fundo escuro e claro) mostram o logo novo");
    ok(await page.locator("#logoUrl").inputValue() === rPdf.j.url, "campo de URL preenchido sozinho");
    const fundoDepois = await fundoInput.inputValue();
    ok(fundoDepois !== fundoAntes && /^#[0-9A-F]{6}$/.test(fundoDepois), `paleta aplicada a partir do logo (fundo ${fundoAntes} → ${fundoDepois})`);
    ok(await page.getByText("Você tem alterações não salvas.").isVisible(), "nada salvo ainda: aguarda o botão Salvar");

    // Ajuste manual: digitar um código parcial não apaga o campo; ao completar, aplica.
    const destaque = page.getByLabel("Destaque (hexadecimal)");
    await destaque.fill("#12");
    ok(await destaque.inputValue() === "#12", "dá para digitar o código aos poucos");
    await destaque.fill("#a1b2c3");
    await destaque.blur();
    ok(await destaque.inputValue() === "#A1B2C3", "ajuste manual aceito e normalizado em maiúsculas");

    await page.getByRole("button", { name: /Desfazer/ }).click();
    ok(await fundoInput.inputValue() === fundoAntes, "Desfazer volta à paleta anterior");

    const rPng = await enviar(pngPath);
    ok(rPng.status === 200 && rPng.j.formato === "png" && rPng.j.url !== rPdf.j.url, "trocar o logo enviando um PNG novo");
    ok((rPng.j.cores ?? []).some((c) => perto(c, VINHO)), `cores do PNG: ${(rPng.j.cores ?? []).join(" ")}`);

    // URL já existente continua funcionando (extração pela URL).
    await page.getByRole("button", { name: "Extrair cores do logo" }).click();
    await page.getByText("Do logo · escura").waitFor();
    ok(true, "extração a partir da URL salva continua funcionando");

    const rTxt = await enviar({ name: "logo.pdf", mimeType: "application/pdf", buffer: Buffer.from("não sou um pdf de verdade") });
    ok(rTxt.status === 400 && /Formato não reconhecido/.test(rTxt.j.error ?? ""), "arquivo falso com extensão .pdf é recusado com mensagem clara");
    ok(errosJs.length === 0, `sem erros de JavaScript na página${errosJs.length ? `: ${errosJs.join(" | ")}` : ""}`);
  } finally {
    await browser.close();
    if (enviados.length) await db.storage.from("logos").remove(enviados);
    await db.auth.admin.deleteUser(criado.user.id);
    console.log(`\n  limpeza: ${enviados.length} arquivo(s) de teste e a conta temporária removidos`);
  }
} catch (e) {
  if (e !== "fim") {
    falhas++;
    console.error(e);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(falhas ? `\n✘ ${falhas} falha(s)` : "\n✔ tudo certo");
process.exit(falhas ? 1 : 0);
