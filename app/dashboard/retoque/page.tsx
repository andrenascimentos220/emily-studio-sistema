import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { requireStudio } from "@/lib/auth/session";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { bancoConfigurado } from "@/lib/supabase/client";
import { RetoqueCarregador } from "./retoque-carregador";

export const metadata: Metadata = { title: "Retoque de fotos" };

// Editor de fotos: tudo acontece no aparelho (docs/EDITOR_RETOQUE_ARCH.md). O servidor confere a sessão
// e entrega só o endereço da logo do estúdio, para a marca d'água.

export default function RetoquePage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="Fotos" title="Retoque" description="Pele natural, luz corrigida e fios nítidos, prontos para publicar." />
      <Suspense fallback={<PageSkeleton linhas={4} />}>
        <RetoqueLoader />
      </Suspense>
    </div>
  );
}

async function RetoqueLoader() {
  await connection();
  const { brandId } = await requireStudio();
  const marca = await getBrandProfile().catch(() => null);
  return <RetoqueCarregador logoUrl={marca?.id === brandId ? marca.logoUrl || null : null} demonstracao={!bancoConfigurado()} />;
}
