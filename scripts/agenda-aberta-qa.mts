// QA visual da arte de AGENDA ABERTA (Takumi) com a marca REAL (paleta, logo, foto do estúdio).
// Grade fixa (não depende da agenda do dia) para comparar versões. Não sobe servidor nem faz build.
//   npx tsx --tsconfig tsconfig.json scripts/agenda-aberta-qa.mts
// Saída: qa-output/agenda-aberta/01-story-um-dia.png, 02-story-semana.png (+ variações 03–05).

import fs from "node:fs";

for (const l of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const { createClient } = await import("@supabase/supabase-js");
const { desenharAgendaAberta } = await import("../lib/flow/agenda-aberta/arte");
const { normalizarCatalogo } = await import("../lib/design/studio-photos");

const SAIDA = "qa-output/agenda-aberta";
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const { data: b } = await sb.from("brand_settings").select("id, brand_colors, logo_url, insta_name").order("updated_at", { ascending: false }).limit(1).single();
const kit = JSON.parse(await (await sb.storage.from("config").download(`marca/${b!.id}.json`)).data!.text());
const fotos = normalizarCatalogo(JSON.parse(await (await sb.storage.from("config").download(`fotos-estudio/${b!.id}.json`)).data!.text()));
const [fundo, titulo, destaque, texto] = b!.brand_colors as string[];
const marca = { paleta: { fundo, titulo, destaque, texto }, logoUrl: b!.logo_url as string | null, nome: kit.nomeMarca ?? "", handle: b!.insta_name ? `@${b!.insta_name}` : null };
const foto = fotos.find((f) => !f.semFundo && f.analise?.tipo !== "recorte")?.url ?? null;

const umDia = [{ dia: "2026-12-18", horarios: ["09:00", "10:00", "11:00", "14:00", "15:00", "16:30"] }];
const semana = [
  { dia: "2026-12-14", horarios: ["09:00", "11:00", "14:00", "16:00"] },
  { dia: "2026-12-15", horarios: ["10:00", "13:30", "15:00"] },
  { dia: "2026-12-16", horarios: ["09:00", "10:00", "14:00", "15:00", "17:00", "18:00"] },
  { dia: "2026-12-17", horarios: ["14:00", "16:00"] },
  { dia: "2026-12-19", horarios: ["09:00", "10:00", "11:00"] },
];

const CASOS = [
  { arq: "01-story-um-dia.png", dias: umDia, o: { formato: "story" as const, tom: "claro" as const } },
  { arq: "02-story-semana.png", dias: semana, o: { formato: "story" as const, tom: "claro" as const } },
  { arq: "03-story-semana-foto.png", dias: semana, o: { formato: "story" as const, tom: "claro" as const, fotoUrl: foto } },
  { arq: "04-story-um-dia-escuro.png", dias: umDia, o: { formato: "story" as const, tom: "escuro" as const } },
  { arq: "05-feed-semana.png", dias: semana.slice(0, 4), o: { formato: "feed" as const, tom: "claro" as const } },
];

for (const c of CASOS) {
  const t = Date.now();
  const png = await desenharAgendaAberta(c.dias, marca, c.o);
  fs.writeFileSync(`${SAIDA}/${c.arq}`, png);
  console.log(`✔ ${c.arq} (${Date.now() - t} ms, ${(png.length / 1024).toFixed(0)} KB)`);
}
console.log(`\nAbra ${SAIDA}/ e confira contraste, margens e textos inteiros.`);
