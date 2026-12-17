"use client";

import { useRef, useState } from "react";
import { Check, Crop, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { lerResposta, mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { EnquadradorFoto } from "@/components/studio/enquadrador-foto";
import { FormError } from "@/components/studio/form-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Escolha de foto: envia para /api/studio/upload (redimensionada no servidor) ou escolhe
 * uma das fotos do estúdio que já vêm no projeto. Devolve a URL/caminho por onChange.
 * Com `enquadrar` (proporção da vitrine), toda foto nova passa antes pelo enquadrador (arrastar,
 * zoom, girar 90°) e a foto já salva ganha o botão "Ajustar enquadramento".
 */
export function FotoUpload({
  valor,
  onChange,
  tipo = "portfolio",
  opcoesLocais = [],
  permitirRemover = true,
  proporcao = "aspect-[4/3]",
  enquadrar,
}: {
  valor: string;
  onChange: (url: string) => void;
  tipo?: "portfolio" | "destaque";
  /** Fotos prontas para escolher; com `selo`, aparecem no grupo de fotos recortadas (sem fundo). */
  opcoesLocais?: { src: string; rotulo: string; selo?: string }[];
  permitirRemover?: boolean;
  proporcao?: string;
  /** Proporção dos cartões da vitrine (ex.: 4/3): liga o enquadrador antes do envio. */
  enquadrar?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fonte, setFonte] = useState<File | string | null>(null);
  const [ajustada, setAjustada] = useState(false);

  const enviar = async (file: File) => {
    setErro(null);
    setEnviando(true);
    try {
      const form = new FormData();
      form.append("file", await prepararImagem(file));
      form.append("tipo", tipo);
      const res = await fetch("/api/studio/upload", { method: "POST", body: form });
      const json = await lerResposta<{ url: string }>(res, "Não foi possível enviar a foto. Tente de novo.");
      // URL nova a cada envio: a vitrine (next/image) e a prévia já mostram a foto nova, sem cache.
      onChange(json.url);
      return true;
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível enviar a foto. Tente de novo."));
      return false;
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("relative w-full overflow-hidden rounded-2xl border bg-muted", proporcao)}>
        {valor ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia no painel (a vitrine usa next/image)
          <img src={valor} alt="Foto escolhida" className="size-full object-cover" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
            <ImagePlus className="size-6 text-primary" /> Sem foto
          </div>
        )}
        {enviando && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1" disabled={enviando} onClick={() => input.current?.click()}>
          <ImagePlus className="size-3.5" /> {valor ? "Trocar foto" : "Enviar foto"}
        </Button>
        {valor && enquadrar && (valor.startsWith("http") || valor.startsWith("/")) && (
          <Button type="button" variant="outline" size="sm" className="gap-1" disabled={enviando} onClick={() => setFonte(valor)}>
            <Crop className="size-3.5" /> Ajustar enquadramento
          </Button>
        )}
        {valor && permitirRemover && (
          <Button type="button" variant="ghost" size="sm" className="gap-1 text-muted-foreground" onClick={() => onChange("")}>
            <Trash2 className="size-3.5" /> Remover
          </Button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              if (enquadrar) setFonte(f); // abre o enquadrador antes de enviar
              else void enviar(f);
            }
            e.target.value = "";
          }}
        />
      </div>
      {opcoesLocais.some((o) => o.selo) && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">
            Fotos recortadas <span className="rounded-full border border-primary/40 px-2 py-0.5 text-[11px] text-primary">Sem fundo · destaque editorial</span>
          </span>
          <div className="flex flex-wrap gap-2">
            {opcoesLocais
              .filter((o) => o.selo)
              .map((o) => (
                <button
                  key={o.src}
                  type="button"
                  onClick={() => onChange(o.src)}
                  aria-pressed={valor === o.src}
                  aria-label={`${o.rotulo} (${o.selo})`}
                  title={o.selo}
                  className={cn(
                    "relative size-16 overflow-hidden rounded-xl border-2 bg-[radial-gradient(circle_at_50%_40%,#4a2a3a,#1a1418)] transition",
                    valor === o.src ? "border-primary" : "border-transparent opacity-80 hover:opacity-100",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura da foto recortada (PNG) */}
                  <img src={o.src} alt="" className="size-full object-contain object-bottom" />
                  {valor === o.src && <Check className="absolute right-0.5 top-0.5 size-4 rounded-full bg-primary p-0.5 text-primary-foreground" />}
                </button>
              ))}
          </div>
        </div>
      )}
      {opcoesLocais.some((o) => !o.selo) && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">Ou use uma foto do estúdio:</span>
          <div className="flex gap-2">
            {opcoesLocais.filter((o) => !o.selo).map((o) => (
              <button
                key={o.src}
                type="button"
                onClick={() => onChange(o.src)}
                aria-pressed={valor === o.src}
                aria-label={o.rotulo}
                className={cn("relative size-16 overflow-hidden rounded-xl border-2 transition", valor === o.src ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                <img src={o.src} alt="" className="size-full object-cover object-top" />
                {valor === o.src && <Check className="absolute right-0.5 top-0.5 size-4 rounded-full bg-primary p-0.5 text-primary-foreground" />}
              </button>
            ))}
          </div>
        </div>
      )}
      {ajustada && !enviando && <p className="text-xs font-medium text-amber-300">Foto ajustada — salve para atualizar a vitrine.</p>}
      <FormError msg={erro} />
      {fonte && enquadrar && (
        <EnquadradorFoto
          fonte={fonte}
          aspecto={enquadrar}
          onCancelar={() => setFonte(null)}
          onAplicar={(arquivo) => {
            setFonte(null);
            void enviar(arquivo).then((ok) => ok && setAjustada(true));
          }}
        />
      )}
    </div>
  );
}
