// Reenvia uma arte já gerada para um número no WhatsApp (sem gerar de novo).
// Uso: node scripts/send-art.mjs <wa_id> <image_url> ["legenda"]
//      node scripts/send-art.mjs <wa_id> --post=<post_id>   (usa a image_url e os textos do post no Supabase)
import "./_ts-alias.mjs";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  if (l.includes("=") && !l.trim().startsWith("#")) {
    process.env[l.slice(0, l.indexOf("=")).trim()] ??= l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  }
}
const { sendWhatsAppImage } = await import("../lib/whatsapp/send.ts");

const [to, second, third] = process.argv.slice(2);
if (!to || !second) {
  console.log("Uso: node scripts/send-art.mjs <wa_id> <image_url|--post=<id>> [legenda]");
  process.exit(1);
}

let imageUrl = second;
let caption = third;
if (second.startsWith("--post=")) {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.from("posts")
    .select("image_url,texto_destaque,acao_promocional").eq("id", second.slice(7)).single();
  if (error || !data?.image_url) throw new Error(`post sem image_url: ${error?.message ?? ""}`);
  imageUrl = data.image_url;
  caption ??= `✨ ${data.texto_destaque}
${data.acao_promocional}`;
}

try {
  const id = await sendWhatsAppImage(to, imageUrl, { caption });
  console.log(`✅ enviada para ${to} — ${id}`);
} catch (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}
