"use client";

// Briefing criativo da marca e posts de referência de estilo (painel /dashboard/settings).
// Orientam a PRIMEIRA arte do bot: tom dos textos, clima das variações da paleta, botão
// preferido e o estilo/composição mais próximos dos posts que a dona do estúdio gosta.

import { useRef, useState } from "react";
import { useWatch, type Control, type UseFormRegister, type UseFormSetValue } from "react-hook-form";
import { Check, ImagePlus, Loader2, Moon, Shuffle, Sun, Trash2 } from "lucide-react";
import { lerResposta, mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  CLIMA_INFO,
  CLIMAS_VISUAIS,
  descreverAnalise,
  MAX_PREFERENCIAS_TEXTO,
  MAX_REFERENCIAS,
  PESSOA_INFO,
  PESSOAS_LEGENDA,
  TOM_INFO,
  TONS_DE_VOZ,
  type ReferenciaPainel,
} from "@/lib/design/brand-dna";
import { CTAS_PADRAO } from "@/lib/design/copy";
import type { BrandProfileInput } from "@/lib/validations/brand-settings";

type Bits = { control: Control<BrandProfileInput>; setValue: UseFormSetValue<BrandProfileInput> };
const dirty = { shouldDirty: true, shouldValidate: true } as const;

const optionClass = (on: boolean) =>
  `flex flex-col gap-1 rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
    on ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:border-foreground/30"
  }`;

const chipClass = (on: boolean) =>
  `flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
    on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:border-foreground/30"
  }`;

/** "FALE NO WHATSAPP" → "Fale no WhatsApp" (a arte usa a caixa alta). */
const capitalizar = (s: string) =>
  (s.charAt(0) + s.slice(1).toLocaleLowerCase("pt-BR")).replace(/\bwhatsapp\b/, "WhatsApp").replace(/\bwhats\b/, "Whats");

// ---------------------------------------------------------------------------
// Briefing criativo
// ---------------------------------------------------------------------------

export function CreativeBriefFields({
  control,
  setValue,
  register,
  error,
}: Bits & { register: UseFormRegister<BrandProfileInput>; error?: string }) {
  const [tomVoz, climaVisual, ctaPadrao, preferencias, pessoa] = useWatch({ control, name: ["tomVoz", "climaVisual", "ctaPadrao", "preferenciasTexto", "pessoaLegenda"] });
  const climaIcone = { alternar: <Shuffle />, claro: <Sun />, escuro: <Moon /> } as const;
  return (
    <>
      <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="tom-voz-label">
        <span id="tom-voz-label" className="text-sm font-medium">Tom de voz dos textos</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {TONS_DE_VOZ.filter((t) => t !== "auto").map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tomVoz === t} onClick={() => setValue("tomVoz", tomVoz === t ? "auto" : t, dirty)} className={optionClass(tomVoz === t)}>
              <span className="flex items-center justify-between gap-2 text-sm font-medium">
                {TOM_INFO[t].nome}
                {tomVoz === t && <Check className="size-4 shrink-0 text-primary" />}
              </span>
              <span className="text-xs text-muted-foreground">{TOM_INFO[t].descricao}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {tomVoz === "auto" ? "Nenhum marcado: a IA escolhe o tom pelo nicho e pelo perfil." : "Toque de novo no tom marcado para voltar ao automático."}
        </p>
      </div>

      <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="pessoa-label">
        <span id="pessoa-label" className="text-sm font-medium">Quem fala na legenda</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {PESSOAS_LEGENDA.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={pessoa === p} onClick={() => setValue("pessoaLegenda", p, dirty)} className={optionClass(pessoa === p)}>
              <span className="flex items-center justify-between gap-2 text-sm font-medium">
                {PESSOA_INFO[p].nome}
                {pessoa === p && <Check className="size-4 shrink-0 text-primary" />}
              </span>
              <span className="text-xs text-muted-foreground">{PESSOA_INFO[p].descricao}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">A legenda nunca fala da marca em 3ª pessoa — o nome já vai na assinatura.</p>
      </div>

      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor="preferenciasTexto">O que gosta / o que evitar nos textos (opcional)</FieldLabel>
        <Textarea
          id="preferenciasTexto"
          rows={2}
          maxLength={MAX_PREFERENCIAS_TEXTO}
          placeholder="Ex.: frases curtas e delicadas; evitar clichês como “imperdível” e frases robóticas."
          {...register("preferenciasTexto")}
        />
        <FieldDescription>
          {(preferencias ?? "").length}/{MAX_PREFERENCIAS_TEXTO} caracteres
        </FieldDescription>
        <FieldError errors={error ? [{ message: error }] : []} />
      </Field>

      <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="clima-label">
        <span id="clima-label" className="text-sm font-medium">Clima visual</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {CLIMAS_VISUAIS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={climaVisual === c} onClick={() => setValue("climaVisual", c, dirty)} className={optionClass(climaVisual === c)}>
              <span className="pb-1 [&_svg]:size-4 [&_svg]:text-primary">{climaIcone[c]}</span>
              <span className="text-sm font-medium">{CLIMA_INFO[c].nome}</span>
              <span className="text-xs text-muted-foreground">{CLIMA_INFO[c].descricao}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Orienta se a primeira arte usa as cores do estúdio em versão clara ou escura.</p>
      </div>

      <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="cta-label">
        <span id="cta-label" className="text-sm font-medium">Texto do botão (opcional)</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" role="radio" aria-checked={!ctaPadrao} onClick={() => setValue("ctaPadrao", "", dirty)} className={chipClass(!ctaPadrao)}>
            {!ctaPadrao && <Check className="size-3.5 text-primary" />}
            Variar automaticamente
          </button>
          {CTAS_PADRAO.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={ctaPadrao === c} onClick={() => setValue("ctaPadrao", c, dirty)} className={chipClass(ctaPadrao === c)}>
              {ctaPadrao === c && <Check className="size-3.5 text-primary" />}
              {capitalizar(c)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Posts de referência de estilo
// ---------------------------------------------------------------------------

export function ReferenceStylesField({ control, setValue }: Bits) {
  const referencias: ReferenciaPainel[] = useWatch({ control, name: "referencias" }) ?? [];
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cheio = referencias.length >= MAX_REFERENCIAS;

  const enviar = async (files: FileList | null) => {
    if (!files?.length) return;
    setErro(null);
    setEnviando(true);
    let lista = [...referencias];
    try {
      for (const file of Array.from(files).slice(0, MAX_REFERENCIAS - lista.length)) {
        const body = new FormData();
        body.append("file", await prepararImagem(file));
        const r = await fetch("/api/brand/referencia", { method: "POST", body });
        const j = await lerResposta<Partial<ReferenciaPainel> & { url: string }>(r, "Não foi possível enviar a imagem. Tente de novo.");
        lista = [...lista, { url: j.url, analise: j.analise ?? null }];
        setValue("referencias", lista, dirty);
      }
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível enviar a imagem. Tente de novo."));
    } finally {
      setEnviando(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remover = (url: string) => setValue("referencias", referencias.filter((r) => r.url !== url), dirty);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {referencias.map((r, i) => (
          <figure key={r.url} className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-muted/30">
            <div className="relative aspect-[4/5] bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.url} alt={`Post de referência ${i + 1}`} className="size-full object-contain" />
              <button
                type="button"
                onClick={() => remover(r.url)}
                aria-label={`Remover referência ${i + 1}`}
                className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full bg-background/90 text-foreground shadow transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <figcaption className="flex flex-col gap-1.5 p-3">
              {r.analise ? (
                <>
                  <span className="text-xs font-medium">{descreverAnalise(r.analise)}</span>
                  {r.analise.resumo && <span className="text-xs text-muted-foreground">Clima: {r.analise.resumo}</span>}
                  {r.analise.cores.length > 0 && (
                    <span className="flex gap-1 pt-0.5" aria-label="Cores principais">
                      {r.analise.cores.slice(0, 5).map((c) => (
                        <span key={c} className="size-4 rounded-full border" style={{ background: c }} title={c} />
                      ))}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs text-muted-foreground">Análise indisponível — a imagem ainda orienta o estilo.</span>
              )}
            </figcaption>
          </figure>
        ))}

        {!cheio && (
          <button
            type="button"
            disabled={enviando}
            onClick={() => fileRef.current?.click()}
            className="flex aspect-[4/5] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground transition hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
          >
            {enviando ? <Loader2 className="size-5 animate-spin text-primary" /> : <ImagePlus className="size-5 text-primary" />}
            <span className="font-medium text-foreground">{enviando ? "Analisando…" : "Adicionar estilo de post"}</span>
            <span className="text-xs">Prints ou fotos · até {MAX_REFERENCIAS}</span>
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => enviar(e.target.files)} />
      {erro && <p className="text-xs text-destructive">{erro}</p>}
      <p className="text-xs text-muted-foreground">
        {referencias.length
          ? "As referências nunca entram na arte: orientam o estilo, a composição, o fundo e o tom dos textos dos posts novos. Salve o kit para valer."
          : "Suba de 1 a 3 posts que você admira. A análise lê o clima, a quantidade de texto e o visual mais parecido entre os nossos 7 visuais de arte."}
      </p>
    </div>
  );
}
