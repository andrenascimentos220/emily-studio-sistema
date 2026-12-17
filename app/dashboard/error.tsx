"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { TelaAviso } from "@/components/studio/tela-aviso";
import { Button } from "@/components/ui/button";

export default function ErroDoPainel({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[painel]", error);
  }, [error]);
  return (
    <TelaAviso
      titulo="Esta tela não carregou"
      texto="Pode ter sido a conexão ou uma instabilidade passageira. O que já estava salvo continua salvo."
      destino={{ href: "/dashboard", rotulo: "Ir para o resumo" }}
    >
      <Button size="lg" className="h-10 gap-2 px-4" onClick={() => retry()}>
        <RotateCcw className="size-4" /> Tentar de novo
      </Button>
    </TelaAviso>
  );
}
