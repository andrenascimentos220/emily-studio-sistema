import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { comNovasTentativas } from "@/lib/storage/retry";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Leitura dos JSONs do bucket privado "config" (bloqueios, extras do catálogo, fotos do estúdio,
// memória, perfil da marca). Diferencia "o arquivo ainda não existe" de "não consegui ler":
// quem lê para ALTERAR E REGRAVAR não pode confundir os dois, senão uma oscilação do Storage vira
// lista vazia e a gravação seguinte apaga tudo o que havia.

interface ErroDoStorage {
  message: string;
  statusCode?: string | number;
}

/** O Storage respondeu que o arquivo não existe? (rede fora, 5xx e bucket errado NÃO contam) */
export function arquivoInexistente(error: ErroDoStorage | null | undefined): boolean {
  if (!error) return false;
  return /object not found/i.test(error.message) || (String(error.statusCode ?? "") === "404" && !/bucket/i.test(error.message));
}

type Baixar = () => Promise<{ data: { text(): Promise<string> } | null; error: ErroDoStorage | null }>;

/** Texto do arquivo, null se ele não existe; LANÇA em falha técnica (já depois de tentar de novo). */
export async function lerTexto(baixar: Baixar, nome: string, esperaMs = 250): Promise<string | null> {
  return comNovasTentativas(
    async () => {
      const { data, error } = await baixar();
      if (data) return await data.text();
      if (!error || arquivoInexistente(error)) return null;
      throw new Error(`Supabase Storage (ler ${nome}): ${error.statusCode ?? ""} ${error.message}`);
    },
    { tentativas: 2, esperaMs },
  );
}

/** Conteúdo cru de um JSON do bucket "config" (null = ainda não existe). Lança em falha técnica. */
export async function lerConfig(caminho: string): Promise<string | null> {
  await ensureBucket(BUCKETS.config);
  return lerTexto(() => getSupabaseAdmin().storage.from(BUCKETS.config.name).download(caminho), caminho);
}
