"use client";

import { useState } from "react";
import Image from "next/image";
import { Clock, Images, Sparkles } from "lucide-react";
import type { VitrineServico } from "@/lib/data/public/vitrine";
import { formatBRL } from "@/lib/studio/format";
import type { HorariosConfig } from "@/lib/studio/types";
import { textosDoCartao } from "@/lib/studio/vitrine-texto";
import { AgendarProcedimento } from "./agendar";
import { DetalhesModal, fotosDoItem } from "./detalhes";
import { duracaoTexto } from "./links";

// Cartões da vitrine. A foto usa a MESMA proporção do enquadrador do Catálogo (4:3): o que a
// profissional enquadrou é exatamente o que aparece aqui. Foto, título e "Ver detalhes e fotos"
// abrem os detalhes (galeria + descrição completa + Agendar este procedimento).

function PrecoEAgendar({ item, horarios, tema, destaque }: { item: VitrineServico; horarios: HorariosConfig; tema: React.CSSProperties; destaque: boolean }) {
  return (
    <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--borda)] pt-4">
      <div className="flex min-w-0 flex-col leading-tight">
        {item.exibirValor ? (
          <span className={`font-heading font-semibold tabular-nums text-[var(--brand-rosa)] ${destaque ? "text-3xl" : "text-2xl"}`}>{formatBRL(item.preco)}</span>
        ) : (
          <span className="font-heading text-lg font-semibold text-[var(--brand-rosa)]">Valor sob consulta</span>
        )}
        {item.duracaoMin && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3" /> {duracaoTexto(item.duracaoMin)}
          </span>
        )}
      </div>
      {item.agendavel && (
        <AgendarProcedimento
          servico={{ id: item.id, nome: item.nome, preco: item.preco, duracaoMin: item.duracaoMin, exibirValor: item.exibirValor }}
          horarios={horarios}
          tema={tema}
          destaque={destaque}
        />
      )}
    </div>
  );
}

/** Foto da capa como botão (abre os detalhes) com o selo "+N fotos" quando há galeria. */
function FotoCapa({ item, sizes, zoom, onAbrir }: { item: VitrineServico; sizes: string; zoom: string; onAbrir: () => void }) {
  const total = fotosDoItem(item).length;
  if (!item.imagemUrl) return null;
  return (
    <button type="button" onClick={onAbrir} aria-label={`Ver detalhes e fotos de ${item.nome}`} className="relative block aspect-[4/3] w-full overflow-hidden focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-[var(--brand-rosa)]/60">
      <Image src={item.imagemUrl} alt={item.nome} fill sizes={sizes} className={`object-cover object-[50%_30%] transition duration-700 ${zoom}`} />
      {total > 1 && (
        <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
          <Images className="size-3.5" /> {total} fotos
        </span>
      )}
    </button>
  );
}

function LinkDetalhes({ item, onAbrir }: { item: VitrineServico; onAbrir: () => void }) {
  const total = fotosDoItem(item).length;
  return (
    <button
      type="button"
      onClick={onAbrir}
      className="flex w-fit items-center gap-1.5 text-sm font-medium text-[var(--brand-rosa)] underline decoration-[var(--brand-rosa)]/40 underline-offset-4 transition hover:decoration-[var(--brand-rosa)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-rosa)]/60"
    >
      <Images className="size-4" /> {total > 1 ? "Ver detalhes e fotos" : "Ver detalhes"}
    </button>
  );
}

/** Banner largo e compacto de promoção: foto 4:3 ao lado do texto (empilha no celular). */
export function CartaoPromocao({ item, horarios, tema }: { item: VitrineServico; horarios: HorariosConfig; tema: React.CSSProperties }) {
  const [detalhes, setDetalhes] = useState(false);
  const abrir = () => setDetalhes(true);
  const { combo, descricao } = textosDoCartao(item.combo, item.descricao);
  return (
    <article className="group grid overflow-hidden rounded-[28px] border border-[var(--borda-forte)] bg-[linear-gradient(120deg,color-mix(in_oklch,var(--brand-malva)_22%,var(--card)),var(--card)_60%)] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)] md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <FotoCapa item={item} sizes="(min-width: 1024px) 520px, 100vw" zoom="group-hover:scale-[1.03]" onAbrir={abrir} />
      <div className="flex flex-col gap-3 p-6 sm:p-8 md:justify-center">
        <span className="flex w-fit items-center gap-1.5 rounded-full border border-[var(--borda-forte)] bg-[var(--brand-rosa)]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--brand-rosa)]">
          <Sparkles className="size-3.5" /> Promoção
        </span>
        <h3 className="font-heading text-3xl font-semibold leading-tight sm:text-4xl">
          <button type="button" onClick={abrir} className="text-left transition hover:text-[var(--brand-rosa)]">
            {item.nome}
          </button>
        </h3>
        {combo && <p className="text-xs font-medium uppercase leading-relaxed tracking-[0.14em] text-foreground/75">{combo}</p>}
        {descricao && <p className="line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{descricao}</p>}
        <LinkDetalhes item={item} onAbrir={abrir} />
        <div className="pt-2">
          <PrecoEAgendar item={item} horarios={horarios} tema={tema} destaque />
        </div>
      </div>
      {detalhes && <DetalhesModal item={item} horarios={horarios} tema={tema} onClose={() => setDetalhes(false)} />}
    </article>
  );
}

/** Cartão de procedimento: mesmo ritmo com ou sem descrição (título · texto · detalhes · linha · preço e Agendar). */
export function CartaoProcedimento({ item, horarios, tema }: { item: VitrineServico; horarios: HorariosConfig; tema: React.CSSProperties }) {
  const [detalhes, setDetalhes] = useState(false);
  const abrir = () => setDetalhes(true);
  const { combo, descricao } = textosDoCartao(item.combo, item.descricao);
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[28px] border border-[var(--borda)] bg-card shadow-[0_20px_40px_-28px_rgba(0,0,0,0.9)] transition duration-300 hover:-translate-y-1 hover:border-[var(--borda-forte)] hover:shadow-[0_28px_50px_-26px_var(--cta-sombra)]">
      <FotoCapa item={item} sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" zoom="group-hover:scale-[1.04]" onAbrir={abrir} />
      <div className="flex flex-1 flex-col gap-2.5 p-6">
        <h3 className="font-heading text-xl font-semibold leading-snug">
          <button type="button" onClick={abrir} className="text-left transition hover:text-[var(--brand-rosa)]">
            {item.nome}
          </button>
        </h3>
        {combo && <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--brand-rosa)]">{combo}</p>}
        {/* Prévia em até 3 linhas (mesmo ritmo na grade); o texto completo fica nos detalhes. */}
        <p className="line-clamp-3 min-h-[3.75rem] whitespace-pre-line text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{descricao}</p>
        <LinkDetalhes item={item} onAbrir={abrir} />
        <div className="mt-auto pt-2">
          <PrecoEAgendar item={item} horarios={horarios} tema={tema} destaque={false} />
        </div>
      </div>
      {detalhes && <DetalhesModal item={item} horarios={horarios} tema={tema} onClose={() => setDetalhes(false)} />}
    </article>
  );
}
