import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Contato, dadosLegais, PaginaLegal, SecaoLegal } from "@/components/vitrine/pagina-legal";
import { getVitrine } from "@/lib/data/public/vitrine";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";

// Termos de Uso da vitrine e do agendamento online. White-label: nome, local e contato vêm da
// configuração do estúdio (fallback neutro). Regras de sinal via Pix entram aqui na Fase 2.

export async function generateMetadata(): Promise<Metadata> {
  const v = await getVitrine();
  const nome = v?.nomeMarca || MARCA_NEUTRA.nome;
  return { title: `Termos de Uso · ${nome}`, description: `Regras do agendamento online de ${nome}.` };
}

export default function TermosPage() {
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
    <PaginaLegal v={v} titulo="Termos de Uso" resumo={`Combinados simples para o agendamento online de ${d.nome} funcionar bem para todo mundo.`}>
      <SecaoLegal titulo="Sobre esta vitrine">
        <p>
          Esta página é a vitrine online de <strong>{d.nome}</strong>
          {d.local ? ` (${d.local})` : ""}: apresenta os procedimentos, cursos, valores e horários do estúdio e permite reservar um
          horário. Ao agendar, você concorda com estes termos e com a{" "}
          <Link href="/privacidade" className="font-medium text-[var(--brand-rosa)] underline decoration-[var(--brand-rosa)]/40 underline-offset-4 hover:decoration-[var(--brand-rosa)]">
            Política de Privacidade
          </Link>
          .
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Agendamento">
        <ul>
          <li>O horário fica reservado assim que você confirma e recebe o código do agendamento.</li>
          <li>Informe dados verdadeiros, principalmente o WhatsApp: é por ele que o estúdio confirma e fala com você.</li>
          <li>
            Conte suas <strong>alergias ou sensibilidades</strong> antes do procedimento. Sem essa informação, o estúdio não tem como
            avaliar riscos.
          </li>
          <li>Os valores e a duração exibidos são os vigentes no momento do agendamento e podem mudar para novos agendamentos.</li>
        </ul>
      </SecaoLegal>

      <SecaoLegal titulo="Remarcação, cancelamento e atrasos">
        <p>
          Para remarcar ou cancelar, avise com antecedência por <Contato d={d} />. Atrasos podem reduzir o tempo do atendimento ou exigir
          um novo horário, para não prejudicar a próxima cliente. Se houver cobrança de sinal, as regras de devolução serão informadas
          antes do pagamento.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Resultados e cuidados">
        <p>
          Cada pessoa responde de um jeito aos procedimentos estéticos; o resultado e a durabilidade dependem também dos cuidados
          posteriores indicados pelo estúdio. Fotos da vitrine mostram trabalhos reais e servem de referência, não de garantia.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Conteúdo da vitrine">
        <p>
          Textos, fotos e marca exibidos aqui pertencem a {d.nome} ou foram autorizados por quem aparece neles. Não é permitido copiá-los
          para uso comercial sem autorização.
        </p>
      </SecaoLegal>

      <SecaoLegal titulo="Fale com o estúdio">
        <p>
          Dúvidas sobre estes termos? Fale com a gente por <Contato d={d} />.
        </p>
      </SecaoLegal>
    </PaginaLegal>
  );
}
