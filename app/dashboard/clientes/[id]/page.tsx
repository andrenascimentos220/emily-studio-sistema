import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { PageSkeleton } from "@/components/studio/page-parts";
import { getCliente } from "@/lib/data/studio/clientes";
import { getStudioConfig } from "@/lib/data/studio/config";
import { FichaCliente } from "./ficha";

export const metadata: Metadata = { title: "Ficha da cliente · Painel do estúdio" };

export default function ClientePage({ params }: PageProps<"/dashboard/clientes/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/dashboard/clientes" className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground">
        <ArrowLeft className="size-4" /> Clientes
      </Link>
      <Suspense fallback={<PageSkeleton linhas={5} />}>
        <FichaLoader params={params} />
      </Suspense>
    </div>
  );
}

async function FichaLoader({ params }: Pick<PageProps<"/dashboard/clientes/[id]">, "params">) {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [detalhe, config] = await Promise.all([getCliente(id), getStudioConfig()]);
  if (!detalhe) notFound();
  return <FichaCliente {...detalhe} config={config} />;
}
