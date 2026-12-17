// Roda a suíte leve, um teste por vez (sem servidor, sem navegador e sem WhatsApp). Uso: npm test
// Os outros scripts/test-*.mjs tocam o banco real, a Meta ou a OpenAI e são rodados à mão.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const SUITE = [
  "test-photo-editor.mts", "test-fotos-clientes.mjs",
  "test-pente-fino.mjs", "test-push.mts", "test-agenda-aberta.mts", "test-enquadramento.mjs", "test-design.mjs", "test-bot-texto.mjs", "test-vitrine-agenda.mts", "test-bot-falha-inicial.mts", "test-resiliencia.mts", "test-migration-agenda.mts",
];

// Leem dados do Supabase: só entram quando há .env.local.
const COM_BANCO = [
  "test-kit-edicao.mts", "test-bot-acabamento.mts", "test-bot-correcoes-v2.mts", "test-bot-estilos-degrade.mts", "test-bot-rosto-beneficios.mts",
];

const temEnv = existsSync(".env.local");
if (!temEnv) console.log(`Sem .env.local: ${COM_BANCO.length} testes que usam o Supabase foram pulados.`);

let falhas = 0;
for (const nome of temEnv ? [...SUITE, ...COM_BANCO] : SUITE) {
  const t = Date.now();
  const r = spawnSync(process.execPath, ["--no-warnings", "--import", "./scripts/_ts-alias.mjs", `scripts/${nome}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const ok = r.status === 0;
  if (!ok) falhas++;
  console.log(`${ok ? "✔" : "✘"} ${nome} (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  if (!ok) console.log(`${r.stdout}\n${r.stderr}`.split("\n").filter((l) => /✘|Error|falha/i.test(l)).slice(0, 12).join("\n"));
}
console.log(falhas ? `\n${falhas} arquivo(s) com falha` : "\nSuíte leve: tudo certo.");
process.exit(falhas ? 1 : 0);
