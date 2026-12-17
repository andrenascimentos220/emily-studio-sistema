"use client";

import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/studio/page-parts";

// O simulador (canvas + MediaPipe) só existe no navegador: nada dele entra no SSR.
const SimuladorLash = dynamic(() => import("@/components/studio/simulador/simulador-lash").then((m) => m.SimuladorLash), {
  ssr: false,
  loading: () => <PageSkeleton linhas={6} />,
});

export function SimuladorCarregador(props: { clientes: { id: string; nome: string; telefone: string | null }[]; arroba: string | null }) {
  return <SimuladorLash {...props} />;
}
