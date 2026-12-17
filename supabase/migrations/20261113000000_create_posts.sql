-- Sprint 3: tabela de posts gerados a partir das mensagens do WhatsApp.

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  telefone_cliente text not null,
  nicho text not null,
  acao_promocional text not null,
  texto_destaque text not null,
  paleta_cores_sugerida text[] not null default '{}',
  -- ID da mensagem na Meta: evita posts duplicados quando o webhook é reenviado.
  whatsapp_message_id text unique,
  status text not null default 'gerando',
  created_at timestamptz not null default now()
);

create index if not exists posts_telefone_cliente_idx
  on public.posts (telefone_cliente, created_at desc);

-- RLS ligado e sem policies: só o backend (service_role, que ignora RLS) acessa.
alter table public.posts enable row level security;
