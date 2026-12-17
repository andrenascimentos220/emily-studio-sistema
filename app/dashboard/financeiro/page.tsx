import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { listClientesSimples } from "@/lib/data/studio/clientes";
import { listLancamentos, resumir, topProcura } from "@/lib/data/studio/financeiro";
import { hojeISO, isDataISO, limitesDoMes } from "@/lib/studio/format";
import { FinanceiroView } from "./financeiro-view";

export const metadata: Metadata = { title: "Financeiro · Painel do estúdio" };

export default function FinanceiroPage({ searchParams }: PageProps<"/dashboard/financeiro">) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Gestão & resultados" title="Financeiro do estúdio" description="Receitas, custos de material, despesas e o lucro real do período." />
      <Suspense fallback={<PageSkeleton linhas={6} />}>
        <FinanceiroLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function FinanceiroLoader({ searchParams }: Pick<PageProps<"/dashboard/financeiro">, "searchParams">) {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const sp = await searchParams;
  const mes = limitesDoMes(hojeISO());
  const de = isDataISO(sp.de) ? sp.de : mes.inicio;
  const ate = isDataISO(sp.ate) && sp.ate >= de ? sp.ate : de > mes.fim ? de : mes.fim;
  const [lancamentos, clientes] = await Promise.all([listLancamentos(de, ate), listClientesSimples()]);
  return (
    <FinanceiroView
      key={`${de}:${ate}`}
      de={de}
      ate={ate}
      lancamentos={lancamentos}
      resumo={resumir(lancamentos)}
      top={topProcura(lancamentos)}
      clientes={clientes}
    />
  );
}
