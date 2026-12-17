// Testes leves do story de AGENDA ABERTA (sem servidor, sem banco, sem WhatsApp):
//   1. roteamento: pedido de ARTE de horários livres vs consulta pura de agenda (que segue em texto);
//   2. horários para a arte (sem sobreposição) e grade de 1 dia / vários dias;
//   3. edições ("tira sábado", "tira o das 18h", fundo, foto, formato);
//   4. sem vagas → texto amigável; legenda só com dados reais, sem "garanta sua vaga" nem curso.
//   npx tsx --tsconfig tsconfig.json scripts/test-agenda-aberta.mts

const { lerPedidoAgendaAberta, lerEdicoesAgendaAberta } = await import("../lib/flow/agenda-aberta/pedido");
const g = await import("../lib/flow/agenda-aberta/grade");
const { lerComandoAgenda } = await import("../lib/agenda/intencao");

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(`${cond ? "✔" : "✘"} ${nome}${!cond && extra !== undefined ? ` → ${JSON.stringify(extra)}` : ""}`);
};

const HOJE = "2026-12-11"; // sexta-feira

// 1. Roteamento
console.log("— roteamento");
const arte: [string, string, "dia" | "proximos", string?][] = [
  ["cria um story com meus horários livres de amanhã", "story", "dia", "2026-12-12"],
  ["faz um story de agenda aberta da semana", "story", "proximos"],
  ["arte com as vagas de sexta", "story", "dia", "2026-12-11"],
  ["Chat, monta um post pro feed com meus horários disponíveis da semana", "feed", "proximos"],
  ["story de agenda aberta", "story", "proximos"],
  ["faz uma arte com os horários livres de terça com fundo escuro", "story", "dia", "2026-12-15"],
];
for (const [frase, formato, tipo, dia] of arte) {
  const p = lerPedidoAgendaAberta(frase, HOJE);
  ok(Boolean(p) && p!.formato === formato && p!.periodo.tipo === tipo && (!dia || (p!.periodo.tipo === "dia" && p!.periodo.dia === dia)), `arte: "${frase}"`, p);
}
ok(lerPedidoAgendaAberta("faz uma arte com os horários livres de terça com fundo escuro", HOJE)?.fundo === "escuro", "fundo pedido junto (escuro)");

const consultas = ["quais meus horários de amanhã?", "minha agenda de sexta", "tenho horário livre amanhã?", "quais horários livres pra quinta?", "agenda da semana"];
for (const frase of consultas) {
  ok(lerPedidoAgendaAberta(frase, HOJE) === null, `consulta NÃO gera arte: "${frase}"`);
  ok(lerComandoAgenda(frase, HOJE) !== null, `consulta segue na Agenda em texto: "${frase}"`, lerComandoAgenda(frase, HOJE));
}
for (const frase of ["faz um post sobre vagas para o curso de cílios", "faz um post de promoção de sobrancelha", "coloca na legenda que tenho horários livres"]) {
  ok(lerPedidoAgendaAberta(frase, HOJE) === null, `outro post não vira agenda aberta: "${frase}"`);
}

// 2. Horários e grade
console.log("— grade");
const livres = ["09:00", "09:30", "10:00", "10:30", "11:00", "14:00", "14:30", "15:00", "18:00"];
ok(JSON.stringify(g.horariosParaArte(livres, 60, 12)) === JSON.stringify(["09:00", "10:00", "11:00", "14:00", "15:00", "18:00"]), "horários sem sobreposição (serviço de 1 h)", g.horariosParaArte(livres, 60, 12));
ok(JSON.stringify(g.horariosParaArte(livres, 30, 12)) === JSON.stringify(["09:00", "10:00", "11:00", "14:00", "15:00", "18:00"]), "serviço de 30 min: lista espaçada de 1 h", g.horariosParaArte(livres, 30, 12));
const cheio = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"];
const quatro = g.horariosParaArte(cheio, 60, 4);
ok(quatro.length === 4 && quatro[0] === "08:00" && quatro[3] === "18:00" && quatro.some((h) => h >= "13:00" && h < "18:00"), "mais vagas que cabem: espalha pelo dia (manhã e tarde)", quatro);

const umDia = g.montarGrade([{ dia: "2026-12-18", horarios: ["09:00", "10:00", "14:00", "16:30"] }], "story");
ok(g.periodoDaGrade(umDia) === "Sexta-feira, 18 de dezembro", "período de 1 dia", g.periodoDaGrade(umDia));
ok(g.resumoDaGrade(umDia) === "*Sexta 18/12:* 9h · 10h · 14h · 16h30", "resumo de 1 dia", g.resumoDaGrade(umDia));

const brutos = [
  { dia: "2026-12-14", horarios: ["09:00", "11:00"] },
  { dia: "2026-12-15", horarios: [] },
  { dia: "2026-12-16", horarios: ["09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00", "18:00"] },
  { dia: "2026-12-17", horarios: ["14:00"] },
  { dia: "2026-12-18", horarios: ["10:00"] },
  { dia: "2026-12-19", horarios: ["09:00"] },
  { dia: "2026-12-21", horarios: ["09:00"] },
];
const semana = g.montarGrade(brutos, "story");
ok(semana.length === 5 && !semana.some((d) => d.dia === "2026-12-15"), "vários dias: pula dia sem vaga e limita a 5", semana.map((d) => d.dia));
ok(semana.every((d) => d.horarios.length <= 6), "vários dias: até 6 horários por dia");
ok(g.montarGrade(brutos, "feed").length === 4, "feed: até 4 dias");
ok(g.periodoDaGrade(semana) === "14 a 19 de dezembro", "período de vários dias", g.periodoDaGrade(semana));
ok(g.periodoDaGrade([{ dia: "2026-12-29", horarios: ["09:00"] }, { dia: "2027-01-02", horarios: ["09:00"] }]) === "29 de dezembro a 2 de janeiro", "período virando o mês");

// 3. Edições
console.log("— edições");
const dias = semana.map((d) => d.dia); // 14, 16, 17, 18, 19 (seg, qua, qui, sex, sáb)
const e1 = lerEdicoesAgendaAberta("tira sábado", HOJE, dias);
ok(e1.length === 1 && e1[0].tipo === "tirarDia" && e1[0].dia === "2026-12-19", '"tira sábado" → o sábado da arte', e1);
const e2 = lerEdicoesAgendaAberta("tira o horário das 18h", HOJE, dias);
ok(e2.length === 1 && e2[0].tipo === "tirarHora" && e2[0].hora === "18:00" && !("dia" in e2[0] && e2[0].dia), '"tira o horário das 18h" → todos os dias', e2);
const e3 = lerEdicoesAgendaAberta("tira o das 9h de segunda", HOJE, dias);
ok(e3.length === 1 && e3[0].tipo === "tirarHora" && e3[0].hora === "09:00" && e3[0].dia === "2026-12-14", '"tira o das 9h de segunda" → só segunda', e3);
const editada = g.aplicarEdicoesNaGrade(semana, [...e1, ...e2]);
ok(!editada.some((d) => d.dia === "2026-12-19") && !editada.some((d) => d.horarios.includes("18:00")), "aplicar: sem sábado e sem 18h", editada);
ok(g.aplicarEdicoesNaGrade([{ dia: "2026-12-17", horarios: ["14:00"] }], [{ tipo: "tirarHora", hora: "14:00" }]).length === 0, "dia que fica sem horário sai da grade");
const tipos = (t: string) => lerEdicoesAgendaAberta(t, HOJE, dias).map((e) => e.tipo + ("tom" in e ? `:${e.tom}` : "ligar" in e ? `:${e.ligar}` : "formato" in e ? `:${e.formato}` : "")).join(",");
ok(tipos("muda a foto de fundo") === "trocarFoto", '"muda a foto de fundo"', tipos("muda a foto de fundo"));
ok(tipos("deixa mais claro") === "tom:claro", '"deixa mais claro"', tipos("deixa mais claro"));
ok(tipos("deixa mais escuro") === "tom:escuro", '"deixa mais escuro"', tipos("deixa mais escuro"));
ok(tipos("sem foto") === "foto:false", '"sem foto"', tipos("sem foto"));
ok(tipos("coloca uma foto do estúdio") === "foto:true", '"coloca uma foto do estúdio"', tipos("coloca uma foto do estúdio"));
ok(tipos("faz no formato do feed") === "formato:feed", '"faz no formato do feed"', tipos("faz no formato do feed"));
ok(lerEdicoesAgendaAberta("obrigada", HOJE, dias).length === 0, "frase solta não é ajuste");

// 4. Sem vagas e legenda
console.log("— sem vagas e legenda");
ok(/sexta \(18\/12\)/.test(g.textoSemVagas({ tipo: "dia", dia: "2026-12-18" })) && !/garanta/i.test(g.textoSemVagas({ tipo: "proximos" })), "sem vagas: texto amigável com o dia");
ok(/nenhum horário/.test(g.textoSemVagas({ tipo: "proximos" }, true)), "removeu tudo: avisa em vez de arte vazia");
for (let v = 0; v < 3; v++) {
  const feed = g.legendaAgendaAberta(semana, "feed", v);
  const story = g.legendaAgendaAberta(umDia, "story", v);
  const proibido = /garanta|curso|últimas vagas|corre|imperd/i;
  ok(!proibido.test(feed) && !proibido.test(story), `legenda v${v}: sem clichê, curso ou urgência inventada`);
  ok(feed.includes("Segunda 14/12 — 9h, 11h") && /link da bio/.test(feed), `legenda feed v${v}: dias reais + link da bio`);
  ok(/Adesivo de link/.test(story) && !/#/.test(story), `kit do story v${v}: adesivo, sem hashtags`);
}
ok(g.legendaAgendaAberta(semana, "feed", 0) !== g.legendaAgendaAberta(semana, "feed", 1), "variantes diferentes (sem repetir a mesma frase)");

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
