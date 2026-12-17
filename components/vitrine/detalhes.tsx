"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Images, MessageCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import type { VitrineServico } from "@/lib/data/public/vitrine";
import { formatBRL, hojeISO } from "@/lib/studio/format";
import type { HorariosConfig } from "@/lib/studio/types";
import { textosDoCartao } from "@/lib/studio/vitrine-texto";
import { cn } from "@/lib/utils";
import { FluxoAgendamento } from "./agendar";
import { CTA, duracaoTexto } from "./links";

// Detalhes de um procedimento/curso da vitrine: galeria com todas as fotos (capa + extras do
// Catálogo), descrição COMPLETA, duração e valor, e o botão principal. Agendáveis abrem o
// agendamento já com o procedimento escolhido; cursos (ou sem agenda) levam ao WhatsApp.
// No celular o Modal vira folha que sobe da base, com rolagem interna.

/** Capa + fotos extras, sem repetição. */
export function fotosDoItem(item: Pick<VitrineServico, "imagemUrl" | "fotos">): string[] {
  return [...new Set([item.imagemUrl, ...item.fotos].filter((f): f is string => Boolean(f)))];
}

/** Carrossel por toque (scroll-snap nativo) com setas, contador e miniaturas. */
export function GaleriaFotos({ fotos, nome }: { fotos: string[]; nome: string }) {
  const trilho = useRef<HTMLDivElement>(null);
  const [atual, setAtual] = useState(0);
  const total = fotos.length;

  const irPara = (i: number) => {
    const el = trilho.current;
    if (!el) return;
    const alvo = (i + total) % total;
    el.scrollTo({ left: alvo * el.clientWidth, behavior: "smooth" });
    setAtual(alvo);
  };

  if (total === 0) return null;
  return (
    <div className="flex flex-col gap-3" aria-roledescription="carrossel" aria-label={`Fotos de ${nome}`}>
      <div className="relative overflow-hidden rounded-2xl border border-[var(--borda)] bg-muted">
        <div
          ref={trilho}
          className="flex aspect-[4/3] snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(e) => {
            const el = e.currentTarget;
            const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
            if (i !== atual) setAtual(i);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") irPara(atual + 1);
            if (e.key === "ArrowLeft") irPara(atual - 1);
          }}
          tabIndex={0}
          aria-live="polite"
        >
          {fotos.map((src, i) => (
            <div key={src} className="relative h-full w-full shrink-0 snap-center" role="group" aria-roledescription="foto" aria-label={`${i + 1} de ${total}`}>
              <Image src={src} alt={`${nome} — foto ${i + 1}`} fill priority={i === 0} sizes="(min-width: 640px) 640px, 100vw" className="object-cover object-[50%_30%]" />
            </div>
          ))}
        </div>
        {total > 1 && (
          <>
            <button
              type="button"
              aria-label="Foto anterior"
              onClick={() => irPara(atual - 1)}
              className="absolute left-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand-rosa)]/60"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Próxima foto"
              onClick={() => irPara(atual + 1)}
              className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand-rosa)]/60"
            >
              <ChevronRight className="size-5" />
            </button>
            <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium tabular-nums text-white backdrop-blur-sm">
              {atual + 1} / {total}
            </span>
          </>
        )}
      </div>
      {total > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]" aria-label="Miniaturas">
          {fotos.map((src, i) => (
            <li key={src} className="shrink-0">
              <button
                type="button"
                aria-label={`Ver foto ${i + 1}`}
                aria-current={i === atual}
                onClick={() => irPara(i)}
                className={cn(
                  "relative block h-12 w-16 overflow-hidden rounded-lg border-2 transition",
                  i === atual ? "border-[var(--brand-rosa)]" : "border-transparent opacity-60 hover:opacity-100",
                )}
              >
                <Image src={src} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Modal de detalhes. "Agendar este procedimento" troca para o agendamento já com o item escolhido. */
export function DetalhesModal({
  item,
  horarios,
  tema,
  whatsHref,
  onClose,
}: {
  item: VitrineServico;
  horarios: HorariosConfig;
  tema: React.CSSProperties;
  /** Link do WhatsApp com a mensagem pronta (cursos e itens sem agenda). */
  whatsHref?: string;
  onClose: () => void;
}) {
  const [hoje, setHoje] = useState<string | null>(null);
  const { combo, descricao } = textosDoCartao(item.combo, item.descricao);
  const fotos = fotosDoItem(item);

  if (hoje) {
    return (
      <FluxoAgendamento
        servico={{ id: item.id, nome: item.nome, preco: item.preco, duracaoMin: item.duracaoMin, exibirValor: item.exibirValor }}
        horarios={horarios}
        hoje={hoje}
        tema={tema}
        onClose={onClose}
      />
    );
  }

  return (
    <Modal open onClose={onClose} title={item.nome} description={combo ?? undefined} style={tema} className="sm:max-w-2xl">
      <div className="flex flex-col gap-6 pb-1">
        <GaleriaFotos fotos={fotos} nome={item.nome} />
        {descricao && <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/85 [overflow-wrap:anywhere]">{descricao}</p>}
        <dl className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1 rounded-2xl border border-[var(--borda)] bg-background/40 px-4 py-3">
            <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{item.tipo === "curso" ? "Carga horária" : "Duração"}</dt>
            <dd className="flex items-center gap-1.5 font-heading text-xl font-semibold">
              <Clock className="size-4 text-[var(--brand-rosa)]" /> {item.duracaoMin ? duracaoTexto(item.duracaoMin) : "A combinar"}
            </dd>
          </div>
          <div className="flex flex-col gap-1 rounded-2xl border border-[var(--borda)] bg-background/40 px-4 py-3">
            <dt className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{item.tipo === "curso" ? "Investimento" : "Valor"}</dt>
            <dd className={cn("font-heading font-semibold text-[var(--brand-rosa)]", item.exibirValor ? "text-xl tabular-nums" : "text-lg")}>
              {item.exibirValor ? formatBRL(item.preco) : "Sob consulta"}
            </dd>
          </div>
        </dl>
        {/* Botão principal fixo na base da rolagem: sempre à mão no celular. */}
        <div className="sticky bottom-0 -mx-6 -mb-5 border-t border-[var(--borda)] bg-card/95 px-6 py-4 backdrop-blur-md">
          {item.agendavel ? (
            <button
              type="button"
              onClick={() => setHoje(hojeISO())}
              className={`flex h-13 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold uppercase tracking-[0.16em] ${CTA} focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand-rosa)]/50`}
            >
              <CalendarDays className="size-4" /> Agendar este procedimento
            </button>
          ) : (
            whatsHref && (
              <a
                href={whatsHref}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex h-13 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold ${CTA}`}
              >
                <MessageCircle className="size-4" /> Falar no WhatsApp e saber mais
              </a>
            )
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Botão "Ver detalhes e fotos" autônomo (usado nos cartões renderizados no servidor, ex.: cursos). */
export function BotaoDetalhes({
  item,
  horarios,
  tema,
  whatsHref,
  className,
}: {
  item: VitrineServico;
  horarios: HorariosConfig;
  tema: React.CSSProperties;
  whatsHref?: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const extras = fotosDoItem(item).length;
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className={cn(
          "flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--brand-rosa)] underline decoration-[var(--brand-rosa)]/40 underline-offset-4 transition hover:decoration-[var(--brand-rosa)]",
          className,
        )}
      >
        <Images className="size-4" /> Ver detalhes{extras > 1 ? ` e ${extras} fotos` : ""}
      </button>
      {aberto && <DetalhesModal item={item} horarios={horarios} tema={tema} whatsHref={whatsHref} onClose={() => setAberto(false)} />}
    </>
  );
}
