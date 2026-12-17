import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { listAgendaDoDia } from "@/lib/data/studio/agenda";
import { listarBloqueiosDoDia } from "@/lib/data/studio/bloqueios";
import { listCatalogo } from "@/lib/data/studio/catalogo";
import { listClientesSimples } from "@/lib/data/studio/clientes";
import { getStudioConfig } from "@/lib/data/studio/config";
import { hojeISO, isDataISO } from "@/lib/studio/format";
import { AgendaView } from "./agenda-view";

export const metadata: Metadata = { title: "Agenda · Painel do estúdio" };

export default function AgendaPage({ searchParams }: PageProps<"/dashboard/agenda">) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Atendimentos" title="Agenda" description="Marque, confirme pelo WhatsApp e finalize: a receita entra no financeiro sozinha." />
      <Suspense fallback={<PageSkeleton />}>
        <AgendaLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AgendaLoader({ searchParams }: Pick<PageProps<"/dashboard/agenda">, "searchParams">) {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const { dia: param } = await searchParams;
  const dia = isDataISO(param) ? param : hojeISO();
  const [agenda, clientes, catalogo, config, bloqueios] = await Promise.all([
    listAgendaDoDia(dia),
    listClientesSimples(),
    listCatalogo({ somenteAtivos: true }),
    getStudioConfig(),
    listarBloqueiosDoDia(dia),
  ]);
  return (
    <AgendaView
      key={dia}
      dia={dia}
      hoje={hojeISO()}
      agenda={agenda}
      clientes={clientes}
      servicos={catalogo.filter((s) => s.tipo !== "produto")}
      msgConfirmacao={config.msg_confirmacao}
      bloqueios={bloqueios}
    />
  );
}
