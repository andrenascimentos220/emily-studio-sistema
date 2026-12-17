"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Archive, Cake, Crown, Loader2, Plus, Search, Settings2, TriangleAlert, UserPlus, Users } from "lucide-react";
import { salvarClienteAction, salvarConfigAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { Badge, EmptyState } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { formatAniversario, formatBRL, formatData } from "@/lib/studio/format";
import type { ClienteResumo, StudioConfig } from "@/lib/studio/types";

type Filtro = "todas" | "vip" | "aniversario";

export function ClientesView({ clientes, config, verArquivadas }: { clientes: ClienteResumo[]; config: StudioConfig; verArquivadas: boolean }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [nova, setNova] = useState(false);
  const [ajustes, setAjustes] = useState(false);

  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return clientes.filter(
      (c) =>
        (!b || c.nome.toLowerCase().includes(b) || (c.telefone ?? "").replace(/\D/g, "").includes(b.replace(/\D/g, "") || "§")) &&
        (filtro === "todas" || (filtro === "vip" ? c.vip : c.aniversario_no_mes)),
    );
  }, [busca, filtro, clientes]);

  const contagem = { todas: clientes.length, vip: clientes.filter((c) => c.vip).length, aniversario: clientes.filter((c) => c.aniversario_no_mes).length };

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou WhatsApp" className="h-10 pl-9" aria-label="Buscar clientes" />
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["todas", "Todas", Users],
              ["vip", "VIP", Crown],
              ["aniversario", "Aniversariantes", Cake],
            ] as const
          ).map(([id, nome, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filtro === id}
              onClick={() => setFiltro(id)}
              className={`flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${filtro === id ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Icon className="size-3.5" /> {nome} <span className="text-xs opacity-70">{contagem[id]}</span>
            </button>
          ))}
          <Button variant="outline" size="lg" className="gap-1.5" onClick={() => setAjustes(true)}>
            <Settings2 className="size-4" /> Ajustes
          </Button>
          <Button size="lg" className="gap-1.5" onClick={() => setNova(true)}>
            <UserPlus className="size-4" /> Nova cliente
          </Button>
        </div>
      </div>

      {lista.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={busca || filtro !== "todas" ? "Nenhuma cliente encontrada" : verArquivadas ? "Nenhuma cliente arquivada" : "Cadastre sua primeira cliente"}
          description={busca || filtro !== "todas" ? "Tente outra busca ou filtro." : "As fichas guardam o histórico de consumo e observações técnicas."}
          action={
            !busca && filtro === "todas" && !verArquivadas ? (
              <Button className="gap-1.5" onClick={() => setNova(true)}>
                <Plus className="size-4" /> Nova cliente
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((c) => (
            <li key={c.id}>
              <Link href={`/dashboard/clientes/${c.id}`} className="group flex h-full flex-col gap-4 rounded-2xl border bg-card p-5 transition hover:border-primary/40">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-heading text-lg font-semibold group-hover:text-primary">{c.nome}</p>
                    <p className="text-xs text-muted-foreground">{c.telefone || "WhatsApp não cadastrado"}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {c.alergias && (
                      <Badge tone="danger">
                        <TriangleAlert /> Alergia
                      </Badge>
                    )}
                    {c.vip && (
                      <Badge tone="warning">
                        <Crown /> VIP
                      </Badge>
                    )}
                    {c.aniversario_no_mes && c.data_nascimento && (
                      <Badge tone="primary">
                        <Cake /> {formatAniversario(c.data_nascimento)}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="mt-auto flex items-end justify-between border-t pt-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Total consumido</p>
                    <p className="font-heading text-lg font-semibold tabular-nums text-primary">{formatBRL(c.total_gasto)}</p>
                  </div>
                  <p className="text-right text-xs text-muted-foreground">
                    {c.qtd_atendimentos} atendimento(s)
                    {c.ultimo_atendimento && (
                      <>
                        <br />
                        último em {formatData(c.ultimo_atendimento)}
                      </>
                    )}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Link
        href={verArquivadas ? "/dashboard/clientes" : "/dashboard/clientes?arquivadas=1"}
        className={buttonVariants({ variant: "ghost", className: "min-h-10 w-fit gap-1.5 text-muted-foreground" })}
      >
        <Archive className="size-4" /> {verArquivadas ? "Voltar para as clientes ativas" : "Ver clientes arquivadas"}
      </Link>

      {nova && <NovaClienteModal onClose={() => setNova(false)} />}
      {ajustes && <AjustesModal config={config} onClose={() => setAjustes(false)} />}
    </div>
  );
}

function NovaClienteModal({ onClose }: { onClose: () => void }) {
  const acao = useStudioAction();
  const [f, setF] = useState({ nome: "", telefone: "", data_nascimento: "", observacoes: "", alergias: "" });
  return (
    <Modal open protegerFormulario onClose={onClose} title="Nova cliente">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.run(() => salvarClienteAction(f), onClose, "Cliente cadastrada.");
        }}
      >
        <Field>
          <FieldLabel htmlFor="nome">Nome completo</FieldLabel>
          <Input id="nome" autoFocus required maxLength={120} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="tel">WhatsApp</FieldLabel>
            <Input id="tel" inputMode="tel" placeholder="(73) 99999-0000" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="nasc">Nascimento</FieldLabel>
            <Input id="nasc" type="date" value={f.data_nascimento} onChange={(e) => setF({ ...f, data_nascimento: e.target.value })} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="alergias">Alergias / sensibilidades</FieldLabel>
          <Input id="alergias" maxLength={500} placeholder="Ex.: cianoacrilato, látex…" value={f.alergias} onChange={(e) => setF({ ...f, alergias: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="obs">Observações técnicas</FieldLabel>
          <Textarea id="obs" rows={3} maxLength={4000} placeholder="Alergias, preferências de cílios/sobrancelha…" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10 gap-2" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />} Cadastrar
        </Button>
      </form>
    </Modal>
  );
}

function AjustesModal({ config, onClose }: { config: StudioConfig; onClose: () => void }) {
  const acao = useStudioAction();
  const [f, setF] = useState({
    vip_limite: String(config.vip_limite),
    msg_aniversario: config.msg_aniversario,
    msg_confirmacao: config.msg_confirmacao,
    dizimo_percentual: String(config.dizimo_percentual),
  });
  return (
    <Modal open protegerFormulario onClose={onClose} title="Ajustes do estúdio" description="Valem para todos os aparelhos (ficam salvos no banco).">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.run(() => salvarConfigAction(f), onClose, "Ajustes salvos.");
        }}
      >
        <Field>
          <FieldLabel htmlFor="vip">Valor para virar VIP (R$)</FieldLabel>
          <Input id="vip" type="number" min={0} step="0.01" value={f.vip_limite} onChange={(e) => setF({ ...f, vip_limite: e.target.value })} />
          <FieldDescription>Total consumido a partir do qual a cliente ganha o selo VIP.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="aniv">Mensagem de aniversário</FieldLabel>
          <Textarea id="aniv" rows={3} maxLength={600} value={f.msg_aniversario} onChange={(e) => setF({ ...f, msg_aniversario: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="conf">Mensagem de confirmação de horário</FieldLabel>
          <Textarea id="conf" rows={3} maxLength={600} value={f.msg_confirmacao} onChange={(e) => setF({ ...f, msg_confirmacao: e.target.value })} />
          <FieldDescription>
            Use <strong className="text-primary">[NOME]</strong>, <strong className="text-primary">[HORA]</strong> e <strong className="text-primary">[SERVICO]</strong>: o painel preenche sozinho.
          </FieldDescription>
        </Field>
        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : "Salvar ajustes"}
        </Button>
      </form>
    </Modal>
  );
}

