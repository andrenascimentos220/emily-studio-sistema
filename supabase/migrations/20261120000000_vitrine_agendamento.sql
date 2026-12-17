-- =============================================================================
-- Vitrine editável + agendamento automático pela vitrine (/studio)
--   * studio_config: textos, foto de destaque, tema, dias/horários de atendimento,
--     almoço, antecedência mínima, granularidade dos horários e janela de agendamento
--   * servicos: foto, descrição detalhada e seção de cursos (tipo 'curso')
--   * clientes: alergias/sensibilidades e WhatsApp único por marca (sem duplicatas)
--   * agendamentos: origem (painel/vitrine), alergias informadas e status da notificação
--   * agendar_pela_vitrine(): agendamento ATÔMICO (trava por marca, sem overbooking),
--     revalida as regras de horário e reaproveita a cliente pelo WhatsApp normalizado
-- Convenções mantidas: RLS ligado e sem policies; só o backend (service_role) executa.
-- Idempotente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Configuração da vitrine e dos horários
-- -----------------------------------------------------------------------------
alter table public.studio_config
  add column if not exists vitrine_topo_titulo text not null default 'Beleza & bem-estar',
  add column if not exists vitrine_topo_texto text not null default '',
  add column if not exists vitrine_rodape text not null default '',
  add column if not exists vitrine_foto text not null default '/images/studio/emily-retrato.jpeg',
  add column if not exists vitrine_tema text not null default 'grafite-rosa',
  add column if not exists dias_atendimento smallint[] not null default '{1,2,3,4,5,6}', -- 0 = domingo … 6 = sábado
  add column if not exists hora_inicio time not null default '09:00',
  add column if not exists hora_fim time not null default '18:00',
  add column if not exists almoco_inicio time default '12:00',
  add column if not exists almoco_fim time default '13:00',
  add column if not exists antecedencia_min_horas integer not null default 2,
  add column if not exists intervalo_horarios_min integer not null default 30,
  add column if not exists janela_dias integer not null default 30,
  add column if not exists whatsapp_notificacao text; -- vazio = telefone de contato do Kit da marca

do $$ begin
  alter table public.studio_config add constraint studio_config_vitrine_ck check (
    length(vitrine_topo_titulo) <= 80 and length(vitrine_topo_texto) <= 600 and length(vitrine_rodape) <= 600
    and length(vitrine_foto) <= 500
    and vitrine_tema in ('grafite-rosa', 'noir-dourado', 'vinho-rose')
    and dias_atendimento <@ array[0,1,2,3,4,5,6]::smallint[]
    and hora_fim > hora_inicio
    and ((almoco_inicio is null and almoco_fim is null)
         or (almoco_inicio is not null and almoco_fim is not null and almoco_fim > almoco_inicio
             and almoco_inicio >= hora_inicio and almoco_fim <= hora_fim))
    and antecedencia_min_horas between 0 and 168
    and intervalo_horarios_min in (10, 15, 20, 30, 45, 60)
    and janela_dias between 1 and 180
    and (whatsapp_notificacao is null or whatsapp_notificacao ~ '^\d{12,13}$')
  );
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Catálogo / portfólio: foto, descrição e cursos
-- -----------------------------------------------------------------------------
alter table public.servicos
  add column if not exists imagem_url text,
  add column if not exists descricao text not null default '';

alter table public.servicos drop constraint if exists servicos_tipo_check;
alter table public.servicos add constraint servicos_tipo_check check (tipo in ('servico', 'produto', 'campanha', 'curso'));

do $$ begin
  alter table public.servicos add constraint servicos_portfolio_ck check (
    length(descricao) <= 2000 and (imagem_url is null or length(imagem_url) <= 500)
  );
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Clientes: alergias e WhatsApp único por marca
-- -----------------------------------------------------------------------------
alter table public.clientes add column if not exists alergias text not null default '';
do $$ begin
  alter table public.clientes add constraint clientes_alergias_ck check (length(alergias) <= 500);
exception when duplicate_object then null; end $$;

-- A coluna gerada "whatsapp" já normaliza (só dígitos, com DDI 55): uma cliente por número.
drop index if exists public.clientes_whatsapp_idx;
create unique index if not exists clientes_brand_whatsapp_uniq
  on public.clientes (brand_id, whatsapp) where whatsapp is not null;

-- A visão usa c.*: recria para incluir a coluna nova (create or replace não reordena colunas).
drop view if exists public.clientes_resumo;
create view public.clientes_resumo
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
revoke all on public.clientes_resumo from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Agendamentos: origem, alergias informadas e notificação
-- -----------------------------------------------------------------------------
alter table public.agendamentos
  add column if not exists origem text not null default 'painel',
  add column if not exists alergias text not null default '',
  add column if not exists notificado_em timestamptz,
  add column if not exists notificacao_erro text;
do $$ begin
  alter table public.agendamentos add constraint agendamentos_origem_ck check (origem in ('painel', 'vitrine') and length(alergias) <= 500);
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Agendamento pela vitrine (atômico)
-- Erros (mensagem estável, tratada pelo servidor): CONFIG_AUSENTE, SERVICO_INDISPONIVEL,
-- DADOS_INVALIDOS, TELEFONE_INVALIDO, DIA_FECHADO, FORA_DO_EXPEDIENTE, HORARIO_ALMOCO,
-- ANTECEDENCIA, FORA_DA_JANELA, HORARIO_OCUPADO, LIMITE_AGENDAMENTOS.
-- -----------------------------------------------------------------------------
create or replace function public.agendar_pela_vitrine(
  p_brand uuid,
  p_servico uuid,
  p_inicio timestamptz,
  p_nome text,
  p_telefone text,
  p_nascimento date default null,
  p_alergias text default '',
  p_observacoes text default ''
) returns jsonb
language plpgsql as $$
declare
  cfg public.studio_config;
  s public.servicos;
  c public.clientes;
  a public.agendamentos;
  v_digitos text;
  v_whatsapp text;
  v_fim timestamptz;
  v_local timestamp;
  v_local_fim timestamp;
  v_nova boolean := false;
  v_pendentes integer;
  v_alergias text := left(trim(coalesce(p_alergias, '')), 500);
  v_obs text := left(trim(coalesce(p_observacoes, '')), 1000);
begin
  -- Uma reserva por vez por estúdio: a 2ª cliente no mesmo horário só verifica depois
  -- que a 1ª gravou (sem overbooking, mesmo com cliques simultâneos).
  perform pg_advisory_xact_lock(hashtextextended('agenda:' || p_brand::text, 0));

  select * into cfg from public.studio_config where brand_id = p_brand;
  if not found then raise exception 'CONFIG_AUSENTE'; end if;

  select * into s from public.servicos
  where id = p_servico and brand_id = p_brand and ativo and tipo in ('servico', 'campanha');
  if not found then raise exception 'SERVICO_INDISPONIVEL'; end if;

  if length(trim(coalesce(p_nome, ''))) < 2 or length(trim(p_nome)) > 120 then
    raise exception 'DADOS_INVALIDOS';
  end if;
  if p_nascimento is not null and (p_nascimento > current_date or p_nascimento < date '1900-01-01') then
    raise exception 'DADOS_INVALIDOS';
  end if;

  -- Mesma normalização da coluna gerada clientes.whatsapp.
  v_digitos := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(v_digitos) < 10 or length(v_digitos) > 13 then raise exception 'TELEFONE_INVALIDO'; end if;
  v_whatsapp := case when v_digitos ~ '^55\d{10,11}$' then v_digitos else '55' || v_digitos end;
  if v_whatsapp !~ '^55\d{10,11}$' then raise exception 'TELEFONE_INVALIDO'; end if;

  -- Regras de horário (no fuso do estúdio). Antecedência e janela primeiro: são as
  -- mensagens mais úteis para a cliente.
  if p_inicio < now() + make_interval(hours => cfg.antecedencia_min_horas) then raise exception 'ANTECEDENCIA'; end if;
  if p_inicio > now() + make_interval(days => cfg.janela_dias) then raise exception 'FORA_DA_JANELA'; end if;
  v_fim := p_inicio + make_interval(mins => coalesce(s.duracao_min, 60));
  v_local := p_inicio at time zone cfg.fuso_horario;
  v_local_fim := v_fim at time zone cfg.fuso_horario;
  if not (extract(dow from v_local)::smallint = any (cfg.dias_atendimento)) then raise exception 'DIA_FECHADO'; end if;
  if v_local_fim::date <> v_local::date or v_local::time < cfg.hora_inicio or v_local_fim::time > cfg.hora_fim then
    raise exception 'FORA_DO_EXPEDIENTE';
  end if;
  if cfg.almoco_inicio is not null and v_local::time < cfg.almoco_fim and v_local_fim::time > cfg.almoco_inicio then
    raise exception 'HORARIO_ALMOCO';
  end if;

  -- Conflito com qualquer atendimento ativo no intervalo [inicio, inicio + duração).
  if exists (
    select 1 from public.agendamentos ag
    where ag.brand_id = p_brand
      and ag.status not in ('cancelado', 'faltou')
      and ag.inicio < v_fim
      and ag.inicio + make_interval(mins => ag.duracao_min) > p_inicio
  ) then
    raise exception 'HORARIO_OCUPADO';
  end if;

  -- Cliente pelo WhatsApp normalizado: reaproveita (atualizando o que veio preenchido) ou cria.
  select * into c from public.clientes where brand_id = p_brand and whatsapp = v_whatsapp for update;
  if found then
    select count(*) into v_pendentes from public.agendamentos
    where cliente_id = c.id and origem = 'vitrine' and status in ('agendado', 'confirmado') and inicio > now();
    if v_pendentes >= 3 then raise exception 'LIMITE_AGENDAMENTOS'; end if;
    update public.clientes set
      alergias = case when v_alergias <> '' then v_alergias else alergias end,
      data_nascimento = coalesce(p_nascimento, data_nascimento),
      arquivado_em = null
    where id = c.id
    returning * into c;
  else
    insert into public.clientes (brand_id, nome, telefone, data_nascimento, alergias)
    values (p_brand, trim(p_nome), left(trim(p_telefone), 30), p_nascimento, v_alergias)
    returning * into c;
    v_nova := true;
  end if;

  insert into public.agendamentos (brand_id, cliente_id, servico_id, inicio, duracao_min, valor, status, origem, alergias, observacoes)
  values (p_brand, c.id, s.id, p_inicio, coalesce(s.duracao_min, 60), s.preco, 'agendado', 'vitrine', v_alergias, v_obs)
  returning * into a;

  return jsonb_build_object(
    'agendamento_id', a.id,
    'cliente_id', c.id,
    'cliente_nova', v_nova,
    'cliente_nome', c.nome,
    'whatsapp', c.whatsapp,
    'servico', s.nome,
    'valor', s.preco,
    'inicio', a.inicio,
    'fim', v_fim,
    'alergias', c.alergias
  );
end $$;

revoke execute on function public.agendar_pela_vitrine(uuid, uuid, timestamptz, text, text, date, text, text)
  from public, anon, authenticated;
grant execute on function public.agendar_pela_vitrine(uuid, uuid, timestamptz, text, text, date, text, text)
  to service_role;
