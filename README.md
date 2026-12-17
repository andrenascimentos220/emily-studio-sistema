# Emily Studio Sistema

Gestão, agendamento online e criação de posts para estúdios de beleza. Em produção no **Emily Matos Studio**,
estúdio de cílios e sobrancelhas em Teixeira de Freitas (BA).

Vitrine no ar: [emily-matos-studio.vercel.app/studio](https://emily-matos-studio.vercel.app/studio)

Este repositório é uma cópia pública do código, sem o histórico de desenvolvimento e sem dados do estúdio. As
fotos da profissional foram trocadas por imagens ilustrativas.

## O que o sistema faz

| Frente | Função |
|---|---|
| **Vitrine pública** (`/studio`) | A cliente vê os serviços, escolhe um horário livre e agenda sem criar conta |
| **Painel** (`/dashboard`) | Agenda, clientes, catálogo, financeiro, metas e editor de fotos. Instala no celular como PWA |
| **Assistente no WhatsApp** | Entende texto e áudio: cria e edita artes para o Instagram, marca, remarca, cancela e bloqueia horários |

As três usam os mesmos dados. Um agendamento feito na vitrine ocupa o horário, aparece no painel e gera um aviso
no celular da dona. Ao finalizar o atendimento, a receita entra no financeiro.

## Decisões de engenharia

Os diagramas dos fluxos estão em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Editor de fotos no aparelho

O retoque de pele roda em **WebGL2**, com shaders próprios, e o **MediaPipe Face Landmarker** monta a máscara do
rosto. A foto é processada no aparelho, sem API paga: o custo por edição é zero.

O Safari do iOS pode derrubar o contexto gráfico quando o app vai para segundo plano, e nem sempre avisa. O
sintoma era confuso: os controles andavam e a foto ficava parada. A foto original, a máscara e os ajustes ficam
fora da GPU; ao detectar a perda, o editor troca o canvas e refaz a imagem no mesmo ponto.
Detalhes em [docs/EDITOR_RETOQUE_ARCH.md](docs/EDITOR_RETOQUE_ARCH.md).

### Avisos que não dependem de um canal só

A Meta Cloud API aceita a mensagem mesmo quando não vai entregá-la. Fora da janela de 24 horas, a falha (erro
`131047`) só aparece depois, em um evento `statuses` do webhook. O sistema guarda o identificador de cada aviso,
acompanha esse status e reenvia por um template aprovado quando há um configurado.

Em paralelo, o painel instalado no iPhone recebe **Web Push** nativo. A falha de um canal não afeta o outro nem o
agendamento, e o painel mostra quando um aviso não chegou.

### Artes geradas pela conversa

O GPT interpreta o pedido e devolve JSON em um schema estrito (Structured Outputs), como "aumentar a logo" ou
"trocar o fundo". Quem valida e aplica é o código: o `sharp` trata a foto e o
[Takumi](https://takumi.kane.tw) compõe a tipografia, sem navegador headless. Renderizar uma nova versão custa
CPU, não crédito de um serviço de templates.

Na agenda, os pedidos comuns são lidos por regras determinísticas. O modelo só entra nas frases ambíguas e, se a
confiança for baixa, o bot pergunta.

### Reserva sem conflito

O horário é conferido de novo dentro de uma função do Postgres, com trava, no momento de gravar. Duas clientes
podem ver o mesmo horário livre; só uma consegue marcar.

## Stack

- **Next.js 16** (App Router, Cache Components), **React 19** e TypeScript
- **Tailwind CSS 4** e Base UI
- **Supabase**: Postgres com RLS, Auth e Storage
- **Meta Cloud API**, com webhook assinado
- **OpenAI**: Whisper, GPT-4o-mini e GPT-4o (análise de fotos)
- **sharp** e **Takumi** para as artes
- **WebGL2** e **MediaPipe** no editor de fotos; MediaPipe também no simulador de cílios
- **Web Push (VAPID)** e service worker
- **Vercel**

## Estrutura

```
app/
  studio/            vitrine pública e agendamento
  dashboard/         painel: agenda, clientes, catálogo, financeiro, retoque, simulador, marca
  api/whatsapp/      webhook da Meta
  actions/           Server Actions
components/          vitrine, painel e componentes de interface
lib/
  agenda/            leitura de comandos, horários e bloqueios
  flow/              conversa do bot: lote de mensagens, etapas, aprovação
  ai/                chamadas à OpenAI com saída estruturada
  design/  render/   direção de arte, tratamento de foto e composição
  photo-editor/      shaders, máscara, histórico e exportação
  data/              acesso ao banco
  whatsapp/  push/   envio, templates, assinatura e notificações
  auth/              sessão e autorização
supabase/migrations/ schema do banco
scripts/             testes e utilitários
```

## Rodando localmente

Requer Node.js 22.18 ou mais novo e um projeto no Supabase. OpenAI e WhatsApp são necessários só para o bot.

```bash
npm install
cp .env.example .env.local     # cada variável está explicada no arquivo
npm run db:migrate             # cria as tabelas (usa SUPABASE_DB_URL)
```

Cadastre a primeira marca no SQL Editor do Supabase:

```sql
insert into public.brand_settings (insta_name, nicho_padrao) values ('seu.estudio', 'lash designer');
```

Crie o acesso ao painel e suba o servidor:

```bash
node scripts/create-studio-user.mjs voce@exemplo.com uma-senha-forte
npm run dev                    # http://localhost:3000
```

O webhook do WhatsApp precisa de um endereço público. Em desenvolvimento, use um túnel e cadastre
`https://<seu-tunel>/api/whatsapp` no painel da Meta com o mesmo `WHATSAPP_VERIFY_TOKEN`.

O `vercel.json` desliga o deploy automático por push. Remova `git.deploymentEnabled` se for publicar a sua cópia.

### Testes

```bash
npm test                       # suíte leve; sem .env.local, pula os testes que usam o Supabase
npx next typegen && npx tsc --noEmit && npm run lint
npm run qa:visual              # renderiza as artes em qa-output/ para revisão
```

Os demais arquivos `scripts/test-*` conversam com serviços reais. Leia o cabeçalho de cada um antes de rodar.

## Segurança e dados pessoais

- O navegador não acessa as tabelas: elas têm RLS sem nenhuma policy, e só o servidor lê e grava.
- Cada página, ação e rota do painel confere a sessão e o papel da usuária no servidor.
- O webhook exige a assinatura da Meta, e o bot só responde a números autorizados.
- Por padrão, os logs não registram o conteúdo das mensagens, e os telefones aparecem mascarados.

## Limites atuais

Há um único estúdio em produção. Os dados já são separados por `brand_id`, mas o resolvedor público ainda assume
um estúdio só, e algumas telas do painel têm o nome dele fixo. Esses pontos precisam mudar antes do segundo
cliente.

## Uso de IA no desenvolvimento

Usei o Claude Code como apoio de engenharia, e boa parte do código foi escrita com ele. Ficaram sob minha
responsabilidade a arquitetura, as regras de negócio, os testes e a depuração em produção, incluindo os problemas
que só apareceram em uso real: o aviso aceito pela Meta que nunca chegava e o editor que congelava no iPhone.

## Autor

**André Nascimento Matos**

O código está aqui para leitura e avaliação. O nome e a logo Emily Matos Studio pertencem ao estúdio.
