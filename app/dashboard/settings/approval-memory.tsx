"use client";

// Memória de Aprovações (painel /dashboard/settings): o que o bot aprendeu com os posts que a
// dona do estúdio aprovou no WhatsApp, e o botão para recomeçar o aprendizado.

import { useState, useTransition } from "react";
import { BrainCircuit, Check, Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { limparMemoriaAprovacoes } from "@/app/actions/settings";

export interface MemoriaResumo {
  total: number;
  linhas: string[];
}

export function ApprovalMemoryCard({ memoria }: { memoria: MemoriaResumo | null }) {
  const [confirmando, setConfirmando] = useState(false);
  const [limpa, setLimpa] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const total = limpa ? 0 : (memoria?.total ?? 0);

  const limpar = () =>
    startTransition(async () => {
      setErro(null);
      const r = await limparMemoriaAprovacoes();
      if (r.ok) {
        setLimpa(true);
        setConfirmando(false);
      } else setErro(r.message ?? "Não foi possível limpar a memória.");
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-primary">
          <BrainCircuit />
          O que o bot aprendeu
        </CardTitle>
        <CardDescription>
          Cada post aprovado no WhatsApp ensina o seu gosto: a 1ª opção e a legenda saem mais certeiras, a 2ª opção continua variando.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-baseline gap-2">
          <span className="font-heading text-3xl font-semibold tabular-nums">{total}</span>
          <span className="text-sm text-muted-foreground">
            {total === 1 ? "post aprovado na memória" : "posts aprovados na memória"} · guarda os últimos 20
          </span>
        </div>

        {total > 0 && memoria?.linhas.length ? (
          <ul className="flex flex-col gap-2 rounded-xl border bg-muted/30 p-4 text-sm">
            {memoria.linhas.map((l) => (
              <li key={l} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="min-w-0">{l}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            {limpa
              ? "Memória limpa. O bot recomeça a aprender a partir do próximo post aprovado."
              : "Ainda nada por aqui. Assim que você aprovar posts no WhatsApp, o bot mostra o que aprendeu."}
          </p>
        )}

        {total > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">Mudou de fase? Limpe para o bot recomeçar o aprendizado.</p>
            {confirmando ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Confirmar limpeza da memória">
                <Button type="button" variant="destructive" size="lg" onClick={limpar} disabled={pendente}>
                  {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                  Sim, limpar tudo
                </Button>
                <Button type="button" variant="outline" size="lg" onClick={() => setConfirmando(false)} disabled={pendente}>
                  <X />
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" size="lg" onClick={() => setConfirmando(true)}>
                <RotateCcw />
                Limpar memória
              </Button>
            )}
          </div>
        )}
        {erro && <p className="text-xs text-destructive">{erro}</p>}
      </CardContent>
    </Card>
  );
}
