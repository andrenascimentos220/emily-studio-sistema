"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Cake, CalendarDays, Crown, Loader2, MessageCircle, Receipt, Save, ShoppingBag, Sparkles, TriangleAlert } from "lucide-react";
import { arquivarClienteAction, salvarClienteAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { Badge, Panel, StatCard } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { formatAniversario, formatBRL, formatData, formatHora, partesLocais } from "@/lib/studio/format";
import type { Agendamento, ClienteResumo, Lancamento, StudioConfig } from "@/lib/studio/types";
import { linkWhatsApp, preencherMensagem } from "@/lib/studio/whatsapp";

const STATUS_NOME = { agendado: "Agendado", confirmado: "Confirmado", concluido: "Concluído", cancelado: "Cancelado", faltou: "Faltou" } as const;

export function FichaCliente({
  cliente,
  consumo,
  agendamentos,
  config,
}: {
  cliente: ClienteResumo;
  consumo: Lancamento[];
  agendamentos: Agendamento[];
  config: StudioConfig;
}) {
  const salvar = useStudioAction();
  const arquivar = useStudioAction();
  const [f, setF] = useState({
    nome: cliente.nome,
    telefone: cliente.telefone ?? "",
    data_nascimento: cliente.data_nascimento ?? "",
    observacoes: cliente.observacoes,
    alergias: cliente.alergias ?? "",
  });
  const [salvo, setSalvo] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const alterado = f.nome !== cliente.nome || f.telefone !== (cliente.telefone ?? "") || f.data_nascimento !== (cliente.data_nascimento ?? "") || f.observacoes !== cliente.observacoes || f.alergias !== (cliente.alergias ?? "");

  const abrirWhatsApp = () =>
    setMensagem(cliente.aniversario_no_mes ? preencherMensagem(config.msg_aniversario, { nome: cliente.nome }) : `Olá ${cliente.nome.split(" ")[0]}! Tudo bem? ✨ `);
  const falta = Math.max(0, config.vip_limite - cliente.total_gasto);
  const link = mensagem !== null ? linkWhatsApp(f.telefone, mensagem) : null;

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex flex-col gap-3 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {cliente.vip && (
              <Badge tone="warning">
                <Crown /> VIP
              </Badge>
            )}
            {cliente.aniversario_no_mes && cliente.data_nascimento && (
              <Badge tone="primary">
                <Cake /> Aniversário em {formatAniversario(cliente.data_nascimento)}
              </Badge>
            )}
            {cliente.arquivado_em && <Badge>Arquivada</Badge>}
          </div>
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{cliente.nome}</h1>
          <p className="text-sm text-muted-foreground">Cliente desde {formatData(cliente.created_at.slice(0, 10))}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" className="gap-1.5 text-emerald-300" onClick={abrirWhatsApp} disabled={!f.telefone}>
            <MessageCircle className="size-4" /> WhatsApp
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="gap-1.5 text-muted-foreground"
            disabled={arquivar.pending}
            onClick={() => {
              const arq = !cliente.arquivado_em;
              if (arq && !window.confirm("Arquivar esta cliente? O histórico financeiro é mantido e você pode reativar depois.")) return;
              arquivar.run(() => arquivarClienteAction(cliente.id, arq), undefined, arq ? "Cliente arquivada. O histórico foi mantido." : "Cliente reativada.");
            }}
          >
            {cliente.arquivado_em ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            {cliente.arquivado_em ? "Reativar" : "Arquivar"}
          </Button>
        </div>
      </div>
      <FormError msg={arquivar.erro} />
      {cliente.alergias && (
        <p role="note" className="flex items-start gap-2.5 rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-amber-100">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-300" />
          <span>
            <strong className="block font-semibold text-amber-200">Alergia / sensibilidade — confira antes do atendimento</strong>
            {cliente.alergias}
          </span>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={<Receipt />} label="Total consumido" value={formatBRL(cliente.total_gasto)} tone="highlight" />
        <StatCard icon={<CalendarDays />} label="Atendimentos" value={String(cliente.qtd_atendimentos)} hint={cliente.ultimo_atendimento ? `Último em ${formatData(cliente.ultimo_atendimento)}` : "Nenhum ainda"} />
        <StatCard
          icon={<Crown />}
          label="Status VIP"
          value={cliente.vip ? "VIP" : formatBRL(falta)}
          hint={cliente.vip ? `Acima de ${formatBRL(config.vip_limite)}` : `faltam para o VIP (${formatBRL(config.vip_limite)})`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Prontuário" icon={<Sparkles />}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setSalvo(false);
              salvar.run(() => salvarClienteAction({ id: cliente.id, ...f }), () => setSalvo(true), "Ficha salva.");
            }}
          >
            <Field>
              <FieldLabel htmlFor="nome">Nome completo</FieldLabel>
              <Input id="nome" required maxLength={120} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="tel">WhatsApp</FieldLabel>
                <Input id="tel" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="nasc">Nascimento</FieldLabel>
                <Input id="nasc" type="date" value={f.data_nascimento} onChange={(e) => setF({ ...f, data_nascimento: e.target.value })} />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="alergias">Alergias / sensibilidades</FieldLabel>
              <Textarea id="alergias" rows={2} maxLength={500} placeholder="Ex.: alergia a cianoacrilato, olhos sensíveis, látex…" value={f.alergias} onChange={(e) => setF({ ...f, alergias: e.target.value })} className={f.alergias ? "border-amber-300/50" : ""} />
            </Field>
            <Field>
              <FieldLabel htmlFor="obs">Observações técnicas</FieldLabel>
              <Textarea id="obs" rows={6} maxLength={4000} placeholder="Alergias, curvatura e espessura preferidas, histórico…" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
            </Field>
            <FormError msg={salvar.erro} />
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">{salvo && !alterado ? "Ficha salva." : alterado ? "Alterações não salvas." : ""}</span>
              <Button type="submit" size="lg" className="gap-1.5" disabled={salvar.pending || !alterado}>
                {salvar.pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Salvar ficha
              </Button>
            </div>
          </form>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Consumo" icon={<ShoppingBag />}>
            {consumo.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem consumo registrado ainda.</p>
            ) : (
              <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
                {consumo.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 rounded-xl border bg-background/40 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.descricao}</p>
                      <p className="text-xs text-muted-foreground">{formatData(l.data)}</p>
                    </div>
                    <span className="shrink-0 font-heading font-semibold tabular-nums text-primary">{formatBRL(l.valor)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Atendimentos" icon={<CalendarDays />}>
            {agendamentos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum atendimento marcado.</p>
            ) : (
              <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                {agendamentos.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl border bg-background/40 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">
                      {formatData(partesLocais(a.inicio).dia)} · {formatHora(a.inicio)} · {a.servico?.nome ?? "Sem serviço"}
                    </span>
                    <Badge tone={a.status === "concluido" ? "success" : a.status === "cancelado" ? "danger" : a.status === "faltou" ? "warning" : "primary"}>
                      {STATUS_NOME[a.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {mensagem !== null && (
        <Modal open onClose={() => setMensagem(null)} title="Falar com a cliente" description="Edite a mensagem antes de abrir o WhatsApp.">
          <div className="flex flex-col gap-4">
            <Textarea rows={5} value={mensagem} onChange={(e) => setMensagem(e.target.value)} aria-label="Mensagem" />
            {link ? (
              <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => setMensagem(null)} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 text-sm font-medium text-white transition hover:bg-emerald-500">
                <MessageCircle className="size-4" /> Abrir no WhatsApp
              </a>
            ) : (
              <FormError msg="Cadastre um WhatsApp válido (com DDD) para enviar." />
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
