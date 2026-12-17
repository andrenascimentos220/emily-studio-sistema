"use client";

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import type { SecaoVitrine } from "@/lib/studio/vitrine-texto";
import { cn } from "@/lib/utils";

/**
 * Barra superior fixa e minimalista: logo à esquerda e, à direita, os atalhos das seções ativas
 * (na ordem da página) em caixa alta leve, com filete rosa no item ativo/hover. Sem botão de
 * agendar aqui: o CTA fica no hero e em cada procedimento. No celular a barra tem 1 linha só (56 px):
 * logo + botão de menu, que abre um painel suspenso com os atalhos e fecha ao tocar num item.
 */
export function AtalhosVitrine({ secoes, logoUrl, nomeMarca }: { secoes: SecaoVitrine[]; logoUrl: string | null; nomeMarca: string }) {
  const [ativa, setAtiva] = useState<string | null>(null);
  const [rolou, setRolou] = useState(false);
  const [aberto, setAberto] = useState(false);
  const painelId = useId();

  useEffect(() => {
    const alvos = secoes.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => Boolean(e));
    const obs = new IntersectionObserver(
      (entradas) => {
        const visivel = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visivel) setAtiva(visivel.target.id);
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    alvos.forEach((a) => obs.observe(a));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    const onResize = () => window.innerWidth >= 768 && setAberto(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    const onScroll = () => {
      setRolou(window.scrollY > 24);
      // De volta ao topo (hero): nenhum atalho fica destacado.
      if (window.scrollY < 240) setAtiva(null);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      obs.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [secoes]);

  const ir = (id: string) => (e: React.MouseEvent) => {
    const alvo = document.getElementById(id);
    if (!alvo) return;
    e.preventDefault();
    setAberto(false);
    alvo.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };

  const link = (s: SecaoVitrine) => (
    <a
      href={`#${s.id}`}
      onClick={ir(s.id)}
      aria-current={ativa === s.id ? "true" : undefined}
      className={cn(
        "relative inline-flex h-9 items-center whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.16em] transition-colors duration-300",
        "after:absolute after:inset-x-0 after:bottom-1.5 after:h-px after:origin-left after:bg-[var(--brand-rosa)] after:transition-transform after:duration-300",
        ativa === s.id ? "text-foreground after:scale-x-100" : "text-foreground/70 after:scale-x-0 hover:text-foreground hover:after:scale-x-100",
      )}
    >
      {s.rotulo}
    </a>
  );

  return (
    <header className={cn("sticky top-0 z-30 w-full border-b transition-colors duration-300", rolou || aberto ? "border-white/10 bg-background/85 backdrop-blur-md" : "border-transparent bg-gradient-to-b from-background/80 via-background/35 to-transparent")}>
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 md:h-20">
        <a href="#topo" onClick={ir("topo")} className="flex min-w-0 shrink-0 items-center" aria-label={`${nomeMarca} — início`}>
          {logoUrl ? (
            // Logos costumam ter margem transparente larga: a escala (a partir da esquerda) deixa o traço grande e
            // legível sem cortar nada visível; brilho + halo suave destacam traço fino no escuro (sem caixa branca).
            // eslint-disable-next-line @next/next/no-img-element -- logo do Storage (PNG transparente)
            <img
              src={logoUrl}
              alt={nomeMarca}
              className="h-9 w-auto max-w-[150px] origin-left scale-[1.6] object-contain [filter:brightness(1.35)_drop-shadow(0_0_1px_rgba(255,255,255,0.4))_drop-shadow(0_0_12px_var(--aura))] md:h-14 md:scale-[1.75]"
            />
          ) : (
            <span className="truncate font-heading text-lg font-semibold">{nomeMarca}</span>
          )}
        </a>
        <nav aria-label="Seções da vitrine" className="hidden md:block">
          <ul className="flex items-center gap-8 lg:gap-10">
            {secoes.map((s) => (
              <li key={s.id}>{link(s)}</li>
            ))}
          </ul>
        </nav>
        {secoes.length > 0 && (
          <button
            type="button"
            onClick={() => setAberto((a) => !a)}
            aria-expanded={aberto}
            aria-controls={painelId}
            aria-label={aberto ? "Fechar menu" : "Abrir menu"}
            className="-mr-2 flex size-11 items-center justify-center rounded-full text-foreground/90 transition hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-rosa)]/40 md:hidden"
          >
            {aberto ? (
              <X className="size-5" strokeWidth={1.25} />
            ) : (
              // Ícone minimalista: duas linhas finas, a de baixo mais curta (filete rosé).
              <span aria-hidden className="flex w-6 flex-col items-end gap-[7px]">
                <span className="h-px w-6 bg-current" />
                <span className="h-px w-4 bg-[var(--brand-rosa)]" />
              </span>
            )}
          </button>
        )}
      </div>
      {/* Celular: painel suspenso (sobre o conteúdo, sem empurrar a página). */}
      <nav
        id={painelId}
        aria-label="Seções da vitrine (celular)"
        hidden={!aberto}
        className="absolute inset-x-0 top-full border-b border-white/10 bg-background/95 shadow-[0_24px_48px_-16px_rgba(0,0,0,0.7)] backdrop-blur-md md:hidden"
      >
        <ul className="mx-auto flex max-w-6xl flex-col px-4 py-2">
          {secoes.map((s) => (
            <li key={s.id} className="border-b border-[var(--borda)] last:border-b-0">
              <a
                href={`#${s.id}`}
                onClick={ir(s.id)}
                aria-current={ativa === s.id ? "true" : undefined}
                className={cn(
                  "flex min-h-12 items-center justify-between text-xs font-medium uppercase tracking-[0.24em] transition-colors",
                  ativa === s.id ? "text-[var(--brand-rosa)]" : "text-foreground/85 hover:text-foreground",
                )}
              >
                {s.rotulo}
                <span aria-hidden className="h-px w-6 bg-[var(--brand-rosa)]/50" />
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
