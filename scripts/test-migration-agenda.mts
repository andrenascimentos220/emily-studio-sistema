// Teste leve (rede 100% simulada) do código que acompanha a migration da agenda
// (supabase/migrations/20261217*.sql). O banco simulado se comporta nas três fases da janela:
//   0 = antes da Parte A (não conhece "encaixe" nem "p_chave"); 1 = com a Parte A; 2 = com a Parte B.
import * as nodeModule from "node:module";
import type { Conversation } from "@/lib/storage/conversation";

Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  WHATSAPP_ACCESS_TOKEN: "teste",
  WHATSAPP_PHONE_NUMBER_ID: "1",
  WHATSAPP_ADMIN_PHONES: "5500900001234",
  OPENAI_API_KEY: "",
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [MARCA, SERVICO, ANA, BIA] = [1, 2, 3, 4].map(uuid);
const ESTUDIO = "5500900001234";

const modulo = (codigo: string) => `data:text/javascript,${encodeURIComponent(codigo)}`;
const dubles: Record<string, string> = { "@/lib/auth/session": modulo(`export const requireStudio = async () => ({ brandId: "${MARCA}" });`) };
type Proximo = (s: string, c: unknown) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks: (h: { resolve: (s: string, c: unknown, next: Proximo) => unknown }) => void };
registerHooks({ resolve: (s, c, next) => (dubles[s] ? { url: dubles[s], shortCircuit: true } : next(s, c)) });

type Registro = Record<string, unknown>;
let fase: 0 | 1 | 2 = 0;
/** Na conferência o horário parece livre, mas outra gravação chega antes (a disputa). */
let disputa = false;
let ficha = "";
let proximo = 100;
const gravacoes: Registro[] = [];
const reservas: Registro[] = [];
const avisos: string[] = [];
const outros = new Set<string>();
const tabelas: Record<string, Registro[]> = {
  brand_settings: [{ id: MARCA, brand_colors: ["#111111", "#222222", "#333333", "#444444"], fonts: [] }],
  studio_config: [{ brand_id: MARCA, dias_atendimento: [0, 1, 2, 3, 4, 5, 6], hora_inicio: "08:00", hora_fim: "20:00", antecedencia_min_horas: 0, janela_dias: 60, whatsapp_notificacao: "5500900005678" }],
  servicos: [{ id: SERVICO, brand_id: MARCA, nome: "Volume", preco: 100, duracao_min: 60, tipo: "servico", ativo: true, campanha_itens: [] }],
  clientes: [{ id: uuid(9), brand_id: MARCA, nome: "Carla Teste", telefone: null, whatsapp: null }],
  agendamentos: [],
};

function passa(l: Registro, p: URLSearchParams): boolean {
  for (const [campo, expr] of p) {
    const m = /^(not\.in|eq|neq|in|gte|lt)\.(.*)$/.exec(expr);
    if (!m || !(campo in l)) continue;
    const v = String(l[campo]);
    const lista = m[2].replace(/[()"]/g, "").split(",");
    const certo = { eq: () => v === m[2], neq: () => v !== m[2], in: () => lista.includes(v), "not.in": () => !lista.includes(v), gte: () => Date.parse(v) >= Date.parse(m[2]), lt: () => Date.parse(v) < Date.parse(m[2]) }[m[1]]!;
    if (!certo()) return false;
  }
  return true;
}
const erro = (code: string, message: string, status = 400) => Response.json({ code, message, details: null, hint: null }, { status });
const fimDe = (l: Registro) => Date.parse(String(l.inicio)) + Number(l.duracao_min) * 60_000;
const ocupado = (l: Registro) =>
  disputa || tabelas.agendamentos.some((x) => x.id !== l.id && !["cancelado", "faltou"].includes(String(x.status)) && Date.parse(String(x.inicio)) < fimDe(l) && fimDe(x) > Date.parse(String(l.inicio)));
/** O mesmo que o gatilho da Parte B decide. */
const recusa = (novo: Registro, antigo?: Registro) => {
  if (fase < 2 || ["cancelado", "faltou"].includes(String(novo.status))) return false;
  const ocupava = antigo && !["cancelado", "faltou"].includes(String(antigo.status));
  if (ocupava && Date.parse(String(novo.inicio)) === Date.parse(String(antigo.inicio)) && Number(novo.duracao_min) <= Number(antigo.duracao_min) && Boolean(novo.encaixe) === Boolean(antigo.encaixe)) return false;
  return !novo.encaixe && ocupado(novo);
};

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
  if (url.pathname.startsWith("/storage/")) return metodo === "GET" ? Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 }) : Response.json({ Key: "x", Id: "1" });
  const corpo = init?.body ? (JSON.parse(String(init.body)) as Registro) : {};
  if (url.pathname.endsWith("/rpc/finalizar_agendamento")) {
    const a = tabelas.agendamentos.find((x) => x.id === corpo.p_agendamento);
    return fase > 0 && a?.status === "cancelado" ? erro("AG002", "ATENDIMENTO_NAO_ATIVO") : Response.json({});
  }
  if (url.pathname.endsWith("/rpc/agendar_pela_vitrine")) {
    if (fase === 0 && "p_chave" in corpo) return erro("PGRST202", "Could not find the function", 404);
    const repetida = reservas.find((x) => corpo.p_chave && x.p_chave === corpo.p_chave);
    if (!repetida) reservas.push(corpo);
    const inicio = String(corpo.p_inicio);
    return Response.json({ agendamento_id: uuid(50), cliente_nome: "Nome Da Ficha", whatsapp: "5500900009999", inicio, fim: new Date(Date.parse(inicio) + 3_600_000).toISOString(), alergias: ficha, ...(fase ? { repetida: !!repetida, ja_avisado: !!repetida } : {}) });
  }
  const tabela = url.pathname.split("/").pop()!;
  let linhas = (tabelas[tabela] ?? []).filter((l) => passa(l, url.searchParams));
  if (metodo !== "GET" && tabela === "agendamentos") {
    if (fase === 0 && "encaixe" in corpo) return erro("PGRST204", "Could not find the 'encaixe' column");
    if (metodo === "POST") linhas = [{ id: uuid(proximo++), ...corpo }];
    if (linhas.some((l) => recusa({ ...l, ...corpo }, metodo === "PATCH" ? l : undefined))) return erro("AG001", "HORARIO_OCUPADO");
    gravacoes.push(corpo);
    if (metodo === "POST") tabelas.agendamentos.push(linhas[0]);
    else for (const l of linhas) Object.assign(l, corpo);
  }
  const umSo = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
  if (!umSo) return Response.json(linhas);
  return linhas[0] ? Response.json(linhas[0]) : erro("PGRST116", "0 rows", 406);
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
const erroDe = (fn: () => Promise<unknown>) => calado(() => fn().then(() => "", (e: unknown) => (e instanceof Error ? e.message : String(e))));

const { alergiasParaAviso } = await import("@/lib/studio/alergias");
const { salvarComEncaixe } = await import("@/lib/studio/encaixe");
const { ENCAIXAR_MESMO_ASSIM, REATIVAR_MESMO_ASSIM } = await import("@/lib/studio/types");
const { hojeISO, paraTimestamp, somarDias } = await import("@/lib/studio/format");
const { agendarPelaVitrine } = await import("@/lib/data/public/agendamento");
const { alterarStatus, finalizarAgendamento, salvarAgendamento } = await import("@/lib/data/studio/agenda");
const { responderAgenda } = await import("@/lib/agenda/comandos");

const dia = somarDias(hojeISO(), 3);
const as = (h: string) => new Date(paraTimestamp(dia, h)).toISOString();
const marcado = (id: string, hora: string, nome: string, mais: Registro = {}): Registro => ({ id, brand_id: MARCA, inicio: as(hora), duracao_min: 60, valor: 100, status: "confirmado", cliente: { id: nome, nome, telefone: null, whatsapp: null }, servico: { id: SERVICO, nome: "Volume" }, ...mais });
const zerar = (f: typeof fase) => {
  fase = f;
  disputa = false;
  gravacoes.length = reservas.length = avisos.length = 0;
  tabelas.agendamentos = [marcado(ANA, "14:00", "Ana"), marcado(BIA, "16:00", "Bia")];
};

console.log("▸ 1. Alergias no aviso ao estúdio");
for (const [informada, naFicha, esperado] of [
  ["Nenhuma", "cola", "Ficha: cola · Informou agora: Nenhuma"],
  ["látex", "cola", "Ficha: cola · Informou agora: látex"],
  ["", "cola", "cola"],
  ["Cola", "cola", "cola"],
  ["látex", "Nenhuma", "látex"],
  ["não tenho", "", ""],
]) ok(alergiasParaAviso(informada, naFicha) === esperado, `informou "${informada}", ficha "${naFicha}"`, alergiasParaAviso(informada, naFicha));
const pedido = { servico_id: SERVICO, dia, hora: "10:00", nome: "maria teste", telefone: "(00) 90000-9999", nascimento: "", alergias: "Nenhuma", observacoes: "", site: "", chave: uuid(70) };
zerar(1);
ficha = "alergia fictícia";
const c = await calado(() => agendarPelaVitrine(pedido));
ok(avisos.some((a) => a.includes("Ficha: alergia fictícia") && a.includes("Informou agora: Nenhuma")), "o WhatsApp do estúdio leva as duas informações");
ok(c.alergias === "Nenhuma" && !/fictícia|Ficha/.test(JSON.stringify(c)), "o comprovante da cliente não expõe a ficha", c);

console.log("▸ 2. Reenvio da reserva");
const antes = avisos.length;
const c2 = await calado(() => agendarPelaVitrine(pedido));
ok(reservas.length === 1 && c2.codigo === c.codigo && c2.estudioAvisado, "a mesma chave devolve a mesma reserva", { reservas: reservas.length });
ok(avisos.length === antes, "e o estúdio não é avisado de novo");
zerar(0);
ok((await calado(() => agendarPelaVitrine(pedido))).codigo && reservas.length === 1 && !("p_chave" in reservas[0]), "antes da Parte A: grava uma vez, sem a chave");

console.log("▸ 3. Encaixe no painel");
const form = (hora: string, mais: Registro = {}) => ({ cliente_id: uuid(9), servico_id: SERVICO, dia, hora, duracao_min: 60, valor: 100, observacoes: "", ...mais }) as Parameters<typeof salvarAgendamento>[0];
for (const f of [0, 1, 2] as const) {
  zerar(f);
  const nome = ["antes da Parte A", "com a Parte A", "com a Parte B"][f];
  let e = await erroDe(() => salvarAgendamento(form("14:30")));
  ok(e.includes("Ana") && e.endsWith(ENCAIXAR_MESMO_ASSIM) && !gravacoes.length, `${nome}: criar em horário ocupado pergunta e não grava`, e);
  e = await erroDe(() => salvarAgendamento(form("14:30"), true));
  ok(!e && gravacoes.length === 1 && (f === 0 ? !("encaixe" in gravacoes[0]) : gravacoes[0].encaixe === true), `${nome}: confirmado, encaixa`, { e, gravacoes });
  e = await erroDe(() => salvarAgendamento(form("14:15", { id: BIA })));
  ok(e.endsWith(ENCAIXAR_MESMO_ASSIM) && gravacoes.length === 1, `${nome}: reagendar para horário ocupado pergunta`, e);
  e = await erroDe(() => salvarAgendamento(form("14:15", { id: BIA }), true));
  ok(!e && gravacoes.length === 2, `${nome}: confirmado, reagenda`, e);
  e = await erroDe(() => salvarAgendamento(form("14:15", { id: BIA, valor: 80 })));
  ok(!e && !("encaixe" in gravacoes[2]), `${nome}: mudar só o valor num par sobreposto não pergunta`, e);
  e = await erroDe(() => salvarAgendamento(form("18:00")));
  ok(!e, `${nome}: horário livre grava direto`, e);
}
zerar(2);
disputa = true;
let e = await erroDe(() => salvarAgendamento(form("10:00")));
ok(e.includes("acabou de ser ocupado") && e.endsWith(ENCAIXAR_MESMO_ASSIM), "ocupado entre a conferência e a gravação: vira pergunta", e);
zerar(2);
tabelas.agendamentos.push(marcado(uuid(5), "14:00", "Dora", { status: "cancelado" }));
e = await erroDe(() => alterarStatus(uuid(5), "confirmado"));
ok(e.endsWith(REATIVAR_MESMO_ASSIM), "reativar continua perguntando", e);
ok(!(await erroDe(() => alterarStatus(uuid(5), "confirmado", true))) && gravacoes[0]?.encaixe === true, "e reativa com encaixe quando confirmado", gravacoes);

const pedidos: boolean[] = [];
const servidor = async (encaixe: boolean) => {
  pedidos.push(encaixe);
  return encaixe ? { ok: true as const, data: null } : { ok: false as const, message: `Esse horário já tem Ana, às 14:00. ${ENCAIXAR_MESMO_ASSIM}` };
};
ok(!(await salvarComEncaixe(servidor, () => false)).ok && pedidos.join() === "false", "tela: 'Cancelar' nunca envia encaixe", pedidos);
pedidos.length = 0;
ok((await salvarComEncaixe(servidor, () => true)).ok && pedidos.join() === "false,true", "tela: só o OK envia encaixe = true", pedidos);
let perguntou = false;
await salvarComEncaixe(async () => ({ ok: false as const, message: "Outro erro" }), () => (perguntou = true));
ok(!perguntou, "tela: outros erros não viram pergunta de encaixe");

console.log("▸ 4. Atendimento cancelado não finaliza");
zerar(1);
tabelas.agendamentos[0].status = "cancelado";
ok((await erroDe(() => finalizarAgendamento(ANA))).includes("reative antes de finalizar"), "explica o motivo no painel");

console.log("▸ 5. Bot na disputa pelo horário");
const dizerSim = async (p: Registro) => {
  const conv = { agendaPendente: { ...p, em: new Date().toISOString() } } as unknown as Conversation;
  return (await calado(() => responderAgenda({ texto: "sim", de: ESTUDIO, conv, postEmAndamento: false })))?.map((r) => r.texto).join("\n") ?? "";
};
const agendar = { tipo: "agendar", clienteId: uuid(9), clienteNome: "Carla Teste", servicoId: SERVICO, servicoNome: "Volume", inicio: as("10:00"), duracao: 60, valor: 100, telefone: null };
const remarcar = { tipo: "remarcar", id: ANA, inicio: as("10:00") };
zerar(2);
disputa = true;
let r = await dizerSim(agendar);
ok(r.includes("acabou de ser ocupado") && r.includes("Não marquei") && !gravacoes.length, "marcar: perdeu a disputa e responde com clareza", r);
r = await dizerSim(remarcar);
ok(r.includes("acabou de ser ocupado") && r.includes("Não remarquei") && !gravacoes.length, "remarcar: idem, e o atendimento fica onde estava", r);
for (const f of [0, 2] as const) {
  zerar(f);
  tabelas.agendamentos[0].encaixe = f ? true : undefined;
  r = `${await dizerSim(remarcar)}\n${await dizerSim({ ...agendar, inicio: as("12:00") })}`;
  ok(r.includes("Remarcado") && r.includes("Agendado e confirmado") && gravacoes.length === 2, `${f ? "com a Parte B" : "antes da Parte A"}: marcar e remarcar em horário livre funcionam`, r);
  if (f) ok(tabelas.agendamentos[0].encaixe === false, "remarcar pelo bot encerra o encaixe antigo");
}

ok(!outros.size, "nenhum outro servidor foi chamado", [...outros]);
console.log(falhas ? `\n${falhas} falha(s)` : "\ntudo certo");
process.exit(falhas ? 1 : 0);
