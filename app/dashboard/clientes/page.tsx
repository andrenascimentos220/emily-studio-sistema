import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { listClientes } from "@/lib/data/studio/clientes";
import { getStudioConfig } from "@/lib/data/studio/config";
import { ClientesView } from "./clientes-view";

export const metadata: Metadata = { title: "Clientes · Painel do estúdio" };

export default function ClientesPage({ searchParams }: PageProps<"/dashboard/clientes">) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Prontuário & fidelização" title="Clientes" description="Histórico de consumo, VIPs e aniversariantes do mês." />
      <Suspense fallback={<PageSkeleton linhas={6} />}>
        <ClientesLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ClientesLoader({ searchParams }: Pick<PageProps<"/dashboard/clientes">, "searchParams">) {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const { arquivadas } = await searchParams;
  const verArquivadas = arquivadas === "1";
  const [clientes, config] = await Promise.all([listClientes({ arquivados: verArquivadas }), getStudioConfig()]);
  return <ClientesView clientes={clientes} config={config} verArquivadas={verArquivadas} />;
}
