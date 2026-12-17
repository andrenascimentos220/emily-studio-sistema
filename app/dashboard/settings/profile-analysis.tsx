"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  ImagePlus,
  LayoutTemplate,
  Loader2,
  MessageCircleHeart,
  Palette,
  PieChart,
  Plus,
  Save,
  SlidersHorizontal,
  ScanSearch,
  Sparkles,
  Trash2,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";
import { LIMITE_ENVIO_BYTES, lerResposta, mensagemDeErro, prepararImagem } from "@/lib/studio/envio";
import {
  applyInsightsPaletteAction,
  generateWeeklyPlanAction,
  saveProfileInsightsAction,
  saveWeeklyPlanAction,
} from "@/app/actions/profile";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { contrastRatio } from "@/lib/design/color";
import { ESTILOS_DO_RODIZIO, LAYOUT_STYLE_INFO, PALETTE_ROLES, type LayoutStyle } from "@/lib/design/styles";
import {
  POSTS_PER_WEEK,
  WEEK_DAY_NAMES,
  postTypeLabel,
  type PlanItemStatus,
  type WeeklyPlan,
} from "@/lib/planning/weekly";
import {
  EMOJI_LEVELS,
  POST_TYPE_INFO,
  POST_TYPES,
  type ProfileInsights,
  type SavedProfileInsights,
} from "@/lib/profile/insights";

const MAX_PRINTS = 8;
type Status = { type: "success" | "error"; message: string } | null;

interface Props {
  temMarca: boolean;
  initialInsights: SavedProfileInsights | null;
  initialPlan: WeeklyPlan | null;
}

export function ProfileAnalysis({ temMarca, initialInsights, initialPlan }: Props) {
  const [draft, setDraft] = useState<ProfileInsights | null>(initialInsights);
  const [saved, setSaved] = useState<SavedProfileInsights | null>(initialInsights);
  const [meta, setMeta] = useState({ quantidadePrints: initialInsights?.quantidadePrints ?? 0, analisadoEm: initialInsights?.analisadoEm });
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [isSaving, startSaving] = useTransition();
  // "Ajustar detalhes da análise" começa fechado (a tela fica direta: análise → aplicar → grade).
  const [detalhes, setDetalhes] = useState(false);

  const update = (patch: Partial<ProfileInsights>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
    setStatus(null);
  };

  const onAnalyzed = (insights: ProfileInsights, quantidadePrints: number, analisadoEm: string) => {
    setDraft(insights);
    setMeta({ quantidadePrints, analisadoEm });
    setDirty(true);
    setStatus({ type: "success", message: "Análise pronta! Revise os campos e confirme para salvar a base." });
  };

  const salvar = () => {
    if (!draft) return;
    startSaving(async () => {
      const r = await saveProfileInsightsAction(draft, meta);
      if (r.ok) {
        setSaved(r.data);
        setDirty(false);
        setStatus({ type: "success", message: "Base do perfil salva! Os próximos posts e a grade da semana já usam essa referência." });
      } else {
        setStatus({ type: "error", message: r.message });
      }
    });
  };

  if (!temMarca) {
    return (
      <Card className="border-amber-300/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-amber-300">
            <TriangleAlert className="size-4" /> Salve o Kit da marca primeiro
          </CardTitle>
          <CardDescription>A base do perfil fica vinculada à marca. Preencha e salve a aba “Kit da marca” e volte aqui.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <BlocoTitulo numero={1} titulo="Resumo da análise" texto="Envie prints do seu Instagram, confira o resumo e aplique as cores e o visual sugeridos com 1 toque." />
      <PrintsUploader onAnalyzed={onAnalyzed} temBase={Boolean(saved)} />

      {draft ? (
        <>
          <Section icon={<Sparkles />} title="Resumo do perfil" description="A leitura geral da identidade. Ajuste com as suas palavras se quiser.">
            <TextArea value={draft.resumo} onChange={(resumo) => update({ resumo })} rows={3} maxLength={800} />
            {meta.analisadoEm && (
              <p className="text-xs text-muted-foreground">
                Analisado em {new Date(meta.analisadoEm).toLocaleString("pt-BR")} · {meta.quantidadePrints} print(s)
                {saved && ` · salvo em ${new Date(saved.atualizadoEm).toLocaleString("pt-BR")}`}
              </p>
            )}
          </Section>

          <PaletteSection draft={draft} update={update} podeAplicar={Boolean(saved) && !dirty} />

          <Section icon={<LayoutTemplate />} title="Visual das artes sugerido" description="Os visuais de arte que combinam com o seu perfil. Marque ou desmarque com 1 toque.">
            <Field>
              <FieldDescription>Com o visual “Automático” no Kit da marca, as artes alternam só entre estes.</FieldDescription>
              <div className="grid gap-2 sm:grid-cols-2">
                {ESTILOS_DO_RODIZIO.map((s) => {
                  const on = draft.layoutsPreferidos.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        update({ layoutsPreferidos: on ? draft.layoutsPreferidos.filter((x) => x !== s) : [...draft.layoutsPreferidos, s] })
                      }
                      className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${on ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:border-foreground/30"}`}
                    >
                      <span className="flex items-center justify-between text-sm font-medium">
                        {LAYOUT_STYLE_INFO[s].nome}
                        {on && <Check className="size-4 text-primary" />}
                      </span>
                      <span className="text-xs text-muted-foreground">{LAYOUT_STYLE_INFO[s].descricao}</span>
                    </button>
                  );
                })}
              </div>
            </Field>
          </Section>

          {/* Detalhes da análise: fechados por padrão, fáceis de abrir para limpar o que não combina. */}
          <div className="rounded-2xl border bg-card">
            <button
              type="button"
              aria-expanded={detalhes}
              aria-controls="analise-detalhes"
              onClick={() => setDetalhes(!detalhes)}
              className="flex w-full items-start justify-between gap-4 rounded-2xl p-5 text-left transition hover:bg-muted/40"
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex items-center gap-2 font-medium">
                  <SlidersHorizontal className="size-4 text-primary" /> Ajustar detalhes da análise
                </span>
                <span className="text-sm text-muted-foreground">
                  Tom de voz, expressões típicas{draft.tomDeVoz.expressoes.length ? ` (${draft.tomDeVoz.expressoes.slice(0, 2).map((e) => `“${e}”`).join(", ")}${draft.tomDeVoz.expressoes.length > 2 ? "…" : ""})` : ""}, como chama a cliente, estilos, composição, mix de posts e hashtags.
                </span>
              </span>
              <ChevronDown className={`mt-1 size-5 shrink-0 text-muted-foreground transition-transform ${detalhes ? "rotate-180" : ""}`} />
            </button>
            <div id="analise-detalhes" hidden={!detalhes} className="flex flex-col gap-6 border-t p-4 sm:p-5">
          <Section icon={<LayoutTemplate />} title="Estilo do perfil" description="O que define o visual do seu Instagram, segundo a análise.">
            <Field>
              <FieldLabel>Estilos visuais predominantes</FieldLabel>
              <TagEditor values={draft.estilosVisuais} onChange={(estilosVisuais) => update({ estilosVisuais })} max={8} placeholder="Ex.: close do procedimento com luz suave" />
            </Field>
            <Field>
              <FieldLabel>Recomendações de composição</FieldLabel>
              <TagEditor values={draft.composicao} onChange={(composicao) => update({ composicao })} max={8} placeholder="Ex.: logo sempre no topo, centralizada" multiline />
            </Field>
          </Section>

          <PostMixSection draft={draft} update={update} />

          <Section icon={<MessageCircleHeart />} title="Tom de voz das legendas" description="O bot escreve as legendas neste tom, a menos que você peça outro na mensagem. Apague o que não combina com você.">
            <Field>
              <FieldLabel>Como a marca fala</FieldLabel>
              <TextArea value={draft.tomDeVoz.descricao} onChange={(descricao) => update({ tomDeVoz: { ...draft.tomDeVoz, descricao } })} rows={2} maxLength={400} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="tratamento">Como chama a cliente</FieldLabel>
                <Input id="tratamento" value={draft.tomDeVoz.tratamento} maxLength={40} placeholder="você, amiga, linda…" onChange={(e) => update({ tomDeVoz: { ...draft.tomDeVoz, tratamento: e.target.value } })} />
              </Field>
              <Field>
                <FieldLabel>Emojis</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {EMOJI_LEVELS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={draft.tomDeVoz.emojis === n}
                      onClick={() => update({ tomDeVoz: { ...draft.tomDeVoz, emojis: n } })}
                      className={`rounded-full border px-3 py-1 text-xs capitalize transition ${draft.tomDeVoz.emojis === n ? "border-primary bg-primary/10 text-primary" : "hover:border-foreground/30"}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </Field>
            </div>
            <Field>
              <FieldLabel>Expressões típicas</FieldLabel>
              <TagEditor values={draft.tomDeVoz.expressoes} onChange={(expressoes) => update({ tomDeVoz: { ...draft.tomDeVoz, expressoes } })} max={8} placeholder="Ex.: realce sua beleza natural" />
            </Field>
            <Field>
              <FieldLabel>Hashtags de referência</FieldLabel>
              <TagEditor
                values={draft.hashtags}
                onChange={(hashtags) => update({ hashtags })}
                max={20}
                prefix="#"
                placeholder="lashdesigner"
                normalize={(v) => v.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}
              />
            </Field>
          </Section>
            </div>
          </div>

          <div className="z-10 md:sticky md:bottom-4 flex flex-col gap-3 rounded-2xl border bg-background/90 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <StatusLine status={status} idle={dirty ? "Você tem alterações não salvas na base." : saved ? "Base salva e em uso." : "Base ainda não salva."} />
            <Button type="button" onClick={salvar} disabled={isSaving || !dirty} className="gap-2">
              {isSaving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Confirmar e salvar base
            </Button>
          </div>
        </>
      ) : (
        status && <StatusLine status={status} idle="" />
      )}

      <BlocoTitulo numero={2} titulo="Grade da semana" texto="Os posts da semana prontos para pedir: copie o pedido e cole no WhatsApp do bot." />
      <WeeklyPlanner initialPlan={initialPlan} temBase={Boolean(saved)} baseDesatualizada={dirty} />
    </div>
  );
}

function BlocoTitulo({ numero, titulo, texto }: { numero: number; titulo: string; texto: string }) {
  return (
    <div className="flex items-start gap-3 pt-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">{numero}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-lg font-semibold tracking-tight">{titulo}</h2>
        <p className="text-sm text-muted-foreground">{texto}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Envio dos prints e análise
// ---------------------------------------------------------------------------

interface Print {
  file: File;
  url: string;
}

function PrintsUploader({ onAnalyzed, temBase }: { onAnalyzed: (i: ProfileInsights, n: number, em: string) => void; temBase: boolean }) {
  const [prints, setPrints] = useState<Print[]>([]);
  const [analisando, setAnalisando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const printsRef = useRef<Print[]>([]);
  useEffect(() => {
    printsRef.current = prints;
  }, [prints]);

  // Libera as prévias (object URLs) ao sair da tela.
  useEffect(() => () => printsRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const adicionar = (lista: FileList | File[]) => {
    setErro(null);
    const imagens = [...lista].filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
    if (imagens.length < [...lista].length) setErro("Alguns arquivos foram ignorados: use PNG, JPG ou WEBP.");
    setPrints((atual) => {
      const vagas = MAX_PRINTS - atual.length;
      if (imagens.length > vagas) setErro(`Máximo de ${MAX_PRINTS} prints por análise.`);
      return [...atual, ...imagens.slice(0, Math.max(0, vagas)).map((file) => ({ file, url: URL.createObjectURL(file) }))];
    });
  };

  const remover = (i: number) =>
    setPrints((atual) => {
      URL.revokeObjectURL(atual[i].url);
      return atual.filter((_, k) => k !== i);
    });

  const analisar = async () => {
    setAnalisando(true);
    setErro(null);
    try {
      const form = new FormData();
      // Os prints vão juntos: o limite de envio é dividido entre eles.
      const limite = Math.floor(LIMITE_ENVIO_BYTES / prints.length);
      for (const p of prints) form.append("prints", await prepararImagem(p.file, { limite, lado: 1600 }));
      const res = await fetch("/api/brand/analyze", { method: "POST", body: form });
      const json = await lerResposta<{ insights: ProfileInsights; quantidadePrints?: number; analisadoEm?: string }>(res, "Não foi possível analisar agora. Tente de novo.");
      onAnalyzed(json.insights, json.quantidadePrints ?? prints.length, json.analisadoEm ?? new Date().toISOString());
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível analisar agora. Tente de novo."));
    } finally {
      setAnalisando(false);
    }
  };

  return (
    <Section
      icon={<ScanSearch />}
      title="Prints do Instagram"
      description="Envie prints da grade do feed, dos destaques e de artes antigas. O bot lê as cores, o visual, os tipos de post e o tom de voz."
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          adicionar(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${arrastando ? "border-primary bg-primary/5" : "border-border"}`}
      >
        <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ImagePlus className="size-5" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Arraste os prints aqui</p>
          <p className="text-xs text-muted-foreground">PNG, JPG ou WEBP · até {MAX_PRINTS} imagens de 10 MB</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => inputRef.current?.click()} disabled={prints.length >= MAX_PRINTS}>
          <Plus className="size-3.5" /> Escolher imagens
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) adicionar(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {prints.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {prints.map((p, i) => (
            <div key={p.url} className="group relative aspect-[9/16] overflow-hidden rounded-xl border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (object URL) */}
              <img src={p.url} alt={`Print ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                onClick={() => remover(i)}
                aria-label={`Remover print ${i + 1}`}
                className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow transition hover:bg-destructive hover:text-white"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {analisando
            ? "Analisando os prints… costuma levar de 15 a 40 segundos."
            : temBase
              ? "Já existe uma base salva. Uma nova análise só substitui a base quando você confirmar."
              : "Os prints não ficam guardados: só a base extraída, depois que você confirmar."}
        </p>
        <Button type="button" onClick={analisar} disabled={!prints.length || analisando} className="gap-2">
          {analisando ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          {analisando ? "Analisando…" : `Analisar ${prints.length || ""} print${prints.length === 1 ? "" : "s"} com IA`}
        </Button>
      </div>
      {erro && (
        <p className="flex items-center gap-1.5 text-sm text-destructive">
          <TriangleAlert className="size-4" /> {erro}
        </p>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Paleta e mix de posts
// ---------------------------------------------------------------------------

function PaletteSection({ draft, update, podeAplicar }: { draft: ProfileInsights; update: (p: Partial<ProfileInsights>) => void; podeAplicar: boolean }) {
  const [aplicando, startAplicar] = useTransition();
  const [msg, setMsg] = useState<Status>(null);
  const p = draft.paleta;
  const aplicar = () =>
    startAplicar(async () => {
      const r = await applyInsightsPaletteAction();
      setMsg(r.ok ? { type: "success", message: "Cores aplicadas ao Kit da marca: as próximas artes já usam essas cores." } : { type: "error", message: r.message });
    });

  return (
    <Section icon={<Palette />} title="Cores sugeridas" description="Cores tiradas do seu perfil, cada uma com seu papel na arte. Aplique às cores do estúdio com 1 toque.">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div className="grid gap-3 sm:grid-cols-2">
          {PALETTE_ROLES.map(({ key, nome, ajuda }) => {
            const cr = key === "fundo" ? null : contrastRatio(p[key], p.fundo);
            return (
              <Field key={key}>
                <FieldLabel htmlFor={`pal-${key}`}>{nome}</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`Cor de ${nome}`}
                    value={p[key]}
                    onChange={(e) => update({ paleta: { ...p, [key]: e.target.value.toUpperCase() } })}
                    className="h-9 w-11 cursor-pointer rounded-lg border bg-transparent p-1"
                  />
                  <Input
                    id={`pal-${key}`}
                    value={p[key]}
                    maxLength={7}
                    className="font-mono uppercase"
                    onChange={(e) => {
                      const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                      update({ paleta: { ...p, [key]: v.toUpperCase() } });
                    }}
                  />
                </div>
                <FieldDescription>
                  {ajuda}
                  {cr !== null && (
                    <span title={`Contraste ${cr.toFixed(1)}:1 com o fundo`} className={cr >= 4.5 ? "text-emerald-300" : "text-amber-300"}> · {cr >= 4.5 ? "boa leitura" : "contraste baixo"}</span>
                  )}
                </FieldDescription>
              </Field>
            );
          })}
        </div>
        {/* Mini prévia da paleta aplicada a um card */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl p-5 shadow-sm" style={{ backgroundColor: p.fundo }}>
          <span className="w-fit rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={{ backgroundColor: p.destaque, color: p.fundo }}>
            20% OFF
          </span>
          <div className="flex flex-col gap-1">
            <span className="font-serif text-xl font-bold leading-tight" style={{ color: p.titulo }}>
              Extensão de cílios
            </span>
            <span className="text-[11px] uppercase tracking-[0.2em]" style={{ color: p.texto }}>
              Agende seu horário
            </span>
          </div>
        </div>
      </div>
      {draft.paletaObservacao && <p className="text-xs text-muted-foreground">{draft.paletaObservacao}</p>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <StatusLine status={msg} idle={podeAplicar ? "" : "Salve a análise para poder aplicar estas cores ao Kit da marca."} />
        <Button type="button" variant="outline" className="gap-2" onClick={aplicar} disabled={!podeAplicar || aplicando}>
          {aplicando ? <Loader2 className="size-4 animate-spin" /> : <Palette className="size-4" />}
          Aplicar estas cores
        </Button>
      </div>
    </Section>
  );
}

function PostMixSection({ draft, update }: { draft: ProfileInsights; update: (p: Partial<ProfileInsights>) => void }) {
  const total = draft.tiposPost.reduce((s, t) => s + t.percentual, 0);
  const setTipo = (tipo: (typeof POST_TYPES)[number], patch: { percentual?: number; observacao?: string } | null) => {
    const atual = draft.tiposPost.find((t) => t.tipo === tipo);
    if (patch === null) return update({ tiposPost: draft.tiposPost.filter((t) => t.tipo !== tipo) });
    const novo = { tipo, percentual: atual?.percentual ?? 10, observacao: atual?.observacao ?? "", ...patch };
    update({ tiposPost: atual ? draft.tiposPost.map((t) => (t.tipo === tipo ? novo : t)) : [...draft.tiposPost, novo] });
  };

  return (
    <Section icon={<PieChart />} title="Tipos de postagem" description="O mix do perfil. A grade da semana distribui os posts nessa proporção.">
      <div className="flex flex-col gap-2">
        {POST_TYPES.map((tipo) => {
          const t = draft.tiposPost.find((x) => x.tipo === tipo);
          return (
            <div key={tipo} className={`grid items-center gap-3 rounded-xl border p-3 sm:grid-cols-[180px_120px_minmax(0,1fr)] ${t ? "" : "opacity-60"}`}>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(t)}
                  onChange={(e) => setTipo(tipo, e.target.checked ? {} : null)}
                  className="size-4 accent-primary"
                />
                {POST_TYPE_INFO[tipo].emoji} {POST_TYPE_INFO[tipo].nome}
              </label>
              <div className="flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`Percentual de ${POST_TYPE_INFO[tipo].nome}`}
                  value={t?.percentual ?? 0}
                  disabled={!t}
                  onChange={(e) => setTipo(tipo, { percentual: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                  className="w-20"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
              <Input
                aria-label={`Observação sobre ${POST_TYPE_INFO[tipo].nome}`}
                placeholder={POST_TYPE_INFO[tipo].descricao}
                value={t?.observacao ?? ""}
                disabled={!t}
                maxLength={200}
                onChange={(e) => setTipo(tipo, { observacao: e.target.value })}
              />
            </div>
          );
        })}
      </div>
      <p className={`text-xs ${Math.abs(total - 100) <= 1 ? "text-muted-foreground" : "text-amber-300"}`}>
        Total: {total}% {Math.abs(total - 100) > 1 && "· tudo bem: a grade normaliza para 100%."}
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Planejamento da semana
// ---------------------------------------------------------------------------

const STATUS_LABEL: Record<PlanItemStatus, string> = {
  planejado: "Planejado", gerado: "Gerado", aprovado: "Aprovado", publicado: "Publicado", pulado: "Pulado",
};

function WeeklyPlanner({ initialPlan, temBase, baseDesatualizada }: { initialPlan: WeeklyPlan | null; temBase: boolean; baseDesatualizada: boolean }) {
  const [plan, setPlan] = useState<WeeklyPlan | null>(initialPlan);
  const [qtd, setQtd] = useState(initialPlan?.postsPorSemana ?? POSTS_PER_WEEK.padrao);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  const gerar = () =>
    start(async () => {
      setStatus(null);
      const r = await generateWeeklyPlanAction(qtd, plan?.semana);
      if (r.ok) {
        setPlan(r.data);
        setDirty(true);
      } else setStatus({ type: "error", message: r.message });
    });

  const salvar = () =>
    plan &&
    start(async () => {
      const r = await saveWeeklyPlanAction(plan);
      if (r.ok) {
        setDirty(false);
        setStatus({ type: "success", message: "Grade da semana salva." });
      } else setStatus({ type: "error", message: r.message });
    });

  const editar = (id: string, patch: Partial<WeeklyPlan["itens"][number]>) => {
    setPlan((p) => (p ? { ...p, itens: p.itens.map((it) => (it.id === id ? { ...it, ...patch } : it)) } : p));
    setDirty(true);
  };

  const copiar = async (id: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado((c) => (c === id ? null : c)), 1500);
    } catch {
      setStatus({ type: "error", message: "Não consegui copiar: selecione o texto e copie manualmente." });
    }
  };

  return (
    <Section
      icon={<CalendarDays />}
      title="Planejamento da semana"
      description="Grade de posts montada com o mix, os estilos e os serviços da marca. Envie o pedido sugerido no WhatsApp para gerar cada post."
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Field className="w-fit">
          <FieldLabel>Posts por semana</FieldLabel>
          <div className="flex gap-1.5">
            {Array.from({ length: POSTS_PER_WEEK.max - POSTS_PER_WEEK.min + 1 }, (_, i) => POSTS_PER_WEEK.min + i).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={qtd === n}
                onClick={() => setQtd(n)}
                className={`size-9 rounded-lg border text-sm font-medium transition ${qtd === n ? "border-primary bg-primary/10 text-primary" : "hover:border-foreground/30"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </Field>
        <Button type="button" variant={plan ? "outline" : "default"} className="gap-2" onClick={gerar} disabled={isPending}>
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          {plan ? "Gerar nova grade" : "Gerar grade da semana"}
        </Button>
      </div>

      {!temBase && (
        <p className="flex items-center gap-1.5 text-xs text-amber-300">
          <TriangleAlert className="size-3.5" /> Sem base do perfil salva, a grade usa um mix padrão (promoção, resultado, educativo e bastidor).
        </p>
      )}
      {temBase && baseDesatualizada && (
        <p className="text-xs text-amber-300">Salve a base do perfil para a grade usar as alterações mais recentes.</p>
      )}

      {plan && (
        <>
          <p className="text-xs text-muted-foreground">
            Semana de {new Date(`${plan.semana}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })}
            {plan.usouPerfil ? " · montada com a base do perfil" : " · mix padrão"}
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {plan.itens.map((it) => (
              <article key={it.id} className={`flex flex-col gap-3 rounded-2xl border p-4 transition ${it.status === "pulado" ? "opacity-50" : ""}`}>
                <header className="flex items-start justify-between gap-2">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold">{WEEK_DAY_NAMES[it.dia]}</span>
                    <span className="text-xs text-muted-foreground">{new Date(`${it.data}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
                  </div>
                  <Input
                    type="time"
                    aria-label={`Horário de ${WEEK_DAY_NAMES[it.dia]}`}
                    value={it.horario}
                    onChange={(e) => editar(it.id, { horario: e.target.value })}
                    className="h-8 w-[8.5rem] shrink-0"
                  />
                </header>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{postTypeLabel(it.tipo)}</span>
                  <span className="rounded-full border px-2 py-0.5">{it.formato === "story" ? "Story 9:16" : "Feed 1:1"}</span>
                  <span className="rounded-full border px-2 py-0.5">{LAYOUT_STYLE_INFO[it.layoutStyle as LayoutStyle].nome}</span>
                </div>
                <textarea
                  aria-label="Tema do post"
                  value={it.tema}
                  maxLength={120}
                  rows={2}
                  onChange={(e) => editar(it.id, { tema: e.target.value })}
                  className="w-full resize-none rounded-lg border bg-transparent px-2.5 py-1.5 text-base md:text-sm font-medium leading-snug outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <p className="text-xs text-muted-foreground">{it.objetivo}</p>
                <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-2.5">
                  <p className="text-xs leading-relaxed">“{it.pedidoSugerido}”</p>
                  <Button
                    type="button"
                    size="sm"
                    variant={copiado === it.id ? "outline" : "default"}
                    onClick={() => copiar(it.id, it.pedidoSugerido)}
                    aria-label="Copiar pedido para colar no WhatsApp do bot"
                    aria-live="polite"
                    className="w-full gap-1.5"
                  >
                    {copiado === it.id ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />}
                    {copiado === it.id ? "Copiado!" : "Copiar pedido"}
                  </Button>
                </div>
                <footer className="flex items-center justify-between">
                  <select
                    aria-label="Status"
                    value={it.status}
                    onChange={(e) => editar(it.id, { status: e.target.value as PlanItemStatus })}
                    className="h-8 rounded-lg border bg-background px-2 text-xs"
                  >
                    {(Object.keys(STATUS_LABEL) as PlanItemStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                  {it.status !== "pulado" && (
                    <button type="button" onClick={() => editar(it.id, { status: "pulado" })} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive">
                      <Trash2 className="size-3.5" /> Pular
                    </button>
                  )}
                </footer>
              </article>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <StatusLine status={status} idle={dirty ? "A grade tem alterações não salvas." : "Grade salva."} />
            <Button type="button" onClick={salvar} disabled={isPending || !dirty} className="gap-2">
              {isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Salvar grade
            </Button>
          </div>
        </>
      )}
      {!plan && status && <StatusLine status={status} idle="" />}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

function Section({ icon, title, description, children }: { icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-primary">
          {icon}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">{children}</CardContent>
    </Card>
  );
}

function StatusLine({ status, idle }: { status: Status; idle: string }) {
  return (
    <div className="min-h-5 text-sm">
      {status ? (
        <span className={status.type === "success" ? "flex items-center gap-1.5 text-emerald-300" : "flex items-center gap-1.5 text-destructive"}>
          {status.type === "success" ? <CircleCheck className="size-4 shrink-0" /> : <TriangleAlert className="size-4 shrink-0" />}
          {status.message}
        </span>
      ) : (
        <span className="text-muted-foreground">{idle}</span>
      )}
    </div>
  );
}

function TextArea({ value, onChange, rows, maxLength }: { value: string; onChange: (v: string) => void; rows: number; maxLength: number }) {
  return (
    <textarea
      value={value}
      rows={rows}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      className="w-full resize-y rounded-lg border bg-transparent px-3 py-2 text-base md:text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  );
}

function TagEditor({
  values,
  onChange,
  max,
  placeholder,
  prefix,
  multiline,
  normalize = (v) => v.trim(),
}: {
  values: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder: string;
  prefix?: string;
  multiline?: boolean;
  normalize?: (v: string) => string;
}) {
  const [novo, setNovo] = useState("");
  const adicionar = () => {
    const v = normalize(novo).trim();
    if (!v || values.includes(v) || values.length >= max) return;
    onChange([...values, v]);
    setNovo("");
  };
  return (
    <div className="flex flex-col gap-2">
      {values.length > 0 && (
        <div className={multiline ? "flex flex-col gap-1.5" : "flex flex-wrap gap-1.5"}>
          {values.map((v) => (
            <span key={v} className={`flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1 text-xs ${multiline ? "justify-between" : ""}`}>
              <span>
                {prefix}
                {v}
              </span>
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Remover ${v}`} className="text-muted-foreground hover:text-destructive">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {values.length < max && (
        <div className="flex gap-2">
          <Input
            value={novo}
            placeholder={placeholder}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                adicionar();
              }
            }}
          />
          <Button type="button" variant="outline" size="icon" onClick={adicionar} aria-label="Adicionar">
            <Plus className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
