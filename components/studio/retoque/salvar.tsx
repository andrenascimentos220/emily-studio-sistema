"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, Images, Loader2, Share, X } from "lucide-react";
import { baixar, compartilhar, type Exportada } from "@/lib/photo-editor/exportar";
import type { Sessao } from "@/lib/photo-editor/sessao";
import { lerResposta, mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { cn } from "@/lib/utils";
import { BotaoIcone } from "./controles";

type Formato = "jpeg" | "png";

/**
 * Gera o arquivo em alta ao abrir. O botão principal só compartilha o que já está pronto: no iPhone o menu
 * nativo ("Salvar Imagem") tem de abrir no mesmo instante do toque.
 */
export function FolhaSalvar({ sessao, aoFechar }: { sessao: Sessao; aoFechar: () => void }) {
  const [formato, setFormato] = useState<Formato>("jpeg");
  const [pronta, setPronta] = useState<(Exportada & { url: string }) | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [recado, setRecado] = useState<string | null>(null);
  const [galeria, setGaleria] = useState<"nada" | "enviando" | "ok">("nada");
  const principal = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vale = true;
    let url = "";
    // Um respiro para a folha aparecer antes do trabalho pesado.
    const t = setTimeout(async () => {
      try {
        const r = await sessao.exportar(formato);
        if (!vale) return;
        url = URL.createObjectURL(r.arquivo);
        setPronta({ ...r, url });
      } catch {
        if (vale) setFalhou(true);
      }
    }, 60);
    return () => {
      vale = false;
      clearTimeout(t);
      if (url) URL.revokeObjectURL(url);
    };
  }, [sessao, formato, tentativa]);

  useEffect(() => {
    if (pronta) principal.current?.focus({ preventScroll: true });
  }, [pronta]);

  const refazer = (f: Formato) => {
    setPronta(null);
    setFalhou(false);
    setErro(null);
    setFormato(f);
    setTentativa((n) => n + 1);
  };

  const salvar = async () => {
    if (!pronta) return;
    const r = await compartilhar(pronta.arquivo);
    if (r === "cancelado") return;
    sessao.marcarSalva();
    setRecado(r === "baixado" ? "Foto baixada." : "Pronto. Se você escolheu Salvar Imagem, ela já está na Galeria.");
  };

  const enviarGaleria = async () => {
    if (!pronta || galeria !== "nada") return;
    setGaleria("enviando");
    setErro(null);
    try {
      const form = new FormData();
      form.append("file", await prepararImagem(pronta.arquivo));
      await lerResposta(await fetch("/api/brand/fotos-estudio", { method: "POST", body: form }), "Não consegui enviar a foto para a galeria. Tente de novo.");
      sessao.marcarSalva();
      setGaleria("ok");
    } catch (e) {
      setGaleria("nada");
      setErro(mensagemDeErro(e, "Não consegui enviar a foto para a galeria. Tente de novo."));
    }
  };

  const secundario = "flex h-11 items-center justify-center gap-2 rounded-full text-[13px] font-medium text-foreground/85 transition active:bg-white/8 disabled:opacity-50 [&_svg]:size-4";
  return (
    <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/65 sm:items-center sm:p-6" onClick={aoFechar}>
      <div role="dialog" aria-modal="true" aria-label="Salvar foto" onClick={(e) => e.stopPropagation()} className="flex max-h-[94dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-3xl bg-card px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:rounded-3xl">
        <div className="-mr-2 flex items-center justify-between">
          <p className="font-heading text-xl font-semibold">Salvar foto</p>
          <BotaoIcone rotulo="Fechar" onClick={aoFechar}><X /></BotaoIcone>
        </div>

        <div className="grid h-[40dvh] shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#14171b] p-3">
          {pronta ? (
            // eslint-disable-next-line @next/next/no-img-element -- arquivo local (blob:), não passa pelo otimizador
            <img src={pronta.url} alt="Foto editada" className="max-h-[calc(40dvh-1.5rem)] max-w-full rounded-lg object-contain" />
          ) : falhou ? (
            <div role="alert" className="flex max-w-60 flex-col items-center gap-3 text-center text-sm">
              O aparelho não conseguiu gerar a foto. Feche outros apps e tente de novo.
              <button type="button" onClick={() => refazer(formato)} className="h-11 rounded-full bg-white/10 px-5 font-medium">Tentar de novo</button>
            </div>
          ) : (
            <div role="status" className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
              <Loader2 className="size-6 animate-spin text-primary" /> Gerando em alta qualidade
            </div>
          )}
        </div>

        <div className="flex min-h-10 items-center justify-between gap-3">
          <p className="text-xs tabular-nums text-muted-foreground">
            {pronta && `${pronta.w} × ${pronta.h} px, ${(pronta.arquivo.size / 1048576).toFixed(1).replace(".", ",")} MB`}
            {pronta?.reduzida && <span className="block">Tamanho reduzido pelo limite do aparelho.</span>}
          </p>
          <div role="group" aria-label="Formato do arquivo" className="flex rounded-full bg-white/6">
            {(["jpeg", "png"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={formato === f} onClick={() => formato !== f && refazer(f)} className={cn("h-10 rounded-full px-4 text-xs font-semibold transition", formato === f ? "bg-foreground text-[#1b1f25]" : "text-foreground/80")}>
                {f === "jpeg" ? "JPG" : "PNG"}
              </button>
            ))}
          </div>
        </div>

        {erro && <p role="alert" className="rounded-xl bg-destructive/12 px-4 py-3 text-sm text-destructive">{erro}</p>}
        {recado && <p role="status" className="text-sm text-primary">{recado}</p>}

        <div className="flex flex-col gap-2">
          <button ref={principal} type="button" disabled={!pronta} onClick={salvar} className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground outline-none transition active:opacity-80 disabled:opacity-50">
            <Share className="size-4" /> Salvar ou compartilhar
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!pronta}
              onClick={() => {
                if (!pronta) return;
                baixar(pronta.arquivo);
                sessao.marcarSalva();
              }}
              className={secundario}
            >
              <Download /> Baixar arquivo
            </button>
            <button type="button" aria-label="Salvar na galeria do estúdio" disabled={!pronta || galeria !== "nada"} onClick={enviarGaleria} className={secundario}>
              {galeria === "enviando" ? <Loader2 className="animate-spin" /> : galeria === "ok" ? <Check /> : <Images />}
              {galeria === "enviando" ? "Enviando" : galeria === "ok" ? "Salva na galeria" : "Galeria do estúdio"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
