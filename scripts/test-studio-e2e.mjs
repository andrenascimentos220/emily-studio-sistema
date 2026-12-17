// Teste de ponta a ponta do painel do estúdio (navegador real via Playwright + banco real).
// Cria uma conta TEMPORÁRIA de administradora (não usa a conta da Emily), percorre login,
// catálogo, vitrine, clientes, agenda, financeiro, ficha da cliente, capital pessoal e
// resumo, e no fim apaga tudo o que criou (dados com prefixo "QA" e as contas de teste).
//
// Uso: node scripts/test-studio-e2e.mjs [BASE_URL]   (padrão http://localhost:3000)
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import "./_ts-alias.mjs";
const { formatBRL, limitesDoMes } = await import("../lib/studio/format.ts");

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const BASE = process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000";
const SHOTS = process.env.QA_SHOTS ?? null;
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let falhas = 0;
const ok = (c, m) => { if (!c) falhas++; console.log(`  ${c ? "✔" : "✘"} ${m}`); };
const etapa = (m) => console.log(`\n▸ ${m}`);
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const mes = hoje.slice(5, 7);

const { data: marca } = await db.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
const sufixo = randomBytes(3).toString("hex");
const admin = { email: `qa-painel-${sufixo}@example.com`, senha: `Qa!${randomBytes(9).toString("base64url")}` };
const semPapel = { email: `qa-sem-acesso-${sufixo}@example.com`, senha: `Qa!${randomBytes(9).toString("base64url")}` };
const contas = [];
for (const [c, meta] of [[admin, { role: "studio_admin", brand_id: marca.id }], [semPapel, {}]]) {
  const { data, error } = await db.auth.admin.createUser({ email: c.email, password: c.senha, email_confirm: true, app_metadata: meta });
  if (error) throw error;
  contas.push(data.user.id);
}
const inicioTeste = Date.now();

// O estúdio tem dados reais: os totais e contagens são medidos antes e o teste confere só o
// que ele mesmo acrescentou (nada de supor marca vazia).
const brl = (v) => formatBRL(v).replace(/ /g, " ");
async function totaisDoMes() {
  const { inicio, fim } = limitesDoMes(hoje);
  const { data, error } = await db.from("lancamentos").select("tipo, valor, custo").eq("brand_id", marca.id).gte("data", inicio).lte("data", fim);
  if (error) throw error;
  let receitas = 0, custos = 0, despesas = 0;
  for (const l of data) {
    if (l.tipo === "receita") {
      receitas += Number(l.valor) || 0;
      custos += Number(l.custo) || 0;
    } else despesas += Number(l.valor) || 0;
  }
  const r = (v) => Math.round(v * 100) / 100;
  return { receitas: r(receitas), custos: r(custos), despesas: r(despesas), lucro: r(receitas - custos - despesas) };
}
const TABELAS = ["clientes", "servicos", "agendamentos", "lancamentos", "despesas_pessoais", "metas", "meta_depositos", "campanha_itens"];
async function contagens() {
  const out = {};
  for (const t of TABELAS) {
    const sel = t === "meta_depositos" || t === "campanha_itens" ? db.from(t).select("*", { count: "exact", head: true }) : db.from(t).select("*", { count: "exact", head: true }).eq("brand_id", marca.id);
    out[t] = (await sel).count ?? 0;
  }
  return out;
}
const finAntes = await totaisDoMes();
const contagemAntes = await contagens();
const esperado = { receitas: finAntes.receitas + 180, custos: finAntes.custos + 30, despesas: finAntes.despesas + 50, lucro: finAntes.lucro + 100 };
console.log(`  (base do mês: receitas ${brl(finAntes.receitas)}, material ${brl(finAntes.custos)}, despesas ${brl(finAntes.despesas)}, lucro ${brl(finAntes.lucro)})`);
const { data: cfgAntes } = await db.from("studio_config").select("whatsapp_notificacao").eq("brand_id", marca.id).maybeSingle();
const { data: plAntes } = await db.from("pro_labore").select("valor").eq("brand_id", marca.id).eq("competencia", `${hoje.slice(0, 7)}-01`).maybeSingle();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, locale: "pt-BR" });
page.setDefaultTimeout(60000);
page.on("dialog", (d) => d.accept()); // window.confirm das exclusões/reversões
const errosJs = [];
page.on("pageerror", (e) => errosJs.push(e.message));
const modal = () => page.locator("dialog[open]");
const shot = async (nome) => SHOTS && page.screenshot({ path: `${SHOTS}/e2e-${nome}.png`, fullPage: true });
const texto = (t) => page.getByText(t, { exact: false }).first();
/** Texto visível com espaços normais (o Intl usa U+00A0 entre "R$" e o valor). */
const ler = async (loc) => (await loc.innerText()).replace(/ /g, " ");

try {
  etapa("Login e permissões");
  await page.goto(`${BASE}/dashboard/agenda`);
  ok(page.url().includes("/login?next=%2Fdashboard%2Fagenda"), "sem login: /dashboard/agenda → /login (guarda o destino)");
  await page.fill("#email", admin.email);
  await page.fill("#senha", "senha-errada-123");
  await page.click("button[type=submit]");
  await texto("E-mail ou senha incorretos.").waitFor();
  ok(true, "senha errada → mensagem genérica (não revela se o e-mail existe)");
  await page.fill("#email", semPapel.email);
  await page.fill("#senha", semPapel.senha);
  await page.click("button[type=submit]");
  await texto("não tem acesso ao painel").waitFor();
  ok(true, "conta sem papel de administradora → acesso negado");
  await page.fill("#email", admin.email);
  await page.fill("#senha", admin.senha);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/dashboard\/agenda$/);
  ok(true, "login correto → volta para a página pedida (/dashboard/agenda)");

  etapa("Catálogo");
  await page.goto(`${BASE}/dashboard/catalogo`);
  await page.getByRole("button", { name: /Novo item/ }).click();
  await modal().locator("#nome").fill("QA Volume Russo");
  await modal().locator("#preco").fill("180");
  await modal().locator("#custo").fill("30");
  await modal().locator("#dur").fill("120");
  ok((await ler(modal())).includes("83%"), "lucro e margem ao vivo (R$ 150 · 83%)");
  await modal().locator("#descricao").fill("QA Fios ultrafinos aplicados em leque para um olhar marcante.");
  await modal().locator('input[type="file"]').setInputFiles("public/images/studio/emily-pinceis.jpg");
  await modal().getByAltText("Foto escolhida").waitFor({ timeout: 60000 });
  ok(true, "foto do procedimento enviada pela rota de upload (só com login)");
  await modal().getByRole("button", { name: "Salvar" }).click();
  await page.getByText("QA Volume Russo", { exact: true }).first().waitFor();
  ok(true, "serviço criado com foto, descrição e duração");
  await page.getByRole("button", { name: /Novo item/ }).click();
  await modal().getByRole("button", { name: "Curso" }).click();
  await modal().locator("#nome").fill("QA Curso de Lash");
  await modal().locator("#preco").fill("900");
  await modal().locator("#descricao").fill("QA Teoria, prática em modelo e certificado.");
  await modal().getByRole("button", { name: "Salvar" }).click();
  await page.getByText("QA Curso de Lash", { exact: true }).first().waitFor();
  ok(true, "curso criado");
  await page.getByRole("button", { name: /Novo item/ }).click();
  await modal().getByRole("button", { name: "Campanha" }).click();
  await modal().locator("#nome").fill("QA Combo Olhar");
  await modal().getByRole("button", { name: /QA Volume Russo/ }).click();
  await modal().locator("#preco").fill("250");
  await modal().locator("#custo").fill("40");
  await modal().getByRole("button", { name: "Salvar" }).click();
  await texto("Combo: QA Volume Russo").waitFor();
  ok(true, "campanha com combo criada");
  await shot("catalogo");

  etapa("Vitrine e horários (painel)");
  await page.goto(`${BASE}/dashboard/vitrine`);
  // Aviso de teste vai para um número FICTÍCIO (não incomoda a Emily); restaurado no fim.
  await page.locator("#wa").fill("55 00 00000-0000");
  await page.getByRole("button", { name: "Salvar vitrine e horários" }).click();
  await texto("Vitrine e horários salvos").waitFor();
  ok(true, "configuração da vitrine e dos horários salva");
  await shot("vitrine-config");

  etapa("Vitrine pública /studio (sem login): portfólio e autoatendimento");
  const visitante = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "pt-BR" });
  visitante.setDefaultTimeout(60000);
  visitante.on("pageerror", (e) => errosJs.push(`vitrine: ${e.message}`));
  await visitante.goto(`${BASE}/studio`);
  const vitrine = await ler(visitante.locator("main"));
  ok(vitrine.includes("QA Volume Russo") && vitrine.includes("R$ 180,00") && vitrine.includes("QA Fios ultrafinos"), "procedimento com descrição e preço em R$ (cache atualizado)");
  ok((await visitante.getByAltText("QA Volume Russo").count()) === 1, "foto do procedimento na vitrine");
  ok(vitrine.includes("QA Combo Olhar") && vitrine.includes("R$ 250,00"), "campanha em Promoções");
  ok(vitrine.includes("QA Curso de Lash") && vitrine.includes("Cursos"), "seção de cursos");
  ok(!/custo|lucro|QA Maria|estoque/i.test(vitrine), "vitrine não expõe custo, lucro, estoque nem clientes");

  const vm = () => visitante.locator("dialog[open]");
  const agendarPelaVitrine = async (telefone, nome, alergia) => {
    await visitante.getByRole("button", { name: "Agendar QA Volume Russo" }).click();
    // 1º dia aberto que não seja hoje (evita a antecedência mínima no fim do dia).
    const dia = vm().getByRole("option").filter({ hasNotText: "Hoje" }).first();
    await dia.click();
    await vm().getByRole("listbox", { name: "Horários livres" }).waitFor();
    const horarios = await vm().getByRole("listbox", { name: "Horários livres" }).getByRole("option").allInnerTexts();
    await vm().getByRole("listbox", { name: "Horários livres" }).getByRole("option").first().click();
    if (SHOTS && alergia) await visitante.screenshot({ path: `${SHOTS}/e2e-agendar-horario.png` });
    await vm().getByRole("button", { name: /Continuar/ }).click();
    await vm().locator("#ag-nome").fill(nome);
    await vm().locator("#ag-tel").fill(telefone);
    await vm().locator("#ag-nasc").fill(`1995-${mes}-20`);
    if (alergia) await vm().locator("#ag-alergias").fill(alergia);
    await vm().getByRole("button", { name: /Confirmar agendamento/ }).click();
    await vm().getByText("Tudo certo").waitFor();
    if (SHOTS && alergia) await visitante.screenshot({ path: `${SHOTS}/e2e-agendar-comprovante.png` });
    const comp = await ler(vm());
    await vm().getByRole("button", { name: "Concluir" }).click();
    return { horarios, comp };
  };
  const b1 = await agendarPelaVitrine("(73) 97777-1111", "QA Joana Vitrine", "QA alergia a cianoacrilato");
  ok(b1.horarios.length > 0 && b1.horarios.every((h) => /^\d\d:\d\d$/.test(h)), `horários livres calculados (${b1.horarios.slice(0, 4).join(" ")}…)`);
  ok(b1.comp.includes("QA Volume Russo") && b1.comp.includes("R$ 180,00") && b1.comp.includes("QA alergia a cianoacrilato") && /Código/.test(b1.comp), "comprovante com procedimento, valor, alergia e código");
  const primeiro = b1.horarios[0];
  const b2 = await agendarPelaVitrine("+55 73 97777-1111", "QA Joana V.", "");
  ok(!b2.horarios.includes(primeiro), `horário já reservado (${primeiro}) some da lista`);
  if (SHOTS) await visitante.screenshot({ path: `${SHOTS}/e2e-vitrine.png`, fullPage: true });
  await visitante.close();

  const { data: cliVit } = await db.from("clientes").select("id, nome, alergias, data_nascimento, whatsapp").eq("brand_id", marca.id).eq("whatsapp", "5573977771111");
  ok(cliVit?.length === 1, "mesmo WhatsApp em formatos diferentes → uma única cliente");
  ok(cliVit?.[0]?.alergias === "QA alergia a cianoacrilato" && cliVit?.[0]?.data_nascimento?.endsWith(`-${mes}-20`), "cadastro com alergia e nascimento (alergia vazia não apagou)");
  const { data: agVit } = await db.from("agendamentos").select("id, inicio, origem, status, alergias, notificado_em, notificacao_erro").eq("cliente_id", cliVit?.[0]?.id).order("inicio");
  ok(agVit?.length === 2 && agVit.every((a) => a.origem === "vitrine" && a.status === "agendado"), "2 agendamentos origem=vitrine, status=agendado");
  ok(agVit?.every((a) => a.notificado_em || a.notificacao_erro), `aviso ao estúdio tentado e registrado (${agVit?.[0]?.notificado_em ? "enviado" : "falhou: " + (agVit?.[0]?.notificacao_erro ?? "").slice(0, 60)})`);
  const diaVitrine = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(agVit[0].inicio));

  etapa("Agenda: alergia em destaque e confirmação do agendamento da vitrine");
  await page.goto(`${BASE}/dashboard/agenda?dia=${diaVitrine}`);
  await page.getByText("QA Joana Vitrine").first().waitFor();
  const agTxt = await ler(page.locator("main"));
  ok(agTxt.includes("Alergia / sensibilidade") && agTxt.includes("QA alergia a cianoacrilato"), "alergia destacada no cartão do atendimento");
  ok(agTxt.includes("pela vitrine"), "selo de origem (pela vitrine)");
  await page.getByRole("button", { name: "Confirmar" }).first().click();
  await page.getByText("Confirmado").first().waitFor();
  ok(true, "agendamento da vitrine confirmado pelo painel");
  await shot("agenda-vitrine");

  etapa("Clientes");
  await page.goto(`${BASE}/dashboard/clientes`);
  await page.getByRole("button", { name: "Nova cliente" }).first().click();
  await modal().locator("#nome").fill("QA Maria Teste");
  await modal().locator("#tel").fill("(73) 98888-7777");
  await modal().locator("#nasc").fill(`1992-${mes}-15`);
  await modal().locator("#obs").fill("Alergia a cola X");
  await modal().getByRole("button", { name: "Cadastrar" }).click();
  await page.getByText("QA Maria Teste").first().waitFor();
  ok((await ler(page.locator("main"))).includes(`15/${mes}`), "aniversariante do mês com selo da data");

  etapa("Agenda: agendar, confirmar, finalizar, reverter");
  await page.goto(`${BASE}/dashboard/agenda`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await modal().getByPlaceholder("Buscar por nome ou WhatsApp").fill("QA Maria");
  await modal().getByRole("button", { name: /QA Maria Teste/ }).click();
  const opcao = await modal().locator("#servico option", { hasText: "QA Volume Russo" }).getAttribute("value");
  await modal().locator("#servico").selectOption(opcao);
  ok((await modal().locator("#valor").inputValue()) === "180" && (await modal().locator("#duracao").inputValue()) === "120", "valor e duração vêm do catálogo");
  await modal().locator("#hora").fill("10:00");
  await modal().getByRole("button", { name: "Agendar" }).click();
  await page.getByText("QA Maria Teste").first().waitFor();
  const wa = await page.getByLabel("Confirmar pelo WhatsApp").first().getAttribute("href");
  ok(wa.includes("wa.me/5573988887777") && decodeURIComponent(wa).includes("10:00"), "confirmação pelo WhatsApp com número normalizado e horário");
  await shot("agenda");
  await page.getByRole("button", { name: "Finalizar" }).click();
  await page.getByText("Concluído").first().waitFor();
  let { data: rec } = await db.from("lancamentos").select("valor, custo, agendamento_id, descricao").eq("brand_id", marca.id).like("descricao", "%QA Volume Russo%");
  ok(rec.length === 1 && Number(rec[0].valor) === 180 && Number(rec[0].custo) === 30 && rec[0].agendamento_id, "finalizar lançou a receita (R$ 180, custo R$ 30) vinculada ao atendimento");
  await page.getByRole("button", { name: "Reverter" }).click();
  await page.getByRole("button", { name: "Finalizar" }).waitFor();
  ({ data: rec } = await db.from("lancamentos").select("id").eq("brand_id", marca.id).like("descricao", "%QA Volume Russo%"));
  ok(rec.length === 0, "reverter removeu só a receita do atendimento");
  await page.getByRole("button", { name: "Finalizar" }).click();
  await page.getByText("Concluído").first().waitFor();
  ok(true, "finalizado de novo");

  etapa("Financeiro");
  await page.goto(`${BASE}/dashboard/financeiro`);
  await page.getByRole("button", { name: /Despesa/ }).first().click();
  await modal().locator("#desc").fill("QA Cola de cílios");
  await modal().locator("#valor").fill("50");
  await modal().getByRole("button", { name: "Salvar" }).click();
  await page.getByText("QA Cola de cílios").first().waitFor();
  const fin = await ler(page.locator("main"));
  ok(
    [esperado.receitas, esperado.custos, esperado.despesas, esperado.lucro].every((v) => fin.includes(brl(v))),
    `teste soma ganhos +180, material +30, despesas +50 → lucro real ${brl(esperado.lucro)} (ganhos ${brl(esperado.receitas)}, material ${brl(esperado.custos)}, despesas ${brl(esperado.despesas)})`,
  );
  const linhaAgenda = page.locator("li", { hasText: "Atendimento: QA Volume Russo" });
  ok((await linhaAgenda.getByLabel("Excluir lançamento").count()) === 0, "receita da agenda não pode ser excluída pelo financeiro (só revertendo)");
  ok(/\d+\. QA Volume Russo/.test(fin), "serviço atendido entra no top procura");
  await shot("financeiro");

  etapa("Ficha da cliente");
  await page.goto(`${BASE}/dashboard/clientes`);
  await page.getByText("QA Maria Teste").first().click();
  await page.waitForURL(/\/dashboard\/clientes\/[0-9a-f-]{36}$/);
  await page.getByText("Total consumido").first().waitFor(); // espera o conteúdo sair do Suspense
  const ficha = await ler(page.locator("main"));
  ok(ficha.includes("R$ 180,00") && ficha.includes("Atendimento: QA Volume Russo"), "total consumido e histórico de consumo");
  ok(ficha.includes("R$ 320,00"), "faltam R$ 320,00 para o VIP (limite R$ 500)");
  await page.locator("#obs").fill("Alergia a cola X. Prefere curvatura C.");
  await page.getByRole("button", { name: "Salvar ficha" }).click();
  await texto("Ficha salva.").waitFor();
  ok(true, "prontuário salvo");
  await shot("ficha");

  etapa("Capital pessoal (R$)");
  await page.goto(`${BASE}/dashboard/pessoal`);
  await page.getByLabel("Editar pró-labore").click();
  await modal().locator("#pl").fill("3000");
  await modal().getByRole("button", { name: "Confirmar" }).click();
  await page.getByText("R$ 3.000,00").first().waitFor();
  await page.getByRole("button", { name: /Lançar gasto/ }).click();
  await modal().locator("#d").fill("QA Farmácia");
  await modal().locator("#v").fill("100");
  await modal().getByRole("button", { name: "Salvar" }).click();
  await page.getByText("QA Farmácia").first().waitFor();
  await page.getByRole("button", { name: /Nova meta/ }).click();
  await modal().locator("#n").fill("QA Viagem");
  await modal().locator("#o").fill("1000");
  await modal().getByRole("button", { name: "Salvar meta" }).click();
  await page.getByText("QA Viagem").first().waitFor();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await modal().locator("#val").fill("200");
  await modal().getByRole("button", { name: "Guardar" }).last().click();
  await page.getByText("20%").first().waitFor();
  const pes = await ler(page.locator("main"));
  ok(pes.includes("R$ 300,00") && pes.includes("R$ 2.400,00"), "dízimo 10% = R$ 300,00 e saldo livre = 3000 − 300 − (100 + 200) = R$ 2.400,00");
  ok(pes.includes("Depósito: QA Viagem") && !/€|EUR/.test(pes), "depósito registrado no capital pessoal, tudo em R$ (nada em €)");
  await shot("pessoal");

  etapa("Resumo do dia");
  await page.goto(`${BASE}/dashboard`);
  const res = await ler(page.locator("main"));
  ok(res.includes("QA Maria Teste") && res.includes("Concluído"), "agenda de hoje");
  ok(res.includes("Parabenizar"), "aniversariante do mês com atalho de parabéns");
  ok(res.includes(brl(esperado.receitas)) && res.includes(brl(esperado.lucro)), `receita e lucro do mês (${brl(esperado.receitas)} / ${brl(esperado.lucro)})`);
  await shot("resumo");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("resumo-mobile");
  const largas = [];
  for (const rota of ["/dashboard", "/dashboard/agenda", "/dashboard/clientes", "/dashboard/catalogo", "/dashboard/financeiro", "/dashboard/pessoal", "/dashboard/vitrine", "/dashboard/settings"]) {
    // "networkidle" nunca chega em dev (HMR mantém conexões abertas): espera o conteúdo.
    await page.goto(`${BASE}${rota}`, { waitUntil: "load" });
    await page.locator("main").first().waitFor({ state: "visible" });
    await page.waitForFunction(() => !document.querySelector("main [aria-busy=true], main .animate-pulse"), null, { timeout: 30000 }).catch(() => {});
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) largas.push(rota);
  }
  ok(largas.length === 0, `todas as páginas do painel no celular (390 px) sem rolagem horizontal${largas.length ? ": falham " + largas.join(", ") : ""}`);
  await page.setViewportSize({ width: 1360, height: 900 });

  etapa("Limpeza do catálogo pela interface (atualiza a vitrine)");
  await page.goto(`${BASE}/dashboard/catalogo`);
  for (const nome of ["QA Combo Olhar", "QA Curso de Lash", "QA Volume Russo"]) {
    await page.getByLabel(`Excluir ${nome}`).click();
    await page.getByLabel(`Excluir ${nome}`).waitFor({ state: "detached" });
  }
  const v2 = await browser.newPage();
  await v2.goto(`${BASE}/studio`);
  ok(!(await ler(v2.locator("main"))).includes("QA Volume Russo"), "itens excluídos somem da vitrine na hora");
  await v2.close();

  etapa("Sair");
  await page.getByRole("button", { name: "Sair" }).click();
  await page.waitForURL(/\/login$/);
  await page.goto(`${BASE}/dashboard`);
  ok(page.url().includes("/login"), "após sair, /dashboard volta a pedir login");
  ok(errosJs.length === 0, `sem erros de JavaScript no navegador${errosJs.length ? ": " + errosJs.join(" | ") : ""}`);
} catch (e) {
  falhas++;
  console.log(`  ✘ interrompido: ${e.message.split("\n")[0]}`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-erro.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
  etapa("Limpeza dos dados de teste");
  const b = marca.id;
  const { data: cli } = await db.from("clientes").select("id").eq("brand_id", b).like("nome", "QA %");
  const ids = (cli ?? []).map((c) => c.id);
  if (ids.length) await db.from("agendamentos").delete().in("cliente_id", ids); // receitas vinculadas saem em cascata
  await db.from("lancamentos").delete().eq("brand_id", b).like("descricao", "%QA %");
  if (ids.length) await db.from("clientes").delete().in("id", ids);
  await db.from("servicos").delete().eq("brand_id", b).like("nome", "QA %");
  await db.from("metas").delete().eq("brand_id", b).like("nome", "QA %"); // depósitos e despesas "Metas" em cascata
  await db.from("despesas_pessoais").delete().eq("brand_id", b).like("descricao", "QA %");
  if (!plAntes) await db.from("pro_labore").delete().eq("brand_id", b).eq("competencia", `${hoje.slice(0, 7)}-01`);
  else await db.from("pro_labore").update({ valor: plAntes.valor }).eq("brand_id", b).eq("competencia", `${hoje.slice(0, 7)}-01`);
  for (const id of contas) await db.auth.admin.deleteUser(id);
  await db.from("studio_config").update({ whatsapp_notificacao: cfgAntes?.whatsapp_notificacao ?? null }).eq("brand_id", b);
  // Fotos enviadas durante o teste (bucket público "vitrine", pasta da marca).
  const { data: arquivos } = await db.storage.from("vitrine").list(b, { limit: 1000 });
  const doTeste = (arquivos ?? []).filter((a) => Number(a.name.split("-")[1]) >= inicioTeste).map((a) => `${b}/${a.name}`);
  if (doTeste.length) await db.storage.from("vitrine").remove(doTeste);
  ok(true, `configuração de aviso restaurada e ${doTeste.length} foto(s) de teste removida(s) do Storage`);
  const depois = await contagens();
  const sobrou = TABELAS.map((t) => [t, depois[t] - contagemAntes[t]]).filter(([, n]) => n > 0);
  ok(sobrou.length === 0, `banco limpo (${sobrou.length ? JSON.stringify(Object.fromEntries(sobrou)) : "nenhum dado de teste restante"}) e contas de teste removidas`);
  console.log(falhas ? `\n✘ ${falhas} verificação(ões) falharam` : "\n✔ painel do estúdio OK de ponta a ponta");
  process.exit(falhas ? 1 : 0);
}
