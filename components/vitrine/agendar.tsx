"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowLeft, CalendarCheck, CalendarDays, Check, Clock, Loader2, MessageCircle, Sparkles, TriangleAlert } from "lucide-react";
import { agendarAction, horariosLivresAction } from "@/app/actions/vitrine";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import type { Comprovante } from "@/lib/data/public/agendamento";
import { formatBRL, hojeISO } from "@/lib/studio/format";
import { diaCurtoPt, diaLongoPt, mascaraWhatsApp, mesCurtoPt, nomeBonito } from "@/lib/studio/texto-pt";
import { enviarReserva, HORARIOS_SEM_CONEXAO } from "@/lib/studio/reserva";
import { proximosDias, SIGLAS_DIAS, diaDaSemana } from "@/lib/studio/horarios";
import type { HorariosConfig } from "@/lib/studio/types";
import { cn } from "@/lib/utils";

export interface ServicoAgendavel {
  id: string;
  nome: string;
  preco: number;
  duracaoMin: number | null;
  /** false = valor sob consulta: o fluxo não mostra o preço. */
  exibirValor?: boolean;
}

type Etapa = "horario" | "dados" | "pronto";

/** Botão "Agendar" de um procedimento + fluxo de agendamento (mobile-first). */
export function AgendarProcedimento({
  servico,
  horarios,
  tema,
  destaque = false,
}: {
  servico: ServicoAgendavel;
  horarios: HorariosConfig;
  tema: React.CSSProperties;
  destaque?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  // "Hoje" só é calculado ao abrir (no navegador): a página fica pré-renderizada e em cache.
  const [hoje, setHoje] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        aria-label={`Agendar ${servico.nome}`}
        onClick={() => {
          setHoje(hojeISO());
          setAberto(true);
        }}
        className={
          destaque
            ? "flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
            : "flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-primary/50 px-4 text-sm font-medium text-primary transition hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
        }
      >
        <CalendarDays className="size-4" /> Agendar
      </button>
      {aberto && hoje && <FluxoAgendamento servico={servico} horarios={horarios} hoje={hoje} tema={tema} onClose={() => setAberto(false)} />}
    </>
  );
}

/** Fluxo de agendamento (escolha do horário → dados → comprovante), aberto pelo botão ou pelos detalhes. */
export function FluxoAgendamento({
  servico,
  horarios,
  hoje,
  tema,
  onClose,
}: {
  servico: ServicoAgendavel;
  horarios: HorariosConfig;
  hoje: string;
  tema: React.CSSProperties;
  onClose: () => void;
}) {
  const dias = proximosDias(horarios, hoje).filter((d) => d.aberto).slice(0, 21);
  const [etapa, setEtapa] = useState<Etapa>("horario");
  const [dia, setDia] = useState<string | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, startCarregar] = useTransition();
  const [enviando, startEnviar] = useTransition();
  const [comprovante, setComprovante] = useState<Comprovante | null>(null);
  const [f, setF] = useState({ nome: "", telefone: "", nascimento: "", alergias: "", observacoes: "", site: "" });
  const pedido = useRef(0);
  /** Horário cujo envio ficou sem resposta: pode já estar reservado para esta cliente. */
  const incerta = useRef<string | null>(null);
  /** Uma chave por serviço e horário: reenviar depois de uma queda devolve a mesma reserva. */
  const reserva = useRef({ alvo: "", chave: "" });

  const escolherDia = (d: string, aviso: string | null = null) => {
    setDia(d);
    setHora(null);
    setSlots(null);
    setErro(aviso);
    const n = ++pedido.current;
    startCarregar(async () => {
      const r = await horariosLivresAction(servico.id, d).catch(() => ({ ok: false as const, message: HORARIOS_SEM_CONEXAO }));
      if (n !== pedido.current) return; // a cliente já trocou de dia
      if (r.ok) setSlots(r.data);
      else setErro(r.message);
    });
  };

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dia || !hora) return;
    setErro(null);
    startEnviar(async () => {
      const chave = `${dia} ${hora}`;
      const alvo = `${servico.id} ${chave}`;
      if (reserva.current.alvo !== alvo) reserva.current = { alvo, chave: crypto.randomUUID() };
      const r = await enviarReserva(() => agendarAction({ servico_id: servico.id, dia, hora, chave: reserva.current.chave, ...f }), { jaIncerta: incerta.current === chave });
      if (r.tipo === "ok") {
        setComprovante(r.data);
        setEtapa("pronto");
        return;
      }
      // Sem resposta: fica nesta tela, com tudo preenchido, e orienta a conferir antes de marcar outro.
      if (r.tipo === "incerta") incerta.current = chave;
      setErro(r.message);
      // Horário tomado por outra cliente: volta para a escolha com a lista atualizada.
      if (r.tipo === "recusada" && r.trocarHorario) {
        setEtapa("horario");
        escolherDia(dia, r.message);
      }
    });
  };

  const titulo = etapa === "pronto" ? "Agendamento confirmado" : etapa === "dados" ? "Seus dados" : "Escolha o horário";
  const mostrarValor = servico.exibirValor !== false;
  const resumo = [servico.nome, mostrarValor ? formatBRL(servico.preco) : "", servico.duracaoMin ? `${servico.duracaoMin} min` : ""].filter(Boolean).join(" · ");

  return (
    <Modal open onClose={onClose} title={titulo} description={etapa === "pronto" ? undefined : resumo} style={tema}>
      {etapa === "horario" && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Dia</span>
            {dias.length === 0 ? (
              <p className="text-sm text-muted-foreground">A agenda online está fechada no momento. Fale com o estúdio pelo WhatsApp.</p>
            ) : (
              <div className="-mx-6 flex snap-x scroll-px-6 gap-2 overflow-x-auto px-6 pb-1" role="listbox" aria-label="Dias disponíveis">
                {dias.map(({ dia: d }) => {
                  const sel = d === dia;
                  return (
                    <button
                      key={d}
                      type="button"
                      role="option"
                      aria-selected={sel}
                      onClick={() => escolherDia(d)}
                      className={cn(
                        "flex w-16 shrink-0 snap-start flex-col items-center gap-0.5 rounded-2xl border py-2.5 transition",
                        sel ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/60",
                      )}
                    >
                      <span className={cn("text-[11px] uppercase tracking-wide", sel ? "" : "text-muted-foreground")}>{d === hoje ? "Hoje" : SIGLAS_DIAS[diaDaSemana(d)]}</span>
                      <span className="font-heading text-xl font-semibold tabular-nums">{d.slice(8)}</span>
                      <span className={cn("text-[10px]", sel ? "" : "text-muted-foreground")}>{mesCurtoPt(d)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {dia && !(erro && slots === null && !carregando) && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Horários livres · {diaLongoPt(dia)}</span>
              {carregando || slots === null ? (
                <div className="grid grid-cols-4 gap-2" aria-busy="true">
                  {Array.from({ length: 8 }, (_, i) => (
                    <div key={i} className="h-10 animate-pulse rounded-xl bg-muted" />
                  ))}
                </div>
              ) : slots.length === 0 ? (
                <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">Sem horários livres neste dia. Escolha outra data. 💗</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 min-[380px]:grid-cols-4" role="listbox" aria-label="Horários livres">
                  {slots.map((h) => (
                    <button
                      key={h}
                      type="button"
                      role="option"
                      aria-selected={h === hora}
                      onClick={() => setHora(h)}
                      className={cn(
                        "h-11 rounded-xl border text-sm font-medium tabular-nums transition",
                        h === hora ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/60",
                      )}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {erro && <Aviso msg={erro} />}
          <button
            type="button"
            disabled={!dia || !hora}
            onClick={() => setEtapa("dados")}
            className="sticky bottom-0 z-10 flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground shadow-[0_-12px_24px_8px_var(--card)] transition hover:brightness-105 disabled:opacity-100 disabled:bg-muted disabled:text-muted-foreground"
          >
            Continuar {dia && hora ? `· ${diaCurtoPt(dia)} às ${hora}` : ""}
          </button>
        </div>
      )}

      {etapa === "dados" && dia && hora && (
        <form onSubmit={confirmar} className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
            <span className="flex items-center gap-2">
              <CalendarCheck className="size-4 shrink-0 text-primary" />
              {diaLongoPt(dia)} às {hora}
            </span>
            <button type="button" onClick={() => setEtapa("horario")} className="flex shrink-0 items-center gap-1 text-xs text-primary hover:underline">
              <ArrowLeft className="size-3" /> Trocar
            </button>
          </div>
          <Field>
            <FieldLabel htmlFor="ag-nome">Nome completo</FieldLabel>
            <Input id="ag-nome" required minLength={2} maxLength={120} autoComplete="name" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="ag-tel">WhatsApp</FieldLabel>
              <Input id="ag-tel" required inputMode="tel" autoComplete="tel" placeholder="(00) 90000-0000" value={f.telefone} maxLength={16} onChange={(e) => setF({ ...f, telefone: mascaraWhatsApp(e.target.value) })} />
            </Field>
            <Field>
              <FieldLabel htmlFor="ag-nasc">Data de nascimento</FieldLabel>
              <Input id="ag-nasc" type="date" autoComplete="bday" max={hoje} value={f.nascimento} onChange={(e) => setF({ ...f, nascimento: e.target.value })} />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="ag-alergias">Alergias ou sensibilidades</FieldLabel>
            <Textarea id="ag-alergias" rows={2} maxLength={500} placeholder="Ex.: alergia a cola, olhos sensíveis, látex…" value={f.alergias} onChange={(e) => setF({ ...f, alergias: e.target.value })} />
            <FieldDescription>Importante para a sua segurança. Se não tiver, deixe em branco.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="ag-obs">Observações (opcional)</FieldLabel>
            <Textarea id="ag-obs" rows={2} maxLength={500} placeholder="Ex.: é manutenção, prefiro efeito mais natural…" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} />
          </Field>
          {/* Campo-isca: invisível para pessoas, robôs costumam preencher. */}
          <input type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-px w-px opacity-0" value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} />
          {erro && <Aviso msg={erro} />}
          <button
            type="submit"
            disabled={enviando}
            className="sticky bottom-0 z-10 flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold uppercase tracking-[0.12em] text-primary-foreground shadow-[0_-12px_24px_8px_var(--card)] transition hover:brightness-105 disabled:opacity-60"
          >
            {enviando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirmar agendamento
          </button>
          <p className="text-center text-xs text-muted-foreground">
            Seus dados são usados apenas para confirmar seu horário. Veja nossa{" "}
            {/* Nova aba: a cliente não perde o que já preencheu no agendamento. */}
            <a href="/privacidade" target="_blank" rel="noopener" className="underline decoration-current/40 underline-offset-2 transition hover:text-foreground">
              Política de Privacidade
            </a>
            .
          </p>
        </form>
      )}

      {etapa === "pronto" && comprovante && <ComprovanteView c={comprovante} onClose={onClose} mostrarValor={mostrarValor} />}
    </Modal>
  );
}

function ComprovanteView({ c, onClose, mostrarValor = true }: { c: Comprovante; onClose: () => void; mostrarValor?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-7" />
        </span>
        <p className="font-heading text-2xl font-semibold">Tudo certo, {nomeBonito(c.nome).split(" ")[0]}! ✨</p>
        <p className="text-sm text-muted-foreground">
          {c.estudioAvisado ? "O estúdio já recebeu o seu agendamento." : "Seu horário está reservado; o estúdio vai confirmar com você."}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl border bg-background/40 p-4 text-sm" aria-label="Comprovante do agendamento">
        <dt className="text-muted-foreground">Procedimento</dt>
        <dd className="font-medium">{c.servico}</dd>
        <dt className="text-muted-foreground">Data</dt>
        <dd className="font-medium">{diaLongoPt(c.dia)}</dd>
        <dt className="text-muted-foreground">Horário</dt>
        <dd className="flex items-center gap-1 font-medium">
          <Clock className="size-3.5 text-primary" /> {c.hora} às {c.horaFim}
        </dd>
        {mostrarValor && (
          <>
            <dt className="text-muted-foreground">Valor</dt>
            <dd className="font-heading font-semibold text-primary">{formatBRL(c.valor)}</dd>
          </>
        )}
        {c.alergias && (
          <>
            <dt className="text-muted-foreground">Alergias</dt>
            <dd className="font-medium">{c.alergias}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Código</dt>
        <dd className="font-mono tracking-wider">{c.codigo}</dd>
      </dl>
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" /> Tire um print deste comprovante. Para remarcar ou cancelar, fale com o estúdio pelo WhatsApp.
      </p>
      <div className="flex flex-col gap-2">
        {c.whatsappEstudio && (
          <a href={c.whatsappEstudio} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-full border border-primary/50 text-sm font-medium text-primary transition hover:bg-primary hover:text-primary-foreground">
            <MessageCircle className="size-4" /> Falar com o estúdio
          </a>
        )}
        <button type="button" onClick={onClose} className="h-11 rounded-full text-sm text-muted-foreground transition hover:text-foreground">
          Concluir
        </button>
      </div>
    </div>
  );
}

function Aviso({ msg }: { msg: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> {msg}
    </p>
  );
}
