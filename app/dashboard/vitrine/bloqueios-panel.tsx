"use client";

import { useState } from "react";
import { CalendarOff, Loader2, MessageCircle, Plus, Trash2 } from "lucide-react";
import { criarBloqueioAction, removerBloqueioAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { Panel } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { BloqueioPainel } from "@/lib/data/studio/bloqueios";
import { hojeISO } from "@/lib/studio/format";
import { diaLongoPt } from "@/lib/studio/texto-pt";
import { cn } from "@/lib/utils";

/**
 * Folgas e bloqueios pontuais (feriado, dia de curso, tarde livre). Mesmo armazenamento do bot do
 * WhatsApp ("bloqueia sexta de tarde"): o que é criado aqui ou lá aparece nos dois e some da vitrine.
 */
export function BloqueiosPanel({ bloqueios }: { bloqueios: BloqueioPainel[] }) {
  const acao = useStudioAction();
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [f, setF] = useState({ dia: "", dia_inteiro: true, de: "13:00", ate: "18:00", motivo: "" });

  return (
    <Panel title="Folgas e bloqueios" icon={<CalendarOff />}>
      <form
        className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,10rem)_auto_minmax(0,1fr)_auto] md:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          acao.run(() => criarBloqueioAction(f), () => setF({ ...f, dia: "", motivo: "" }), "Horário bloqueado. Ele já saiu da vitrine.");
        }}
      >
        <Field>
          <FieldLabel htmlFor="bl-dia">Dia</FieldLabel>
          <Input id="bl-dia" type="date" required min={hojeISO()} value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Período</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border p-0.5" role="radiogroup" aria-label="Período do bloqueio">
              {[
                { v: true, rotulo: "Dia inteiro" },
                { v: false, rotulo: "Horário" },
              ].map((o) => (
                <button
                  key={o.rotulo}
                  type="button"
                  role="radio"
                  aria-checked={f.dia_inteiro === o.v}
                  onClick={() => setF({ ...f, dia_inteiro: o.v })}
                  className={cn("h-9 rounded-lg px-3 text-sm transition", f.dia_inteiro === o.v ? "bg-primary/15 font-medium text-primary" : "text-muted-foreground hover:text-foreground")}
                >
                  {o.rotulo}
                </button>
              ))}
            </div>
            {!f.dia_inteiro && (
              <span className="flex items-center gap-1.5">
                <Input type="time" aria-label="Bloquear a partir de" className="w-28" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} />
                <span className="text-sm text-muted-foreground">até</span>
                <Input type="time" aria-label="Bloquear até" className="w-28" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} />
              </span>
            )}
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="bl-motivo">Motivo (opcional)</FieldLabel>
          <Input id="bl-motivo" maxLength={120} placeholder="Ex.: feriado, dia de curso, consulta" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />
        </Field>
        <Button type="submit" size="lg" className="gap-1.5" disabled={acao.pending || !f.dia}>
          {acao.pending && !removendo ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Bloquear
        </Button>
      </form>
      <FieldDescription>A vitrine e o bot do WhatsApp deixam de oferecer esses horários na hora. Atendimentos já marcados continuam marcados.</FieldDescription>
      {acao.erro && <FormError msg={acao.erro} />}

      {bloqueios.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">Nenhuma folga ou bloqueio marcado. 🌿</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border" aria-label="Bloqueios marcados">
          {bloqueios.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{diaLongoPt(b.dia)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span>{b.faixa}</span>
                  {b.motivo && <span>· {b.motivo}</span>}
                  {b.peloWhatsApp && (
                    <span className="flex items-center gap-1">
                      · <MessageCircle className="size-3" /> pelo WhatsApp
                    </span>
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 gap-1.5 text-muted-foreground hover:text-destructive"
                disabled={acao.pending}
                aria-label={`Remover bloqueio de ${diaLongoPt(b.dia)}`}
                onClick={() => {
                  setRemovendo(b.id);
                  acao.run(() => removerBloqueioAction(b.id), () => setRemovendo(null), "Horário liberado. Ele já voltou para a vitrine.");
                }}
              >
                {removendo === b.id && acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Desbloquear
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
