"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownCircle, Banknote, Check, ChevronLeft, ChevronRight, HandCoins, Loader2, Pencil, PiggyBank, Plus, ShoppingCart, Sparkles, Target, Trash2, TrendingUp } from "lucide-react";
import {
  depositarMetaAction,
  excluirDespesaPessoalAction,
  excluirMetaAction,
  salvarDespesaPessoalAction,
  salvarMetaAction,
  salvarProLaboreAction,
} from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { EmptyState, Panel, StatCard } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/textarea";
import { formatBRL, formatData, hojeISO, limitesDoMes, nomeDoMes, somarDias } from "@/lib/studio/format";
import { DESPESA_PESSOAL_CATEGORIAS, type DespesaPessoal, type DespesaPessoalCategoria, type MetaSaldo } from "@/lib/studio/types";

type Dialogo =
  | { tipo: "prolabore" }
  | { tipo: "despesa"; dados: { id?: string; descricao: string; valor: string; categoria: DespesaPessoalCategoria; data: string } }
  | { tipo: "meta"; dados: { id?: string; nome: string; objetivo: string } }
  | { tipo: "deposito"; meta: MetaSaldo }
  | null;

export function PessoalView({
  competencia,
  proLabore,
  despesas,
  metas,
  dizimoPercentual,
}: {
  competencia: string;
  proLabore: number;
  despesas: DespesaPessoal[];
  metas: MetaSaldo[];
  dizimoPercentual: number;
}) {
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const excluir = useStudioAction();
  const totalDespesas = despesas.reduce((s, d) => s + d.valor, 0);
  const dizimo = Math.round(proLabore * dizimoPercentual) / 100;
  const saldo = proLabore - dizimo - totalDespesas;
  const totalGuardado = metas.reduce((s, m) => s + m.guardado, 0);
  const anterior = limitesDoMes(somarDias(competencia, -1)).inicio.slice(0, 7);
  const proximo = somarDias(limitesDoMes(competencia).fim, 1).slice(0, 7);
  const mesAtual = hojeISO().slice(0, 7);

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex items-center gap-2 rounded-2xl border bg-card p-3">
        <Link href={`?mes=${anterior}`} aria-label="Mês anterior" className="flex size-10 shrink-0 items-center justify-center rounded-lg border transition hover:bg-muted">
          <ChevronLeft className="size-4" />
        </Link>
        <p className="flex-1 text-center font-heading text-lg font-semibold">{nomeDoMes(competencia)}</p>
        <Link href={`?mes=${proximo}`} aria-label="Próximo mês" className="flex size-10 shrink-0 items-center justify-center rounded-lg border transition hover:bg-muted">
          <ChevronRight className="size-4" />
        </Link>
        {competencia.slice(0, 7) !== mesAtual && (
          <Link href={`?mes=${mesAtual}`} className="rounded-lg border px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground">
            Hoje
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" onClick={() => setDialogo({ tipo: "prolabore" })} className="text-left transition hover:opacity-90" aria-label="Editar pró-labore">
          <StatCard icon={<Banknote />} label="Meu pró-labore" value={formatBRL(proLabore)} hint="Toque para ajustar" />
        </button>
        <StatCard icon={<ArrowDownCircle />} label="Despesas pessoais" value={`− ${formatBRL(totalDespesas)}`} tone="negative" />
        <StatCard icon={<Sparkles />} label={`Dízimo (${dizimoPercentual}%)`} value={formatBRL(dizimo)} hint="Sobre o pró-labore" />
        <StatCard icon={<TrendingUp />} label="Saldo livre" value={formatBRL(saldo)} tone="highlight" hint="Pró-labore − dízimo − despesas" />
      </div>
      <FormError msg={excluir.erro} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title="Meus gastos pessoais"
          icon={<ShoppingCart />}
          action={
            <Button size="sm" className="gap-1" onClick={() => setDialogo({ tipo: "despesa", dados: { descricao: "", valor: "", categoria: "Pessoal", data: competencia.slice(0, 7) === mesAtual ? hojeISO() : competencia } })}>
              <Plus className="size-3.5" /> Lançar gasto
            </Button>
          }
        >
          {despesas.length === 0 ? (
            <EmptyState icon={<ShoppingCart />} title="Nenhum gasto neste mês" description="Registre os gastos pessoais para saber quanto sobra de verdade." />
          ) : (
            <ul className="flex flex-col gap-2">
              {despesas.map((d) => (
                <li key={d.id} className="flex items-center gap-3 rounded-xl border bg-background/40 px-3 py-2.5">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${d.categoria === "Metas" ? "bg-emerald-400/10 text-emerald-300" : "bg-primary/10 text-primary"}`}>
                    {d.categoria === "Metas" ? <Target className="size-4" /> : <ShoppingCart className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.descricao}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.categoria} · {formatData(d.data)}
                    </p>
                    <p className="font-heading font-semibold tabular-nums text-rose-300 sm:hidden">− {formatBRL(d.valor)}</p>
                  </div>
                  <span className="shrink-0 font-heading font-semibold tabular-nums text-rose-300 max-sm:hidden">− {formatBRL(d.valor)}</span>
                  <div className="flex shrink-0 gap-0.5">
                    {!d.meta_deposito_id && (
                      <button
                        type="button"
                        aria-label="Editar gasto"
                        onClick={() => setDialogo({ tipo: "despesa", dados: { id: d.id, descricao: d.descricao, valor: String(d.valor), categoria: d.categoria, data: d.data } })}
                        className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="size-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Excluir gasto"
                      disabled={excluir.pending}
                      onClick={() =>
                        window.confirm(d.meta_deposito_id ? "Estornar este depósito? Ele sai da meta e do capital pessoal." : "Excluir este gasto?") &&
                        excluir.run(() => excluirDespesaPessoalAction(d.id), undefined, d.meta_deposito_id ? "Depósito estornado." : "Gasto excluído.")
                      }
                      className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/25 via-card to-card p-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-muted-foreground">Total guardado</p>
            <p className="mt-1 font-heading text-3xl font-semibold tabular-nums">{formatBRL(totalGuardado)}</p>
            <PiggyBank className="absolute -bottom-4 -right-3 size-24 text-primary/15" aria-hidden />
          </div>
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-semibold">Minhas metas</h2>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setDialogo({ tipo: "meta", dados: { nome: "", objetivo: "" } })}>
              <Plus className="size-3.5" /> Nova meta
            </Button>
          </div>
          {metas.length === 0 ? (
            <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Crie uma meta (viagem, curso, equipamento…) e acompanhe o progresso.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {metas.map((m) => (
                <li key={m.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.nome}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBRL(m.guardado)} de {formatBRL(m.objetivo)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-0.5">
                      <button type="button" aria-label={`Editar ${m.nome}`} onClick={() => setDialogo({ tipo: "meta", dados: { id: m.id, nome: m.nome, objetivo: String(m.objetivo) } })} className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground">
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir ${m.nome}`}
                        disabled={excluir.pending}
                        onClick={() => window.confirm(`Excluir a meta "${m.nome}"? Os depósitos dela também saem do capital pessoal.`) && excluir.run(() => excluirMetaAction(m.id), undefined, "Meta excluída.")}
                        className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={m.progresso} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${m.nome}`}>
                    <div className="h-full rounded-full bg-gradient-to-r from-primary/70 to-primary transition-all" style={{ width: `${Math.max(0, m.progresso)}%` }} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-primary">{m.progresso}%</span>
                    <Button variant="outline" size="sm" className="gap-1" onClick={() => setDialogo({ tipo: "deposito", meta: m })}>
                      <HandCoins className="size-3.5" /> Guardar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {dialogo?.tipo === "prolabore" && <ProLaboreModal competencia={competencia} valor={proLabore} onClose={() => setDialogo(null)} />}
      {dialogo?.tipo === "despesa" && <DespesaModal inicial={dialogo.dados} onClose={() => setDialogo(null)} />}
      {dialogo?.tipo === "meta" && <MetaModal inicial={dialogo.dados} onClose={() => setDialogo(null)} />}
      {dialogo?.tipo === "deposito" && <DepositoModal meta={dialogo.meta} onClose={() => setDialogo(null)} />}
    </div>
  );
}

function ProLaboreModal({ competencia, valor, onClose }: { competencia: string; valor: number; onClose: () => void }) {
  const acao = useStudioAction();
  const [v, setV] = useState(String(valor || ""));
  return (
    <Modal open onClose={onClose} title="Meu pró-labore" description={`Quanto você tira do estúdio em ${nomeDoMes(competencia).toLowerCase()}.`}>
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), acao.run(() => salvarProLaboreAction({ competencia, valor: v }), onClose, "Pró-labore atualizado."))}>
        <Field>
          <FieldLabel htmlFor="pl">Valor (R$)</FieldLabel>
          <Input id="pl" type="number" min={0} step="0.01" inputMode="decimal" autoFocus required value={v} onChange={(e) => setV(e.target.value)} className="h-12 text-center font-heading text-2xl" />
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : "Confirmar"}
        </Button>
      </form>
    </Modal>
  );
}

function DespesaModal({ inicial, onClose }: { inicial: { id?: string; descricao: string; valor: string; categoria: DespesaPessoalCategoria; data: string }; onClose: () => void }) {
  const acao = useStudioAction();
  const [f, setF] = useState(inicial);
  return (
    <Modal open onClose={onClose} title={f.id ? "Editar gasto" : "Lançar gasto"}>
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), acao.run(() => salvarDespesaPessoalAction(f), onClose, "Gasto salvo."))}>
        <Field>
          <FieldLabel htmlFor="d">O que foi</FieldLabel>
          <Input id="d" required autoFocus maxLength={160} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="v">Valor (R$)</FieldLabel>
            <Input id="v" type="number" min={0.01} step="0.01" inputMode="decimal" required value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="dt">Data</FieldLabel>
            <Input id="dt" type="date" required value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="c">Categoria</FieldLabel>
          <NativeSelect id="c" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value as DespesaPessoalCategoria })}>
            {DESPESA_PESSOAL_CATEGORIAS.filter((c) => c !== "Metas").map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
          <FieldDescription>Depósitos em metas são lançados pelo botão “Guardar” da meta.</FieldDescription>
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10 gap-2" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Salvar
        </Button>
      </form>
    </Modal>
  );
}

function MetaModal({ inicial, onClose }: { inicial: { id?: string; nome: string; objetivo: string }; onClose: () => void }) {
  const acao = useStudioAction();
  const [f, setF] = useState(inicial);
  return (
    <Modal open onClose={onClose} title={f.id ? "Editar meta" : "Nova meta"}>
      <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), acao.run(() => salvarMetaAction(f), onClose, "Meta salva."))}>
        <Field>
          <FieldLabel htmlFor="n">O que vamos realizar?</FieldLabel>
          <Input id="n" required autoFocus maxLength={80} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Curso de volume russo" />
        </Field>
        <Field>
          <FieldLabel htmlFor="o">Objetivo (R$)</FieldLabel>
          <Input id="o" type="number" min={1} step="0.01" inputMode="decimal" required value={f.objetivo} onChange={(e) => setF({ ...f, objetivo: e.target.value })} />
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : "Salvar meta"}
        </Button>
      </form>
    </Modal>
  );
}

function DepositoModal({ meta, onClose }: { meta: MetaSaldo; onClose: () => void }) {
  const acao = useStudioAction();
  const [valor, setValor] = useState("");
  const [retirada, setRetirada] = useState(false);
  return (
    <Modal open onClose={onClose} title={retirada ? `Retirar de “${meta.nome}”` : `Guardar em “${meta.nome}”`} description={`Saldo atual ${formatBRL(meta.guardado)} de ${formatBRL(meta.objetivo)}.`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Math.abs(Number(valor)) * (retirada ? -1 : 1);
          acao.run(() => depositarMetaAction({ meta_id: meta.id, valor: v }), onClose, Number(v) < 0 ? "Retirada registrada." : "Valor guardado na meta.");
        }}
      >
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          <button type="button" aria-pressed={!retirada} onClick={() => setRetirada(false)} className={`rounded-lg py-1.5 text-sm ${!retirada ? "bg-card font-medium shadow" : "text-muted-foreground"}`}>
            Guardar
          </button>
          <button type="button" aria-pressed={retirada} onClick={() => setRetirada(true)} className={`rounded-lg py-1.5 text-sm ${retirada ? "bg-card font-medium shadow" : "text-muted-foreground"}`}>
            Retirar
          </button>
        </div>
        <Field>
          <FieldLabel htmlFor="val">Valor (R$)</FieldLabel>
          <Input id="val" type="number" min={0.01} step="0.01" inputMode="decimal" autoFocus required value={valor} onChange={(e) => setValor(e.target.value)} className="h-12 text-center font-heading text-2xl" />
          <FieldDescription>{retirada ? "A retirada diminui o saldo da meta." : "O depósito entra na meta e sai do seu saldo livre do mês."}</FieldDescription>
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : retirada ? "Retirar" : "Guardar"}
        </Button>
      </form>
    </Modal>
  );
}
