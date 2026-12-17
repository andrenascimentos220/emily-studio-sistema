"use client";

// Aba "Fotos do estúdio" (/dashboard/settings#fotos): até 20 fotos REAIS do estúdio, com etiquetas
// simples por serviço. O bot usa estas fotos nos posts antes de recorrer ao banco genérico.

import { useRef, useState } from "react";
import { Camera, Check, ImagePlus, Loader2, RotateCw, Sparkles, Trash2, X } from "lucide-react";
import { mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { contarPorFiltro, FILTROS_FOTOS, passaNoFiltro, type FiltroFotos } from "@/lib/brand/fotos-filtro";
import { MAX_FOTOS_ESTUDIO, NOTA_MAX, type FotoEstudio } from "@/lib/design/studio-photos";

const ACEITOS = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 9 * 1024 * 1024;

type Aviso = { tipo: "ok" | "erro"; texto: string } | null;
type Processo = { id: string; tipo: "girar" | "recortar"; etapa: string; pct: number | null } | null;

/** Fundo quadriculado sutil: mostra onde a foto recortada é transparente. */
const XADREZ = {
  backgroundColor: "#faf7f5",
  backgroundImage:
    "linear-gradient(45deg,#ece6e2 25%,transparent 25%,transparent 75%,#ece6e2 75%),linear-gradient(45deg,#ece6e2 25%,transparent 25%,transparent 75%,#ece6e2 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,8px 8px",
} as const;

async function lerResposta(r: Response): Promise<{ fotos?: FotoEstudio[]; error?: string; avisos?: string[] }> {
  return (await r.json().catch(() => ({}))) as { fotos?: FotoEstudio[]; error?: string; avisos?: string[] };
}

export function StudioPhotos({ initialFotos, etiquetas, temMarca }: { initialFotos: FotoEstudio[]; etiquetas: string[]; temMarca: boolean }) {
  const [fotos, setFotos] = useState<FotoEstudio[]>(initialFotos);
  const [enviando, setEnviando] = useState<{ atual: number; total: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [processo, setProcesso] = useState<Processo>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const vagas = MAX_FOTOS_ESTUDIO - fotos.length;
  const [filtro, setFiltro] = useState<FiltroFotos>("todas");
  const contagem = contarPorFiltro(fotos);
  const visiveis = fotos.filter((f) => passaNoFiltro(f, filtro));

  const enviar = async (lista: File[]) => {
    if (!lista.length || enviando) return;
    setAviso(null);
    const grandes = lista.filter((f) => f.size > MAX_BYTES);
    const validos = lista.filter((f) => f.size <= MAX_BYTES && /^image\/(jpeg|png|webp)$/.test(f.type));
    const fila = validos.slice(0, Math.max(0, vagas));
    const problemas: string[] = [];
    if (grandes.length) problemas.push(`${grandes.length} foto(s) acima de 9 MB ficaram de fora`);
    if (validos.length > fila.length) problemas.push(`o limite é de ${MAX_FOTOS_ESTUDIO} fotos: ${validos.length - fila.length} ficaram de fora`);
    if (lista.length - grandes.length > validos.length) problemas.push("use fotos em JPG, PNG ou WEBP");
    let enviadas = 0;
    for (const [i, arquivo] of fila.entries()) {
      setEnviando({ atual: i + 1, total: fila.length });
      const body = new FormData();
      body.append("file", await prepararImagem(arquivo, { transparencia: true }));
      try {
        const r = await fetch("/api/brand/fotos-estudio", { method: "POST", body });
        const j = await lerResposta(r);
        if (j.fotos) setFotos(j.fotos);
        if (!r.ok) problemas.push(j.error ?? `${arquivo.name}: falha no envio`);
        else enviadas++;
      } catch {
        problemas.push(`${arquivo.name}: falha de conexão`);
      }
    }
    setEnviando(null);
    if (inputRef.current) inputRef.current.value = "";
    if (problemas.length) setAviso({ tipo: "erro", texto: `${enviadas ? `${enviadas} foto(s) enviada(s). ` : ""}${problemas.join("; ")}.` });
    else if (enviadas) setAviso({ tipo: "ok", texto: enviadas === 1 ? "Foto enviada. Marque o serviço dela para o bot saber quando usar." : `${enviadas} fotos enviadas. Marque o serviço de cada uma para o bot saber quando usar.` });
  };

  const salvar = async (id: string, campos: { tags?: string[]; nota?: string }) => {
    const antes = fotos;
    setFotos((fs) => fs.map((f) => (f.id === id ? { ...f, ...campos } : f)));
    try {
      const r = await fetch("/api/brand/fotos-estudio", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, ...campos }) });
      const j = await lerResposta(r);
      if (!r.ok) throw new Error(j.error);
      if (j.fotos) setFotos(j.fotos);
    } catch (e) {
      setFotos(antes);
      setAviso({ tipo: "erro", texto: mensagemDeErro(e, "Não foi possível salvar. Tente de novo.") });
    }
  };

  const remover = async (id: string) => {
    setRemovendo(id);
    setAviso(null);
    try {
      const r = await fetch(`/api/brand/fotos-estudio?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await lerResposta(r);
      if (!r.ok) throw new Error(j.error);
      setFotos(j.fotos ?? fotos.filter((f) => f.id !== id));
      setAviso({ tipo: "ok", texto: "Foto removida do estúdio e apagada do armazenamento." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDeErro(e, "Não foi possível remover a foto.") });
    } finally {
      setRemovendo(null);
      setConfirmar(null);
    }
  };

  const girar = async (id: string) => {
    if (processo) return;
    setAviso(null);
    setProcesso({ id, tipo: "girar", etapa: "Girando…", pct: null });
    try {
      const r = await fetch("/api/brand/fotos-estudio", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, girar: 90 }) });
      const j = await lerResposta(r);
      if (!r.ok) throw new Error(j.error);
      if (j.fotos) setFotos(j.fotos);
      setAviso({ tipo: "ok", texto: "Foto girada 90°. O bot já usa a foto nesta posição." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDeErro(e, "Não foi possível girar a foto.") });
    } finally {
      setProcesso(null);
    }
  };

  // Recorte 100% no navegador: o @imgly/background-removal só é baixado ao clicar (build leve).
  const recortar = async (f: FotoEstudio) => {
    if (processo) return;
    setAviso(null);
    setProcesso({ id: f.id, tipo: "recortar", etapa: "Preparando o recorte…", pct: null });
    try {
      const { removeBackground } = await import("@imgly/background-removal");
      const origem = await fetch(f.url, { cache: "no-store" });
      if (!origem.ok) throw new Error("download");
      const recortada = await removeBackground(await origem.blob(), {
        output: { format: "image/png" },
        progress: (chave: string, atual: number, total: number) => {
          setProcesso({
            id: f.id,
            tipo: "recortar",
            etapa: chave.startsWith("fetch") ? "Baixando o recorte inteligente (só na 1ª vez)…" : "Recortando o fundo…",
            pct: total > 0 ? Math.min(100, Math.round((atual / total) * 100)) : null,
          });
        },
      });
      setProcesso({ id: f.id, tipo: "recortar", etapa: "Salvando a foto recortada…", pct: null });
      const body = new FormData();
      body.append("file", await prepararImagem(new File([recortada], `${f.id}.png`, { type: "image/png" }), { transparencia: true }));
      body.append("substituir", f.id);
      const r = await fetch("/api/brand/fotos-estudio", { method: "POST", body });
      const j = await lerResposta(r);
      if (!r.ok) throw new Error(j.error ?? "salvar");
      if (j.fotos) setFotos(j.fotos);
      setAviso({ tipo: "ok", texto: "Fundo recortado. A foto agora é um PNG transparente, pronto para o estilo Campanha Pro." });
    } catch (e) {
      console.warn("[fotos-estudio] recorte de fundo falhou:", e);
      setAviso({
        tipo: "erro",
        texto:
          "Não consegui recortar o fundo neste navegador. Tente no Chrome ou Edge atualizado, no computador, ou envie um PNG já recortado. A foto original continua salva.",
      });
    } finally {
      setProcesso(null);
    }
  };

  const alternarTag = (f: FotoEstudio, tag: string) =>
    salvar(f.id, { tags: f.tags.includes(tag) ? f.tags.filter((t) => t !== tag) : [...f.tags, tag] });

  if (!temMarca) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Fotos do estúdio</CardTitle>
          <CardDescription>Salve o Kit da marca primeiro: as fotos ficam guardadas junto da sua marca.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="gap-4 sm:flex sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-primary">
              <Camera />
              Fotos do estúdio
            </CardTitle>
            <CardDescription className="max-w-xl">
              Fotos reais dos seus atendimentos, resultados e turmas. Marque o serviço de cada uma: o bot usa a foto
              certa em cada post, sem repetir a mesma em posts seguidos.
            </CardDescription>
            <p className="flex max-w-xl items-start gap-2 rounded-lg bg-primary/5 px-3 py-2 text-xs text-foreground/90">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span>
                Suba fotos reais dos seus procedimentos e pelo menos 1 foto sua marcada como <strong className="font-medium">Profissional / Retrato</strong> +{" "}
                <strong className="font-medium">Recortar fundo</strong> para os pôsteres de campanha.
              </span>
            </p>
          </div>
          <span
            data-testid="contador-fotos"
            className="w-fit shrink-0 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-sm font-medium tabular-nums text-primary"
          >
            {fotos.length} / {MAX_FOTOS_ESTUDIO} fotos
          </span>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (vagas > 0) setArrastando(true);
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastando(false);
              void enviar([...e.dataTransfer.files]);
            }}
            className={`flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-8 text-center transition-colors ${
              arrastando ? "border-primary bg-primary/5" : "border-border bg-muted/30"
            }`}
          >
            <div className="flex size-12 items-center justify-center rounded-full bg-background shadow-sm">
              {enviando ? <Loader2 className="size-5 animate-spin text-primary" /> : <ImagePlus className="size-5 text-primary" />}
            </div>
            <div className="flex flex-col gap-1">
              <p className="font-medium">
                {enviando ? `Enviando ${enviando.atual} de ${enviando.total}…` : vagas > 0 ? "Arraste as fotos aqui ou escolha várias de uma vez" : "Você chegou ao limite de 20 fotos"}
              </p>
              <p className="text-sm text-muted-foreground">
                {vagas > 0 ? `JPG, PNG ou WEBP, até 9 MB cada · cabem mais ${vagas}` : "Remova uma foto para enviar outra."}
              </p>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept={ACEITOS}
              multiple
              className="sr-only"
              id="fotos-estudio-input"
              data-testid="fotos-estudio-input"
              onChange={(e) => void enviar([...(e.target.files ?? [])])}
              disabled={Boolean(enviando) || vagas <= 0}
            />
            <Button type="button" variant="outline" className="gap-2" disabled={Boolean(enviando) || vagas <= 0} onClick={() => inputRef.current?.click()}>
              <ImagePlus className="size-4" />
              Escolher fotos
            </Button>
          </div>

          {aviso && (
            <p
              role="status"
              aria-live="polite"
              className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
                aviso.tipo === "ok" ? "border-primary/20 bg-primary/5 text-foreground" : "border-destructive/30 bg-destructive/5 text-destructive"
              }`}
            >
              {aviso.tipo === "ok" ? <Check className="mt-0.5 size-4 shrink-0 text-primary" /> : <X className="mt-0.5 size-4 shrink-0" />}
              {aviso.texto}
            </p>
          )}
        </CardContent>
      </Card>

      {fotos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-primary/10">
              <Sparkles className="size-6 text-primary" />
            </div>
            <div className="flex max-w-md flex-col gap-2">
              <h3 className="text-lg font-semibold tracking-tight">Suas fotos reais vêm primeiro</h3>
              <p className="text-sm text-muted-foreground">
                Assim que você enviar as fotos do estúdio, o bot passa a usá-las automaticamente nos posts (cílios em post de
                cílios, turma em post de curso) e só recorre ao banco de fotos genérico quando não houver uma foto sua que combine.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
        {/* Filtro rápido por etiqueta (com contador): acha a foto certa quando o catálogo está cheio. */}
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filtrar fotos por etiqueta">
          {FILTROS_FOTOS.map(({ id, rotulo }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filtro === id}
              onClick={() => setFiltro(id)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                filtro === id ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              {rotulo}
              <span className={`rounded-full px-1.5 tabular-nums ${filtro === id ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{contagem[id]}</span>
            </button>
          ))}
        </div>
        {visiveis.length === 0 && (
          <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            Nenhuma foto com esta etiqueta ainda.{" "}
            <button type="button" className="text-primary underline-offset-2 hover:underline" onClick={() => setFiltro("todas")}>
              Ver todas
            </button>
          </p>
        )}
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="grade-fotos">
          {visiveis.map((f) => (
            <li key={f.id} className="flex gap-4 overflow-hidden rounded-2xl border bg-card p-3 shadow-sm sm:flex-col sm:gap-0 sm:p-0">
              <div
                className="relative aspect-[4/5] w-28 shrink-0 self-start overflow-hidden rounded-xl bg-muted sm:w-full sm:rounded-none"
                style={f.semFundo ? XADREZ : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- foto do Storage público, já tratada pelo sharp */}
                <img
                  src={f.url}
                  alt={f.nota || f.tags.join(", ") || "Foto do estúdio"}
                  loading="lazy"
                  className={`size-full ${f.semFundo ? "object-contain p-2" : "object-cover"}`}
                />
                {f.tags.length === 0 && (
                  <span className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
                    Sem etiqueta
                  </span>
                )}
                {f.semFundo && (
                  <span
                    className="absolute bottom-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm"
                    data-testid="selo-sem-fundo"
                  >
                    Sem fundo
                  </span>
                )}
                {processo?.id === f.id && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/85 px-3 text-center" role="status" aria-live="polite">
                    <Loader2 className="size-5 animate-spin text-primary" />
                    <p className="text-xs font-medium leading-snug text-foreground">{processo.etapa}</p>
                    {processo.pct !== null && (
                      <div className="h-1.5 w-full max-w-36 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${processo.pct}%` }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:p-4">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Etiquetas da foto">
                  {etiquetas.map((tag) => {
                    const ativa = f.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={ativa}
                        onClick={() => alternarTag(f, tag)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          ativa ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <label className="sr-only" htmlFor={`nota-${f.id}`}>Nota da foto</label>
                <input
                  id={`nota-${f.id}`}
                  defaultValue={f.nota ?? ""}
                  maxLength={NOTA_MAX}
                  placeholder="Nota curta (opcional)"
                  onBlur={(e) => {
                    if (e.target.value.trim() !== (f.nota ?? "")) void salvar(f.id, { nota: e.target.value });
                  }}
                  className="h-9 w-full rounded-lg border bg-background px-3 text-base md:text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="mt-auto flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
                    onClick={() => void girar(f.id)}
                    disabled={Boolean(processo) || removendo === f.id}
                    data-testid="girar-foto"
                  >
                    <RotateCw className="size-3.5" />
                    Girar 90°
                  </Button>
                  {!f.semFundo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 px-2 text-muted-foreground hover:text-foreground"
                      onClick={() => void recortar(f)}
                      disabled={Boolean(processo) || removendo === f.id}
                      data-testid="recortar-fundo"
                    >
                      <Sparkles className="size-3.5" />
                      Recortar fundo
                    </Button>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                  {confirmar === f.id ? (
                    <>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmar(null)} disabled={removendo === f.id}>
                        Cancelar
                      </Button>
                      <Button type="button" variant="destructive" size="sm" className="gap-1.5" onClick={() => void remover(f.id)} disabled={removendo === f.id}>
                        {removendo === f.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                        Remover
                      </Button>
                    </>
                  ) : (
                    <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-destructive" onClick={() => setConfirmar(f.id)}>
                      <Trash2 className="size-3.5" />
                      Excluir
                    </Button>
                  )}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </div>
  );
}
