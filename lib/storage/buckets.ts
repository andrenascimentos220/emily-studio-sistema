import { getSupabaseAdmin } from "@/lib/supabase/client";

// Buckets do Supabase Storage usados pelo fluxo (criados automaticamente na 1ª utilização).

export const BUCKETS = {
  /** Fotos enviadas pelo WhatsApp. Privado: o caminho tem o telefone. Leitura só por lib/storage/foto-privada.ts. */
  fotosClientes: {
    name: "fotos-clientes",
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  /** Artes geradas (JPEG). Público: WhatsApp e Instagram baixam a imagem pela URL. */
  artes: {
    name: "artes",
    public: true,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png"],
  },
  /** Logos enviados pelo painel. Público (a arte e a prévia baixam o logo). */
  logos: {
    name: "logos",
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
  },
  /** Fotos do portfólio e de destaque da vitrine (/studio). Público. */
  vitrine: {
    name: "vitrine",
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/webp"],
  },
  /** Fotos reais do estúdio (aba "Fotos do estúdio", até 20 por marca). Público: a arte baixa a foto.
   * PNG só para foto com fundo transparente (recortada: semFundo). */
  fotosEstudio: {
    name: "fotos-estudio",
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg", "image/png"],
  },
  /** Posts de referência de estilo enviados no painel (prévia no painel). Público; nunca entram na arte. */
  referencias: {
    name: "referencias-marca",
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ["image/jpeg"],
  },
  /** Perfil estendido da marca e históricos de conversa. Privado. */
  config: {
    name: "config",
    public: false,
    fileSizeLimit: 1024 * 1024,
    allowedMimeTypes: ["application/json"],
  },
  /** Estado de cada post (dados do GPT, formato, foto, legenda, histórico). Privado. */
  estadoPosts: {
    name: "posts-estado",
    public: false,
    fileSizeLimit: 1024 * 1024,
    allowedMimeTypes: ["application/json"],
  },
} as const;

type BucketConfig = (typeof BUCKETS)[keyof typeof BUCKETS];

const ready = new Map<string, Promise<void>>();

/** Garante que o bucket existe (memoizado por processo). */
export function ensureBucket(bucket: BucketConfig): Promise<void> {
  let p = ready.get(bucket.name);
  if (!p) {
    p = (async () => {
      const storage = getSupabaseAdmin().storage;
      const { data } = await storage.getBucket(bucket.name);
      if (data) {
        // Bucket antigo sem um formato que o código passou a aceitar (ex.: PNG nas fotos do estúdio):
        // acrescenta o formato, sem mexer nos arquivos nem na visibilidade (trocá-la é decisão manual).
        const atuais = (data as { allowed_mime_types?: string[] | null }).allowed_mime_types;
        const faltam = atuais?.length ? bucket.allowedMimeTypes.filter((m) => !atuais.includes(m)) : [];
        if (faltam.length) {
          const { error } = await storage.updateBucket(bucket.name, {
            public: data.public,
            fileSizeLimit: bucket.fileSizeLimit,
            allowedMimeTypes: [...new Set([...atuais!, ...bucket.allowedMimeTypes])],
          });
          if (error) throw new Error(`Supabase Storage (atualizar bucket ${bucket.name}): ${error.message}`);
        }
        return;
      }
      const { error } = await storage.createBucket(bucket.name, {
        public: bucket.public,
        fileSizeLimit: bucket.fileSizeLimit,
        allowedMimeTypes: [...bucket.allowedMimeTypes],
      });
      if (error && !/already exists/i.test(error.message)) {
        throw new Error(`Supabase Storage (criar bucket ${bucket.name}): ${error.message}`);
      }
    })();
    p.catch(() => ready.delete(bucket.name));
    ready.set(bucket.name, p);
  }
  return p;
}
