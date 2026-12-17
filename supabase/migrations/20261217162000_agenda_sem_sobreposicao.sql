-- PARTE B: a trava. Só depois que o código que envia "encaixe" estiver em produção.
set local lock_timeout = '5s';

create or replace function public.agendamentos_sem_sobreposicao() returns trigger
language plpgsql
set search_path = '' as $$
begin
  if new.status in ('cancelado', 'faltou') then return new; end if;

  -- Só confere quando passa a ocupar um horário novo. Finalizar, reverter, confirmar e anotar o
  -- aviso não passam por aqui, então sobreposições que já existem não atrapalham nada disso.
  if tg_op = 'UPDATE'
     and old.status not in ('cancelado', 'faltou')
     and new.brand_id = old.brand_id
     and new.inicio = old.inicio
     and new.duracao_min <= old.duracao_min
     and new.encaixe = old.encaixe then
    return new;
  end if;

  -- A MESMA trava de agendar_pela_vitrine(): vitrine, bot e painel entram em uma fila só, por estúdio.
  perform pg_advisory_xact_lock(hashtextextended('agenda:' || new.brand_id::text, 0));

  -- Encaixe confirmado pela dona: dispensa a conferência, mas só depois de entrar na fila. Assim uma
  -- reserva simultânea espera por ele e já o enxerga.
  if new.encaixe then return new; end if;

  if exists (
    select 1 from public.agendamentos ag
    where ag.brand_id = new.brand_id
      and ag.id <> new.id
      and ag.status not in ('cancelado', 'faltou')
      and ag.inicio > new.inicio - interval '600 minutes'  -- duração máxima da tabela: usa o índice (brand_id, inicio)
      and ag.inicio < new.inicio + make_interval(mins => new.duracao_min)
      and ag.inicio + make_interval(mins => ag.duracao_min) > new.inicio
  ) then
    raise exception 'HORARIO_OCUPADO' using errcode = 'AG001';
  end if;
  return new;
end $$;

revoke execute on function public.agendamentos_sem_sobreposicao() from public, anon, authenticated;

drop trigger if exists agendamentos_sem_sobreposicao on public.agendamentos;
create trigger agendamentos_sem_sobreposicao
  before insert or update of brand_id, inicio, duracao_min, status, encaixe on public.agendamentos
  for each row execute function public.agendamentos_sem_sobreposicao();
