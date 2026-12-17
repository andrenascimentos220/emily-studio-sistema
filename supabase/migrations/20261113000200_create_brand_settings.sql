-- Sprint 5: configurações da marca do cliente (usadas na geração dos posts).

create table if not exists public.brand_settings (
  id uuid primary key default gen_random_uuid(),
  insta_name text not null,
  nicho_padrao text not null,
  brand_colors text[] not null default '{}',
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint brand_settings_insta_name_format
    check (insta_name ~ '^[A-Za-z0-9._]{1,30}$'),
  constraint brand_settings_brand_colors_max
    check (cardinality(brand_colors) <= 6)
);

-- RLS ligado e sem policies: só o backend (service_role) lê e escreve.
alter table public.brand_settings enable row level security;
