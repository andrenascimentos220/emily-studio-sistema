// Tipos do banco no formato esperado pelo supabase-js.
// Espelham supabase/migrations/*. Podem ser regenerados com:
//   npx supabase gen types typescript --project-id <id> > lib/supabase/types.ts

/**
 * gerando → (render) → aguardando_aprovacao ⇄ (ajustes do cliente)
 *   → aprovado → publicado (Instagram)       | cancelado | descartado | erro
 * "concluido" é o estado final de posts anteriores ao fluxo de aprovação.
 * A coluna é text sem restrição, então novos estados não exigem migração.
 */
export type PostStatus =
  | "gerando"
  | "aguardando_aprovacao"
  | "aprovado"
  | "publicado"
  | "cancelado"
  | "descartado"
  | "concluido"
  | "erro";

export type PostRow = {
  id: string;
  telefone_cliente: string;
  nicho: string;
  acao_promocional: string;
  texto_destaque: string;
  paleta_cores_sugerida: string[];
  whatsapp_message_id: string | null;
  /** URL da arte gerada; null enquanto status = 'gerando'. */
  image_url: string | null;
  status: PostStatus;
  created_at: string;
};

export type PostInsert = {
  id?: string;
  telefone_cliente: string;
  nicho: string;
  acao_promocional: string;
  texto_destaque: string;
  paleta_cores_sugerida?: string[];
  whatsapp_message_id?: string | null;
  image_url?: string | null;
  status?: PostStatus;
  created_at?: string;
};

export type PostUpdate = Partial<PostInsert>;

export type BrandSettingsRow = {
  id: string;
  /** @ do Instagram, armazenado sem o "@". */
  insta_name: string;
  nicho_padrao: string;
  /** Cores em hexadecimal (#RRGGBB), máx. 6. */
  brand_colors: string[];
  logo_url: string | null;
  created_at: string;
  updated_at: string;
};

export type BrandSettingsInsert = {
  id?: string;
  insta_name: string;
  nicho_padrao: string;
  brand_colors?: string[];
  logo_url?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type BrandSettingsUpdate = Partial<BrandSettingsInsert>;

export type Database = {
  public: {
    Tables: {
      posts: {
        Row: PostRow;
        Insert: PostInsert;
        Update: PostUpdate;
        Relationships: [];
      };
      brand_settings: {
        Row: BrandSettingsRow;
        Insert: BrandSettingsInsert;
        Update: BrandSettingsUpdate;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
