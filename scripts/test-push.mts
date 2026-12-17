// Teste leve do núcleo do Web Push (sem rede, sem banco, sem chaves reais):
//   1. envia para todas as inscrições com as chaves VAPID e o aviso em JSON;
//   2. 404/410 removem a inscrição; outros erros só contam como falha (nunca lançam);
//   3. sem envs VAPID → não tenta enviar (fallback seguro do Preview);
//   4. texto do aviso de novo agendamento.
//   npx tsx --tsconfig tsconfig.json scripts/test-push.mts

const { avisoNovoAgendamento, chavesVapid, enviarParaInscricoes } = await import("../lib/push/nucleo");

let falhas = 0;
const ok = (cond: boolean, nome: string, extra?: unknown) => {
  if (!cond) falhas++;
  console.log(`${cond ? "✔" : "✘"} ${nome}${!cond && extra !== undefined ? ` → ${JSON.stringify(extra)}` : ""}`);
};

const CHAVES = { publicKey: "pub-teste", privateKey: "priv-teste", subject: "mailto:teste@example.com" };
const sub = (n: number) => ({ endpoint: `https://push.example.com/${n}`, p256dh: `p256dh-${n}`, auth: `auth-${n}` });
const aviso = { title: "Novo agendamento · Ana", body: "Sobrancelha — sexta, 12/12 às 14:00", url: "/dashboard/agenda?dia=2026-12-12" };
const silencioso = { error: () => {}, warn: () => {} };
const erroPush = (statusCode: number) => Object.assign(new Error(`push ${statusCode}`), { statusCode });

// 1. envio normal
{
  const chamadas: { endpoint: string; payload: string; vapid: unknown }[] = [];
  const usados: string[] = [];
  const r = await enviarParaInscricoes([sub(1), sub(2)], aviso, CHAVES, {
    enviar: async (s, payload, opts) => void chamadas.push({ endpoint: s.endpoint, payload, vapid: opts.vapidDetails }),
    remover: async () => {
      throw new Error("não devia remover");
    },
    marcarUso: async (e) => void usados.push(...e),
    log: silencioso,
  });
  ok(r.enviados === 2 && r.removidos === 0 && r.falhas === 0, "envia para as 2 inscrições", r);
  ok(chamadas.every((c) => JSON.parse(c.payload).title === aviso.title), "payload JSON com o título do aviso");
  ok(chamadas.every((c) => c.vapid === CHAVES), "usa as chaves VAPID");
  ok(usados.length === 2, "marca last_used_at das aceitas", usados);
}

// 2. 410/404 removem; 500 é falha; nada lança
{
  let removidos: string[] = [];
  const r = await enviarParaInscricoes([sub(1), sub(2), sub(3), sub(4)], aviso, CHAVES, {
    enviar: async (s) => {
      if (s.endpoint.endsWith("/2")) throw erroPush(410);
      if (s.endpoint.endsWith("/3")) throw erroPush(404);
      if (s.endpoint.endsWith("/4")) throw erroPush(500);
    },
    remover: async (e) => void (removidos = e),
    log: silencioso,
  });
  ok(r.enviados === 1 && r.removidos === 2 && r.falhas === 1, "conta enviados/removidos/falhas", r);
  ok(removidos.join() === [sub(2).endpoint, sub(3).endpoint].join(), "remove só as inscrições 404/410", removidos);
}

// 2b. falha ao remover não lança
{
  const r = await enviarParaInscricoes([sub(1)], aviso, CHAVES, {
    enviar: async () => {
      throw erroPush(410);
    },
    remover: async () => {
      throw new Error("banco fora");
    },
    log: silencioso,
  }).catch(() => "lançou");
  ok(typeof r === "object" && r.removidos === 1, "erro ao remover não derruba o envio", r);
}

// 3. fallback sem envs
{
  ok(chavesVapid({}) === null, "sem envs → sem chaves");
  ok(chavesVapid({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" }) === null, "falta VAPID_SUBJECT → sem chaves");
  ok(chavesVapid({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: " a ", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "mailto:x@y.z" })?.publicKey === "a", "com as 3 envs → chaves (sem espaços)");
  let tentou = false;
  const r = await enviarParaInscricoes([sub(1)], aviso, null, {
    enviar: async () => void (tentou = true),
    remover: async () => {},
    log: silencioso,
  });
  ok(!tentou && r.pulado === "sem-chaves", "sem chaves não tenta enviar", r);
  const vazio = await enviarParaInscricoes([], aviso, CHAVES, { enviar: async () => {}, remover: async () => {}, log: silencioso });
  ok(vazio.pulado === "sem-inscricoes", "sem aparelho inscrito", vazio);
}

// 4. texto do aviso
{
  const a = avisoNovoAgendamento({ cliente: "Maria Souza", servico: "Design de sobrancelha", dia: "2026-12-11", hora: "14:00" });
  ok(a.title === "Novo agendamento · Maria Souza", "título com o nome da cliente", a.title);
  ok(a.body === "Design de sobrancelha — sexta, 11/12 às 14:00", "procedimento, dia e horário", a.body);
  ok(a.url === "/dashboard/agenda?dia=2026-12-11", "abre a agenda do dia", a.url);
}

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
