"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CheckCircle2, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

// Aviso curto do painel ("Atendimento finalizado"): um por vez, preso à base da tela, some sozinho.

type Aviso = { id: number; tipo: "ok" | "erro"; texto: string };

let atual: Aviso | null = null;
let proximo = 1;
const ouvintes = new Set<() => void>();
const definir = (a: Aviso | null) => {
  atual = a;
  ouvintes.forEach((f) => f());
};
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

export function avisar(tipo: Aviso["tipo"], texto: string) {
  definir({ id: proximo++, tipo, texto });
}

export function Avisos() {
  const aviso = useSyncExternalStore(assinar, () => atual, () => null);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => atual?.id === aviso.id && definir(null), aviso.tipo === "erro" ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-4">
      {aviso && (
        <div
          key={aviso.id}
          className={cn(
            "pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border bg-popover py-2 pl-4 pr-2 text-sm text-popover-foreground shadow-2xl animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none",
            aviso.tipo === "erro" ? "border-destructive/40" : "border-emerald-400/30",
          )}
        >
          {aviso.tipo === "erro" ? <TriangleAlert className="size-4 shrink-0 text-destructive" /> : <CheckCircle2 className="size-4 shrink-0 text-emerald-300" />}
          <span className="min-w-0 flex-1">{aviso.texto}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => definir(null)} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
