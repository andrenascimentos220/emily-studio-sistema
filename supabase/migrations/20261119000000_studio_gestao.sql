-- =============================================================================
-- Gestão do estúdio (agenda, clientes, catálogo, financeiro e capital pessoal)
-- Origem: sistema "emily-matos-studio" (Next 14), reescrito para o banco do insta-premium.
--
-- Convenções deste projeto (mantidas):
--   * RLS ligado e SEM policies: só o backend (service_role) lê e escreve.
--     O painel acessa por Server Actions / Route Handlers, nunca com a anon key no navegador.
--   * Multi-marca preparado: toda tabela tem brand_id → brand_settings(id) (hoje há 1 marca).
--   * Nada aqui altera posts ou brand_settings.
-- Idempotente: pode rodar de novo sem duplicar (if not exists / or replace).
-- =============================================================================

-- gen_random_uuid() é nativo do Postgres 13+ (já usado em posts): nenhuma extensão necessária.

-- Atualiza updated_at automaticamente.
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Configurações do estúdio (antes ficavam no localStorage de cada aparelho)
-- -----------------------------------------------------------------------------
create table if not exists public.studio_config (
  brand_id            uuid primary key references public.brand_settings(id) on delete cascade,
  vip_limite          numeric(12,2) not null default 500 check (vip_limite >= 0),
  msg_aniversario     text not null default 'Olá [NOME]! ✨ A Emily Matos Studio passa para desejar um feliz aniversário e um dia maravilhoso!',
  msg_confirmacao     text not null default 'Olá [NOME]! ✨ Confirmamos seu horário na Emily Matos hoje às [HORA]. Até logo!',
  dizimo_percentual   numeric(5,2) not null default 10 check (dizimo_percentual between 0 and 100),
  fuso_horario        text not null default 'America/Sao_Paulo',
  moeda               char(3) not null default 'BRL',
  updated_at          timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Clientes do estúdio (prontuário)
-- -----------------------------------------------------------------------------
create table if not exists public.clientes (
  id               uuid primary key default gen_random_uuid(),
  brand_id         uuid not null references public.brand_settings(id) on delete cascade,
  nome             text not null check (length(trim(nome)) > 0),
  telefone         text,                       -- como digitado: "(73) 99999-9999"
  -- Só dígitos com DDI, para links wa.me e (no futuro) mensagens pelo bot.
  whatsapp         text generated always as (
                     case
                       when telefone is null or regexp_replace(telefone, '\D', '', 'g') = '' then null
                       when regexp_replace(telefone, '\D', '', 'g') ~ '^55\d{10,11}$' then regexp_replace(telefone, '\D', '', 'g')
                       else '55' || regexp_replace(telefone, '\D', '', 'g')
                     end
                   ) stored,
  data_nascimento  date,
  observacoes      text not null default '',   -- alergias, preferências de cílios/sobrancelha…
  arquivado_em     timestamptz,                -- "excluir" sem perder o histórico financeiro
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists clientes_brand_nome_idx on public.clientes (brand_id, lower(nome));
create index if not exists clientes_brand_aniver_idx
  on public.clientes (brand_id, (extract(month from data_nascimento)))
  where data_nascimento is not null and arquivado_em is null;
create index if not exists clientes_whatsapp_idx on public.clientes (brand_id, whatsapp);

-- -----------------------------------------------------------------------------
-- Catálogo: serviços, produtos e campanhas (combos)
-- -----------------------------------------------------------------------------
create table if not exists public.servicos (
  id                   uuid primary key default gen_random_uuid(),
  brand_id             uuid not null references public.brand_settings(id) on delete cascade,
  tipo                 text not null default 'servico' check (tipo in ('servico', 'produto', 'campanha')),
  nome                 text not null check (length(trim(nome)) > 0),
  preco                numeric(12,2) not null default 0 check (preco >= 0),
  custo                numeric(12,2) not null default 0 check (custo >= 0),
  duracao_min          integer check (duracao_min is null or duracao_min between 5 and 600),  -- serviços
  estoque              integer check (estoque is null or estoque >= 0),                      -- produtos
  mensagem_marketing   text,                                                                 -- campanhas
  ativo                boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint servicos_campos_por_tipo check (
    (tipo = 'produto' or estoque is null) and
    (tipo = 'campanha' or mensagem_marketing is null)
  )
);
create index if not exists servicos_brand_tipo_idx on public.servicos (brand_id, tipo, lower(nome));

-- Itens de cada campanha (antes: nomes separados por vírgula, que quebravam ao renomear).
create table if not exists public.campanha_itens (
  campanha_id  uuid not null references public.servicos(id) on delete cascade,
  servico_id   uuid not null references public.servicos(id) on delete cascade,
  primary key (campanha_id, servico_id),
  check (campanha_id <> servico_id)
);

-- -----------------------------------------------------------------------------
-- Agenda
-- -----------------------------------------------------------------------------
create table if not exists public.agendamentos (
  id            uuid primary key default gen_random_uuid(),
  brand_id      uuid not null references public.brand_settings(id) on delete cascade,
  cliente_id    uuid not null references public.clientes(id) on delete restrict,
  servico_id    uuid references public.servicos(id) on delete set null,
  inicio        timestamptz not null,
  duracao_min   integer not null default 60 check (duracao_min between 5 and 600),
  -- Preço combinado (cópia do catálogo no agendamento; pode ter desconto).
  valor         numeric(12,2) not null default 0 check (valor >= 0),
  status        text not null default 'confirmado'
                check (status in ('agendado', 'confirmado', 'concluido', 'cancelado', 'faltou')),
  observacoes   text not null default '',
  concluido_em  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((status = 'concluido') = (concluido_em is not null))
);
create index if not exists agendamentos_brand_inicio_idx on public.agendamentos (brand_id, inicio);
create index if not exists agendamentos_cliente_idx on public.agendamentos (cliente_id, inicio desc);

-- -----------------------------------------------------------------------------
-- Financeiro do estúdio (receitas e despesas)
-- -----------------------------------------------------------------------------
create table if not exists public.lancamentos (
  id               uuid primary key default gen_random_uuid(),
  brand_id         uuid not null references public.brand_settings(id) on delete cascade,
  tipo             text not null check (tipo in ('receita', 'despesa')),
  categoria        text not null default 'servico',   -- servico | produto | aluguel | material | marketing | outros…
  descricao        text not null check (length(trim(descricao)) > 0),
  valor            numeric(12,2) not null check (valor >= 0),
  custo            numeric(12,2) not null default 0 check (custo >= 0),  -- custo de material da receita
  data             date not null default (now() at time zone 'America/Sao_Paulo')::date,
  cliente_id       uuid references public.clientes(id) on delete set null,
  servico_id       uuid references public.servicos(id) on delete set null,
  -- Vínculo 1:1 com o atendimento: reverter/excluir apaga SÓ este lançamento
  -- (antes era apagado por "descrição parecida", o que podia levar outros junto).
  agendamento_id   uuid unique references public.agendamentos(id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (tipo = 'receita' or custo = 0)
);
create index if not exists lancamentos_brand_data_idx on public.lancamentos (brand_id, data desc);
create index if not exists lancamentos_cliente_idx on public.lancamentos (cliente_id) where cliente_id is not null;

-- -----------------------------------------------------------------------------
-- Capital pessoal da Emily (separado do caixa do estúdio)
-- -----------------------------------------------------------------------------
create table if not exists public.pro_labore (
  brand_id     uuid not null references public.brand_settings(id) on delete cascade,
  competencia  date not null check (extract(day from competencia) = 1),  -- 1º dia do mês
  valor        numeric(12,2) not null check (valor >= 0),
  updated_at   timestamptz not null default now(),
  primary key (brand_id, competencia)
);

create table if not exists public.despesas_pessoais (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references public.brand_settings(id) on delete cascade,
  descricao   text not null check (length(trim(descricao)) > 0),
  valor       numeric(12,2) not null check (valor >= 0),
  categoria   text not null default 'Pessoal'
              check (categoria in ('Pessoal', 'Saúde/Beleza', 'Lazer', 'Casa', 'Metas')),
  data        date not null default (now() at time zone 'America/Sao_Paulo')::date,
  meta_deposito_id uuid,   -- preenchido quando a despesa é um depósito em meta (FK abaixo)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists despesas_pessoais_brand_data_idx on public.despesas_pessoais (brand_id, data desc);

-- "Caixinhas": metas de poupança.
create table if not exists public.metas (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references public.brand_settings(id) on delete cascade,
  nome        text not null check (length(trim(nome)) > 0),
  objetivo    numeric(12,2) not null check (objetivo > 0),
  icone       text not null default 'PiggyBank',
  concluida_em timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Cada depósito é um registro (antes, editar a caixinha sobrescrevia o saldo e lançava
-- o valor inteiro de novo como despesa, contando em dobro).
create table if not exists public.meta_depositos (
  id         uuid primary key default gen_random_uuid(),
  meta_id    uuid not null references public.metas(id) on delete cascade,
  valor      numeric(12,2) not null check (valor <> 0),  -- negativo = retirada
  data       date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now()
);
create index if not exists meta_depositos_meta_idx on public.meta_depositos (meta_id, data desc);

do $$ begin
  alter table public.despesas_pessoais
    add constraint despesas_pessoais_meta_deposito_fk
    foreign key (meta_deposito_id) references public.meta_depositos(id) on delete cascade;
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Triggers de updated_at
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['studio_config','clientes','servicos','agendamentos','lancamentos',
                           'pro_labore','despesas_pessoais','metas'] loop
    execute format('drop trigger if exists %I_updated_at on public.%I', t, t);
    execute format('create trigger %I_updated_at before update on public.%I
                    for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Visões de negócio (security_invoker: respeitam a RLS de quem consulta)
-- -----------------------------------------------------------------------------

-- Cliente + total consumido, último atendimento, aniversário no mês e VIP.
create or replace view public.clientes_resumo
with (security_invoker = true) as
select
  c.*,
  coalesce(r.total_gasto, 0)            as total_gasto,
  coalesce(r.qtd_atendimentos, 0)       as qtd_atendimentos,
  r.ultimo_atendimento,
  (c.data_nascimento is not null and
   extract(month from c.data_nascimento) =
   extract(month from (now() at time zone coalesce(cfg.fuso_horario, 'America/Sao_Paulo'))))
                                         as aniversario_no_mes,
  (coalesce(r.total_gasto, 0) >= coalesce(cfg.vip_limite, 500)) as vip
from public.clientes c
left join public.studio_config cfg on cfg.brand_id = c.brand_id
left join lateral (
  select sum(l.valor) as total_gasto,
         count(*) filter (where l.agendamento_id is not null) as qtd_atendimentos,
         max(l.data) as ultimo_atendimento
  from public.lancamentos l
  where l.cliente_id = c.id and l.tipo = 'receita'
) r on true;

-- Resumo financeiro por mês (bruto, custos de material, despesas e lucro real).
create or replace view public.financeiro_mensal
with (security_invoker = true) as
select
  brand_id,
  date_trunc('month', data)::date                                        as competencia,
  sum(valor) filter (where tipo = 'receita')                             as receitas,
  sum(custo) filter (where tipo = 'receita')                             as custos_material,
  sum(valor) filter (where tipo = 'despesa')                             as despesas,
  coalesce(sum(valor) filter (where tipo = 'receita'), 0)
    - coalesce(sum(custo) filter (where tipo = 'receita'), 0)
    - coalesce(sum(valor) filter (where tipo = 'despesa'), 0)            as lucro
from public.lancamentos
group by brand_id, date_trunc('month', data);

-- Saldo de cada meta.
create or replace view public.metas_saldo
with (security_invoker = true) as
select m.*, coalesce(sum(d.valor), 0) as guardado,
       least(100, round(100 * coalesce(sum(d.valor), 0) / m.objetivo))::int as progresso
from public.metas m
left join public.meta_depositos d on d.meta_id = m.id
group by m.id;

-- -----------------------------------------------------------------------------
-- Operações atômicas (antes eram 2 chamadas soltas do navegador: se a 2ª falhasse,
-- o financeiro e a agenda ficavam inconsistentes)
-- -----------------------------------------------------------------------------

-- Finaliza o atendimento e lança a receita, numa transação só.
-- p_custo: custo de material deste atendimento; null = usa o custo cadastrado no serviço.
create or replace function public.finalizar_agendamento(p_agendamento uuid, p_custo numeric default null)
returns public.lancamentos
language plpgsql as $$
declare a public.agendamentos; s public.servicos; l public.lancamentos;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then raise exception 'agendamento % não existe', p_agendamento; end if;
  if a.status = 'concluido' then
    select * into l from public.lancamentos where agendamento_id = a.id;
    return l;  -- idempotente: finalizar 2x não duplica a receita
  end if;
  select * into s from public.servicos where id = a.servico_id;
  update public.agendamentos set status = 'concluido', concluido_em = now() where id = a.id;
  insert into public.lancamentos (brand_id, tipo, categoria, descricao, valor, custo, data,
                                  cliente_id, servico_id, agendamento_id)
  values (a.brand_id, 'receita', coalesce(s.tipo, 'servico'),
          'Atendimento: ' || coalesce(s.nome, 'Serviço'), a.valor,
          greatest(coalesce(p_custo, s.custo, 0), 0),
          (now() at time zone 'America/Sao_Paulo')::date,
          a.cliente_id, a.servico_id, a.id)
  returning * into l;
  return l;
end $$;

-- Volta para "confirmado" e remove SÓ a receita desse atendimento.
create or replace function public.reverter_agendamento(p_agendamento uuid)
returns void
language plpgsql as $$
begin
  delete from public.lancamentos where agendamento_id = p_agendamento;
  update public.agendamentos set status = 'confirmado', concluido_em = null
  where id = p_agendamento and status = 'concluido';
end $$;

-- Depósito em meta: registra o depósito e a saída no capital pessoal juntos.
create or replace function public.depositar_meta(p_meta uuid, p_valor numeric)
returns public.meta_depositos
language plpgsql as $$
declare m public.metas; d public.meta_depositos;
begin
  if p_valor is null or p_valor = 0 then raise exception 'valor do depósito inválido'; end if;
  select * into m from public.metas where id = p_meta;
  if not found then raise exception 'meta % não existe', p_meta; end if;
  insert into public.meta_depositos (meta_id, valor) values (p_meta, p_valor) returning * into d;
  if p_valor > 0 then
    insert into public.despesas_pessoais (brand_id, descricao, valor, categoria, meta_deposito_id)
    values (m.brand_id, 'Depósito: ' || m.nome, p_valor, 'Metas', d.id);
  end if;
  return d;
end $$;

-- -----------------------------------------------------------------------------
-- Segurança: RLS ligado e sem policies (padrão do projeto); funções só para o backend.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['studio_config','clientes','servicos','campanha_itens','agendamentos',
                           'lancamentos','pro_labore','despesas_pessoais','metas','meta_depositos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke all on public.clientes_resumo, public.financeiro_mensal, public.metas_saldo from anon, authenticated;
revoke execute on function public.finalizar_agendamento(uuid, numeric),
                          public.reverter_agendamento(uuid),
                          public.depositar_meta(uuid, numeric)
  from public, anon, authenticated;
grant execute on function public.finalizar_agendamento(uuid, numeric),
                         public.reverter_agendamento(uuid),
                         public.depositar_meta(uuid, numeric)
  to service_role;

-- Configuração inicial para a(s) marca(s) existente(s).
insert into public.studio_config (brand_id)
select id from public.brand_settings
on conflict (brand_id) do nothing;
