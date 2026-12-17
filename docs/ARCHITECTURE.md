# Arquitetura

Uma aplicação Next.js na Vercel, um projeto Supabase e três serviços externos: Meta Cloud API, OpenAI e os
serviços de push da Apple e do Google. Não há fila nem worker separado: o trabalho demorado do webhook roda
depois da resposta, com `after()`.

## Visão geral

```mermaid
flowchart LR
  cliente([Cliente]) -->|agenda| vitrine["Vitrine<br/>/studio"]
  dona([Dona do estúdio]) -->|opera| painel["Painel PWA<br/>/dashboard"]
  dona <-->|texto, áudio, foto| meta["Meta Cloud API"]

  subgraph vercel["Next.js na Vercel"]
    vitrine
    painel
    webhook["Webhook<br/>/api/whatsapp"]
    artes["Artes<br/>sharp + Takumi"]
    push["Web Push<br/>VAPID"]
  end

  meta <-->|mensagens e statuses| webhook
  webhook -->|Whisper, GPT com JSON schema| openai["OpenAI"]
  webhook --> artes
  vitrine --> supabase[("Supabase<br/>Postgres, Auth, Storage")]
  painel --> supabase
  webhook --> supabase
  artes --> supabase
  vitrine -->|novo agendamento| push
  vitrine -->|novo agendamento| meta
  push -->|Apple e Google| dona
```

## Agendamento pela vitrine

```mermaid
sequenceDiagram
  actor C as Cliente
  participant V as Vitrine
  participant DB as Postgres
  participant M as Meta
  participant P as Web Push
  actor D as Dona
  C->>V: escolhe serviço, dia e hora
  V->>DB: RPC de agendamento (trava e confere sobreposição)
  alt horário ocupado
    DB-->>C: horário indisponível, escolha outro
  else livre
    DB-->>C: agendamento registrado
    par canais independentes
      V->>M: template aprovado ou mensagem com botões
      M-->>V: statuses (entregue, lido ou falha 131047)
    and
      V->>P: notificação
      P-->>D: aviso no celular
    end
  end
```

A falha de um canal não afeta o outro nem o agendamento. O estado real da entrega fica no próprio
agendamento, e o painel mostra quando um aviso não chegou.

## Mensagem no WhatsApp

```mermaid
flowchart TD
  m["Mensagem recebida"] --> a{"Assinatura da Meta<br/>confere?"}
  a -->|não| x["Recusa"]
  a -->|sim| b["Responde 200 e segue em after()"]
  b --> c{"Número autorizado?"}
  c -->|não| y["Ignora: sem resposta,<br/>sem baixar mídia"]
  c -->|sim| d["Idempotência por message_id<br/>e lote de mensagens seguidas"]
  d --> e{"É agenda?"}
  e -->|regras resolvem| f["Executa na agenda"]
  e -->|ambíguo| g["GPT classifica e<br/>informa a confiança"]
  g -->|alta| f
  g -->|baixa| h["Pergunta"]
  e -->|é post| i["GPT devolve ações estruturadas"]
  i --> j["Código aplica, sharp trata a foto,<br/>Takumi compõe"]
  j --> k["Aprovação da arte,<br/>depois da legenda"]
```

## Onde cada decisão mora

| Assunto | Arquivos |
|---|---|
| Sessão e autorização | `proxy.ts` (triagem), `lib/auth/session.ts` (verificação real) |
| Horários livres e reserva | `lib/data/public/agendamento.ts`, `lib/agenda/`, RPC em `supabase/migrations/` |
| Assinatura e lista de números | `lib/whatsapp/assinatura.ts`, `lib/whatsapp/acesso.ts` |
| Aviso ao estúdio e erro 131047 | `lib/data/public/aviso-estudio.ts`, `lib/whatsapp/aviso-template.ts` |
| Conversa e aprovação | `lib/flow/pipeline.ts`, `lib/flow/actions/` |
| Direção de arte e composição | `lib/design/kit.ts`, `lib/render/editorial/` |
| Push | `lib/push/`, `public/sw.js` |

## Dados e segurança

- **Estúdio = `brand_id`.** Vem da sessão ou do resolvedor público, nunca do navegador.
- **RLS ligada e sem policy.** As chaves públicas não leem nenhuma tabela. O servidor usa a service role depois
  de `requireStudio()`.
- **Fotos de clientes em bucket privado.** Os registros guardam só a referência; o servidor lê os bytes com a service
  role (`lib/storage/foto-privada.ts`). Nenhum fluxo entrega essas fotos por URL.
- **Configurações em JSON no Storage privado.** Folgas, galeria e memória do bot ficam no bucket `config`.
  Uma falha de leitura interrompe a gravação, para nunca sobrescrever dados com uma lista vazia.
- **Vitrine em cache** (`"use cache"` com tag), renovada a cada edição no painel.
- **Cabeçalhos** em `next.config.ts`: sem iframe, sem `sniff` e com permissões do navegador restritas.

## Limites atuais

- O resolvedor público ainda assume um único estúdio.
- O limite de tentativas do agendamento é por instância, não global.
- O lote de mensagens vive na memória do processo; entre instâncias, só a idempotência protege.
