// Teste leve (rede 100% simulada, sem Supabase nem Meta): o Storage fora do ar logo no começo não pode
// deixar a mensagem sem resposta; e mudar as fotos do estúdio precisa renovar o cache da vitrine.
import { readFileSync } from "node:fs";

// Antes dos imports do projeto: endereços que não existem, para nada real ser chamado.
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://supabase.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "teste",
  WHATSAPP_ACCESS_TOKEN: "teste",
  WHATSAPP_PHONE_NUMBER_ID: "1",
  WHATSAPP_ADMIN_PHONES: "5500900001234",
});

const enviados: { to: string; corpo: string }[] = [];
const outros = new Set<string>();
globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  if (url.hostname === "graph.facebook.com") {
    const m = JSON.parse(String(init?.body ?? "{}")) as { to?: string; text?: { body: string } };
    if (m.text) enviados.push({ to: m.to ?? "", corpo: m.text.body });
    return Response.json({ messages: [{ id: "wamid.resposta" }] });
  }
  if (url.protocol.startsWith("http") && url.hostname !== "supabase.invalid") outros.add(url.hostname);
  if (url.pathname.startsWith("/rest/")) return Response.json([]); // banco de pé, sem marca cadastrada
  return Response.json({ message: "indisponível" }, { status: 503 });
}) as typeof fetch;

let falhas = 0;
const ok = (c: unknown, nome: string) => {
  if (!c) falhas++;
  console.log(`${c ? "✔" : "✘"} ${nome}`);
};

const { handleIncomingMessage } = await import("@/lib/flow/pipeline");
const { MSG } = await import("@/lib/flow/messages");
type Mensagem = Parameters<typeof handleIncomingMessage>[0];
await handleIncomingMessage({ id: "wamid.teste", from: "5500900001234", timestamp: "1", type: "text", text: { body: "oi" } } as Mensagem, "1");
ok(enviados.length === 1 && enviados[0].corpo === MSG.falhaGeracao, "Storage fora do ar: a pessoa recebe um único aviso de falha");
ok(enviados[0]?.to === "5500900001234", "o aviso vai para quem escreveu");
ok(outros.size === 0, `nenhum outro serviço foi chamado ${[...outros].join(", ")}`.trim());

// O revalidateTag só roda dentro do Next: aqui confere que toda mudança passa por quem renova o cache.
const rota = readFileSync("app/api/brand/fotos-estudio/route.ts", "utf8");
const mudancas = ["substituirArquivoFotoEstudio", "girarFotoEstudio", "atualizarFotoEstudio", "removerFotoEstudio"];
ok(mudancas.every((f) => rota.includes(`return alterada(await ${f}(`)) && /return alterada\(fotos,/.test(rota), "toda mudança nas fotos do estúdio renova a vitrine");

console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo.");
process.exit(falhas ? 1 : 0);
