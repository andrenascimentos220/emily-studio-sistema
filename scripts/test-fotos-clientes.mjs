// Fotos de clientes no bucket privado (sem rede, sem banco, sem chaves reais):
//   1. a referência nova, o caminho puro e a URL pública antiga levam ao mesmo arquivo;
//   2. a leitura usa o SDK com a chave de serviço, nunca o endereço público;
//   3. upload e foto pendente devolvem referência, não URL;
//   4. o bucket nasce privado e um bucket existente não muda de visibilidade sozinho.
// Uso: node --no-warnings scripts/test-fotos-clientes.mjs
import "./_ts-alias.mjs";
import sharp from "sharp";

const BASE = "https://projeto-de-teste.supabase.co";
const CHAVE = "chave-de-teste";
process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = CHAVE;

const TEL = "5500000000000";
const arquivos = new Map();
const pedidos = [];
let bucket = null;
let falharDownload = 0;
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = async (entrada, init = {}) => {
  const req = new Request(entrada, { ...init, ...(init.body ? { duplex: "half" } : {}) });
  const { pathname, origin } = new URL(req.url);
  const rota = `${req.method} ${pathname}`;
  pedidos.push({ rota, auth: req.headers.get("authorization") });
  if (origin !== BASE) return new Response(arquivos.get("externa"), { headers: { "content-type": "image/jpeg" } });
  if (pathname.startsWith("/storage/v1/object/public/fotos-clientes/")) return json({ message: "Bucket not found" }, 400);
  if (rota === "GET /storage/v1/bucket/fotos-clientes") return bucket ? json(bucket) : json({ message: "Bucket not found" }, 404);
  if (rota === "POST /storage/v1/bucket") return (bucket = await req.json()), json({ name: bucket.name });
  if (rota === "PUT /storage/v1/bucket/fotos-clientes") return (bucket = { ...bucket, ...(await req.json()) }), json({ message: "ok" });
  if (rota === "POST /storage/v1/object/list/fotos-clientes") {
    const { prefix, search } = await req.json();
    return json([...arquivos.keys()].filter((k) => k.startsWith(`${prefix}/${search ?? ""}`)).map((k) => ({ id: k, name: k.split("/")[1], updated_at: new Date().toISOString() })));
  }
  if (rota === "POST /storage/v1/object/move") {
    const { sourceKey, destinationKey } = await req.json();
    arquivos.set(destinationKey, arquivos.get(sourceKey));
    arquivos.delete(sourceKey);
    return json({ message: "ok" });
  }
  const m = /^\/storage\/v1\/object\/(?:authenticated\/)?fotos-clientes\/(.+)$/.exec(pathname);
  const chave = m && decodeURIComponent(m[1]);
  if (chave && req.method === "GET") {
    if (falharDownload-- > 0) return json({ message: "HTTP 520 gateway" }, 520);
    return arquivos.has(chave) ? new Response(arquivos.get(chave), { headers: { "content-type": "image/jpeg" } }) : json({ message: "Object not found" }, 404);
  }
  if (chave) return arquivos.set(chave, foto), json({ Key: chave });
  return json({ message: `rota inesperada: ${rota}` }, 500);
};

let falhas = 0;
const ok = (cond, msg, extra = "") => {
  if (!cond) falhas++;
  console.log(`  ${cond ? "✔" : "✘"} ${msg}${cond ? "" : ` ${extra}`}`);
};

const foto = await sharp({ create: { width: 60, height: 80, channels: 3, background: "#b08090" } }).jpeg().toBuffer();
const { caminhoDaFotoCliente, lerImagem } = await import("../lib/storage/foto-privada.ts");
const { saveClientPhoto, savePendingPhoto, consumePendingPhoto, takePendingAsReference } = await import("../lib/storage/client-photos.ts");
const { imagemDoNossoStorage } = await import("../lib/net/imagem-permitida.ts");

console.log("▸ Caminho interno");
const P = `${TEL}/foto-1.jpg`;
const antiga = `${BASE}/storage/v1/object/public/fotos-clientes/${P}`;
for (const [nome, ref] of [
  ["referência nova", `fotos-clientes/${P}`], ["caminho puro", P], ["URL pública antiga", antiga], ["URL antiga com parâmetros", `${antiga}?t=1`],
  ["URL assinada", `${BASE}/storage/v1/object/sign/fotos-clientes/${P}?token=x`],
]) ok(caminhoDaFotoCliente(ref) === P, nome, String(caminhoDaFotoCliente(ref)));
ok(caminhoDaFotoCliente(`${BASE}/storage/v1/object/public/fotos-clientes/${TEL}/a%3D%3D.jpg`) === `${TEL}/a==.jpg`, "nome codificado na URL");
for (const ref of [
  "", null, "https://images.pexels.com/photos/1/a.jpeg", `${BASE}/storage/v1/object/public/fotos-estudio/${P}`,
  `https://outro.supabase.co/storage/v1/object/public/fotos-clientes/${P}`, `fotos-clientes/${TEL}/../config/a.json`, `${TEL}/..`,
  `${BASE}/storage/v1/object/public/fotos-clientes/${TEL}/%2e%2e%2fx.jpg`, "config/marca.json", "data:image/png;base64,AAAA",
]) ok(caminhoDaFotoCliente(ref) === null, `recusa ${String(ref || "vazio").replace(BASE, "").slice(0, 70)}`);
ok(!imagemDoNossoStorage(antiga, BASE), "a prévia do painel não aceita foto de cliente como logo");

console.log("▸ Gravação");
const ref = await saveClientPhoto(TEL, "foto-1", foto, "image/jpeg");
ok(ref === `fotos-clientes/${P}` && arquivos.has(P), "devolve referência, sem URL", ref);
ok(bucket?.public === false, "bucket novo nasce privado");

console.log("▸ Leitura no servidor");
for (const r of [ref, antiga]) {
  pedidos.length = 0;
  const lida = await lerImagem(r);
  ok(Buffer.from(lida.data).equals(foto) && lida.mimeType === "image/jpeg", `${r === ref ? "referência nova" : "URL antiga"}: mesmos bytes`);
  ok(pedidos.length === 1 && !pedidos[0].rota.includes("/public/") && pedidos[0].auth === `Bearer ${CHAVE}`, "usa a chave de serviço, não o endereço público", JSON.stringify(pedidos.map((p) => p.rota)));
}
falharDownload = 1;
ok(Buffer.from((await lerImagem(ref)).data).equals(foto), "falha passageira do Storage tenta de novo");
falharDownload = 0;
const erro = await lerImagem(`${TEL}/nao-existe.jpg`).then(() => "", (e) => String(e.message));
ok(erro && !erro.includes(TEL), "arquivo ausente: o erro não mostra o telefone", erro);
arquivos.set("externa", foto);
ok(Buffer.from((await lerImagem("https://images.pexels.com/photos/1/a.jpeg")).data).equals(foto), "banco de imagens continua por HTTP");

console.log("▸ Arte com foto privada");
const { prepararFotoReal } = await import("../lib/render/editorial/foto.ts");
const { preparePhoto } = await import("../lib/render/assets.ts");
ok((await prepararFotoReal(antiga, 40, 50)).src.startsWith("data:image/"), "Kit Editorial com registro antigo");
ok(Boolean(await preparePhoto(ref, 40, 50)), "motor clássico com registro novo");

console.log("▸ Foto pendente");
ok((await savePendingPhoto(TEL, foto, "image/jpeg")) === `fotos-clientes/${TEL}/pendente.jpg`, "pendente devolve referência");
const usada = await consumePendingPhoto(TEL, "post-1");
ok(usada === `fotos-clientes/${TEL}/post-1.jpg` && Buffer.from((await lerImagem(usada)).data).equals(foto), "associada ao post e legível", String(usada));
ok((await takePendingAsReference(TEL)) === null, "não sobra pendente");

console.log("▸ Bucket existente");
const { BUCKETS } = await import("../lib/storage/buckets.ts");
bucket = { name: "fotos-clientes", public: true, allowed_mime_types: ["image/jpeg"] };
// Outra chave de memória: ensureBucket guarda o resultado por processo.
const { ensureBucket } = await import("../lib/storage/buckets.ts?novo");
await ensureBucket(BUCKETS.fotosClientes);
ok(bucket.allowed_mime_types.length === 3 && bucket.public === true, "acrescentar formato não altera a visibilidade", JSON.stringify(bucket));

console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTODOS OS TESTES PASSARAM");
process.exit(falhas ? 1 : 0);
