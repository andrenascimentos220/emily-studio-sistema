-- PARTE A: aditiva, compatível com o código que está no ar hoje.
set local lock_timeout = '5s';

alter table public.agendamentos
  add column if not exists encaixe boolean not null default false,
  add column if not exists chave_reserva uuid;
comment on column public.agendamentos.encaixe is 'A dona do estúdio confirmou que este atendimento pode dividir o horário com outro.';
comment on column public.agendamentos.chave_reserva is 'Chave aleatória criada no navegador: reenviar a mesma reserva não cria outra.';

create unique index if not exists agendamentos_chave_reserva_idx
  on public.agendamentos (brand_id, chave_reserva)
  where chave_reserva is not null and status not in ('cancelado', 'faltou');

-- Ganhou p_chave: a versão antiga sai na mesma transação (duas versões confundiriam a API).
drop function if exists public.agendar_pela_vitrine(uuid, uuid, timestamptz, text, text, date, text, text);
create or replace function public.agendar_pela_vitrine(
  p_brand uuid,
  p_servico uuid,
  p_inicio timestamptz,
  p_nome text,
  p_telefone text,
  p_nascimento date default null,
  p_alergias text default '',
  p_observacoes text default '',
  p_chave uuid default null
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
  -- Vazio ou negativa ("Nenhuma", "não tenho"): não é uma alergia informada.
  c_sem_alergia constant text := '^(nenhuma?( alergia)?|n[aã]o( tenho| possuo)?( nenhuma)?( alergias?)?|sem alergias?|nada|n/a|-+)?[ .!]*$';
begin
  -- Uma reserva por vez por estúdio: a 2ª cliente no mesmo horário só verifica depois
  -- que a 1ª gravou (sem overbooking, mesmo com cliques simultâneos).
  perform pg_advisory_xact_lock(hashtextextended('agenda:' || p_brand::text, 0));

  -- Reenvio da MESMA reserva (a resposta se perdeu na rede): devolve a que já foi gravada.
  if p_chave is not null then
    select * into a from public.agendamentos
    where brand_id = p_brand and chave_reserva = p_chave and servico_id = p_servico and inicio = p_inicio
      and status not in ('cancelado', 'faltou');
    if found then
      select * into c from public.clientes where id = a.cliente_id;
      return jsonb_build_object(
        'agendamento_id', a.id, 'cliente_id', c.id, 'cliente_nova', false, 'cliente_nome', c.nome,
        'whatsapp', c.whatsapp, 'valor', a.valor, 'inicio', a.inicio,
        'fim', a.inicio + make_interval(mins => a.duracao_min), 'alergias', c.alergias,
        'repetida', true, 'ja_avisado', a.notificado_em is not null
      );
    end if;
  end if;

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

  -- Cliente pelo WhatsApp normalizado: reaproveita (completando só o que falta na ficha) ou cria.
  select * into c from public.clientes where brand_id = p_brand and whatsapp = v_whatsapp for update;
  if found then
    select count(*) into v_pendentes from public.agendamentos
    where cliente_id = c.id and origem = 'vitrine' and status in ('agendado', 'confirmado') and inicio > now();
    if v_pendentes >= 3 then raise exception 'LIMITE_AGENDAMENTOS'; end if;
    update public.clientes set
      -- Reserva sem login nunca troca uma alergia já registrada; só completa ficha vazia ou "Nenhuma".
      alergias = case
        when v_alergias <> '' and lower(trim(coalesce(alergias, ''))) ~ c_sem_alergia then v_alergias
        else alergias
      end,
      data_nascimento = coalesce(data_nascimento, p_nascimento),
      arquivado_em = null
    where id = c.id
    returning * into c;
  else
    insert into public.clientes (brand_id, nome, telefone, data_nascimento, alergias)
    values (p_brand, trim(p_nome), left(trim(p_telefone), 30), p_nascimento, v_alergias)
    returning * into c;
    v_nova := true;
  end if;

  insert into public.agendamentos (brand_id, cliente_id, servico_id, inicio, duracao_min, valor, status, origem, alergias, observacoes, chave_reserva)
  values (p_brand, c.id, s.id, p_inicio, coalesce(s.duracao_min, 60), s.preco, 'agendado', 'vitrine', v_alergias, v_obs, p_chave)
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
    'alergias', c.alergias,
    'repetida', false,
    'ja_avisado', false
  );
end $$;

revoke execute on function public.agendar_pela_vitrine(uuid, uuid, timestamptz, text, text, date, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.agendar_pela_vitrine(uuid, uuid, timestamptz, text, text, date, text, text, uuid)
  to service_role;

-- Mesma assinatura: as permissões atuais continuam valendo.
create or replace function public.finalizar_agendamento(p_agendamento uuid, p_custo numeric default null)
returns public.lancamentos
language plpgsql as $$
declare a public.agendamentos; s public.servicos; l public.lancamentos; v_fuso text;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then raise exception 'agendamento % não existe', p_agendamento; end if;
  if a.status = 'concluido' then
    select * into l from public.lancamentos where agendamento_id = a.id;
    return l;  -- idempotente: finalizar 2x não duplica a receita
  end if;
  if a.status not in ('agendado', 'confirmado') then
    raise exception 'ATENDIMENTO_NAO_ATIVO' using errcode = 'AG002';  -- cancelado ou falta não lança receita
  end if;
  select coalesce(max(fuso_horario), 'America/Bahia') into v_fuso from public.studio_config where brand_id = a.brand_id;
  select * into s from public.servicos where id = a.servico_id;
  update public.agendamentos set status = 'concluido', concluido_em = now() where id = a.id;
  insert into public.lancamentos (brand_id, tipo, categoria, descricao, valor, custo, data,
                                  cliente_id, servico_id, agendamento_id)
  values (a.brand_id, 'receita', coalesce(s.tipo, 'servico'),
          'Atendimento: ' || coalesce(s.nome, 'Serviço'), a.valor,
          greatest(coalesce(p_custo, s.custo, 0), 0),
          -- Dia do atendimento (decisão 1); nunca no futuro, se finalizar adiantado.
          least((a.inicio at time zone v_fuso)::date, (now() at time zone v_fuso)::date),
          a.cliente_id, a.servico_id, a.id)
  returning * into l;
  return l;
end $$;

notify pgrst, 'reload schema';
