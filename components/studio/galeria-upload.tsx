"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Star, X } from "lucide-react";
import { lerResposta, mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { FormError } from "@/components/studio/form-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Galeria de fotos EXTRAS de um procedimento/curso (além da capa): envia várias de uma vez para o
 * mesmo /api/studio/upload da capa (bucket da vitrine, pasta da marca), mostra miniaturas 4:3 e
 * permite reordenar, remover uma a uma e promover uma foto a capa (a capa antiga entra na galeria).
 */
export function GaleriaUpload({
  fotos,
  onChange,
  capa,
  onCapa,
  max,
}: {
  fotos: string[];
  onChange: (fotos: string[]) => void;
  capa: string;
  /** Troca a capa por esta foto (a capa atual, se houver, volta para a galeria). */
  onCapa: (nova: string) => void;
  max: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const vagas = Math.max(0, max - fotos.length);

  const enviar = async (lista: File[]) => {
    setErro(null);
    const arquivos = lista.slice(0, vagas);
    if (lista.length > vagas) setErro(`Cabem mais ${vagas} foto(s) — o limite é ${max} por procedimento.`);
    setEnviando(arquivos.length);
    const novas: string[] = [];
    // Uma por vez: cada foto passa pelo sharp no servidor e o celular não estoura a memória.
    for (const file of arquivos) {
      try {
        const form = new FormData();
        form.append("file", await prepararImagem(file));
        form.append("tipo", "portfolio");
        const res = await fetch("/api/studio/upload", { method: "POST", body: form });
        const json = await lerResposta<{ url: string }>(res, "Não foi possível enviar a foto. Tente de novo.");
        novas.push(json.url);
      } catch (e) {
        setErro(`${file.name}: ${mensagemDeErro(e, "não foi possível enviar")}`);
      } finally {
        setEnviando((n) => Math.max(0, n - 1));
      }
    }
    if (novas.length) onChange([...fotos, ...novas].slice(0, max));
  };

  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= fotos.length) return;
    const nova = [...fotos];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    onChange(nova);
  };

  return (
    <div className="flex flex-col gap-3">
      {fotos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Fotos extras">
          {fotos.map((url, i) => (
            <li key={url} className="group relative aspect-[4/3] overflow-hidden rounded-xl border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura no painel */}
              <img src={url} alt={`Foto extra ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                aria-label={`Remover foto ${i + 1}`}
                onClick={() => onChange(fotos.filter((f) => f !== url))}
                className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-destructive"
              >
                <X className="size-4" />
              </button>
              <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                <div className="flex gap-1">
                  <button type="button" aria-label={`Mover foto ${i + 1} para a esquerda`} disabled={i === 0} onClick={() => mover(i, -1)} className="flex size-7 items-center justify-center rounded-full bg-black/65 text-white disabled:opacity-30">
                    <ArrowLeft className="size-3.5" />
                  </button>
                  <button type="button" aria-label={`Mover foto ${i + 1} para a direita`} disabled={i === fotos.length - 1} onClick={() => mover(i, 1)} className="flex size-7 items-center justify-center rounded-full bg-black/65 text-white disabled:opacity-30">
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={`Usar a foto ${i + 1} como capa`}
                  title="Usar como capa"
                  onClick={() => {
                    onChange([...fotos.filter((f) => f !== url), ...(capa ? [capa] : [])].slice(0, max));
                    onCapa(url);
                  }}
                  className="flex size-7 items-center justify-center rounded-full bg-black/65 text-white transition hover:bg-primary hover:text-primary-foreground"
                >
                  <Star className="size-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1" disabled={enviando > 0 || vagas === 0} onClick={() => input.current?.click()}>
          {enviando > 0 ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          {enviando > 0 ? `Enviando ${enviando}…` : "Adicionar fotos"}
        </Button>
        <span className={cn("text-xs", vagas === 0 ? "text-primary" : "text-muted-foreground")}>
          {fotos.length}/{max} fotos extras
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        hidden
        onChange={(e) => {
          const lista = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (lista.length) void enviar(lista);
        }}
      />
      <FormError msg={erro} />
    </div>
  );
}
