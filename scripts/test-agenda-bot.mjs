// Teste da agenda pelo bot (botões do aviso da vitrine) contra o banco REAL, sem tocar nos dados
// do estúdio: cria uma cliente e um agendamento TEMPORÁRIOS ("QA Bot Agenda", daqui a ~1 ano),
// exercita confirmar / cancelar / agenda do dia (idempotência e autorização) e apaga tudo no fim.
// Não envia nada pelo WhatsApp (só as funções de dados e textos do bot).
//
// Commit 2: agenda conversando com o bot (texto/áudio) — blindagem Agenda ≠ Post, datas em PT-BR,
// catálogo, conflito, confirmação em 1 toque, conclusão sem duplicar receita, cancelamento com
// confirmação e bloqueio respeitado pela vitrine. Tudo com dados TEMPORÁRIOS (apagados no fim).
//
// Uso: node --no-warnings scripts/test-agenda-bot.mjs [--gpt]
import { readFileSync } from "node:fs";
import "./_ts-alias.mjs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const { studioDb } = await import("../lib/data/studio/db.ts");
const { getBrandProfile } = await import("../lib/data/brand-profile.ts");
const { normalizarConfig } = await import("../lib/data/studio/config.ts");
const { normalizarWhatsApp } = await import("../lib/studio/whatsapp.ts");
const { somarDias, hojeISO, paraTimestamp, partesLocais } = await import("../lib/studio/format.ts");
const bot = await import("../lib/agenda/bot.ts");

let falhas = 0;
const check = (c, m) => { if (!c) falhas++; console.log(`  ${c ? "✔" : "✘"} ${m}`); };

const db = studioDb();
const marca = await getBrandProfile();
const { data: cfgRow } = await db.from("studio_config").select("*").eq("brand_id", marca.id).maybeSingle();
const cfg = normalizarConfig(cfgRow ?? { brand_id: marca.id });
// Número do estúdio (quem recebe o aviso e toca os botões) — nunca impresso.
const estudio = cfg.whatsapp_notificacao ?? normalizarWhatsApp(marca.telefone);
const dia = somarDias(hojeISO(), 370);
const criados = { cliente: null, agendamento: null };

try {
  const status = async () => (await db.from("agendamentos").select("status").eq("id", criados.agendamento).single()).data.status;
  const cli = await db.from("clientes").insert({ brand_id: marca.id, nome: "QA Bot Agenda", telefone: "(73) 90000-0000" }).select("id").single();
  if (cli.error) throw cli.error;
  criados.cliente = cli.data.id;
  const ag = await db.from("agendamentos").insert({ brand_id: marca.id, cliente_id: criados.cliente, inicio: paraTimestamp(dia, "14:00"), duracao_min: 60, valor: 150, status: "agendado", observacoes: "QA" }).select("id").single();
  if (ag.error) throw ag.error;
  criados.agendamento = ag.data.id;
  console.log(`▸ agenda pelo bot (agendamento temporário em ${dia})`);

  check(estudio && bot.mesmoNumero(estudio, estudio) && bot.mesmoNumero("5573999990123", "557399990123") && !bot.mesmoNumero("5573999990123", "5573991739000"), "número do estúdio reconhecido (com ou sem o 9º dígito)");
  const intruso = await bot.confirmarPeloBot(criados.agendamento, "5500000000000");
  check(/só o WhatsApp do estúdio/.test(intruso.texto) && (await status()) === "agendado", "outro número não confirma nem cancela nada");

  const c1 = await bot.confirmarPeloBot(criados.agendamento, estudio);
  check((await status()) === "confirmado" && /✅ Confirmado: QA/.test(c1.texto) && /https:\/\/wa\.me\/5573900000000\?text=/.test(c1.texto) && c1.dia === dia,
    `✅ Confirmar: agendado → confirmado + link wa.me pronto ("${c1.texto.split("\n")[0]}")`);
  const msg = decodeURIComponent(c1.texto.split("text=")[1] ?? "");
  check(/QA/.test(msg) && /14:00/.test(msg) && !/\bhoje\b/.test(msg) && /\d{2}\/\d{2}/.test(msg), `mensagem de confirmação preenchida com nome, data e horário: "${msg}"`);
  const c2 = await bot.confirmarPeloBot(criados.agendamento, estudio);
  check(/já estava confirmado/.test(c2.texto) && (await status()) === "confirmado", "confirmar de novo é idempotente (avisa que já estava confirmado)");

  const dia1 = await bot.agendaDoDiaPeloBot(dia, estudio);
  check(/QA\* — Atendimento \(✅ confirmado\)/.test(dia1.texto) && /14:00–15:00/.test(dia1.texto) && /total previsto R\$\s150,00/.test(dia1.texto),
    "📅 Agenda do dia: lista com horário, cliente, status e total previsto");

  const x1 = await bot.cancelarPeloBot(criados.agendamento, estudio);
  check((await status()) === "cancelado" && /❌ Cancelado/.test(x1.texto) && /livre na vitrine/.test(x1.texto) && /wa\.me\/5573900000000/.test(x1.texto),
    "❌ Cancelar: cancelado (horário livre na vitrine) + link pronto para avisar a cliente");
  const x2 = await bot.cancelarPeloBot(criados.agendamento, estudio);
  const c3 = await bot.confirmarPeloBot(criados.agendamento, estudio);
  check(/já estava cancelado/.test(x2.texto) && /não mudei nada/.test(c3.texto) && (await status()) === "cancelado",
    "cancelar de novo / confirmar depois de cancelado: só informa o status atual");
  const dia2 = await bot.agendaDoDiaPeloBot(dia, estudio);
  check(/total previsto R\$\s0,00/.test(dia2.texto) && /❌ cancelado/.test(dia2.texto), "cancelado sai do total previsto do dia");
  const nao = await bot.confirmarPeloBot("00000000-0000-0000-0000-000000000000", estudio);
  check(/Não encontrei/.test(nao.texto), "agendamento inexistente: aviso claro");
} catch (e) {
  falhas++;
  console.error("  ✘ erro:", e);
} finally {
  if (criados.agendamento) await db.from("agendamentos").delete().eq("id", criados.agendamento);
  if (criados.cliente) await db.from("clientes").delete().eq("id", criados.cliente);
  const sobra = await db.from("clientes").select("id").eq("brand_id", marca.id).eq("nome", "QA Bot Agenda");
  check(!sobra.data?.length, "dados temporários do teste apagados (nada real foi tocado)");
}
// ===========================================================================
// Commit 2 — agenda conversando com o bot
// ===========================================================================
const GPT = process.argv.includes("--gpt");
const it = await import("../lib/agenda/intencao.ts");
const tx = await import("../lib/agenda/texto.ts");

console.log("▸ intenção e datas em PT-BR (offline, sem banco nem GPT)");
{
  const H = "2026-11-24"; // terça-feira
  const S = ["Brow Lamination", "Lash Lifting", "Design Personalizado", "Design Personalizado com Henna", "Volume Brasileiro", "Volume Egípcio"];
  const cmd = (t) => it.lerComandoAgenda(t, H, { servicos: S });
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check(eq(cmd("qual minha agenda de hoje?"), { tipo: "consultar", dia: H }) && eq(cmd("o que tenho quinta?"), { tipo: "consultar", dia: "2026-11-26" }) &&
    cmd("quais horários livres amanhã?")?.tipo === "livres" && cmd("quais horários livres amanhã?")?.dia === "2026-11-25" && cmd("agenda da semana")?.tipo === "semana",
    "consultas: \"agenda de hoje\", \"o que tenho quinta?\", \"horários livres amanhã\", \"agenda da semana\"");
  const m = cmd("marca a Lorena para Brow Lamination amanhã às 14h");
  check(m?.tipo === "agendar" && m.dia === "2026-11-25" && m.hora === "14:00" && it.nomeNoPedido(it.semPalavras(m.resto, ["brow", "lamination"])) === "Lorena",
    "\"marca a Lorena para Brow Lamination amanhã às 14h\" → agendar · 25/11 · 14:00 · Lorena");
  check(it.lerHora("às 14:30")?.hora === "14:30" && it.lerHora("14h30")?.hora === "14:30" && it.lerHora("as 2 da tarde")?.hora === "14:00" && it.lerHora("9h da manha")?.hora === "09:00" &&
    it.lerHora("meio dia")?.hora === "12:00" && it.lerHora("dia 27") === null && it.lerHora("27/11") === null,
    "horas: 14h, 14:30, 14h30, \"2 da tarde\", \"9h da manhã\", meio-dia (e \"dia 27\" / \"27/11\" não viram hora)");
  check(it.lerDia("hoje", H)?.dia === H && it.lerDia("amanha", H)?.dia === "2026-11-25" && it.lerDia("depois de amanha", H)?.dia === "2026-11-26" &&
    it.lerDia("sexta feira", H)?.dia === "2026-11-27" && it.lerDia("segunda", H)?.dia === "2026-11-30" && it.lerDia("terca que vem", H)?.dia === "2026-12-01" &&
    it.lerDia("27/11", H)?.dia === "2026-11-27" && it.lerDia("dia 3", H)?.dia === "2026-12-03" && it.lerDia("10/01", H)?.dia === "2027-01-10",
    "datas: hoje, amanhã, depois de amanhã, dia da semana (próximo), \"terça que vem\", 27/11, \"dia 3\" (mês seguinte), virada de ano");
  check(eq(cmd("conclui o atendimento da Lorena"), { tipo: "concluir", resto: "conclui o atendimento da lorena" }) && cmd("finaliza o das 14h")?.hora === "14:00" &&
    cmd("cancela o horário das 13h de hoje")?.tipo === "cancelar" && cmd("cancela a Lorena amanhã")?.dia === "2026-11-25" &&
    eq(cmd("bloqueia sexta-feira de tarde"), { tipo: "bloquear", dia: "2026-11-27", periodo: "tarde" }) &&
    eq(cmd("bloqueia amanhã das 14h às 18h"), { tipo: "bloquear", dia: "2026-11-25", de: "14:00", ate: "18:00" }) && cmd("fecha a agenda sábado")?.tipo === "bloquear",
    "comandos: concluir, finalizar \"o das 14h\", cancelar (hora/dia/nome), bloquear (período e faixa)");
  const posts = ["quero um post de Brow Lamination para sexta", "faz uma arte: agenda aberta para dezembro", "muda o horário para 14h na arte", "últimas vagas para amanhã",
    "promoção de lash lifting amanhã às 14h", "story avisando que sexta estou com horários livres", "cancela", "pode cancelar", "aprovado", "coloca a logo maior", "minha marca", "horários disponíveis para dezembro"];
  check(posts.every((t) => cmd(t) === null), "pedidos de post/arte/aprovação NUNCA viram comando de agenda");
  check(posts.slice(0, 6).every((t) => it.classificarAgenda(t, H) === "post") && it.classificarAgenda("qual minha agenda de hoje?", H) === "agenda" && it.classificarAgenda("cancela", H) === "duvida" && it.classificarAgenda("obrigada!", H) === "nenhum",
    "classificador leve: post · agenda · dúvida · nenhum");
  const catalogo = S.map((nome, i) => ({ id: String(i), nome }));
  check(it.encontrarServico("brow", catalogo)?.item?.nome === "Brow Lamination" && it.encontrarServico("design personalizado com henna", catalogo)?.item?.nome === "Design Personalizado com Henna" &&
    it.encontrarServico("design personalizado", catalogo)?.item?.nome === "Design Personalizado" && it.encontrarServico("volume", catalogo)?.tipo === "varios" && it.encontrarServico("massagem", catalogo) === null,
    "catálogo: \"brow\" → Brow Lamination; Design com/sem henna; \"volume\" ambíguo pede para escolher; fora do catálogo = null");
  check(it.encontrarClientes("lor", [{ nome: "Lorena Prado" }, { nome: "Helena" }]).length === 1 && it.encontrarClientes("Lorena Lima", [{ nome: "Lorena Prado" }]).length === 0, "cliente pelo nome (início de palavra)");
  const iv = (a, b) => ({ inicio: Date.parse(`2026-11-25T${a}:00-03:00`), fim: Date.parse(`2026-11-25T${b}:00-03:00`) });
  check(it.sobrepoe(iv("14:00", "15:00"), iv("14:30", "16:00")) && !it.sobrepoe(iv("14:00", "15:00"), iv("15:00", "16:00")) && it.maisProximos(["09:00", "10:00", "15:00", "16:00", "17:00"], "14:00").join() === "15:00,16:00,17:00",
    "conflito de horário (sobreposição) e horários livres mais próximos");
  check(it.respostaSimNao("sim", "agendar") === "sim" && it.respostaSimNao("pode confirmar", "agendar") === "sim" && it.respostaSimNao("cancela", "agendar") === "nao" &&
    it.respostaSimNao("cancela", "cancelar") === "sim" && it.respostaSimNao("manter", "cancelar") === "nao" && it.respostaSimNao("muda a cor do título", "agendar") === null,
    "respostas curtas à confirmação (sim / não / \"cancela\" conforme o contexto)");
  const pend = { tipo: "agendar", resto: "marca a lorena para brow lamination", dia: "2026-11-25" };
  check(it.mesclarResposta(pend, "15h", H)?.hora === "15:00" && it.mesclarResposta(pend, "aprovado", H) === null && it.mesclarResposta(pend, "quero um post", H) === null,
    "resposta curta completa o pedido (\"15h\"), sem capturar \"aprovado\" nem pedido de post");
  const bt = [tx.BOTOES_PENDENTE.confirmar, tx.BOTOES_PENDENTE.cancelar, tx.BOTOES_PENDENTE.simCancelar, tx.BOTOES_PENDENTE.manter, tx.BOTOES_PENDENTE.bloquear, tx.BOTOES_PENDENTE.naoBloquear,
    tx.BOTOES_PENDENTE.escolher("concluir", "3f2b6a1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", "✔️ 14:00 Lorena Prado da Silva")];
  check(bt.every((b) => [...b.title].length <= 20) && tx.botaoDaAgenda("agp_sim")?.acao === "sim" && tx.botaoDaAgenda("agp_nao")?.acao === "nao" &&
    tx.botaoDaAgenda(bt[6].id)?.acao === "escolher_concluir" && tx.botaoDaAgenda("ags_concluir:x") === null,
    `botões ≤ 20 caracteres (${bt.slice(0, 6).map((b) => b.title).join(" · ")})`);

  // --- Áudio natural (correção do teste real: "Chate, marca o André…" virou post) ---
  const andre = cmd("Chat, marca o André Nascimento Matos para hoje às 5 horas da tarde");
  const andreLog = cmd("Chate, marca o André Nascimento Matos pra hoje, às 5 horas da tarde.");
  check(andre?.tipo === "agendar" && andre.dia === H && andre.hora === "17:00" && andreLog?.hora === "17:00" && it.classificarAgenda("Chat, marca o André Nascimento Matos para hoje às 5 horas da tarde", H) === "agenda" &&
    it.nomeComoFalado(it.nomeNoPedido(andre.resto), andre.texto) === "André Nascimento Matos",
    "\"Chat, marca o André Nascimento Matos para hoje às 5 horas da tarde\" → AGENDA · hoje · 17:00 · André Nascimento Matos (sem procedimento nem \"agenda\")");
  const variacoes = [
    ["marca a Maria pra amanhã às duas da tarde", "2026-11-25", "14:00", "Maria"],
    ["encaixa a Lorena sexta meio-dia e meia", "2026-11-27", "12:30", "Lorena"],
    ["coloca a Carla hoje às 9 da manhã", H, "09:00", "Carla"],
    ["Fala chat, agenda o Pedro amanhã às 17", "2026-11-25", "17:00", "Pedro"],
  ];
  check(variacoes.every(([t, dia, hora, nome]) => { const c = cmd(t); return c?.tipo === "agendar" && c.dia === dia && c.hora === hora && it.nomeNoPedido(c.resto) === nome; }),
    "variações faladas: Maria amanhã 14:00 · Lorena sexta 12:30 · Carla hoje 09:00 · \"Fala chat, agenda o Pedro…\" 17:00");
  check(cmd("marca o André")?.tipo === "agendar" && cmd("Fala chat, marca pra hoje às 17h")?.hora === "17:00" && cmd("remarca a Lorena pra sexta às 15h")?.tipo === "remarcar",
    "verbo + pessoa sem data (\"marca o André\"), verbo + hora sem pessoa, e remarcar");
  const faladas = [["5 horas da tarde", "17:00"], ["5 da tarde", "17:00"], ["cinco da tarde", "17:00"], ["2 da tarde", "14:00"], ["duas horas da tarde", "14:00"],
    ["9 da manhã", "09:00"], ["nove horas", "09:00"], ["meio-dia", "12:00"], ["meio-dia e meia", "12:30"], ["17 horas", "17:00"], ["às 17", "17:00"], ["às duas e meia", "14:30"]];
  const erradas = faladas.filter(([t, h]) => it.lerHora(it.normAgenda(t))?.hora !== h);
  check(!erradas.length, `horas faladas em áudio (${faladas.length} formas: "5 horas da tarde" = 17:00, "duas horas da tarde" = 14:00, "meio-dia e meia" = 12:30…)${erradas.length ? ` — falhou: ${erradas.map((x) => x[0]).join(", ")}` : ""}`);
  const negativos = ["faz um post de agenda aberta", "cria uma arte: agende seu horário hoje às 17h", "muda as cores da marca", "promoção de brow lamination amanhã",
    "coloca a logo maior", "logo da marca", "kit da marca", "coloca o título em cima", "Fala chat, vamos fazer uma black friday, promoção, curso de extensão de cílios."];
  check(negativos.every((t) => cmd(t) === null && it.classificarAgenda(t, H) === "post"), "sinais de post continuam vencendo (post de agenda aberta, arte \"agende seu horário…\", cores/logo/kit DA MARCA, promoção)");
  check(cmd("marca da Emily em destaque") === null && !it.pistasDeAgenda("marca da Emily em destaque", H) && it.pistasDeAgenda("atendimento da Lorena às 18h", H) && !it.pistasDeAgenda("obrigada!", H),
    "\"marca\" substantivo ≠ verbo; pistas de agenda (pessoa/data/hora) chamam o classificador");
  check(it.escolhaNumerada("1", 9) === 0 && it.escolhaNumerada("o 2", 9) === 1 && it.escolhaNumerada("terceiro", 9) === 2 && it.escolhaNumerada("dois", 9) === 1 && it.escolhaNumerada("12", 9) === null &&
    it.nomeBonito("andre nascimento da silva") === "Andre Nascimento da Silva" && it.nomeBonito("Lorena") === "Lorena",
    "escolha do catálogo por número (\"1\", \"o 2\", \"terceiro\", \"dois\") e nome capitalizado (andre → Andre)");
  check(tx.botaoDaAgenda("agd_agenda")?.acao === "eh_agenda" && tx.botaoDaAgenda("agd_post")?.acao === "eh_post" && [tx.BOTOES_PENDENTE.ehAgenda, tx.BOTOES_PENDENTE.ehPost].every((b) => [...b.title].length <= 20),
    "desempate em 1 toque: 📅 É agendamento / 🎨 É post (≤ 20 caracteres)");
}

console.log("▸ agenda pelo WhatsApp contra o banco real (dados temporários QA)");
const { responderAgenda } = await import("../lib/agenda/comandos.ts");
const { horariosDoDia } = await import("../lib/data/public/agendamento.ts");
const { finalizarDaMarca } = await import("../lib/data/studio/agenda.ts");
const bl = await import("../lib/agenda/bloqueios.ts");
const { diaDaSemana } = await import("../lib/studio/horarios.ts");
const { formatData } = await import("../lib/studio/format.ts");

const temp = { clientes: [], agendamentos: [], bloqueios: [] };
const contagem = async (t) => (await db.from(t).select("id", { count: "exact", head: true }).eq("brand_id", marca.id)).count;
const antes = { clientes: await contagem("clientes"), agendamentos: await contagem("agendamentos"), lancamentos: await contagem("lancamentos"), posts: (await db.from("posts").select("id", { count: "exact", head: true })).count };
const bloqueiosAntes = (await bl.listarBloqueios(marca.id)).map((b) => b.id);
// Dia de teste: dia de atendimento ~3 semanas à frente (dentro da janela da vitrine) e sem atendimentos reais.
let D = somarDias(hojeISO(), 20);
for (let i = 0; i < 10; i++, D = somarDias(D, 1)) {
  const { data } = await db.from("agendamentos").select("id").eq("brand_id", marca.id).gte("inicio", paraTimestamp(D, "00:00")).lt("inicio", paraTimestamp(somarDias(D, 1), "00:00"));
  if (cfg.horarios.dias.includes(diaDaSemana(D)) && !data?.length) break;
}
const DM = formatData(D, { day: "2-digit", month: "2-digit" });
const conv = { telefone: "5500000000000", turnos: [], processadas: [], briefingPendente: { texto: "Campanha Pro do curso Advanced Brow", messageId: "wamid.QA", em: new Date().toISOString() } };
const briefingAntes = JSON.stringify(conv.briefingPendente);
const fala = (texto, extra = {}) => responderAgenda({ texto, de: estudio, conv, postEmAndamento: true, permitirGPT: GPT, ...extra });
const toque = (id) => responderAgenda({ botao: tx.botaoDaAgenda(id), de: estudio, conv, postEmAndamento: true });
const doDia = async () => ((await db.from("agendamentos").select("id, status, inicio, cliente_id").eq("brand_id", marca.id).gte("inicio", paraTimestamp(D, "00:00")).lt("inicio", paraTimestamp(somarDias(D, 1), "00:00"))).data ?? []);
const lembrar = async () => { for (const a of await doDia()) if (!temp.agendamentos.includes(a.id)) temp.agendamentos.push(a.id); };

try {
  const brow = (await db.from("servicos").select("id, nome, duracao_min, preco").eq("brand_id", marca.id).eq("nome", "Brow Lamination").eq("ativo", true).single()).data;
  const cli = await db.from("clientes").insert({ brand_id: marca.id, nome: "Qazinha Testebot", telefone: "(73) 90000-0001" }).select("id").single();
  if (cli.error) throw cli.error;
  temp.clientes.push(cli.data.id);
  console.log(`  (dia de teste ${D}; procedimento real "${brow.nome}" só como referência de duração/valor)`);

  // Blindagem
  const r0 = await fala("qual minha agenda de hoje?");
  check(r0?.[0]?.texto.includes("Agenda de hoje") && /post em andamento continua salvo/.test(r0[0].texto) && JSON.stringify(conv.briefingPendente) === briefingAntes,
    "consulta com post/briefing em andamento: responde a agenda e o rascunho fica intacto");
  const intruso = await responderAgenda({ texto: "qual minha agenda de hoje?", de: "5500000000000", conv, postEmAndamento: false });
  check(/só pode ser consultada ou alterada pelo WhatsApp do estúdio/.test(intruso?.[0]?.texto ?? ""), "outro número: agenda bloqueada (e não vira post)");
  const naoAgenda = [];
  for (const t of ["quero um post de Brow Lamination para sexta", "faz uma arte de agenda aberta para dezembro", "muda o horário para 14h na arte", "aprovado", "coloca a logo maior", "muda as cores da marca", "promoção de brow lamination amanhã"]) {
    if ((await fala(t)) !== null) naoAgenda.push(t);
  }
  check(!naoAgenda.length, `pedidos de post seguem para o fluxo de posts (null)${naoAgenda.length ? ` — falhou: ${naoAgenda.join(" | ")}` : ""}`);

  // Livres antes
  const livres0 = await fala(`quais horários livres ${DM} para brow lamination?`);
  check(/Horários livres/.test(livres0?.[0]?.texto ?? "") && /Brow Lamination \(60 min\)/.test(livres0[0].texto), `horários livres em ${DM} para Brow Lamination (regra da vitrine)`);

  // Agendar com confirmação
  const a1 = await fala(`marca a Qazinha para Brow Lamination ${DM} às 14h`);
  check(a1?.[0]?.botoes?.map((b) => b.title).join("|") === "✅ Confirmar|❌ Cancelar" && /Qazinha Testebot/.test(a1[0].texto) && /das 14:00 às 15:00/.test(a1[0].texto) &&
    conv.agendaPendente?.tipo === "agendar" && conv.agendaPendente.clienteId === cli.data.id && (await doDia()).length === 0,
    "\"marca a Qazinha para Brow Lamination … às 14h\": resumo + ✅ Confirmar / ❌ Cancelar, nada gravado antes de confirmar");
  const a2 = await toque("agp_sim");
  await lembrar();
  const g = await doDia();
  check(g.length === 1 && g[0].status === "confirmado" && /Agendado e confirmado/.test(a2?.[0]?.texto ?? "") && /wa\.me\/5573900000001\?text=/.test(a2[0].texto) && !conv.agendaPendente,
    "✅ Confirmar: grava já como \"confirmado\" e devolve o link wa.me pronto para a cliente");
  const vitrine = await horariosDoDia(brow.id, D);
  check(!vitrine.includes("14:00") && !vitrine.includes("13:30") && vitrine.includes("15:00"), "a vitrine (/studio) deixa de oferecer o horário ocupado");

  // Conflito
  const c1 = await fala(`marca a Qazinha para Lash Lifting ${DM} às 14:30`);
  check(/⚠️ Às 14:30/.test(c1?.[0]?.texto ?? "") && /Qazinha Testebot/.test(c1[0].texto) && /mais próximos/.test(c1[0].texto) && (await doDia()).length === 1,
    "conflito: avisa quem ocupa o horário e sugere os livres mais próximos (nada gravado)");

  // Falta dado → 1 pergunta → resposta curta → confirmação → "não"
  const p1 = await fala(`marca a Qazinha para brow lamination ${DM}`);
  const p2 = await fala("16h");
  const p3 = await fala("não");
  check(/Que horário/.test(p1?.[0]?.texto ?? "") && /das 16:00 às 17:00/.test(p2?.[0]?.texto ?? "") && /não marquei nada/.test(p3?.[0]?.texto ?? "") && (await doDia()).length === 1,
    "sem horário: 1 pergunta curta (\"Que horário?\"), \"16h\" completa, \"não\" desiste sem gravar");
  const s1 = await fala(`marca a Qazinha ${DM} às 10h`);
  check(/Qual procedimento/.test(s1?.[0]?.texto ?? ""), "sem procedimento: pergunta qual (não chuta)");
  conv.agendaPendente = undefined;

  // Cliente nova
  const n1 = await fala(`marca a Zulmirinha Qa para Design Personalizado ${DM} às 10h`);
  check(/Cliente nova/.test(n1?.[0]?.texto ?? ""), "cliente que não existe: avisa que vai criar o cadastro");
  await toque("agp_sim");
  await lembrar();
  const nova = (await db.from("clientes").select("id").eq("brand_id", marca.id).eq("nome", "Zulmirinha Qa")).data ?? [];
  temp.clientes.push(...nova.map((x) => x.id));
  check(nova.length === 1 && (await doDia()).length === 2, "confirmado: cadastro novo + agendamento gravados");

  // Expiração da confirmação
  await fala(`marca a Qazinha para brow lamination ${DM} às 16h`);
  conv.agendaPendente.em = new Date(Date.now() - 31 * 60_000).toISOString();
  const exp = await fala("sim");
  check(exp === null && (await doDia()).length === 2, "confirmação expirada (30 min): \"sim\" não grava nada");

  // Bloqueio respeitado pela vitrine
  const b1 = await fala(`bloqueia ${DM} das 16h às 18h`);
  check(b1?.[0]?.botoes?.[0]?.title === "🔒 Bloquear" && conv.agendaPendente?.tipo === "bloquear", "bloqueio pede confirmação curta (🔒 Bloquear / ↩️ Deixar livre)");
  await toque("agp_sim");
  temp.bloqueios.push(...(await bl.listarBloqueios(marca.id)).filter((b) => !bloqueiosAntes.includes(b.id)).map((b) => b.id));
  const vit2 = await horariosDoDia(brow.id, D);
  const b2 = await fala(`marca a Qazinha para brow lamination ${DM} às 16:30`);
  check(temp.bloqueios.length === 1 && !vit2.includes("16:00") && !vit2.includes("17:00") && vit2.includes("15:00") && /bloqueado/.test(b2?.[0]?.texto ?? ""),
    "bloqueio salvo: a vitrine não oferece 16:00–18:00 e o bot avisa o bloqueio ao marcar");
  const dia1 = await fala(`o que tenho ${DM}?`);
  check(/Qazinha/.test(dia1?.[0]?.texto ?? "") && /🔒 Bloqueado: 16:00–18:00/.test(dia1[0].texto), "agenda do dia mostra atendimentos e o bloqueio");
  const d1 = await fala(`desbloqueia ${DM}`);
  check(/Liberado/.test(d1?.[0]?.texto ?? "") && (await horariosDoDia(brow.id, D)).includes("16:00"), "desbloquear libera o horário de novo na vitrine");
  temp.bloqueios.length = 0;
  conv.agendaPendente = undefined;

  // Concluir (mais de um → escolher) sem duplicar receita
  const k1 = await fala(`conclui o atendimento de ${DM}`);
  const escolha = k1?.[0]?.botoes?.find((b) => /Qazinha/.test(b.title));
  check(/qual concluir/.test(k1?.[0]?.texto ?? "") && k1[0].botoes?.length === 2 && escolha, "2 atendimentos no dia: lista e pede para escolher antes de concluir");
  const k2 = await toque(escolha.id);
  const ag = (await doDia()).find((a) => a.cliente_id === cli.data.id);
  const receitas = async () => (await db.from("lancamentos").select("id, valor").eq("agendamento_id", ag.id)).data ?? [];
  check(/✔️ Concluído/.test(k2?.[0]?.texto ?? "") && ag.status === "concluido" && (await receitas()).length === 1 && Number((await receitas())[0].valor) === Number(brow.preco),
    "concluir pela MESMA função do painel: status concluído + 1 receita no Financeiro");
  const k3 = await fala(`finaliza o atendimento da Qazinha ${DM}`);
  await finalizarDaMarca(marca.id, ag.id);
  check(/já estava concluído/.test(k3?.[0]?.texto ?? "") && (await receitas()).length === 1, "concluir de novo (bot e painel) não duplica a receita");

  // Cancelar com confirmação
  const x1 = await fala(`cancela a Zulmirinha ${DM}`);
  check(x1?.[0]?.botoes?.map((b) => b.title).join("|") === "❌ Sim, cancelar|↩️ Manter", "cancelar pede confirmação (❌ Sim, cancelar / ↩️ Manter)");
  await toque("agp_nao");
  const zul = () => doDia().then((l) => l.find((a) => a.cliente_id === nova[0]?.id));
  check((await zul())?.status === "confirmado", "↩️ Manter: continua marcado");
  await fala(`cancela o horário das 10h de ${DM}`);
  const x2 = await fala("sim");
  check((await zul())?.status === "cancelado" && /livre na vitrine/.test(x2?.[0]?.texto ?? "") && (await horariosDoDia(brow.id, D)).includes("10:00"),
    "\"cancela o horário das 10h\" + sim: cancelado e o horário volta para a vitrine");

  // --- Áudio natural sem procedimento → coleta guiada (rascunho + 1 pergunta) → confirmação ---
  conv.agendaPendente = undefined;
  const g1 = await fala(`Chat, marca o Andrézinho Qatestado Matos para ${DM} às 5 horas da tarde`);
  const pend1 = conv.agendaPendente;
  check(/Qual procedimento para Andrézinho Qatestado Matos .*às 17:00/.test(g1?.[0]?.texto ?? "") && /\n1\. .+\n2\. /.test(g1[0].texto) && pend1?.tipo === "pergunta" && pend1.opcoes?.length > 2 &&
    pend1.comando.hora === "17:00" && pend1.comando.dia === D,
    "áudio \"Chat, marca o Andrézinho … às 5 horas da tarde\": agenda (nunca post), rascunho com cliente/data/17:00 e pergunta SÓ o procedimento, com o catálogo numerado");
  const g0 = await fala("hmm");
  check(/Não entendi/.test(g0?.[0]?.texto ?? "") && conv.agendaPendente?.tipo === "pergunta", "resposta ilegível na etapa: repete a pergunta (não cai em post nem perde o rascunho)");
  const g2 = await fala("Design Personalizado");
  check(g2?.[0]?.botoes?.map((b) => b.title).join("|") === "✅ Confirmar|❌ Cancelar" && /Andrézinho Qatestado Matos/.test(g2[0].texto) && /Design Personalizado —/.test(g2[0].texto) &&
    /das 17:00 às 17:30/.test(g2[0].texto) && /Cliente nova/.test(g2[0].texto) && /mande o número dela/.test(g2[0].texto) && conv.agendaPendente?.tipo === "agendar",
    "\"Design Personalizado\" completa o rascunho (cliente, data e hora mantidos) → resumo com ✅ Confirmar / ❌ Cancelar e aviso de cadastro novo");
  const g3 = await fala("73 90000-0002");
  check(/WhatsApp: \+5573900000002/.test(g3?.[0]?.texto ?? "") && conv.agendaPendente?.telefone === "5573900000002", "WhatsApp opcional da cliente nova anotado antes de confirmar");
  const g4 = await fala("sim");
  await lembrar();
  const andreCli = (await db.from("clientes").select("id, nome, telefone").eq("brand_id", marca.id).eq("nome", "Andrézinho Qatestado Matos")).data ?? [];
  temp.clientes.push(...andreCli.map((x) => x.id));
  check(andreCli.length === 1 && /\(73\) 90000-0002/.test(andreCli[0].telefone ?? "") && /wa\.me\/5573900000002\?text=/.test(g4?.[0]?.texto ?? "") && /Andrézinho/.test(decodeURIComponent(g4[0].texto.split("text=")[1] ?? "")),
    "confirmado: cadastro novo com o WhatsApp, agendamento gravado e link wa.me com o nome certo");
  // Resposta "1" (número do catálogo) também completa o rascunho.
  const n1a = await fala(`marca a Qazinha para ${DM} às 9 da manhã`);
  const primeiro = /\n1\. ([^—]+) —/.exec(n1a?.[0]?.texto ?? "")?.[1]?.trim();
  const n1b = await fala("1");
  check(primeiro && n1b?.[0]?.texto.includes(`💆 ${primeiro} —`) && /das 09:00/.test(n1b[0].texto) && n1b[0].botoes?.length === 2, `responder "1" escolhe o 1º procedimento da lista (${primeiro})`);
  await fala("não");
  // Remarcar com confirmação.
  const r1 = await fala(`remarca o Andrézinho para ${DM} às 16h`);
  await toque("agp_sim");
  const remarcado = (await doDia()).find((a) => a.cliente_id === andreCli[0]?.id);
  check(/Remarcar\?/.test(r1?.[0]?.texto ?? "") && remarcado && partesLocais(remarcado.inicio).hora === "16:00", "remarcar: confirma e muda o horário (17:00 → 16:00)");
  // Desempate seguro: pista de agenda sem comando claro (sem GPT) → pergunta em 1 toque.
  const dz = await responderAgenda({ texto: `atendimento da Qazinha ${DM} às 15h`, de: estudio, conv, postEmAndamento: true, permitirGPT: false });
  check(dz?.[0]?.botoes?.map((b) => b.title).join("|") === "📅 É agendamento|🎨 É post" && conv.agendaPendente?.tipo === "desempate", "ambíguo sem sinal de post: pergunta \"📅 É agendamento / 🎨 É post\" em vez de gerar arte no escuro");
  const dzAg = await toque("agd_agenda");
  check(/Qual procedimento/.test(dzAg?.[0]?.texto ?? ""), "📅 É agendamento: segue para a agenda com o que já foi dito (pergunta o que falta)");
  conv.agendaPendente = { tipo: "desempate", texto: "post sobre horários", comando: null, em: new Date().toISOString() };
  check((await toque("agd_post")) === null, "🎨 É post: devolve para o fluxo de posts (o pipeline gera o post com a mensagem guardada)");
  conv.agendaPendente = undefined;

  // Semana
  const sem = await fala("agenda da semana");
  check(/Agenda da semana/.test(sem?.[0]?.texto ?? "") && JSON.stringify(conv.briefingPendente) === briefingAntes, "agenda da semana (e o briefing do post segue intacto no fim)");

  if (GPT) {
    console.log("▸ classificador leve com GPT (casos que as regras não leem)");
    const { interpretarAgendaGPT } = await import("../lib/ai/agenda.ts");
    const casos = [
      ["consegue encaixar a Helena depois do almoço amanhã?", "agendar"],
      ["dá baixa na cliente das duas", "concluir"],
      ["amanhã não vou trabalhar de manhã", "bloquear"],
      ["me lembra de postar o carrossel da promoção", null],
      ["minhas clientes amam o brow lamination, escreve algo bonito", null],
      ["Chat, marca o André Nascimento Matos para hoje às 5 horas da tarde", "agendar"],
      ["faz um post de agenda aberta", null],
    ];
    for (const [t, tipo] of casos) {
      const r = await interpretarAgendaGPT(t, hojeISO());
      check((r?.tipo ?? null) === tipo, `GPT: "${t}" → ${r?.tipo ?? "não é agenda"}`);
    }
    const { classificarAgendaGPT } = await import("../lib/ai/agenda.ts");
    const comContexto = await classificarAgendaGPT("e a das 14h, cancela", hojeISO(), { historico: [{ de: "cliente", texto: "📅 Agenda do dia" }, { de: "bot", texto: "📅 *Agenda de hoje* — 14:00 · *Lorena* — Brow Lamination (✅ confirmado)" }] });
    check(comContexto?.comando?.tipo === "cancelar" && comContexto.comando.hora === "14:00", `GPT com contexto (logo após a agenda do dia): "e a das 14h, cancela" → ${comContexto?.comando?.tipo} (${comContexto?.confianca})`);
    const andreGpt = await classificarAgendaGPT("Chat, marca o André Nascimento Matos para hoje às 5 horas da tarde", hojeISO());
    check(andreGpt?.comando?.tipo === "agendar" && andreGpt.comando.hora === "17:00", `GPT: áudio do André → agendar às ${andreGpt?.comando?.hora} (confiança ${andreGpt?.confianca})`);
    const viaPipeline = await responderAgenda({ texto: "consegue encaixar a Qazinha depois do almoço " + DM + "?", de: estudio, conv, postEmAndamento: false, permitirGPT: true });
    check(viaPipeline?.[0]?.texto && !/post/.test(viaPipeline[0].texto.slice(0, 40)), `dúvida resolvida pelo GPT e atendida como agenda: "${viaPipeline?.[0]?.texto.split("\n")[0]}"`);
    conv.agendaPendente = undefined;
  }
} catch (e) {
  falhas++;
  console.error("  ✘ erro:", e);
} finally {
  await lembrar().catch(() => {});
  if (temp.agendamentos.length) await db.from("agendamentos").delete().in("id", temp.agendamentos);
  for (const id of temp.clientes) await db.from("agendamentos").delete().eq("cliente_id", id);
  if (temp.clientes.length) await db.from("clientes").delete().in("id", temp.clientes);
  const novos = (await bl.listarBloqueios(marca.id)).filter((b) => !bloqueiosAntes.includes(b.id)).map((b) => b.id);
  if (novos.length) await bl.removerBloqueios(marca.id, novos);
  const depois = { clientes: await contagem("clientes"), agendamentos: await contagem("agendamentos"), lancamentos: await contagem("lancamentos"), posts: (await db.from("posts").select("id", { count: "exact", head: true })).count };
  check(JSON.stringify(antes) === JSON.stringify(depois) && (await bl.listarBloqueios(marca.id)).length === bloqueiosAntes.length,
    `dados temporários apagados: clientes/agendamentos/lançamentos/posts/bloqueios iguais ao início ${JSON.stringify(depois)}`);
}

// ===========================================================================
// Rodada 2 — vitrine: datas sem Intl, nome, máscara, horário por dia e bloqueios do painel
// ===========================================================================
console.log("▸ vitrine: datas em PT-BR, nome capitalizado e máscara de WhatsApp (offline)");
{
  const pt = await import("../lib/studio/texto-pt.ts");
  const rotulo = `Continuar · ${pt.diaCurtoPt("2026-11-26")} às 09:00`;
  check(rotulo === "Continuar · qui, 26/11 às 09:00" && !/[%?!]/.test(rotulo) && pt.mesCurtoPt("2026-11-26") === "nov" && pt.diaLongoPt("2026-11-28") === "Sábado, 28 de novembro",
    `botão do modal sem "%?!": "${rotulo}" (sem depender do Intl do navegador)`);
  check(pt.nomeBonito("andre") === "Andre" && pt.nomeBonito("maria da silva") === "Maria da Silva" && pt.nomeBonito("Lorena") === "Lorena", "\"Tudo certo, andre!\" → \"Tudo certo, Andre!\"");
  const mascaras = [["73999990000", "(73) 99999-0000"], ["+55 73 99999-0000", "(73) 99999-0000"], ["5573999990000", "(73) 99999-0000"], ["(73) 3333-4444", "(73) 3333-4444"], ["7", "(7"], ["7399", "(73) 99"], ["739999", "(73) 9999"], ["7399999", "(73) 9999-9"]];
  const erradas = mascaras.filter(([e, s]) => pt.mascaraWhatsApp(e) !== s);
  check(!erradas.length, `máscara de WhatsApp ao digitar e ao colar com/sem +55${erradas.length ? ` — falhou: ${erradas.map((x) => `${x[0]}→${pt.mascaraWhatsApp(x[0])}`).join(", ")}` : ""}`);
}

console.log("▸ horários diferenciados por dia (vitrine e bot usam a mesma regra)");
{
  const h = await import("../lib/studio/horarios.ts");
  const hd = await import("../lib/agenda/horarios-dia.ts");
  const base = { dias: [1, 2, 3, 4, 5, 6], inicio: "09:00", fim: "18:00", almoco_inicio: "12:00", almoco_fim: "13:00", antecedencia_min_horas: 0, intervalo_min: 30, janela_dias: 9999 };
  const cfg = hd.aplicarHorariosPorDia({ ...base, fim: "18:00" }, { padrao: { inicio: "09:00", fim: "18:00" }, porDia: { 6: { inicio: "09:00", fim: "14:00" }, 0: { inicio: "10:00", fim: "12:00" } } });
  const agora = new Date("2026-11-01T00:00:00-03:00");
  const sexta = h.horariosLivres({ dia: "2026-11-27", duracaoMin: 60, cfg, ocupados: [], agora });
  const sabado = h.horariosLivres({ dia: "2026-11-28", duracaoMin: 60, cfg, ocupados: [], agora });
  check(sexta.at(-1) === "17:00" && sabado.at(-1) === "13:00" && !sabado.includes("13:30") && !cfg.porDia?.[0] && h.expedienteDo(cfg, "2026-11-28").fim === "14:00",
    `sexta até 17:00 (fecha 18:00) · sábado até 13:00 (fecha 14:00); dia fechado (domingo) ignorado`);
  check(h.resumoHorarios(cfg) === "Seg a Sex · 09:00–18:00 · Sáb · 09:00–14:00" && h.resumoHorarios(base) === "Seg a Sáb · 09:00–18:00",
    `resumo da vitrine: "${h.resumoHorarios(cfg)}" (sem horário por dia: igual ao de antes)`);
  check(JSON.stringify(hd.envelope({ inicio: "09:00", fim: "18:00" }, { 6: { inicio: "08:00", fim: "14:00" } })) === JSON.stringify({ inicio: "08:00", fim: "18:00" }),
    "envelope gravado no banco = menor abertura e maior fechamento (a reserva atômica segue valendo)");
  // Storage com uma marca FICTÍCIA (nada da marca real é tocado).
  const fake = "00000000-0000-4000-8000-00000000qa01".replace("qa01", "0a01");
  await hd.salvarHorariosPorDia(fake, { padrao: { inicio: "09:00", fim: "18:00" }, porDia: { 6: { inicio: "09:00", fim: "14:00" } } });
  const lido = await hd.comHorariosPorDia(fake, base);
  await hd.salvarHorariosPorDia(fake, null);
  check(lido.porDia?.[6]?.fim === "14:00" && (await hd.lerHorariosPorDia(fake)) === null && (await hd.comHorariosPorDia(fake, base)).porDia === undefined,
    "horário por dia salvo e lido do Storage (sem arquivo = configuração atual, retrocompatível)");
}

console.log("▸ bloqueio criado/removido pela ação do painel e respeitado na vitrine e no bot");
{
  const { criarBloqueioDaMarca } = await import("../lib/data/studio/bloqueios.ts");
  const { bloqueioSchema } = await import("../lib/validations/studio.ts");
  const brow = (await db.from("servicos").select("id").eq("brand_id", marca.id).eq("nome", "Brow Lamination").eq("ativo", true).single()).data;
  const criados = [];
  try {
    check(!bloqueioSchema.safeParse({ dia: D, dia_inteiro: false, de: "15:00", ate: "14:00", motivo: "" }).success, "faixa inválida (fim antes do início) é recusada");
    const b = await criarBloqueioDaMarca(marca.id, bloqueioSchema.parse({ dia: D, dia_inteiro: false, de: "14:00", ate: "16:00", motivo: "QA teste" }));
    criados.push(b.id);
    const vit = await horariosDoDia(brow.id, D);
    conv.agendaPendente = undefined;
    const bot = await fala(`quais horários livres ${DM} para brow lamination?`);
    const txt = bot?.[0]?.texto ?? "";
    check(b.faixa === "14:00–16:00" && b.motivo === "QA teste" && !vit.includes("14:00") && !vit.includes("15:30") && vit.includes("16:00") && vit.includes("13:00") && !/\b14:00\b/.test(txt.split("\n").slice(2).join(" ")),
      `bloqueio 14:00–16:00 pelo painel: a vitrine e o bot não oferecem 14:00–15:30 (bot: "${txt.split("\n").slice(-1)[0]}")`);
    const inteiro = await criarBloqueioDaMarca(marca.id, bloqueioSchema.parse({ dia: D, dia_inteiro: true, de: "00:00", ate: "00:00", motivo: "" }));
    criados.push(inteiro.id);
    check(inteiro.faixa === "Dia inteiro" && (await horariosDoDia(brow.id, D)).length === 0, "dia inteiro bloqueado: nenhum horário na vitrine");
    await bl.removerBloqueios(marca.id, criados.splice(0));
    check((await horariosDoDia(brow.id, D)).includes("14:00"), "desbloquear em 1 clique: os horários voltam para a vitrine");
  } finally {
    if (criados.length) await bl.removerBloqueios(marca.id, criados);
    const sobra = (await bl.listarBloqueios(marca.id)).filter((x) => x.motivo === "QA teste" || !bloqueiosAntes.includes(x.id));
    if (sobra.length) await bl.removerBloqueios(marca.id, sobra.map((x) => x.id));
    check((await bl.listarBloqueios(marca.id)).length === bloqueiosAntes.length, "nenhum bloqueio de QA sobrou");
  }
}


console.log("▸ vitrine pública: cartões sem texto repetido, atalhos por seção e cursos do Kit (offline)");
{
  const vt = await import("../lib/studio/vitrine-texto.ts");
  const eco = vt.textosDoCartao("Brow Lamination + Design Personalizado", "Brow Lamination + Design Personalizado");
  const eco2 = vt.textosDoCartao("Brow Lamination + Design Personalizado", "Brow lamination e design personalizado");
  const rica = vt.textosDoCartao("Brow Lamination + Design Personalizado", "Sobrancelhas alinhadas por semanas: Brow Lamination com Design Personalizado e finalização com henna.");
  const outra = vt.textosDoCartao("Brow Lamination + Design Personalizado", "Valido até sexta.");
  check(eco.combo && !eco.descricao && eco2.combo && !eco2.descricao && !rica.combo && rica.descricao.startsWith("Sobrancelhas") && outra.combo && outra.descricao === "Valido até sexta.",
    "combo e descrição sem repetir: lista igual aparece 1 vez; descrição rica fica sozinha; descrição diferente mantém os dois");
  check(vt.secoesDaVitrine({ campanhas: [1], servicos: [1], cursos: [1], landing: { historia: "Minha história", faq: [1] } }).map((s) => s.rotulo).join(" · ") === "Promoções · Procedimentos · Cursos · Sobre · Dúvidas" &&
    vt.fotoDoSobre({ escolhida: "", hero: "a.jpg", galeria: [{ url: "a.jpg", retrato: true }, { url: "b.jpg", retrato: false }, { url: "c.jpg", retrato: true }] }) === "c.jpg" &&
    vt.fotoDoSobre({ escolhida: "a.jpg", hero: "a.jpg", galeria: [{ url: "b.jpg", retrato: false }] }) === "b.jpg" &&
    vt.fotoDoSobre({ escolhida: "", hero: "a.jpg", galeria: [{ url: "a.jpg", retrato: true }] }) === null &&
    vt.secoesDaVitrine({ servicos: [1], cursos: [], landing: { historia: "", faq: [] } }).map((s) => s.id).join() === "procedimentos" &&
    vt.trechosDaFrase("Realce sua *beleza natural*").filter((t) => t.italico).map((t) => t.texto).join() === "beleza natural" &&
    vt.categoriaDoServico("Brow Lamination") === "Sobrancelhas" && vt.categoriaDoServico("Lash Lifting") === "Cílios" && vt.categoriasDaVitrine([{ nome: "Fox Eyes" }]).length === 0 &&
    vt.secoesDaVitrine({ campanhas: [], servicos: [1], cursos: [], cursosKit: ["Advanced Brow"] }).map((s) => s.id).join() === "procedimentos,cursos",
    "atalhos na ordem da página (Promoções · Procedimentos · Cursos · Sobre · Dúvidas) só das seções ativas; foto do \"Conheça sua Lash\" nunca repete a do topo; itálico da frase");
  check(vt.cursosSoDoKit(["Advanced Brow", "Lash Design", ""], [{ nome: "Advanced Brow" }]).join() === "Lash Design", "cursos do Kit da marca que não estão no Catálogo entram na seção de Cursos (sem duplicar)");
}

console.log("▸ bot: \"post em andamento continua salvo\" só no fim da ação (não em cada etapa)");
{
  conv.agendaPendente = undefined;
  const etapa = await fala(`marca a Fulaninha Qatest para brow lamination ${DM}`);
  const fim = await fala("deixa");
  check(etapa?.[0] && !/continua salvo/.test(etapa[0].texto) && conv.agendaPendente === undefined && /continua salvo/.test(fim?.[0]?.texto ?? ""),
    "pergunta intermediária sem o lembrete; a conclusão (\"deixa\") mostra o lembrete uma vez");
  conv.agendaPendente = undefined;
}


console.log("▸ reserva da vitrine já CONFIRMADA + aviso com 📅 Agenda do dia · 🔄 Remarcar · ❌ Cancelar");
{
  const vit = await import("../lib/data/public/agendamento.ts");
  const UUID = "3f2b6a1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
  const bts = vit.botoesDoAviso(UUID, "2026-12-14");
  check(bts.map((b) => b.title).join("|") === "📅 Agenda do dia|🔄 Remarcar|❌ Cancelar" && bts.every((b) => [...b.title].length <= 20) &&
    tx.botaoDaAgenda(bts[1].id)?.acao === "remarcar" && tx.botaoDaAgenda(bts[2].id)?.acao === "cancelar" && tx.botaoDaAgenda(`ag_confirmar:${UUID}`)?.acao === "confirmar",
    `3 botões do aviso (≤ 20 caracteres): ${bts.map((b) => b.title).join(" · ")} — botão antigo ag_confirmar continua aceito`);
  const base = { cliente: "lorena prado", telefone: "(73) 99999-0000", whatsapp: "5573999990000", servico: "Brow Lamination", valor: 100, dia: "2026-12-14", hora: "14:00", horaFim: "15:00", painelUrl: "https://estudio.exemplo.com", linkCliente: "https://wa.me/5573999990000?text=Ol%C3%A1%20Lorena" };
  const aviso = tx.resumoNovoAgendamento(base);
  const longo = tx.resumoNovoAgendamento({ ...base, observacoes: "x".repeat(1500), alergias: "látex" });
  check(/^🔔 \*Novo agendamento confirmado pela vitrine\*/.test(aviso) && /👤 Lorena Prado/.test(aviso) && /wa\.me\/5573999990000\?text=/.test(aviso) && /dashboard\/agenda\?dia=2026-12-14/.test(aviso) &&
    aviso.length <= 1024 && longo.length <= 1024 && /ALERGIA/.test(longo) && /^🔔/.test(longo),
    "aviso \"🔔 Novo agendamento confirmado pela vitrine\" com dados, link da agenda e wa.me pronto (cabe em 1024 caracteres mesmo com observação longa)");

  // Reserva de verdade pela vitrine, SEM mandar WhatsApp: o número de aviso vira o "número do bot".
  const brow = (await db.from("servicos").select("id, nome").eq("brand_id", marca.id).eq("nome", "Brow Lamination").eq("ativo", true).single()).data;
  const livres = await horariosDoDia(brow.id, D);
  const antesBot = process.env.WHATSAPP_DISPLAY_PHONE_NUMBER;
  process.env.WHATSAPP_DISPLAY_PHONE_NUMBER = estudio;
  let agId = null;
  try {
    const comp = await vit.agendarPelaVitrine({ servico_id: brow.id, dia: D, hora: livres[0], nome: "qa vitrine landing", telefone: "(73) 90000-0004", nascimento: "", alergias: "", observacoes: "QA", site: "" });
    const ag = (await db.from("agendamentos").select("id, status, notificacao_erro, inicio").eq("brand_id", marca.id).eq("origem", "vitrine").gte("inicio", paraTimestamp(D, "00:00")).lt("inicio", paraTimestamp(somarDias(D, 1), "00:00")).order("created_at", { ascending: false }).limit(1).single()).data;
    agId = ag?.id ?? null;
    check(ag?.status === "confirmado" && comp.nome === "Qa Vitrine Landing" && /próprio número do bot/.test(ag.notificacao_erro ?? "") && !comp.estudioAvisado,
      `reserva pela vitrine gravada já como "confirmado" (${livres[0]}), nome capitalizado e nenhum WhatsApp enviado no teste`);
    check(!(await horariosDoDia(brow.id, D)).includes(livres[0]), "horário travado na vitrine na hora");

    // 🔄 Remarcar pelo botão → pergunta → "<dia> às <hora>" → ✅ Confirmar → atualizado + wa.me.
    conv.agendaPendente = undefined;
    const r1 = await toque(`ag_remarcar:${agId}`);
    const novo = livres.find((h) => h !== livres[0] && h >= "15:00") ?? livres.at(-1);
    check(/Para qual dia e horário você quer remarcar \*Qa Vitrine Landing\* \(Brow Lamination\)\? Pode responder por texto ou áudio/.test(r1?.[0]?.texto ?? "") &&
      conv.agendaPendente?.tipo === "pergunta" && conv.agendaPendente.comando.id === agId,
      "🔄 Remarcar: confere que está ativo, guarda o contexto (30 min) e pergunta o novo dia/horário");
    const r2 = await fala(`${DM} às ${novo.replace(":00", "h")}`);
    check(/Remarcar\?/.test(r2?.[0]?.texto ?? "") && r2[0].botoes?.map((b) => b.title).join("|") === "✅ Confirmar|❌ Cancelar" && new RegExp(`Para: \\*.*às ${novo}`).test(r2[0].texto),
      `resposta "${DM} às ${novo.replace(":00", "h")}" valida conflito/expediente e pede ✅ Confirmar / ❌ Cancelar`);
    const r3 = await toque("agp_sim");
    const depois = (await db.from("agendamentos").select("inicio, status").eq("id", agId).single()).data;
    check(partesLocais(depois.inicio).hora === novo && depois.status === "confirmado" && /Remarcado/.test(r3?.[0]?.texto ?? "") && /wa\.me\/5573900000004\?text=/.test(r3[0].texto),
      `remarcado para ${novo} no Supabase + link wa.me pronto para avisar a cliente`);

    // ❌ Cancelar do aviso: libera o horário e devolve o wa.me.
    const x = await bot.cancelarPeloBot(agId, estudio);
    check((await db.from("agendamentos").select("status").eq("id", agId).single()).data.status === "cancelado" && /livre na vitrine/.test(x.texto) && /wa\.me\/5573900000004/.test(x.texto) &&
      (await horariosDoDia(brow.id, D)).includes(novo),
      "❌ Cancelar: horário volta para a vitrine + wa.me para avisar a cliente");
  } finally {
    process.env.WHATSAPP_DISPLAY_PHONE_NUMBER = antesBot;
    conv.agendaPendente = undefined;
    const cli = (await db.from("clientes").select("id").eq("brand_id", marca.id).eq("whatsapp", "5573900000004")).data ?? [];
    for (const c of cli) await db.from("agendamentos").delete().eq("cliente_id", c.id);
    if (agId) await db.from("agendamentos").delete().eq("id", agId);
    if (cli.length) await db.from("clientes").delete().in("id", cli.map((c) => c.id));
    const depois = { clientes: await contagem("clientes"), agendamentos: await contagem("agendamentos"), lancamentos: await contagem("lancamentos") };
    check(depois.clientes === antes.clientes && depois.agendamentos === antes.agendamentos && depois.lancamentos === antes.lancamentos, `dados de QA da reserva apagados ${JSON.stringify(depois)}`);
  }
}

console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ agenda pelo bot OK");
process.exit(falhas ? 1 : 0);
