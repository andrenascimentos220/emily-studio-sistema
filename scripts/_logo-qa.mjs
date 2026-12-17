// Logo usada pelos scripts de validação visual. Sai do ambiente para não fixar o projeto do Supabase
// no repositório: QA_LOGO_URL ou, na falta, a logo do estúdio piloto no Storage do projeto configurado.
// Sem nenhum dos dois, a arte sai com o nome da marca.
import { existsSync, readFileSync } from "node:fs";

function doEnvLocal(nome) {
  if (!existsSync(".env.local")) return undefined;
  const linha = readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith(`${nome}=`));
  return linha?.slice(nome.length + 1).trim().replace(/^["']|["']$/g, "") || undefined;
}

const ler = (nome) => process.env[nome] || doEnvLocal(nome);
const base = ler("NEXT_PUBLIC_SUPABASE_URL")?.replace(/\/$/, "");

export const LOGO_QA = ler("QA_LOGO_URL") ?? (base ? `${base}/storage/v1/object/public/assets/logo-emily.0620e442.png` : null);
