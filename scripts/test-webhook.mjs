// Envia um POST assinado (HMAC) ao webhook local. Uso: node scripts/test-webhook.mjs [url]
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/)
  .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
const url = process.argv[2] ?? "http://localhost:3000/api/whatsapp";
const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "TEST", changes: [{ field: "messages",
  value: { messaging_product: "whatsapp", metadata: { display_phone_number: "0", phone_number_id: "TEST" },
    statuses: [{ id: "wamid.TEST", recipient_id: "0", status: "delivered", timestamp: "0" }] } }] }] });
const sig = "sha256=" + createHmac("sha256", env.WHATSAPP_APP_SECRET).update(body).digest("hex");
const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sig }, body });
console.log(url, "->", r.status, await r.text());
