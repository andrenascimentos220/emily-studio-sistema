"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { TelaAviso } from "@/components/studio/tela-aviso";
import { Button } from "@/components/ui/button";

export default function ErroGeral({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[site]", error);
  }, [error]);
  return (
    <main className="theme-studio flex min-h-dvh flex-1 bg-background text-foreground">
      <TelaAviso titulo="Esta página não carregou" texto="Confira sua internet e tente de novo em alguns segundos." destino={{ href: "/studio", rotulo: "Ver a vitrine" }}>
        <Button size="lg" className="h-10 gap-2 px-4" onClick={() => retry()}>
          <RotateCcw className="size-4" /> Tentar de novo
        </Button>
      </TelaAviso>
    </main>
  );
}
