// Teste leve (rede 100% simulada: sem Supabase, Meta nem OpenAI) das correções da vitrine e da agenda:
//   1. o comprovante público não revela nome nem alergias de uma ficha já cadastrada;
//   2. a remarcação pelo bot confere o horário de novo na hora de confirmar;
//   3. queda de conexão ao agendar é "incerta", nunca "falhou com certeza";
//   4. sem conseguir ler as folgas, a vitrine e o bot recusam em vez de liberar o horário.
import type { Conversation } from "@/lib/storage/conversation";

// Antes dos imports do projeto: endereços que não existem, para nada real ser chamado.
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  WHATSAPP_ACCESS_TOKEN: "teste",
  WHATSAPP_PHONE_NUMBER_ID: "1",
  WHATSAPP_ADMIN_PHONES: "5500900001234",
  OPENAI_API_KEY: "",
});

const MARCA = "00000000-0000-4000-8000-000000000001";
const SERVICO = "00000000-0000-4000-8000-000000000002";
const ATUAL = "00000000-0000-4000-8000-000000000003";
const OUTRO = "00000000-0000-4000-8000-000000000004";
const NOVO = "00000000-0000-4000-8000-000000000005";
const ESTUDIO = "5500900001234";

type Registro = Record<string, unknown>;
const servico = { id: SERVICO, brand_id: MARCA, nome: "Volume", preco: 100, duracao_min: 60, tipo: "servico", ativo: true };
const tabelas: Record<string, Registro[]> = {
  brand_settings: [{ id: MARCA, brand_colors: ["#111111", "#222222", "#333333", "#444444"], fonts: [] }],
  studio_config: [{ brand_id: MARCA, dias_atendimento: [0, 1, 2, 3, 4, 5, 6], hora_inicio: "08:00", hora_fim: "20:00", intervalo_min: 30, antecedencia_min_horas: 0, janela_dias: 60, fuso_horario: "America/Bahia", whatsapp_notificacao: ESTUDIO }],
  servicos: [servico],
  agendamentos: [],
};
let storageFora = false;
let folgas: Registro[] = [];
let reservas = 0;
let remarcacoes = 0;
const avisos: string[] = [];
const outros = new Set<string>();

/** Filtros do PostgREST usados aqui: eq, in, not.in, gte e lt. */
function passa(l: Registro, p: URLSearchParams): boolean {
  for (const [campo, expr] of p) {
    const m = /^(not\.in|eq|in|gte|lt)\.(.*)$/.exec(expr);
    if (!m || !(campo in l)) continue;
    const v = l[campo];
    const lista = m[2].replace(/[()"]/g, "").split(",");
    if (m[1] === "eq" && String(v) !== m[2]) return false;
    if (m[1] === "in" && !lista.includes(String(v))) return false;
    if (m[1] === "not.in" && lista.includes(String(v))) return false;
    if (m[1] === "gte" && Date.parse(String(v)) < Date.parse(m[2])) return false;
    if (m[1] === "lt" && Date.parse(String(v)) >= Date.parse(m[2])) return false;
  }
  return true;
}

globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const metodo = (init?.method ?? "GET").toUpperCase();
  if (url.hostname === "graph.facebook.com") {
    avisos.push(String(init?.body ?? ""));
    return Response.json({ messages: [{ id: "wamid.teste" }] });
  }
  if (url.hostname !== "supabase.invalid") {
    if (url.protocol.startsWith("http")) outros.add(url.hostname);
    return Response.json({}, { status: 503 });
  }
  if (url.pathname.startsWith("/storage/v1/bucket")) return Response.json({ id: "config", name: "config", public: false });
  if (url.pathname.startsWith("/storage/")) {
    if (metodo !== "GET") return Response.json({ Key: "x", Id: "1" });
    if (url.pathname.includes("/agenda/bloqueios-")) {
      return storageFora ? Response.json({ statusCode: "503", error: "unavailable", message: "Service Unavailable" }, { status: 503 }) : Response.json(folgas);
    }
    return Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });
  }
  if (url.pathname.endsWith("/rpc/agendar_pela_vitrine")) {
    reservas++;
    const p = JSON.parse(String(init?.body)) as { p_inicio: string };
    // O banco devolve a FICHA existente, como a função real faz.
    return Response.json({ agendamento_id: NOVO, cliente_nome: "Nome Da Ficha", whatsapp: "5500900009999", inicio: p.p_inicio, fim: new Date(Date.parse(p.p_inicio) + 3_600_000).toISOString(), alergias: "alergia secreta" });
  }
  const tabela = url.pathname.split("/").pop()!;
  const linhas = (tabelas[tabela] ?? []).filter((l) => passa(l, url.searchParams));
  if (metodo === "PATCH") {
    const mudanca = JSON.parse(String(init?.body)) as Registro;
    if (tabela === "agendamentos" && "inicio" in mudanca) remarcacoes++;
    for (const l of linhas) Object.assign(l, mudanca);
  }
  const umSo = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
  return umSo ? (linhas[0] ? Response.json(linhas[0]) : Response.json({ code: "PGRST116", details: "0 rows", message: "0 rows" }, { status: 406 })) : Response.json(linhas);
}) as typeof fetch;

let falhas = 0;
const ok = (c: unknown, nome: string, extra?: unknown) => {
  if (!c) falhas++;
  console.log(`${c ? "✔" : "✘"} ${nome}${c || extra === undefined ? "" : ` — ${JSON.stringify(extra)}`}`);
};
const calado = async <T,>(fn: () => Promise<T>): Promise<T> => {
  const { error, warn, log } = console;
  console.error = console.warn = console.log = () => {};
  try { return await fn(); } finally { Object.assign(console, { error, warn, log }); }
};

const { agendarPelaVitrine, AgendamentoErro, horariosDoDia } = await import("@/lib/data/public/agendamento");
const { responderAgenda } = await import("@/lib/agenda/comandos");
const { enviarReserva, RESERVA_INCERTA, RESERVA_TALVEZ_SUA } = await import("@/lib/studio/reserva");
const { hojeISO, paraTimestamp, somarDias } = await import("@/lib/studio/format");

const dia = somarDias(hojeISO(), 3);
const as = (h: string) => new Date(paraTimestamp(dia, h)).toISOString();
const pedido = { servico_id: SERVICO, dia, hora: "10:00", nome: "maria teste", telefone: "(00) 90000-9999", nascimento: "", alergias: "", observacoes: "", site: "" };

console.log("▸ 1. Comprovante público");
const c = await calado(() => agendarPelaVitrine(pedido));
ok(c.nome === "Maria Teste" && c.alergias === "", "só devolve o nome digitado e nenhuma alergia", c);
ok(!/Ficha|secreta/i.test(JSON.stringify(c)), "nada da ficha existente chega ao navegador");
ok(avisos.some((a) => /alergia secreta/.test(a)), "o estúdio continua recebendo a alergia da ficha no aviso");
ok((await calado(() => agendarPelaVitrine({ ...pedido, alergias: "látex" }))).alergias === "látex", "a alergia digitada aparece no comprovante");

console.log("▸ 2. Remarcação pelo bot");
const cliente = (nome: string) => ({ id: nome, nome, telefone: null, whatsapp: null });
const marcado = (id: string, hora: string, nome: string): Registro => ({ id, brand_id: MARCA, inicio: as(hora), duracao_min: 60, valor: 100, status: "confirmado", cliente: cliente(nome), servico: { id: SERVICO, nome: "Volume" } });
const confirmar = async (conv: Conversation) =>
  (await calado(() => responderAgenda({ texto: "sim", de: ESTUDIO, conv, postEmAndamento: false })))?.map((r) => r.texto).join("\n") ?? "";
const pendente = (hora: string) => ({ agendaPendente: { tipo: "remarcar", id: ATUAL, inicio: as(hora), em: new Date().toISOString() } }) as unknown as Conversation;

tabelas.agendamentos = [marcado(ATUAL, "09:00", "Ana Teste"), marcado(OUTRO, "14:30", "Bia Teste")];
let conv = pendente("14:00");
let r = await confirmar(conv);
ok(remarcacoes === 0 && tabelas.agendamentos[0].inicio === as("09:00"), "horário ocupado nesse meio-tempo: nada é gravado");
ok(/acabou de ser ocupado/.test(r) && /Não remarquei/.test(r) && /Livres mais próximos/.test(r), "explica e sugere outros horários", r);
ok(conv.agendaPendente?.tipo === "pergunta" && conv.agendaPendente.comando.tipo === "remarcar" && conv.agendaPendente.comando.id === ATUAL, "a resposta seguinte continua sendo desse atendimento");

folgas = [{ id: "f1", inicio: as("16:00"), fim: as("18:00"), motivo: "", criado_em: as("08:00") }];
r = await confirmar(pendente("16:00"));
ok(remarcacoes === 0 && /bloqueado/.test(r), "folga criada nesse meio-tempo também impede", r);

r = await confirmar(pendente("09:30"));
ok(remarcacoes === 1 && tabelas.agendamentos[0].inicio === as("09:30") && /Remarcado/.test(r), "horário livre remarca (o próprio atendimento não conta como conflito)", r);

tabelas.agendamentos[0].status = "cancelado";
r = await confirmar(pendente("11:00"));
ok(remarcacoes === 1 && /não está mais marcado/.test(r), "atendimento cancelado não é remarcado", r);

console.log("▸ 3. Queda de conexão ao agendar");
const ocupado = { ok: false as const, message: "Poxa, alguém acabou de reservar este horário. Escolha outro, por favor." };
const caiu = await enviarReserva(() => Promise.reject(new TypeError("Failed to fetch")));
ok(caiu.tipo === "incerta" && caiu.message === RESERVA_INCERTA, "rede fora: não afirma que falhou");
const lenta = await enviarReserva(() => new Promise<never>(() => {}), { esperaMs: 20 });
ok(lenta.tipo === "incerta", "sem resposta no prazo: incerta");
const repetida = await enviarReserva(async () => ocupado, { jaIncerta: true });
ok(repetida.tipo === "incerta" && repetida.message === RESERVA_TALVEZ_SUA, "repetiu e está ocupado: avisa que pode ser a própria reserva");
const tomada = await enviarReserva(async () => ocupado);
ok(tomada.tipo === "recusada" && tomada.trocarHorario, "ocupado na primeira tentativa: volta para a escolha");
const invalida = await enviarReserva(async () => ({ ok: false as const, message: "Informe seu nome" }));
ok(invalida.tipo === "recusada" && !invalida.trocarHorario, "erro do formulário fica no formulário");
const feita = await enviarReserva(async () => ({ ok: true as const, data: 1 }));
ok(feita.tipo === "ok" && feita.data === 1, "reserva aceita segue para o comprovante");

console.log("▸ 4. Folgas sem leitura");
tabelas.agendamentos = [marcado(ATUAL, "09:00", "Ana Teste")];
const livres = await horariosDoDia(SERVICO, dia);
ok(livres.includes("10:00") && !livres.includes("16:00"), "com a leitura normal, a folga some da lista e o resto aparece", livres);
storageFora = true;
const recusa = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => (e instanceof AgendamentoErro ? e.message : "erro de outro tipo"));
const antes = reservas;
const naLista = await calado(() => recusa(horariosDoDia(SERVICO, dia)));
const naReserva = await calado(() => recusa(agendarPelaVitrine({ ...pedido, hora: "16:00" })));
ok(/conferir a agenda/.test(naLista ?? ""), "a lista de horários recusa com mensagem clara", naLista);
ok(/nada foi reservado/.test(naReserva ?? "") && reservas === antes, "a reserva recusa antes de chegar ao banco", naReserva);
conv = pendente("11:00");
const total = remarcacoes;
r = await confirmar(conv);
ok(remarcacoes === total && /não alterei nada/.test(r), "o bot não remarca às cegas", r);
ok(conv.agendaPendente?.tipo === "remarcar", "a confirmação continua valendo para tentar de novo");
storageFora = false;
r = await confirmar(conv);
ok(remarcacoes === total + 1 && /Remarcado/.test(r), "com o Storage de volta, o mesmo \"sim\" funciona", r);

ok(outros.size === 0, `nenhum outro serviço foi chamado ${[...outros].join(", ")}`.trim());
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
