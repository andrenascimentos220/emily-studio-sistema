import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/studio/page-parts";
import { requireStudio } from "@/lib/auth/session";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { listClientesSimples } from "@/lib/data/studio/clientes";
import { SimuladorCarregador } from "./simulador-carregador";

export const metadata: Metadata = { title: "Simulador Lash" };

// Simulador Lash: tudo acontece no aparelho (foto, detecção dos olhos, cílios e a arte do Antes e
// depois). O servidor só entrega a lista de clientes e o @ da marca para a arte.

export default function SimuladorPage() {
  return (
    <Suspense fallback={<PageSkeleton linhas={6} />}>
      <SimuladorLoader />
    </Suspense>
  );
}

/** "@estudio" a partir do Kit da marca (null = sem @ cadastrado). */
function arrobaDe(insta: string | null | undefined): string | null {
  const limpo = (insta ?? "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@+/, "").replace(/[/?#].*$/, "");
  return /^[\w.]{1,30}$/.test(limpo) ? `@${limpo}` : null;
}

async function SimuladorLoader() {
  await connection();
  const { brandId } = await requireStudio();
  const [clientes, marca] = await Promise.all([listClientesSimples(), getBrandProfile().catch(() => null)]);
  // Fase 1 tem uma marca só; mesmo assim, o @ só vale se o Kit for do estúdio desta sessão.
  const arroba = marca?.id === brandId ? arrobaDe(marca.instaName) : null;
  return <SimuladorCarregador clientes={clientes} arroba={arroba} />;
}
