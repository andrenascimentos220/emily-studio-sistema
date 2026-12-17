// Teste leve (rede 100% simulada) das correções de resiliência do bot e do painel:
//   1. OpenAI, Meta e mídia têm prazo, e botão só vira texto quando a Meta recusa de verdade;
//   2. falha ao ler a conversa ou o post nunca vira "não existe";
//   3. a tela Vitrine não abre um formulário vazio que, ao salvar, apagaria os textos e horários;
//   4. vitrine montada com dados incompletos fica pouco tempo em cache e esconde os preços;
//   5. reativar um atendimento avisa quando outra cliente já está no horário.
import * as nodeModule from "node:module";

Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  WHATSAPP_ACCESS_TOKEN: "teste",
  WHATSAPP_PHONE_NUMBER_ID: "1",
  OPENAI_API_KEY: "teste",
});

const MARCA = "00000000-0000-4000-8000-000000000001";
const validades: string[] = [];
Object.assign(globalThis, { __validades: validades });

// O cache do Next e a sessão só existem dentro do servidor: aqui viram dublês.
const modulo = (codigo: string) => `data:text/javascript,${encodeURIComponent(codigo)}`;
const dubles: Record<string, string> = {
  "next/cache": modulo("export const cacheTag = () => {}; export const cacheLife = (v) => { globalThis.__validades.push(v); };"),
  "@/lib/auth/session": modulo(`export const requireStudio = async () => ({ brandId: "${MARCA}" });`),
};
// Os tipos instalados do Node ainda não trazem registerHooks (o mesmo usado em _ts-alias.mjs).
type Proximo = (s: string, c: unknown) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks: (h: { resolve: (s: string, c: unknown, next: Proximo) => unknown }) => void };
registerHooks({ resolve: (s, c, next) => (dubles[s] ? { url: dubles[s], shortCircuit: true } : next(s, c)) });

type Registro = Record<string, unknown>;
const arquivos = new Map<string, unknown>();
const tabelas: Record<string, Registro[]> = {
  brand_settings: [{ id: MARCA, brand_colors: ["#111111", "#222222", "#333333", "#444444"], fonts: [] }],
  studio_config: [{ brand_id: MARCA, hora_inicio: "08:00", hora_fim: "20:00" }],
  servicos: [{ id: "s1", brand_id: MARCA, tipo: "servico", nome: "Volume", preco: 100, duracao_min: 60, ativo: true, campanha_itens: [] }],
  agendamentos: [],
};
/** Trecho do caminho que está "fora do ar" ("" = tudo no ar). */
let fora = "";
let meta: () => Response | Promise<Response> = () => Response.json({ messages: [{ id: "wamid.1" }] });
const paraMeta: { tipo: string; prazo: boolean }[] = [];
const gravados: string[] = [];
const outros = new Set<string>();

globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const metodo = (init?.method ?? "GET").toUpperCase();
  if (url.hostname === "graph.facebook.com" || url.hostname === "midia.invalid") {
    paraMeta.push({ tipo: metodo === "POST" ? (JSON.parse(String(init?.body)) as { type: string }).type : "midia", prazo: init?.signal instanceof AbortSignal });
    if (metodo === "GET") return url.hostname === "midia.invalid" ? new Response("x") : Response.json({ url: "https://midia.invalid/a", mime_type: "image/jpeg", id: "1" });
    return meta();
  }
  if (url.hostname !== "supabase.invalid") {
    if (url.protocol.startsWith("http")) outros.add(url.hostname);
    return Response.json({}, { status: 503 });
  }
  if (url.pathname.startsWith("/storage/v1/bucket")) return Response.json({ id: "config", name: "config", public: false });
  if (url.pathname.startsWith("/storage/")) {
    const caminho = decodeURIComponent(url.pathname);
    if (metodo !== "GET") {
      gravados.push(caminho);
      return Response.json({ Key: "x", Id: "1" });
    }
    if (fora && caminho.includes(fora)) return Response.json({ statusCode: "503", error: "unavailable", message: "Service Unavailable" }, { status: 503 });
    const achado = [...arquivos].find(([nome]) => caminho.endsWith(nome));
    return achado ? Response.json(achado[1]) : Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });
  }
  const tabela = url.pathname.split("/").pop()!;
  if (fora === `tabela:${tabela}`) return Response.json({ message: "indisponível" }, { status: 400 });
  const linhas = (tabelas[tabela] ?? []).filter((l) =>
    [...url.searchParams].every(([campo, expr]) => {
      const m = /^(eq|neq|in|gte|lt)\.(.*)$/.exec(expr);
      if (!m || !(campo in l)) return true;
      const v = String(l[campo]);
      if (m[1] === "eq") return v === m[2];
      if (m[1] === "neq") return v !== m[2];
      if (m[1] === "in") return m[2].replace(/[()"]/g, "").split(",").includes(v);
      return m[1] === "gte" ? Date.parse(v) >= Date.parse(m[2]) : Date.parse(v) < Date.parse(m[2]);
    }),
  );
  if (metodo === "PATCH") for (const l of linhas) Object.assign(l, JSON.parse(String(init?.body)));
  if (!new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object")) return Response.json(linhas);
  return linhas[0] ? Response.json(linhas[0]) : Response.json({ code: "PGRST116", details: "0 rows", message: "0 rows" }, { status: 406 });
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
/** Mensagem do erro, ou null se não falhou. */
const erroDe = (fn: () => Promise<unknown>) => calado(() => fn().then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e))));

console.log("▸ 1. Prazos e mensagem duplicada");
const { sendWhatsAppButtons, sendWhatsAppText } = await import("@/lib/whatsapp/send");
const { downloadWhatsAppMedia } = await import("@/lib/whatsapp/media");
const { getOpenAIClient } = await import("@/lib/ai/openai");
const botoes = [{ id: "a", title: "Aprovar" }];
await calado(() => sendWhatsAppText("5500900001234", "oi"));
await calado(() => downloadWhatsAppMedia("1"));
ok(paraMeta.length === 3 && paraMeta.every((x) => x.prazo), "envio, consulta e download de mídia têm prazo", paraMeta);
const ia = getOpenAIClient();
ok(ia.timeout * (ia.maxRetries + 1) < 120_000, "OpenAI desiste antes do limite de 120 s da função", { timeout: ia.timeout, tentativas: ia.maxRetries + 1 });
const enviar = async (r: typeof meta) => {
  paraMeta.length = 0;
  meta = r;
  const erro = await erroDe(() => sendWhatsAppButtons("5500900001234", "oi", botoes));
  return { erro, tipos: paraMeta.map((x) => x.tipo).join(",") };
};
let envio = await enviar(() => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); });
ok(envio.erro && envio.tipos === "interactive", "prazo esgotado: não manda o texto por cima", envio);
envio = await enviar(() => Response.json({ error: { code: 1 } }, { status: 500 }));
ok(envio.erro && envio.tipos === "interactive", "erro 500 da Meta: também não", envio);
let vez = 0;
envio = await enviar(() => (vez++ ? Response.json({ messages: [{ id: "wamid.2" }] }) : Response.json({ error: { code: 100 } }, { status: 400 })));
ok(!envio.erro && envio.tipos === "interactive,text", "botão recusado (400): manda como texto", envio);

console.log("▸ 2. Memória do bot");
const { loadConversation } = await import("@/lib/storage/conversation");
const { loadPostState } = await import("@/lib/storage/post-state");
ok((await loadConversation("5500900009999")).turnos.length === 0, "pessoa nova começa com a conversa vazia");
arquivos.set("5500900009999.json", { turnos: [{ de: "cliente", texto: "oi", em: "2026-12-17" }], processadas: ["m1"] });
ok((await loadConversation("5500900009999")).processadas[0] === "m1", "conversa salva é lida");
fora = "conversas/";
const erroConversa = await erroDe(() => loadConversation("5500900009999"));
ok(erroConversa && !erroConversa.includes("5500900009999"), "falha de leitura interrompe, sem o telefone completo no erro", erroConversa);
fora = "";
ok((await loadPostState("p1")) === null, "post sem estado continua sendo nulo");
fora = "p1.json";
ok(await erroDe(() => loadPostState("p1")), "falha ao ler o estado do post interrompe");
fora = "";

console.log("▸ 3. Tela Vitrine e horários");
const { getStudioConfigParaEditar } = await import("@/lib/data/studio/config");
const { lerLanding } = await import("@/lib/data/studio/vitrine-landing");
ok((await lerLanding(MARCA)).historia === "" && !(await getStudioConfigParaEditar()).horarios.porDia, "sem arquivos salvos, abre vazia como antes");
arquivos.set(`landing-${MARCA}.json`, { frase: "", historia: "Minha história", diferenciais: [], faq: [] });
arquivos.set(`horarios-${MARCA}.json`, { padrao: { inicio: "09:00", fim: "18:00" }, porDia: { 6: { inicio: "09:00", fim: "14:00" } } });
ok((await lerLanding(MARCA)).historia === "Minha história", "os textos salvos aparecem");
ok((await getStudioConfigParaEditar()).horarios.porDia?.[6]?.fim === "14:00", "o horário próprio do sábado aparece");
fora = "landing-";
ok(await erroDe(() => lerLanding(MARCA)), "falha nos textos: a tela mostra erro em vez de abrir vazia");
fora = "horarios-";
ok(await erroDe(() => getStudioConfigParaEditar()), "falha nos horários: idem");
fora = "";

console.log("▸ 4. Cache da vitrine");
const { getVitrine } = await import("@/lib/data/public/vitrine");
const montar = async (queda: string) => {
  validades.length = 0;
  fora = queda;
  const v = await calado(() => getVitrine());
  fora = "";
  return { v: v!, validade: validades.join(",") };
};
let m = await montar("");
ok(m.validade === "hours" && m.v.servicos[0].exibirValor && m.v.landing.historia === "Minha história", "tudo lido: cache longo e preço visível", m.validade);
m = await montar("extras-");
ok(m.validade === "minutes" && m.v.servicos.length === 1 && !m.v.servicos[0].exibirValor, "sem os extras: cache curto e preço oculto", m.validade);
m = await montar("tabela:servicos");
ok(m.validade === "minutes" && m.v.servicos.length === 0, "sem o catálogo: cache curto", m.validade);
m = await montar("landing-");
ok(m.validade === "minutes" && m.v.servicos.length === 1, "sem os textos: a vitrine abre, com cache curto", m.validade);

console.log("▸ 5. Reativar atendimento");
const { alterarStatus } = await import("@/lib/data/studio/agenda");
const { REATIVAR_MESMO_ASSIM } = await import("@/lib/studio/types");
const ag = (id: string, inicio: string, status: string): Registro => ({ id, brand_id: MARCA, inicio, duracao_min: 60, status, cliente: { nome: `Cliente ${id}` } });
tabelas.agendamentos = [ag("a", "2026-12-20T13:00:00Z", "cancelado"), ag("b", "2026-12-20T13:30:00Z", "confirmado"), ag("c", "2026-12-20T17:00:00Z", "faltou"), ag("d", "2026-12-20T18:00:00Z", "agendado"), ag("e", "2026-12-20T13:00:00Z", "cancelado")];
const status = (id: string) => tabelas.agendamentos.find((x) => x.id === id)!.status;
const aviso = await erroDe(() => alterarStatus("a", "confirmado"));
ok(aviso?.includes("Cliente b") && aviso.endsWith(REATIVAR_MESMO_ASSIM) && status("a") === "cancelado", "horário ocupado: diz por quem e não reativa", aviso);
ok(!(await erroDe(() => alterarStatus("c", "confirmado"))) && status("c") === "confirmado", "atendimento vizinho, sem sobreposição, não atrapalha");
ok(!(await erroDe(() => alterarStatus("a", "confirmado", true))) && status("a") === "confirmado", "com a confirmação, encaixa");
ok(!(await erroDe(() => alterarStatus("d", "confirmado"))) && status("d") === "confirmado", "confirmar um agendado continua direto");
ok(!(await erroDe(() => alterarStatus("b", "cancelado"))) && status("b") === "cancelado", "cancelar continua direto");

ok(outros.size === 0 && gravados.length === 0, "nenhum outro serviço chamado e nada gravado no Storage", [...outros, ...gravados]);
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
