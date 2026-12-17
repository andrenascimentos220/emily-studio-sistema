import type { Metadata } from "next";
import { Suspense } from "react";
import { Contato, dadosLegais, PaginaLegal, SecaoLegal } from "@/components/vitrine/pagina-legal";
import { getVitrine } from "@/lib/data/public/vitrine";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";

// Política de Privacidade (LGPD) da vitrine pública. White-label: nome, local e contato do
// estúdio vêm da configuração. Descreve o que o agendamento online REALMENTE coleta
// (components/vitrine/agendar.tsx + lib/data/public/agendamento.ts) — mude os dois juntos.

export async function generateMetadata(): Promise<Metadata> {
  const v = await getVitrine();
  const nome = v?.nomeMarca || MARCA_NEUTRA.nome;
  return { title: `Política de Privacidade · ${nome}`, description: `Como ${nome} trata os seus dados pessoais no agendamento online.` };
}

export default function PrivacidadePage() {
  return (
    <Suspense>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const v = await getVitrine();
  const d = dadosLegais(v);
  return (
    <PaginaLegal
      v={v}
      titulo="Política de Privacidade"
      resumo={`Usamos o mínimo de dados para confirmar e cuidar do seu atendimento. Nada de rastreamento, nada de venda de dados. Esta política segue a Lei Geral de Proteção de Dados (Lei 13.709/2018).`}
    >
      <SecaoLegal titulo="Quem cuida dos seus dados">
        <p>
          <strong>{d.nome}</strong>
          {d.local ? ` (${d.local})` : ""} é a responsável (controladora) pelos dados informados no agendamento online. Para qualquer
          dúvida ou pedido sobre os seus dados, fale direto com o estúdio por <Contato d={d} />.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Quais dados coletamos e por quê">
        <ul>
          <li>
            <strong>Nome e WhatsApp (obrigatórios):</strong> apenas para confirmar, lembrar e gerenciar o seu agendamento (remarcar ou
            cancelar).
          </li>
          <li>
            <strong>Data de nascimento (opcional):</strong> para manter a sua ficha de cliente atualizada.
          </li>
          <li>
            <strong>Alergias ou sensibilidades (opcional):</strong> exclusivamente para a sua segurança no procedimento. É um dado de
            saúde: só é usado pelo estúdio no seu atendimento e nunca é compartilhado para outra finalidade.
          </li>
          <li>
            <strong>Observações (opcional):</strong> preferências que você quiser contar para o atendimento.
          </li>
        </ul>
        <p>
          Também guardamos o procedimento, a data, o horário e o valor do agendamento. Não pedimos CPF, endereço, e-mail nem dados de
          cartão.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Cookies e rastreamento">
        <p>
          A vitrine <strong>não usa cookies de publicidade nem ferramentas de rastreamento de terceiros</strong> (como Google Analytics
          ou Meta Pixel). Usamos apenas cookies técnicos essenciais, como o de login do painel do estúdio, necessários para o site
          funcionar com segurança.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Com quem os dados são compartilhados">
        <p>
          Os seus dados não são vendidos nem cedidos para marketing de terceiros. Eles ficam guardados em provedores de tecnologia
          (hospedagem e banco de dados) contratados para operar a agenda, e o aviso do seu agendamento chega ao estúdio pela API oficial
          do WhatsApp. Esses provedores só tratam os dados para prestar o serviço, com medidas de segurança adequadas.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Por quanto tempo guardamos">
        <p>
          Enquanto você for cliente do estúdio, para manter o histórico dos seus atendimentos, e pelo prazo que a lei exigir para
          registros financeiros. Depois disso, ou quando você pedir, os dados são excluídos ou anonimizados.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Seus direitos e como pedir a exclusão">
        <p>Pela LGPD, você pode a qualquer momento:</p>
        <ul>
          <li>confirmar se tratamos os seus dados e ter acesso a eles;</li>
          <li>corrigir dados incompletos ou desatualizados;</li>
          <li>
            <strong>pedir a exclusão dos seus dados</strong> e revogar o consentimento;
          </li>
          <li>saber com quem os dados foram compartilhados.</li>
        </ul>
        <p>
          Para isso, basta mandar uma mensagem por <Contato d={d} />. Respondemos em até 15 dias. Se a resposta não resolver, você também
          pode procurar a Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </SecaoLegal>
    </PaginaLegal>
  );
}
