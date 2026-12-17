import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { listCatalogo } from "@/lib/data/studio/catalogo";
import { listClientes } from "@/lib/data/studio/clientes";
import { CatalogoView } from "./catalogo-view";

export const metadata: Metadata = { title: "Catálogo · Painel do estúdio" };

export default function CatalogoPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Catálogo & lucro"
        title="Serviços, produtos e campanhas"
        description="Os serviços e campanhas ativos aparecem com preço na vitrine pública (/studio)."
      />
      <Suspense fallback={<PageSkeleton linhas={6} />}>
        <CatalogoLoader />
      </Suspense>
    </div>
  );
}

async function CatalogoLoader() {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const [itens, clientes] = await Promise.all([listCatalogo(), listClientes()]);
  return (
    <CatalogoView
      itens={itens}
      clientes={clientes.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, vip: c.vip, total: c.total_gasto }))}
    />
  );
}
