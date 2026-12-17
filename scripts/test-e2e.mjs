// Teste de ponta a ponta do pipeline WhatsApp -> Whisper -> GPT -> Supabase -> arte.
// 1) Gera um áudio com a TTS da OpenAI (ogg/opus, como o WhatsApp)
// 2) Faz upload para a Meta (/{phone-number-id}/media) -> media_id real
// 3) Envia um webhook assinado (HMAC) com tipo "audio" e wamid novo para o callback
// 4) Faz polling no Supabase até o post ficar "concluido" (ou "erro")
// Uso: node scripts/test-e2e.mjs [callback_url] [--text] [--from=<wa_id>] [--msg="texto"]
//   --text  envia mensagem de texto em vez de áudio (não usa TTS/Meta media)
//   --from  número do "cliente" (padrão 5500000000000; com um número real a arte é enviada para ele)
//   --msg   conteúdo da mensagem (ou texto falado no áudio)
import { readFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));

const args = process.argv.slice(2);
const useText = args.includes("--text");
const callback = args.find((a) => a.startsWith("http")) ?? "http://localhost:3000/api/whatsapp";
const G = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_API_VERSION || "v24.0"}`;
const argValue = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const FRASE = argValue("msg") ?? "Olá! Sou dona de uma pizzaria. Quero divulgar uma promoção: na compra de uma pizza grande, a segunda sai pela metade do preço, só nesta sexta-feira.";
const messageId = `wamid.TESTE_E2E_${Date.now()}_${randomBytes(3).toString("hex")}`;
// --from=<wa_id> faz o pipeline enviar a arte para esse número real no WhatsApp.
const from = argValue("from") ?? "5500000000000";
const t0 = Date.now();
const log = (m) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

let message;
if (useText) {
  message = { type: "text", text: { body: FRASE } };
} else {
  log("1) gerando áudio com OpenAI TTS (ogg/opus)…");
  const tts = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: "alloy", input: FRASE, response_format: "opus" }),
  });
  if (!tts.ok) throw new Error(`TTS HTTP ${tts.status}: ${await tts.text()}`);
  const audio = Buffer.from(await tts.arrayBuffer());
  log(`   áudio gerado: ${audio.length} bytes`);

  log("2) upload do áudio para a Meta…");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "audio/ogg");
  form.append("file", new Blob([audio], { type: "audio/ogg" }), "teste.ogg");
  const up = await fetch(`${G}/${env.WHATSAPP_PHONE_NUMBER_ID}/media`, {
    method: "POST", headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` }, body: form,
  });
  const upBody = await up.json();
  if (!up.ok || !upBody.id) throw new Error(`upload Meta HTTP ${up.status}: ${JSON.stringify(upBody)}`);
  log(`   media_id: ${upBody.id}`);
  message = { type: "audio", audio: { id: upBody.id, mime_type: "audio/ogg; codecs=opus", voice: true } };
}

log(`3) enviando webhook assinado (${message.type}, ${messageId}) para ${callback}`);
const body = JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ id: env.WHATSAPP_WABA_ID ?? "TEST", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: env.WHATSAPP_DISPLAY_PHONE_NUMBER ?? "5500000000000", phone_number_id: env.WHATSAPP_PHONE_NUMBER_ID ?? "TEST" },
    contacts: [{ wa_id: from, profile: { name: "Teste E2E" } }],
    messages: [{ id: messageId, from, timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
  } }] }],
});
const sig = "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
const wh = await fetch(callback, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig, "User-Agent": "test-e2e" },
  body,
});
log(`   webhook respondeu HTTP ${wh.status} ${await wh.text()}`);
if (!wh.ok) process.exit(1);

log("4) aguardando o post no Supabase…");
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
let lastStatus;
while (Date.now() - t0 < 150_000) {
  const { data, error } = await sb.from("posts").select("*").eq("whatsapp_message_id", messageId).maybeSingle();
  if (error) throw new Error(`Supabase: ${error.message}`);
  if (data && data.status !== lastStatus) {
    lastStatus = data.status;
    log(`   post ${data.id} status=${data.status}`);
  }
  if (data?.status === "concluido") {
    console.log("\n✅ SUCESSO — post concluído:");
    console.log({ id: data.id, nicho: data.nicho, acao_promocional: data.acao_promocional,
      texto_destaque: data.texto_destaque, paleta: data.paleta_cores_sugerida, image_url: data.image_url });
    process.exit(0);
  }
  if (data?.status === "erro") {
    console.log("\n❌ post marcado como erro (ver logs do servidor):", data);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
console.log(`\n❌ timeout — último status: ${lastStatus ?? "post não criado"} (ver logs do servidor)`);
process.exit(1);
