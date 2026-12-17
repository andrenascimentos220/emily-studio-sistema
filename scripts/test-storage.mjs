// Valida a integração com o Supabase (sem servidor): buckets, foto pendente, estado do post
// e os novos status na tabela posts. Não gasta créditos. Uso: node --no-warnings scripts/test-storage.mjs
import "./_ts-alias.mjs";
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  if (l.includes("=") && !l.trim().startsWith("#")) process.env[l.slice(0, l.indexOf("=")).trim()] ??= l.slice(l.indexOf("=") + 1).trim();
}
const { savePendingPhoto, consumePendingPhoto, removeAllClientPhotos } = await import("../lib/storage/client-photos.ts");
const { savePostState, loadPostState, removePostStates } = await import("../lib/storage/post-state.ts");
const { getSupabaseAdmin } = await import("../lib/supabase/client.ts");
const { lerImagem } = await import("../lib/storage/foto-privada.ts");
const { isApprovalCommand } = await import("../lib/flow/commands.ts");
const sb = getSupabaseAdmin();
const FROM = "5500000000000";
let falhas = 0;
const check = (ok, msg) => { if (!ok) falhas++; console.log(`  ${ok ? "✔" : "✘"} ${msg}`); };

console.log("1) Foto pendente (bucket privado fotos-clientes)");
const img = await (await fetch("https://images.pexels.com/photos/7755531/pexels-photo-7755531.jpeg?auto=compress&cs=tinysrgb&w=400")).arrayBuffer();
const pendUrl = await savePendingPhoto(FROM, img, "image/jpeg");
check((await lerImagem(pendUrl)).data.byteLength === img.byteLength, "pendente legível pelo servidor");
const { data: post } = await sb.from("posts").insert({ telefone_cliente: FROM, nicho: "teste", acao_promocional: "teste", texto_destaque: "TESTE", status: "aguardando_aprovacao" }).select("id").single();
const usada = await consumePendingPhoto(FROM, post.id);
check(usada?.endsWith(`${FROM}/${post.id}.jpg`) && (await lerImagem(usada)).data.byteLength === img.byteLength, "foto movida para o post");
check((await consumePendingPhoto(FROM, "outro")) === null, "não há mais foto pendente");

console.log("2) Estado do post (bucket privado posts-estado)");
const estado = { postId: post.id, telefone: FROM, mensagens: ["pedido"], dados: { nicho: "x", acao_promocional: "y", texto_destaque: "z", subtitulo: "s", legenda: "l", hashtags: [], categoria_imagem: "generico" }, formato: "feed", fotoUrl: usada, fotoPropria: true, fotoSeed: 1, legenda: "l", imageUrl: null, versao: 1, mensagensProcessadas: ["m1"], atualizadoEm: "" };
await savePostState(estado);
const lido = await loadPostState(post.id);
check(lido?.versao === 1 && lido.fotoPropria && lido.dados.subtitulo === "s", "estado salvo e lido");
const { data: pub } = await sb.storage.getBucket("posts-estado");
check(pub && pub.public === false, "bucket do estado é privado");

console.log("3) Novos status na tabela posts");
for (const st of ["aprovado", "publicado", "cancelado", "descartado"]) {
  const { error } = await sb.from("posts").update({ status: st }).eq("id", post.id);
  check(!error, `status "${st}" aceito pelo banco${error ? ": " + error.message : ""}`);
}

console.log("4) Comando de aprovação");
for (const [t, e] of [["APROVAR", true], ["Aprovado!", true], ["pode postar", true], ["aprovar mas muda o preço", false], ["mude o preço", false]])
  check(isApprovalCommand(t) === e, `"${t}" → ${isApprovalCommand(t)}`);

await sb.from("posts").delete().eq("id", post.id);
await removePostStates([post.id]);
await removeAllClientPhotos(FROM);
console.log(falhas ? `\n✘ ${falhas} falha(s)` : "\n✅ integração com Supabase (tabela + Storage) OK — dados de teste removidos");
process.exit(falhas ? 1 : 0);
