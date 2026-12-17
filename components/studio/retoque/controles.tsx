"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Controle deslizante. `aoMudar` a cada movimento; `aoSoltar` uma vez, no fim (um passo do desfazer). */
export function Deslizante({ rotulo, valor, min, max, neutro = min, volta = neutro, passo = 1, sufixo = "", aoMudar, aoSoltar, aoPegar }: {
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  /** De onde o trilho começa a encher. */
  neutro?: number;
  /** Para onde o toque no número volta (padrão: o neutro). */
  volta?: number;
  passo?: number;
  sufixo?: string;
  aoMudar: (v: number) => void;
  aoSoltar?: () => void;
  aoPegar?: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const soltar = useRef(aoSoltar);
  useEffect(() => {
    soltar.current = aoSoltar;
  });
  // O onChange do React é o "input"; o "change" nativo dispara só ao soltar.
  useEffect(() => {
    const el = ref.current;
    const f = () => soltar.current?.();
    el?.addEventListener("change", f);
    return () => el?.removeEventListener("change", f);
  }, []);
  const pct = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  const texto = `${neutro !== min && neutro !== max && valor > 0 ? "+" : ""}${Number.isInteger(passo) ? Math.round(valor) : valor.toFixed(1).replace(".", ",")}${sufixo}`;
  return (
    <div className="flex items-center gap-3">
      <input
        ref={ref}
        type="range"
        aria-label={rotulo}
        aria-valuetext={texto}
        min={min}
        max={max}
        step={passo}
        value={valor}
        onPointerDown={aoPegar}
        onChange={(e) => {
          const v = Number(e.target.value);
          // Encaixe suave no neutro: é difícil acertar o zero com o polegar.
          aoMudar(neutro !== min && Math.abs(v - neutro) < (max - min) * 0.015 ? neutro : v);
        }}
        className="retoque-controle"
        style={{ "--de": pct(Math.min(valor, neutro)), "--ate": pct(Math.max(valor, neutro)) } as React.CSSProperties}
      />
      <button
        type="button"
        onClick={() => {
          aoMudar(volta);
          aoSoltar?.();
        }}
        aria-label={`Voltar ${rotulo} para ${volta}`}
        className="h-10 w-14 shrink-0 rounded-lg bg-white/6 text-center text-sm font-medium tabular-nums text-foreground transition active:bg-white/12"
      >
        {texto}
      </button>
    </div>
  );
}

/** Faixa de opções que rola de lado; a escolhida vem para a vista. */
export function Faixa<T extends string>({ rotulo, itens, atual, aoEscolher }: {
  rotulo: string;
  itens: readonly { id: T; nome: string; mudou?: boolean }[];
  atual: T | null;
  aoEscolher: (id: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const faixa = ref.current;
    const el = faixa?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (faixa && el) faixa.scrollTo({ left: el.offsetLeft - (faixa.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [atual]);
  return (
    <div ref={ref} role="group" aria-label={rotulo} className={cn("retoque-faixa", "relative -mx-4 flex gap-2 overflow-x-auto px-4")}>
      {itens.map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={i.id === atual}
          onClick={() => aoEscolher(i.id)}
          className={cn(
            "relative flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition",
            i.id === atual ? "bg-primary text-primary-foreground" : "bg-white/6 text-foreground/85 active:bg-white/12",
          )}
        >
          {i.nome}
          {i.mudou && <span aria-label="alterado" className={cn("size-1.5 rounded-full", i.id === atual ? "bg-primary-foreground" : "bg-primary")} />}
        </button>
      ))}
    </div>
  );
}

export function BotaoIcone({ rotulo, children, className, ...p }: { rotulo: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition active:bg-white/12 disabled:opacity-30 [&_svg]:size-5", className)}
      {...p}
    >
      {children}
    </button>
  );
}
