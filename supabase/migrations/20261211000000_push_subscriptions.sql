-- Notificações push nativas (Web Push / PWA) do painel: uma linha por aparelho inscrito.
-- Canal independente da Meta para avisar o estúdio de um novo agendamento pela vitrine.
-- Idempotente: pode rodar de novo sem efeito. Só o servidor (service_role) lê e grava.

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  brand_id      uuid not null references public.brand_settings(id) on delete cascade,
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

create index if not exists push_subscriptions_brand_idx on public.push_subscriptions (brand_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
