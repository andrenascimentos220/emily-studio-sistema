import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { getStudioConfig } from "@/lib/data/studio/config";
import { getProLabore, listDespesasDoMes, listMetas } from "@/lib/data/studio/pessoal";
import { hojeISO } from "@/lib/studio/format";
import { PessoalView } from "./pessoal-view";

export const metadata: Metadata = { title: "Capital pessoal · Painel do estúdio" };

export default function PessoalPage({ searchParams }: PageProps<"/dashboard/pessoal">) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Pró-labore & metas" title="Capital pessoal" description="Separado do caixa do estúdio: o que é seu, o que vai para o dízimo e o que está guardado." />
      <Suspense fallback={<PageSkeleton linhas={5} />}>
        <PessoalLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PessoalLoader({ searchParams }: Pick<PageProps<"/dashboard/pessoal">, "searchParams">) {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const { mes } = await searchParams;
  const competencia = typeof mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? `${mes}-01` : `${hojeISO().slice(0, 7)}-01`;
  const [proLabore, despesas, metas, config] = await Promise.all([
    getProLabore(competencia),
    listDespesasDoMes(competencia),
    listMetas(),
    getStudioConfig(),
  ]);
  return <PessoalView key={competencia} competencia={competencia} proLabore={proLabore} despesas={despesas} metas={metas} dizimoPercentual={config.dizimo_percentual} />;
}
