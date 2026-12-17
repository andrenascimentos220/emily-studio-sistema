"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Award, CalendarCheck, Check, Loader2, Package, Pencil, Plus, Receipt, Trash2, TrendingUp } from "lucide-react";
import { excluirLancamentoAction, salvarLancamentoAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { Badge, EmptyState, Panel, StatCard } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect } from "@/components/ui/textarea";
import { formatBRL, formatData, hojeISO, limitesDoMes, somarDias } from "@/lib/studio/format";
import type { FinanceiroResumo, Lancamento, LancamentoTipo } from "@/lib/studio/types";

const CATEGORIAS: Record<LancamentoTipo, string[]> = {
  receita: ["servico", "produto", "curso", "outros"],
  despesa: ["material", "aluguel", "contas", "marketing", "equipamento", "impostos", "outros"],
};
const NOME_CATEGORIA: Record<string, string> = {
  servico: "Serviço", produto: "Produto", curso: "Curso", outros: "Outros", material: "Material", aluguel: "Aluguel",
  contas: "Contas (água, luz, internet)", marketing: "Marketing", equipamento: "Equipamento", impostos: "Impostos",
};

interface Form {
  id?: string;
  tipo: LancamentoTipo;
  categoria: string;
  descricao: string;
  valor: string;
  custo: string;
  data: string;
  cliente_id: string;
  vinculado: boolean;
}

export function FinanceiroView({
  de,
  ate,
  lancamentos,
  resumo,
  top,
  clientes,
}: {
  de: string;
  ate: string;
  lancamentos: Lancamento[];
  resumo: FinanceiroResumo;
  top: { nome: string; qtd: number; total: number }[];
  clientes: { id: string; nome: string }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const excluir = useStudioAction();
  const irPara = (d: string, a: string) => router.push(`?de=${d}&ate=${a}`);
  const mesAtual = limitesDoMes(hojeISO());
  const mesAnterior = limitesDoMes(somarDias(mesAtual.inicio, -1));
  const maxTop = Math.max(1, ...top.map((t) => t.qtd));

  const novo = (tipo: LancamentoTipo) =>
    setForm({ tipo, categoria: CATEGORIAS[tipo][0], descricao: "", valor: "", custo: "0", data: hojeISO(), cliente_id: "", vinculado: false });

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="De" value={de} onChange={(e) => e.target.value && irPara(e.target.value, ate < e.target.value ? e.target.value : ate)} className="w-auto" />
          <span className="text-muted-foreground">até</span>
          <Input type="date" aria-label="Até" value={ate} min={de} onChange={(e) => e.target.value && irPara(de, e.target.value)} className="w-auto" />
          <button type="button" onClick={() => irPara(mesAtual.inicio, mesAtual.fim)} className="min-h-10 rounded-full border px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground">
            Este mês
          </button>
          <button type="button" onClick={() => irPara(mesAnterior.inicio, mesAnterior.fim)} className="min-h-10 rounded-full border px-3 py-1.5 text-sm text-muted-foreground transition hover:text-foreground">
            Mês passado
          </button>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="lg" className="gap-1.5" onClick={() => novo("despesa")}>
            <ArrowDownCircle className="size-4 text-rose-300" /> Despesa
          </Button>
          <Button size="lg" className="gap-1.5" onClick={() => novo("receita")}>
            <Plus className="size-4" /> Receita
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<ArrowUpCircle />} label="Ganhos brutos" value={formatBRL(resumo.receitas)} tone="positive" />
        <StatCard icon={<Package />} label="Custo de material" value={formatBRL(resumo.custos_material)} />
        <StatCard icon={<ArrowDownCircle />} label="Despesas" value={formatBRL(resumo.despesas)} tone="negative" />
        <StatCard icon={<TrendingUp />} label="Lucro real" value={formatBRL(resumo.lucro)} tone="highlight" hint="Ganhos − material − despesas" />
      </div>
      <FormError msg={excluir.erro} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel title="Lançamentos" icon={<Receipt />} action={<span className="text-xs text-muted-foreground">{formatData(de)} – {formatData(ate)}</span>}>
          {lancamentos.length === 0 ? (
            <EmptyState icon={<Receipt />} title="Nenhum lançamento no período" description="Finalize atendimentos na agenda ou lance receitas e despesas avulsas." />
          ) : (
            <ul className="flex flex-col gap-2">
              {lancamentos.map((l) => (
                <li key={l.id} className="group flex items-center gap-3 rounded-xl border bg-background/40 px-3 py-2.5">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${l.tipo === "receita" ? "bg-emerald-400/10 text-emerald-300" : "bg-rose-400/10 text-rose-300"}`}>
                    {l.tipo === "receita" ? <ArrowUpCircle className="size-4" /> : <ArrowDownCircle className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <span className="truncate">{l.descricao}</span>
                      {l.agendamento_id && (
                        <Badge tone="primary">
                          <CalendarCheck /> agenda
                        </Badge>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatData(l.data)} · {NOME_CATEGORIA[l.categoria] ?? l.categoria}
                      {l.cliente?.nome && ` · ${l.cliente.nome}`}
                      {l.tipo === "receita" && l.custo > 0 && ` · material ${formatBRL(l.custo)}`}
                    </p>
                    {/* No celular o valor fica embaixo: sobra largura para a descrição e para os botões. */}
                    <p className={`font-heading font-semibold tabular-nums sm:hidden ${l.tipo === "receita" ? "text-emerald-300" : "text-rose-300"}`}>
                      {l.tipo === "receita" ? "+" : "−"} {formatBRL(l.valor)}
                    </p>
                  </div>
                  <span className={`shrink-0 font-heading font-semibold tabular-nums max-sm:hidden ${l.tipo === "receita" ? "text-emerald-300" : "text-rose-300"}`}>
                    {l.tipo === "receita" ? "+" : "−"} {formatBRL(l.valor)}
                  </span>
                  <div className="flex shrink-0 gap-0.5">
                    <button
                      type="button"
                      aria-label="Editar lançamento"
                      onClick={() =>
                        setForm({ id: l.id, tipo: l.tipo, categoria: l.categoria, descricao: l.descricao, valor: String(l.valor), custo: String(l.custo), data: l.data, cliente_id: l.cliente_id ?? "", vinculado: Boolean(l.agendamento_id) })
                      }
                      className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-4" />
                    </button>
                    {!l.agendamento_id && (
                      <button
                        type="button"
                        aria-label="Excluir lançamento"
                        disabled={excluir.pending}
                        onClick={() => window.confirm("Excluir este lançamento?") && excluir.run(() => excluirLancamentoAction(l.id), undefined, "Lançamento excluído.")}
                        className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Top procura" icon={<Award />} className="h-fit">
          {top.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem receitas no período.</p>
          ) : (
            <ol className="flex flex-col gap-4">
              {top.map((t, i) => (
                <li key={t.nome} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate">
                      {i + 1}. {t.nome}
                    </span>
                    <span className="shrink-0 text-xs text-primary">{t.qtd}× · {formatBRL(t.total)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-gradient-to-r from-primary/70 to-primary" style={{ width: `${(t.qtd / maxTop) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      {form && <LancamentoModal form={form} setForm={setForm} clientes={clientes} />}
    </div>
  );
}

function LancamentoModal({ form, setForm, clientes }: { form: Form; setForm: (f: Form | null) => void; clientes: { id: string; nome: string }[] }) {
  const acao = useStudioAction();
  const set = (p: Partial<Form>) => setForm({ ...form, ...p });
  return (
    <Modal open protegerFormulario onClose={() => setForm(null)} title={form.id ? "Ajustar lançamento" : form.tipo === "receita" ? "Nova receita" : "Nova despesa"} description={form.vinculado ? "Receita de um atendimento da agenda: valor, custo e data podem ser ajustados." : undefined}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const { vinculado: _v, ...dados } = form;
          void _v;
          acao.run(() => salvarLancamentoAction(dados), () => setForm(null), form.id ? "Lançamento atualizado." : "Lançamento registrado.");
        }}
      >
        {!form.id && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            {(["receita", "despesa"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={form.tipo === t}
                onClick={() => set({ tipo: t, categoria: CATEGORIAS[t][0] })}
                className={`rounded-lg py-1.5 text-sm capitalize transition ${form.tipo === t ? "bg-card font-medium shadow" : "text-muted-foreground"}`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        <Field>
          <FieldLabel htmlFor="desc">Descrição</FieldLabel>
          <Input id="desc" required maxLength={160} autoFocus value={form.descricao} onChange={(e) => set({ descricao: e.target.value })} placeholder={form.tipo === "receita" ? "Ex.: Venda de sérum para cílios" : "Ex.: Cola e fios (fornecedor)"} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="valor">Valor (R$)</FieldLabel>
            <Input id="valor" type="number" min={0.01} step="0.01" inputMode="decimal" required value={form.valor} onChange={(e) => set({ valor: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="data">Data</FieldLabel>
            <Input id="data" type="date" required value={form.data} onChange={(e) => set({ data: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="cat">Categoria</FieldLabel>
            <NativeSelect id="cat" value={form.categoria} onChange={(e) => set({ categoria: e.target.value })} disabled={form.vinculado}>
              {[...new Set([...CATEGORIAS[form.tipo], form.categoria])].map((c) => (
                <option key={c} value={c}>
                  {NOME_CATEGORIA[c] ?? c}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {form.tipo === "receita" && (
            <Field>
              <FieldLabel htmlFor="custo">Custo de material (R$)</FieldLabel>
              <Input id="custo" type="number" min={0} step="0.01" inputMode="decimal" value={form.custo} onChange={(e) => set({ custo: e.target.value })} />
            </Field>
          )}
        </div>
        {form.tipo === "receita" && !form.vinculado && (
          <Field>
            <FieldLabel htmlFor="cli">Cliente (opcional)</FieldLabel>
            <NativeSelect id="cli" value={form.cliente_id} onChange={(e) => set({ cliente_id: e.target.value })}>
              <option value="">Avulso (sem cliente)</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10 gap-2" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Salvar
        </Button>
      </form>
    </Modal>
  );
}
