"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Modal sobre o <dialog> nativo: foco preso, Esc fecha, fundo escurecido e leitura
 * correta por leitores de tela. No celular vira uma folha que sobe da base.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
  style,
  protegerFormulario = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /** Variáveis CSS do tema (ex.: tema da vitrine) — sobrepõem as do .theme-studio. */
  style?: React.CSSProperties;
  /** Formulário longo: com algo já preenchido, tocar fora ou Esc pergunta antes de descartar. */
  protegerFormulario?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const mexeu = useRef(false);
  const tituloId = useId();
  const podeFechar = () => !protegerFormulario || !mexeu.current || window.confirm("Descartar o que você preencheu?");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      mexeu.current = false;
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current && podeFechar()) onClose(); // clique no fundo
      }}
      onCancel={(e) => {
        if (e.target === ref.current && !podeFechar()) e.preventDefault(); // Esc
      }}
      onInput={() => {
        mexeu.current = true;
      }}
      aria-labelledby={tituloId}
      style={style}
      className={cn(
        "theme-studio m-0 mt-auto w-full max-w-none rounded-t-3xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm",
        "sm:m-auto sm:max-w-lg sm:rounded-3xl",
        className,
      )}
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          <header className="flex items-start justify-between gap-4 border-b px-6 py-5">
            <div className="flex flex-col gap-1">
              <h2 id={tituloId} className="font-heading text-xl font-semibold">
                {title}
              </h2>
              {description && <p className="text-sm text-muted-foreground">{description}</p>}
            </div>
            <button
              type="button"
              onClick={() => podeFechar() && onClose()}
              aria-label="Fechar"
              className="-mr-2 -mt-1 flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <X className="size-5" />
            </button>
          </header>
          <div className="overflow-y-auto px-6 py-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
