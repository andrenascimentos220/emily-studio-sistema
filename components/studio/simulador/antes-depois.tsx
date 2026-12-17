"use client";

import { useEffect, useState } from "react";
import { Download, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { gerarAntesDepois, type Cena } from "@/lib/simulador/canvas";
import { rotuloEscolha } from "@/lib/simulador/presets";
import { hojeISO } from "@/lib/studio/format";

/** Antes (em cima) e depois (embaixo), recortado nos olhos: salvar em PNG ou compartilhar. */
export function AntesDepois({ cena, arroba, onClose }: { cena: Cena; arroba: string | null; onClose: () => void }) {
  const [comArroba, setComArroba] = useState(Boolean(arroba));
  const [img, setImg] = useState<{ url: string; blob: Blob } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const nome = `antes-e-depois-${hojeISO()}.png`;

  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    const fonte = getComputedStyle(document.body).fontFamily || "sans-serif";
    // Gera fora do clique (um quadro depois) para o modal abrir na hora.
    const id = requestAnimationFrame(() => {
      try {
        const canvas = gerarAntesDepois(cena, { rotulo: rotuloEscolha(cena.escolha), arroba: comArroba ? arroba : null, fonte });
        canvas.toBlob((blob) => {
          if (!vivo || !blob) return;
          url = URL.createObjectURL(blob);
          setImg({ url, blob });
          const file = new File([blob], nome, { type: "image/png" });
          setPodeCompartilhar(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));
        }, "image/png");
      } catch {
        setErro("Não consegui montar a imagem neste aparelho.");
      }
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(id);
      if (url) URL.revokeObjectURL(url);
    };
  }, [cena, comArroba, arroba, nome]);

  const salvar = () => {
    if (!img) return;
    const a = document.createElement("a");
    a.href = img.url;
    a.download = nome;
    a.click();
  };

  const compartilhar = async () => {
    if (!img) return;
    try {
      await navigator.share({ files: [new File([img.blob], nome, { type: "image/png" })], title: "Antes e depois" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setErro("O compartilhamento não abriu. Use Salvar imagem.");
    }
  };

  return (
    <Modal open onClose={onClose} title="Antes e depois" description={rotuloEscolha(cena.escolha)} className="sm:max-w-xl">
      <div className="flex flex-col gap-4">
        <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-2xl border bg-muted">
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element -- imagem gerada no aparelho (blob)
            <img src={img.url} alt="Antes e depois da simulação" className="block h-auto w-full" />
          ) : (
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          )}
        </div>
        {arroba && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={comArroba} onChange={(e) => setComArroba(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Mostrar {arroba} na imagem
          </label>
        )}
        {erro && <p className="text-sm text-destructive">{erro}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-11 gap-2" disabled={!img} onClick={salvar}>
            <Download className="size-4" /> Salvar imagem
          </Button>
          <Button type="button" className="h-11 gap-2" disabled={!img || !podeCompartilhar} onClick={compartilhar} title={podeCompartilhar ? undefined : "Este navegador não compartilha arquivos"}>
            <Share2 className="size-4" /> Compartilhar
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">Gerada no aparelho. Nada é enviado ao sistema.</p>
      </div>
    </Modal>
  );
}
