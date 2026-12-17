"use client";

import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/studio/page-parts";

// O editor (WebGL2 + MediaPipe) só existe no navegador e só é baixado nesta rota.
const Retoque = dynamic(() => import("@/components/studio/retoque/retoque").then((m) => m.Retoque), {
  ssr: false,
  loading: () => <PageSkeleton linhas={4} />,
});

export function RetoqueCarregador(props: { logoUrl: string | null; demonstracao?: boolean }) {
  return <Retoque {...props} />;
}
