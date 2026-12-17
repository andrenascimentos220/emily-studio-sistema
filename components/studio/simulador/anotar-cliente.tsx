"use client";

import { useMemo, useState } from "react";
import { Check, Search, UserRound } from "lucide-react";
import { anotarSimulacaoAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { useStudioAction } from "@/components/studio/use-action";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { hojeISO } from "@/lib/studio/format";
import { rotuloEscolha, type Escolha } from "@/lib/simulador/presets";

type Cliente = { id: string; nome: string; telefone: string | null };

const normal = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Busca rápida das clientes e anota a combinação aprovada nas observações (sem a foto). */
export function AnotarCliente({ clientes, escolha, onClose }: { clientes: Cliente[]; escolha: Escolha; onClose: () => void }) {
  const [busca, setBusca] = useState("");
  const [feito, setFeito] = useState<string | null>(null);
  const { pending, erro, run } = useStudioAction();
  const [ano, mes, dia] = hojeISO().split("-");
  const linha = `[Simulador ${dia}/${mes}/${ano}] ${rotuloEscolha(escolha)}`;

  const lista = useMemo(() => {
    const q = normal(busca.trim());
    const digitos = busca.replace(/\D/g, "");
    const r = q ? clientes.filter((c) => normal(c.nome).includes(q) || (digitos.length >= 3 && (c.telefone ?? "").replace(/\D/g, "").includes(digitos))) : clientes;
    return r.slice(0, 30);
  }, [busca, clientes]);

  return (
    <Modal open onClose={onClose} title="Anotar na cliente" description="A combinação entra nas observações da ficha. A foto não é salva.">
      <div className="flex flex-col gap-4">
        <p className="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-sm text-foreground/90">{linha}</p>
        {feito ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Check className="size-6" />
            </span>
            <p className="text-sm">
              Anotado na ficha de <strong>{feito}</strong>.
            </p>
            <button type="button" onClick={onClose} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              Voltar ao simulador
            </button>
          </div>
        ) : (
          <>
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou WhatsApp" className="h-11 pl-9" autoFocus />
            </label>
            <ul className="flex max-h-[45svh] flex-col gap-1 overflow-y-auto" aria-label="Clientes">
              {lista.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => anotarSimulacaoAction({ cliente_id: c.id, ...escolha }), (nome) => setFeito(nome))}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-muted disabled:opacity-50"
                  >
                    <UserRound className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.nome}</span>
                    {c.telefone && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.telefone}</span>}
                  </button>
                </li>
              ))}
              {lista.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma cliente encontrada.</li>}
            </ul>
            <FormError msg={erro} />
          </>
        )}
      </div>
    </Modal>
  );
}
