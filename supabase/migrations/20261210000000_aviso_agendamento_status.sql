-- Estado REAL do aviso de novo agendamento enviado à dona do estúdio.
-- A Meta responde 200 + wamid ao aceitar a mensagem, mas a entrega pode falhar depois
-- (ex.: 131047 = janela de 24 h fechada). O resultado chega no webhook (statuses) e é
-- casado pelo wamid. Só colunas novas e opcionais: nenhuma linha existente é alterada.

alter table public.agendamentos
  add column if not exists notificacao_wamid text,
  add column if not exists notificacao_status text
    check (notificacao_status is null or notificacao_status in ('aceito', 'entregue', 'lido', 'falhou')),
  add column if not exists notificacao_via text
    check (notificacao_via is null or notificacao_via in ('template', 'interativo'));

create index if not exists agendamentos_notificacao_wamid_idx
  on public.agendamentos (notificacao_wamid)
  where notificacao_wamid is not null;
