"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Ban,
  CalendarOff,
  BellOff,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  UserX,
} from "lucide-react";
import {
  alterarStatusAction,
  removerBloqueioAction,
  confirmarAgendamentoAction,
  excluirAgendamentoAction,
  finalizarAgendamentoAction,
  reverterAgendamentoAction,
  salvarAgendamentoAction,
  type Resultado,
} from "@/app/actions/studio";
import { Badge, EmptyState } from "@/components/studio/page-parts";
import { seloDoAviso } from "@/lib/whatsapp/aviso-template";
import { useStudioAction } from "@/components/studio/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { formatBRL, formatDiaLongo, formatHora, partesLocais, somarDias } from "@/lib/studio/format";
import type { BloqueioPainel } from "@/lib/data/studio/bloqueios";
import { salvarComEncaixe } from "@/lib/studio/encaixe";
import { REATIVAR_MESMO_ASSIM, type Agendamento, type ItemCatalogo } from "@/lib/studio/types";
import { linkWhatsApp, preencherMensagem } from "@/lib/studio/whatsapp";

type ClienteSimples = { id: string; nome: string; telefone: string | null };

const STATUS = {
  agendado: { nome: "Agendado", tom: "default" },
  confirmado: { nome: "Confirmado", tom: "primary" },
  concluido: { nome: "Concluído", tom: "success" },
  cancelado: { nome: "Cancelado", tom: "danger" },
  faltou: { nome: "Faltou", tom: "warning" },
} as const;

interface Form {
  id?: string;
  cliente_id: string;
  servico_id: string;
  dia: string;
  hora: string;
  duracao_min: string;
  valor: string;
  observacoes: string;
}

export function AgendaView({
  dia,
  hoje,
  agenda,
  clientes,
  servicos,
  msgConfirmacao,
  bloqueios = [],
}: {
  dia: string;
  hoje: string;
  agenda: Agendamento[];
  clientes: ClienteSimples[];
  servicos: ItemCatalogo[];
  msgConfirmacao: string;
  /** Folgas/bloqueios do dia (feitos no painel ou pelo WhatsApp). */
  bloqueios?: BloqueioPainel[];
}) {
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const acao = useStudioAction();
  const [ocupado, setOcupado] = useState<string | null>(null);

  const total = agenda.filter((a) => a.status !== "cancelado").reduce((s, a) => s + a.valor, 0);

  const novo = () => setForm({ cliente_id: "", servico_id: "", dia, hora: "", duracao_min: "60", valor: "", observacoes: "" });
  const editar = (a: Agendamento) => {
    const { dia: d, hora } = partesLocais(a.inicio);
    setForm({ id: a.id, cliente_id: a.cliente_id, servico_id: a.servico_id ?? "", dia: d, hora, duracao_min: String(a.duracao_min), valor: String(a.valor), observacoes: a.observacoes });
  };

  /** Reativa; se outra cliente já ocupa o horário, mostra quem é e pergunta antes de encaixar. */
  const reativar = async (id: string): Promise<Resultado<void>> => {
    const r = await alterarStatusAction(id, "confirmado");
    if (r.ok || !r.message.endsWith(REATIVAR_MESMO_ASSIM)) return r;
    if (!window.confirm(r.message)) return { ok: false, message: "O atendimento continua como estava." };
    return alterarStatusAction(id, "confirmado", true);
  };

  const rodar = <T,>(id: string, fn: () => Promise<Resultado<T>>, sucesso: string, confirmar?: string) => {
    if (confirmar && !window.confirm(confirmar)) return;
    setOcupado(id);
    acao.run(fn, undefined, sucesso);
  };

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Link href={`?dia=${somarDias(dia, -1)}`} aria-label="Dia anterior" className="flex size-10 shrink-0 items-center justify-center rounded-lg border transition hover:bg-muted">
            <ChevronLeft className="size-4" />
          </Link>
          <div className="min-w-0 px-2">
            <p className="font-heading text-lg font-semibold">{formatDiaLongo(dia)}</p>
            <p className="text-xs text-muted-foreground">
              {agenda.filter((a) => a.status !== "cancelado").length} atendimento(s) · previsto {formatBRL(total)}
            </p>
          </div>
          <Link href={`?dia=${somarDias(dia, 1)}`} aria-label="Próximo dia" className="flex size-10 shrink-0 items-center justify-center rounded-lg border transition hover:bg-muted">
            <ChevronRight className="size-4" />
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" aria-label="Ir para a data" value={dia} onChange={(e) => e.target.value && router.push(`?dia=${e.target.value}`)} className="w-auto" />
          {dia !== hoje && (
            <Link href={`?dia=${hoje}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              Hoje
            </Link>
          )}
          <Button size="lg" className="gap-1.5" onClick={novo}>
            <Plus className="size-4" /> Agendar
          </Button>
        </div>
      </div>

      {bloqueios.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Bloqueios do dia">
          {bloqueios.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-300/40 bg-amber-300/5 px-4 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <CalendarOff className="size-4 shrink-0 text-amber-300" />
                <span className="font-medium">Bloqueado · {b.faixa}</span>
                {(b.motivo || b.peloWhatsApp) && <span className="truncate text-muted-foreground">{b.motivo || "pelo WhatsApp"}</span>}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                disabled={acao.pending}
                onClick={() => rodar(b.id, () => removerBloqueioAction(b.id), "Horário liberado. Ele já voltou para a vitrine.", "Desbloquear este horário? Ele volta a aparecer na vitrine.")}
              >
                {ocupado === b.id && acao.pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Desbloquear
              </Button>
            </li>
          ))}
        </ul>
      )}

      {acao.erro && (
        <p role="alert" className="flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" /> {acao.erro}
        </p>
      )}

      {agenda.length === 0 ? (
        <EmptyState
          icon={<CalendarDays />}
          title="Nenhum atendimento"
          description="Este dia está livre. Que tal marcar um horário?"
          action={
            <Button onClick={novo} className="gap-1.5">
              <Plus className="size-4" /> Agendar atendimento
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {agenda.map((a) => {
            const st = STATUS[a.status];
            const hora = formatHora(a.inicio);
            const wa = linkWhatsApp(a.cliente?.telefone, preencherMensagem(msgConfirmacao, { nome: a.cliente?.nome, hora, servico: a.servico?.nome }));
            const carregando = ocupado === a.id && acao.pending;
            const alergia = a.alergias || a.cliente?.alergias || "";
            return (
              <li
                key={a.id}
                className={`flex flex-col gap-3 rounded-2xl border bg-card p-4 ${a.status === "cancelado" ? "opacity-60" : ""} ${a.status === "concluido" ? "border-emerald-400/25" : ""} ${alergia && a.status !== "cancelado" ? "border-amber-300/50" : ""}`}
              >
                {alergia && (
                  <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/40 bg-amber-300/10 px-3 py-2 text-sm text-amber-100">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
                    <span>
                      <strong className="font-semibold text-amber-200">Alergia / sensibilidade:</strong> {alergia}
                    </span>
                  </p>
                )}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-4">
                  <div className="flex w-16 shrink-0 flex-col items-center rounded-xl bg-muted py-2">
                    <span className="font-heading text-xl font-semibold tabular-nums">{hora}</span>
                    <span className="flex items-center gap-0.5 text-xs text-muted-foreground">
                      <Clock className="size-3" /> {a.duracao_min}min
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={a.cliente ? `/dashboard/clientes/${a.cliente.id}` : "#"} className="block truncate font-medium hover:text-primary">
                      {a.cliente?.nome ?? "Cliente removida"}
                    </Link>
                    <p className="truncate text-sm text-muted-foreground">
                      {a.servico?.nome ?? "Sem serviço"} · {formatBRL(a.valor)}
                    </p>
                    {a.observacoes && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">📝 {a.observacoes}</p>}
                    {a.origem === "vitrine" && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone="primary">
                          <Globe /> pela vitrine
                        </Badge>
                        {(() => {
                          const selo = seloDoAviso(a);
                          if (!selo) return null;
                          return (
                            <span title={selo.detalhe ?? undefined}>
                              <Badge tone={selo.tom}>
                                {selo.tom === "warning" ? <BellOff /> : <BellRing />} {selo.texto}
                              </Badge>
                            </span>
                          );
                        })()}
                      </p>
                    )}
                  </div>
                  <Badge tone={st.tom}>{st.nome}</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t pt-3 sm:border-t-0 sm:pt-0">
                  {carregando && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
                  {a.status === "concluido" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1"
                      disabled={acao.pending}
                      onClick={() => rodar(a.id, () => reverterAgendamentoAction(a.id), "Atendimento reaberto. A receita saiu do financeiro.", "Reverter para confirmado? A receita deste atendimento sai do financeiro.")}
                    >
                      <RotateCcw className="size-3.5" /> Reverter
                    </Button>
                  ) : (
                    <>
                      {wa && a.status !== "cancelado" && (
                        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Confirmar pelo WhatsApp" className="flex size-10 shrink-0 items-center justify-center rounded-lg border text-emerald-300 transition hover:bg-emerald-400/10">
                          <MessageCircle className="size-4" />
                        </a>
                      )}
                      <button type="button" aria-label="Editar" onClick={() => editar(a)} className="flex size-10 shrink-0 items-center justify-center rounded-lg border text-muted-foreground transition hover:bg-muted hover:text-foreground">
                        <Pencil className="size-4" />
                      </button>
                      {a.status === "confirmado" || a.status === "agendado" ? (
                        <>
                          <button type="button" aria-label="Marcar falta" title="Faltou" disabled={acao.pending} onClick={() => rodar(a.id, () => alterarStatusAction(a.id, "faltou"), "Falta registrada.", `Marcar que ${a.cliente?.nome ?? "a cliente"} faltou?`)} className="flex size-10 shrink-0 items-center justify-center rounded-lg border text-muted-foreground transition hover:bg-muted hover:text-amber-300">
                            <UserX className="size-4" />
                          </button>
                          <button type="button" aria-label="Cancelar" title="Cancelar" disabled={acao.pending} onClick={() => rodar(a.id, () => alterarStatusAction(a.id, "cancelado"), "Atendimento cancelado. O horário ficou livre.", "Cancelar este atendimento?")} className="flex size-10 shrink-0 items-center justify-center rounded-lg border text-muted-foreground transition hover:bg-muted hover:text-rose-300">
                            <Ban className="size-4" />
                          </button>
                          {a.status === "agendado" && (
                            <Button variant="outline" size="sm" className="gap-1 max-sm:order-last max-sm:grow max-sm:basis-2/5" disabled={acao.pending} onClick={() => rodar(a.id, () => confirmarAgendamentoAction(a.id), "Atendimento confirmado.")}>
                              <Check className="size-3.5" /> Confirmar
                            </Button>
                          )}
                          <Button size="sm" className="gap-1 max-sm:order-last max-sm:grow max-sm:basis-2/5" disabled={acao.pending} onClick={() => rodar(a.id, () => finalizarAgendamentoAction(a.id), "Atendimento finalizado. A receita entrou no financeiro.")}>
                            <CheckCircle2 className="size-3.5" /> Finalizar
                          </Button>
                        </>
                      ) : (
                        <Button variant="outline" size="sm" disabled={acao.pending} onClick={() => rodar(a.id, () => reativar(a.id), "Atendimento reativado.")}>
                          Reativar
                        </Button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Excluir"
                    disabled={acao.pending}
                    onClick={() =>
                      rodar(
                        a.id,
                        () => excluirAgendamentoAction(a.id),
                        "Agendamento excluído.",
                        a.status === "concluido" ? "Excluir? A receita deste atendimento também sai do financeiro." : "Excluir este agendamento?",
                      )
                    }
                    className="ml-auto flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:text-destructive sm:ml-0"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form && <AgendamentoModal form={form} setForm={setForm} clientes={clientes} servicos={servicos} />}
    </div>
  );
}

function AgendamentoModal({
  form,
  setForm,
  clientes,
  servicos,
}: {
  form: Form;
  setForm: (f: Form | null) => void;
  clientes: ClienteSimples[];
  servicos: ItemCatalogo[];
}) {
  const acao = useStudioAction();
  const [busca, setBusca] = useState("");
  const cliente = clientes.find((c) => c.id === form.cliente_id);
  const filtradas = useMemo(
    () => (busca ? clientes.filter((c) => c.nome.toLowerCase().includes(busca.toLowerCase()) || (c.telefone ?? "").includes(busca)) : clientes).slice(0, 8),
    [busca, clientes],
  );
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });

  const escolherServico = (id: string) => {
    const s = servicos.find((x) => x.id === id);
    set({ servico_id: id, valor: s ? String(s.preco) : form.valor, duracao_min: s?.duracao_min ? String(s.duracao_min) : form.duracao_min });
  };

  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    const enviar = () => salvarComEncaixe((encaixe) => salvarAgendamentoAction(form, encaixe), (pergunta) => window.confirm(pergunta));
    acao.run(enviar, () => setForm(null), form.id ? "Atendimento atualizado." : "Atendimento agendado.");
  };

  return (
    <Modal open protegerFormulario onClose={() => setForm(null)} title={form.id ? "Reagendar" : "Novo atendimento"} description="O valor vem do catálogo e pode ser ajustado (desconto, pacote…).">
      <form onSubmit={salvar} className="flex flex-col gap-4">
        <Field>
          <FieldLabel>Cliente</FieldLabel>
          {cliente ? (
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                <Check className="size-4 text-emerald-300" /> {cliente.nome}
              </span>
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => set({ cliente_id: "" })}>
                Trocar
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input autoFocus placeholder="Buscar por nome ou WhatsApp" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-8" />
              </div>
              <ul className="max-h-44 overflow-y-auto rounded-lg border">
                {filtradas.length === 0 ? (
                  <li className="px-3 py-3 text-sm text-muted-foreground">
                    Nenhuma cliente encontrada.{" "}
                    <Link href="/dashboard/clientes" className="text-primary hover:underline">
                      Cadastrar
                    </Link>
                  </li>
                ) : (
                  filtradas.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => set({ cliente_id: c.id })} className="flex w-full justify-between px-3 py-2 text-left text-sm transition hover:bg-muted">
                        <span>{c.nome}</span>
                        <span className="text-xs text-muted-foreground">{c.telefone}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="servico">Serviço</FieldLabel>
          <NativeSelect id="servico" value={form.servico_id} onChange={(e) => escolherServico(e.target.value)}>
            <option value="">Selecione…</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.tipo === "campanha" ? "🎁 " : ""}
                {s.nome} · {formatBRL(s.preco)}
              </option>
            ))}
          </NativeSelect>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="dia">Data</FieldLabel>
            <Input id="dia" type="date" required value={form.dia} onChange={(e) => set({ dia: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="hora">Horário</FieldLabel>
            <Input id="hora" type="time" required value={form.hora} onChange={(e) => set({ hora: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="duracao">Duração (min)</FieldLabel>
            <Input id="duracao" type="number" min={5} max={600} step={5} required value={form.duracao_min} onChange={(e) => set({ duracao_min: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="valor">Valor (R$)</FieldLabel>
            <Input id="valor" type="number" min={0} step="0.01" inputMode="decimal" required value={form.valor} onChange={(e) => set({ valor: e.target.value })} />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="obs">Observações</FieldLabel>
          <Textarea id="obs" rows={2} maxLength={1000} value={form.observacoes} onChange={(e) => set({ observacoes: e.target.value })} placeholder="Ex.: manutenção, trazer referência…" />
        </Field>

        {acao.erro && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" /> {acao.erro}
          </p>
        )}
        <Button type="submit" size="lg" disabled={acao.pending || !form.cliente_id} className="h-10 gap-2">
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          {form.id ? "Salvar alteração" : "Agendar"}
        </Button>
      </form>
    </Modal>
  );
}
