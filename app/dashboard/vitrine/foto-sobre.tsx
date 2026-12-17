"use client";

import { useRef, useState } from "react";
import { Check, Crop, ImagePlus, Loader2, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";
import { mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { EnquadradorFoto } from "@/components/studio/enquadrador-foto";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Foto das "Fotos do estúdio" (o que a página passa para o painel). */
export interface FotoDoEstudio {
  id: string;
  url: string;
  semFundo: boolean;
  rotulo: string;
}

type Retorno = { fotos?: { id: string; url: string; semFundo?: boolean; nota?: string; tags?: string[] }[]; error?: string };

const paraLista = (fotos: NonNullable<Retorno["fotos"]>): FotoDoEstudio[] =>
  fotos.map((f) => ({ id: f.id, url: f.url, semFundo: Boolean(f.semFundo), rotulo: f.nota || f.tags?.[0] || "Foto do estúdio" }));

/** Fundo quadriculado escuro: mostra onde a foto recortada é transparente. */
const XADREZ = {
  backgroundColor: "#1d161c",
  backgroundImage: "linear-gradient(45deg,#2a2028 25%,transparent 25%,transparent 75%,#2a2028 75%),linear-gradient(45deg,#2a2028 25%,transparent 25%,transparent 75%,#2a2028 75%)",
  backgroundSize: "14px 14px",
  backgroundPosition: "0 0,7px 7px",
} as const;

/**
 * Foto do bloco final "Conheça sua Lash" com o mesmo nível de controle da foto do topo: prévia
 * (com o modo recortado ou com fundo), escolher das Fotos do estúdio, enviar nova, recortar o fundo
 * em 1 clique (o MESMO recorte e endpoint da aba Fotos do estúdio), ajustar o enquadramento e voltar
 * ao automático. Só muda a vitrine depois de "Salvar".
 */
export function FotoSobre({
  valor,
  onChange,
  fotos: iniciais,
  fotoTopo,
}: {
  valor: string;
  onChange: (url: string) => void;
  fotos: FotoDoEstudio[];
  fotoTopo: string;
}) {
  const [fotos, setFotos] = useState(iniciais);
  const [processo, setProcesso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enquadrar, setEnquadrar] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const atual = fotos.find((f) => f.url === valor) ?? null;
  const recortada = Boolean(atual?.semFundo || /\.png(\?|$)/i.test(valor));
  const opcoes = fotos.filter((f) => f.url !== fotoTopo);

  const rodar = async (etapa: string, fn: () => Promise<void>) => {
    setErro(null);
    setProcesso(etapa);
    try {
      await fn();
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível concluir. Tente de novo."));
    } finally {
      setProcesso(null);
    }
  };

  /** Envia para as Fotos do estúdio (mesmo endpoint da aba) e escolhe a foto nova. */
  const enviar = (arquivo: File, substituir?: string) =>
    rodar(substituir ? "Salvando a foto recortada…" : "Enviando a foto…", async () => {
      const antes = new Set(fotos.map((f) => f.url));
      const body = new FormData();
      body.append("file", await prepararImagem(arquivo, { transparencia: true }));
      if (substituir) body.append("substituir", substituir);
      const r = await fetch("/api/brand/fotos-estudio", { method: "POST", body });
      const j = (await r.json().catch(() => ({}))) as Retorno;
      if (!r.ok || !j.fotos) throw new Error(j.error ?? "Falha no envio da foto");
      const lista = paraLista(j.fotos);
      setFotos(lista);
      const nova = (substituir ? lista.find((f) => f.id === substituir) : null) ?? lista.find((f) => !antes.has(f.url));
      if (nova) onChange(nova.url);
    });

  /** Recorte 100% no navegador, o mesmo da aba Fotos do estúdio (@imgly, baixado só ao clicar). */
  const recortar = () =>
    rodar("Preparando o recorte…", async () => {
      const { removeBackground } = await import("@imgly/background-removal");
      const origem = await fetch(valor, { cache: "no-store" });
      if (!origem.ok) throw new Error("Não consegui baixar a foto para recortar.");
      let png: Blob;
      try {
        png = await removeBackground(await origem.blob(), {
          output: { format: "image/png" },
          progress: (chave: string) => setProcesso(chave.startsWith("fetch") ? "Baixando o recorte inteligente (só na 1ª vez)…" : "Recortando o fundo…"),
        });
      } catch {
        throw new Error("Não consegui recortar o fundo neste navegador. Tente no Chrome ou Edge atualizado, no computador. A foto original continua salva.");
      }
      // Foto das Fotos do estúdio: substitui pela recortada (como na aba). Outra (ex.: enquadrada): entra como nova.
      await enviar(new File([png], `${atual?.id ?? "sobre"}.png`, { type: "image/png" }), atual && !atual.semFundo ? atual.id : undefined);
    });

  /** Foto enquadrada (JPEG 4:5) vai pelo upload da vitrine, como a foto do topo. */
  const salvarEnquadrada = (arquivo: File) =>
    rodar("Salvando o enquadramento…", async () => {
      const body = new FormData();
      body.append("file", arquivo);
      body.append("tipo", "destaque");
      const r = await fetch("/api/studio/upload", { method: "POST", body });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error ?? "Falha ao salvar o enquadramento");
      onChange(j.url);
    });

  return (
    <div className="flex flex-col gap-3" data-testid="foto-sobre">
      <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
        <div className="relative aspect-[4/5] w-40 overflow-hidden rounded-2xl border bg-muted" style={recortada ? XADREZ : undefined}>
          {valor ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia no painel (a vitrine usa next/image)
            <img src={valor} alt="Foto da seção Conheça sua Lash" className={cn("size-full", recortada ? "object-contain object-bottom" : "object-cover object-top")} />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 px-3 text-center text-xs text-muted-foreground">
              <Sparkles className="size-5 text-primary" /> Automática: um retrato das Fotos do estúdio
            </div>
          )}
          {processo && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/85 p-3 text-center" role="status" aria-live="polite">
              <Loader2 className="size-5 animate-spin text-primary" />
              <span className="text-xs font-medium">{processo}</span>
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <span className={cn("w-fit rounded-full border px-2.5 py-1 text-[11px] font-medium", recortada ? "border-primary/50 text-primary" : "text-muted-foreground")}>
            {!valor ? "Automática" : recortada ? "Sem fundo · recorte editorial" : "Foto com fundo · moldura editorial"}
          </span>
          <p className="text-xs text-muted-foreground">
            {recortada
              ? "Na vitrine ela aparece integrada ao fundo escuro, com a luz rosa atrás — igual ao topo."
              : "Dica: use “Recortar fundo” para o mesmo efeito editorial do topo."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" className="gap-1" disabled={Boolean(processo)} onClick={() => input.current?.click()}>
              <ImagePlus className="size-3.5" /> Enviar nova foto
            </Button>
            {valor && !recortada && (
              <Button type="button" variant="outline" size="sm" className="gap-1" disabled={Boolean(processo)} onClick={() => void recortar()}>
                <Sparkles className="size-3.5" /> Recortar fundo
              </Button>
            )}
            {valor && !recortada && (
              <Button type="button" variant="outline" size="sm" className="gap-1" disabled={Boolean(processo)} onClick={() => setEnquadrar(valor)}>
                <Crop className="size-3.5" /> Ajustar enquadramento
              </Button>
            )}
            {valor && (
              <Button type="button" variant="ghost" size="sm" className="gap-1 text-muted-foreground" disabled={Boolean(processo)} onClick={() => onChange("")}>
                <RotateCcw className="size-3.5" /> Voltar ao automático
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void enviar(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">Escolher das Fotos do estúdio:</span>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Foto da seção Conheça sua Lash">
          {opcoes.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={valor === f.url}
              aria-label={`${f.rotulo}${f.semFundo ? " (sem fundo)" : ""}`}
              onClick={() => onChange(f.url)}
              style={f.semFundo ? XADREZ : undefined}
              className={cn("relative size-16 overflow-hidden rounded-xl border-2 transition", valor === f.url ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura das Fotos do estúdio */}
              <img src={f.url} alt="" className={cn("size-full", f.semFundo ? "object-contain object-bottom" : "object-cover object-top")} />
              {f.semFundo && <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-[9px] font-medium text-white">Sem fundo</span>}
              {valor === f.url && <Check className="absolute right-0.5 top-0.5 size-4 rounded-full bg-primary p-0.5 text-primary-foreground" />}
            </button>
          ))}
          {!opcoes.length && <span className="text-xs text-muted-foreground">Nenhuma foto ainda — use &ldquo;Enviar nova foto&rdquo;.</span>}
        </div>
      </div>

      {erro && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> {erro}
        </p>
      )}
      {enquadrar && (
        <EnquadradorFoto
          fonte={enquadrar}
          aspecto={4 / 5}
          onCancelar={() => setEnquadrar(null)}
          onAplicar={(arquivo) => {
            setEnquadrar(null);
            void salvarEnquadrada(arquivo);
          }}
        />
      )}
    </div>
  );
}
