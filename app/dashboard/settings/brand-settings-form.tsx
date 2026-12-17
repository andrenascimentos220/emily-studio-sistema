"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Controller, useForm, useWatch, type Control, type UseFormSetValue } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AtSign,
  BookOpen,
  ChevronDown,
  Brush,
  Building2,
  Check,
  Eye,
  Hand,
  Images,
  CircleCheck,
  ImageIcon,
  LayoutTemplate,
  Loader2,
  MapPin,
  Moon,
  Palette,
  PenLine,
  Phone,
  Plus,
  Save,
  Scissors,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Tags,
  TriangleAlert,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { lerResposta, mensagemDeErro } from "@/lib/studio/envio";
import Link from "next/link";
import { saveBrandSettings } from "@/app/actions/settings";
import { CreativeBriefFields, ReferenceStylesField } from "@/app/dashboard/settings/creative-brief";
import { ApprovalMemoryCard, type MemoriaResumo } from "@/app/dashboard/settings/approval-memory";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { extrasDoKit, payloadDoKit, temErroAvancado, type CatalogoDoKit } from "@/lib/brand/kit-catalogo";
import { NICHE_INFO } from "@/lib/brand/niches";
import { contrastRatio, MIN_CONTRAST } from "@/lib/design/color";
import { NICHE_PALETTES } from "@/lib/design/palettes";
import {
  COMPOSICOES,
  LAYOUT_STYLE_INFO,
  ESTILOS_DO_RODIZIO,
  LAYOUT_STYLES,
  LOGO_SCALE,
  PALETTE_PRESETS,
  PALETTE_ROLES,
  type BrandPalette,
  type LayoutStyle,
} from "@/lib/design/styles";
import { ARQUITETURA_INFO, ARQUITETURAS, ATMOSFERA_INFO, ATMOSFERAS, type Arquitetura, type Atmosfera } from "@/lib/design/kit";
import { categoryFromNiche, NICHE_CATEGORIES, type NicheCategory } from "@/lib/images/niche-photos";
import {
  brandProfileSchema,
  MAX_CURSOS,
  MAX_SERVICOS,
  type BrandProfileInput,
} from "@/lib/validations/brand-settings";

type Status = { type: "success" | "error"; message: string } | null;

export function BrandSettingsForm({
  initialValues,
  memoria = null,
  catalogo = { servicos: [], cursos: [] },
  kitEditorial = false,
}: {
  initialValues: BrandProfileInput;
  /** Kit Editorial ligado (RENDER_ENGINE=takumi): só as arquiteturas novas, escolhidas pelo Diretor de Arte. */
  kitEditorial?: boolean;
  memoria?: MemoriaResumo | null;
  /** Procedimentos e cursos ativos do Catálogo (base dos serviços e cursos do Kit). */
  catalogo?: CatalogoDoKit;
}) {
  const [isPending, startTransition] = useTransition();
  const [status, setStatus] = useState<Status>(null);
  // "Configurações avançadas" começa fechada; abre sozinha se algum campo dela tiver erro.
  const [avancadas, setAvancadas] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<BrandProfileInput>({
    resolver: zodResolver(brandProfileSchema),
    defaultValues: initialValues,
    mode: "onTouched",
  });

  const onSubmit = (values: BrandProfileInput) => {
    setStatus(null);
    // Todos os valores vão (inclusive os avançados, mesmo com a sanfona fechada) + Catálogo nos serviços/cursos.
    const payload = payloadDoKit(values, catalogo);
    startTransition(async () => {
      const result = await saveBrandSettings(payload);
      if (result.ok) {
        reset({ ...payload, id: result.id });
        setStatus({ type: "success", message: "Kit da marca salvo! As próximas artes já usam essas configurações." });
        return;
      }
      for (const [field, msgs] of Object.entries(result.fieldErrors ?? {})) {
        if (msgs?.[0]) setError(field as keyof BrandProfileInput, { message: msgs[0] });
      }
      if (temErroAvancado(result.fieldErrors ?? {})) setAvancadas(true);
      setStatus({ type: "error", message: result.message });
    });
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit, (erros) => {
        if (temErroAvancado(erros)) setAvancadas(true);
        setStatus({ type: "error", message: "Revise os campos destacados." });
      })}
      noValidate
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]"
    >
      <div className="flex min-w-0 flex-col gap-6">
        <p className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-muted-foreground">
          <strong className="font-medium text-foreground">Essencial primeiro:</strong> preencha os dados, a logo e as cores e salve — o bot já cria posts com a cara do
          seu estúdio. O resto é opcional e fica em <em>Configurações avançadas</em>.
        </p>

        {/* Dados do estúdio */}
        <Section icon={<Building2 />} title="Dados do estúdio" description="Aparecem nas artes, na legenda do Instagram e na vitrine.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.nomeMarca)}>
              <FieldLabel htmlFor="nomeMarca">Nome do estúdio</FieldLabel>
              <Input id="nomeMarca" placeholder="Emily Matos Studio" {...register("nomeMarca")} />
              <FieldError errors={[errors.nomeMarca]} />
            </Field>
            <Field data-invalid={Boolean(errors.instaName)}>
              <FieldLabel htmlFor="instaName">@ do Instagram</FieldLabel>
              <IconInput icon={<AtSign />}>
                <Input id="instaName" className="pl-8" placeholder="emilymatos.beauty" {...register("instaName")} />
              </IconInput>
              <FieldError errors={[errors.instaName]} />
            </Field>
            <Field data-invalid={Boolean(errors.telefone)}>
              <FieldLabel htmlFor="telefone">WhatsApp</FieldLabel>
              <IconInput icon={<Phone />}>
                <Input id="telefone" className="pl-8" placeholder="(73) 99999-0000" inputMode="tel" {...register("telefone")} />
              </IconInput>
              <FieldDescription>Vai na legenda como contato para agendamento.</FieldDescription>
              <FieldError errors={[errors.telefone]} />
            </Field>
            <Field data-invalid={Boolean(errors.cidade)}>
              <FieldLabel htmlFor="cidade">Cidade / bairro</FieldLabel>
              <IconInput icon={<MapPin />}>
                <Input id="cidade" className="pl-8" placeholder="Itabuna · Centro" {...register("cidade")} />
              </IconInput>
              <FieldDescription>Ajuda nas hashtags locais e na legenda.</FieldDescription>
              <FieldError errors={[errors.cidade]} />
            </Field>
          </div>
          <Field data-invalid={Boolean(errors.endereco)}>
            <FieldLabel htmlFor="endereco">
              Endereço curto <span className="font-normal text-muted-foreground">(opcional)</span>
            </FieldLabel>
            <IconInput icon={<MapPin />}>
              <Input id="endereco" className="pl-8" placeholder="Rua das Flores, 120 · Centro" maxLength={60} {...register("endereco")} />
            </IconInput>
            <FieldDescription>Aparece na vitrine (link da bio) e nos pôsteres de cursos e eventos presenciais quando você pedir.</FieldDescription>
            <FieldError errors={[errors.endereco]} />
          </Field>
          <Field data-invalid={Boolean(errors.nicho)}>
            <FieldLabel htmlFor="nicho">Como você descreve o seu negócio</FieldLabel>
            <Input id="nicho" placeholder="Lash designer e estética de beleza" {...register("nicho")} />
            <FieldError errors={[errors.nicho]} />
          </Field>
          <NicheSelector control={control} setValue={setValue} />
        </Section>

        {/* Logo */}
        <Section icon={<ImageIcon />} title="Logo do estúdio" description="Envie a imagem da logo. A versão recortada (fundo transparente) fica perfeita em qualquer arte.">
          <LogoField control={control} setValue={setValue} register={register} error={errors.logoUrl?.message} />
        </Section>

        {/* Cores */}
        <Section icon={<Palette />} title="Cores do estúdio" description="Escolha cores prontas, puxe da logo ou ajuste à mão. Cada cor tem um papel na arte.">
          <PaletteField control={control} setValue={setValue} />
        </Section>

        {/* Serviços e cursos (Catálogo + extras) */}
        <Section icon={<Tags />} title="Serviços e cursos" description="Vêm do seu Catálogo automaticamente. Adicione extras só se quiser usá-los nos posts.">
          <ServicesField control={control} setValue={setValue} catalogo={catalogo.servicos} error={errors.servicos?.message} />
          <CursosField control={control} setValue={setValue} catalogo={catalogo.cursos} error={errors.cursos?.message} />
        </Section>

        {/* Visual das artes */}
        {kitEditorial ? (
          <Section icon={<LayoutTemplate />} title="Visual das artes" description="O Diretor de Arte escolhe a arquitetura e a atmosfera de cada post pelo pedido e pelas fotos reais do estúdio.">
            <KitEditorialField />
          </Section>
        ) : (
          <Section icon={<LayoutTemplate />} title="Visual das artes" description="Deixe no automático (alterna a cada post) ou escolha um visual fixo.">
            <LayoutField control={control} setValue={setValue} />
          </Section>
        )}

        {/* Configurações avançadas (sanfona fechada; nada aqui é obrigatório) */}
        <div className="rounded-2xl border bg-card">
          <button
            type="button"
            aria-expanded={avancadas}
            aria-controls="kit-avancado"
            onClick={() => setAvancadas(!avancadas)}
            className="flex w-full items-start justify-between gap-4 rounded-2xl p-5 text-left transition hover:bg-muted/40"
          >
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex items-center gap-2 font-medium">
                <SlidersHorizontal className="size-4 text-primary" /> Configurações avançadas
              </span>
              <span className="text-sm text-muted-foreground">
                Tamanho da logo, rodízio de visuais, 2 opções por pedido, texto do botão, tom de voz, posts de referência e o que o bot aprendeu.
              </span>
            </span>
            <ChevronDown className={`mt-1 size-5 shrink-0 text-muted-foreground transition-transform ${avancadas ? "rotate-180" : ""}`} />
          </button>
          {/* Fica montada (só escondida): os valores avançados seguem no formulário e são salvos intactos. */}
          <div id="kit-avancado" hidden={!avancadas} className="flex flex-col gap-6 border-t p-4 sm:p-5">
            <Section icon={<ImageIcon />} title="Tamanho da logo nas artes" description="O padrão já funciona bem; ajuste só se a logo parecer pequena ou grande demais.">
              <LogoScaleField control={control} />
            </Section>
            <Section icon={<Shuffle />} title="Rodízio de visuais" description="No modo automático, quais visuais se alternam e se cada pedido chega em 2 opções.">
              <RodizioField control={control} setValue={setValue} kitEditorial={kitEditorial} />
            </Section>
            <Section icon={<PenLine />} title="Tom de voz e textos" description="Como o estúdio fala, quem fala na legenda, palavras a evitar e o texto do botão.">
              <CreativeBriefFields control={control} setValue={setValue} register={register} error={errors.preferenciasTexto?.message} />
            </Section>
            <Section icon={<Images />} title="Posts de referência de estilo" description="Posts que você admira guiam o visual, a composição e o fundo das próximas artes.">
              <ReferenceStylesField control={control} setValue={setValue} />
            </Section>
            {/* Memória de aprovações (o que o bot aprendeu; limpar não depende de salvar o kit) */}
            <ApprovalMemoryCard memoria={memoria} />
          </div>
        </div>

        <div className="z-10 md:sticky md:bottom-4 flex flex-col gap-3 rounded-2xl border bg-background/90 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-5 text-sm">
            {status ? (
              <span className={status.type === "success" ? "flex items-center gap-1.5 text-emerald-300" : "flex items-center gap-1.5 text-destructive"}>
                {status.type === "success" ? <CircleCheck className="size-4" /> : <TriangleAlert className="size-4" />}
                {status.message}
              </span>
            ) : isDirty ? (
              <span className="flex items-center gap-2 font-medium text-amber-300">
                <span aria-hidden className="size-2 rounded-full bg-amber-300" /> Alterações não salvas — as artes só mudam depois de salvar.
              </span>
            ) : (
              <span className="text-muted-foreground">Tudo salvo.</span>
            )}
          </div>
          <Button type="submit" disabled={isPending} className="gap-2">
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Salvar kit da marca
          </Button>
        </div>
      </div>

      {kitEditorial ? <LivePreviewKit control={control} /> : <LivePreview control={control} />}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Peças de layout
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

function IconInput({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground [&_svg]:size-4">{icon}</span>
      {children}
    </div>
  );
}

type FormBits = { control: Control<BrandProfileInput>; setValue: UseFormSetValue<BrandProfileInput> };
const dirty = { shouldDirty: true, shouldValidate: true } as const;

// ---------------------------------------------------------------------------
// Nicho e serviços
// ---------------------------------------------------------------------------

const NICHE_ICONE: Record<NicheCategory, React.ReactNode> = {
  estetica_facial: <Sparkles />,
  beleza_cilios_maquiagem: <Eye />,
  unhas_manicure: <Hand />,
  cabeleireiro_salao: <Brush />,
  barbearia: <Scissors />,
};

function NicheSelector({ control, setValue }: FormBits) {
  const [categoria, nicho] = useWatch({ control, name: ["nichoCategoria", "nicho"] });
  const inferida = categoryFromNiche(nicho ?? "");
  const ativa = categoria === "auto" ? inferida : categoria;
  return (
    <div className="flex flex-col gap-2">
      <div className="text-sm font-medium" id="nicho-label">Nicho do estúdio</div>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3" role="radiogroup" aria-labelledby="nicho-label">
        {NICHE_CATEGORIES.map((cat) => {
          const info = NICHE_INFO[cat];
          const selected = ativa === cat;
          return (
            <button
              key={cat}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setValue("nichoCategoria", cat, dirty)}
              className={`flex items-start gap-3 rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${selected ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:border-foreground/30"}`}
            >
              <span className={`mt-0.5 [&_svg]:size-4 ${selected ? "text-primary" : "text-muted-foreground"}`}>{NICHE_ICONE[cat]}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">{info.nome}</span>
                <span className="text-xs text-muted-foreground">{info.descricao}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {categoria === "auto"
          ? `Automático pela descrição: ${NICHE_INFO[inferida].nome}.`
          : "Escolhida manualmente."}{" "}
        {categoria !== "auto" && (
          <button type="button" className="underline" onClick={() => setValue("nichoCategoria", "auto", dirty)}>
            Voltar para automático
          </button>
        )}
      </p>
    </div>
  );
}

/** Itens que vêm do Catálogo (só leitura aqui) + link para gerenciar lá. */
function DoCatalogo({ itens, vazio }: { itens: string[]; vazio: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
          <BookOpen className="size-3.5 text-primary" /> Do Catálogo ({itens.length})
        </span>
        <Link href="/dashboard/catalogo" className="font-medium text-primary underline-offset-2 hover:underline">
          Gerenciar no Catálogo
        </Link>
      </div>
      {itens.length ? (
        <div className="flex flex-wrap gap-1.5">
          {itens.map((s) => (
            <span key={s} className="rounded-full border px-3 py-1 text-sm">
              {s}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{vazio}</p>
      )}
    </div>
  );
}

function ServicesField({ control, setValue, catalogo, error }: FormBits & { catalogo: string[]; error?: string }) {
  const [servicos, categoria, nicho] = useWatch({ control, name: ["servicos", "nichoCategoria", "nicho"] });
  const [novo, setNovo] = useState("");
  // Só os extras (os do Catálogo entram sozinhos ao salvar).
  const lista = extrasDoKit(servicos ?? [], catalogo);
  const vagas = Math.max(0, MAX_SERVICOS - catalogo.length);
  const cat = (categoria === "auto" ? categoryFromNiche(nicho ?? "") : categoria) as NicheCategory;
  const todos = [...catalogo, ...lista];
  const sugestoes = NICHE_INFO[cat].servicos.filter((s) => !todos.some((x) => x.toLowerCase() === s.toLowerCase())).slice(0, vagas ? 6 : 0);

  const add = (s: string) => {
    const v = s.trim();
    if (!v || lista.length >= vagas || todos.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setValue("servicos", [...lista, v], dirty);
    setNovo("");
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="text-sm font-medium">Procedimentos</div>
      <DoCatalogo itens={catalogo} vazio="Nenhum procedimento ativo no Catálogo ainda — cadastre lá ou adicione abaixo." />
      <div className="text-xs text-muted-foreground">
        Extras só para os posts <span className="opacity-80">(opcional · {vagas - lista.length >= 0 ? `${vagas - lista.length} vaga(s)` : "limite atingido"})</span>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-xl border p-2">
        {lista.map((s) => (
          <span key={s} className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm text-primary">
            {s}
            <button type="button" aria-label={`Remover ${s}`} onClick={() => setValue("servicos", lista.filter((x) => x !== s), dirty)}>
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(novo);
            }
          }}
          aria-label="Adicionar serviço"
          placeholder={lista.length ? "Adicionar…" : "Ex.: Limpeza de pele — tecle Enter"}
          className="min-w-40 flex-1 bg-transparent px-1 text-base md:text-sm outline-none"
        />
      </div>
      {sugestoes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sugestoes.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="flex items-center gap-1 rounded-full border border-dashed px-2.5 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary">
              <Plus className="size-3" />
              {s}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Cursos/formações do estúdio (opcional): nomes reais que o bot usa nos posts de curso. */
function CursosField({ control, setValue, catalogo, error }: FormBits & { catalogo: string[]; error?: string }) {
  const cursos = useWatch({ control, name: "cursos" });
  const [novo, setNovo] = useState("");
  const lista = extrasDoKit(cursos ?? [], catalogo);
  const vagas = Math.max(0, MAX_CURSOS - catalogo.length);
  const add = (s: string) => {
    const v = s.trim();
    if (v.length < 2 || lista.length >= vagas || [...catalogo, ...lista].some((x) => x.toLowerCase() === v.toLowerCase())) return;
    setValue("cursos", [...lista, v], dirty);
    setNovo("");
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="text-sm font-medium">Cursos / Formações</div>
      <DoCatalogo itens={catalogo} vazio="Nenhum curso ativo no Catálogo." />
      <label htmlFor="cursos-input" className="text-xs text-muted-foreground">
        Extras só para os posts <span className="opacity-80">(opcional)</span>
      </label>
      <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-xl border p-2" data-testid="cursos-field">
        {lista.map((s) => (
          <span key={s} className="flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm text-primary">
            {s}
            <button type="button" aria-label={`Remover ${s}`} onClick={() => setValue("cursos", lista.filter((x) => x !== s), dirty)}>
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id="cursos-input"
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          onBlur={() => add(novo)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(novo);
            }
          }}
          aria-label="Adicionar curso"
          placeholder={lista.length ? "Adicionar…" : "Ex.: Advanced Brow — tecle Enter"}
          className="min-w-40 flex-1 bg-transparent px-1 text-base md:text-sm outline-none"
        />
      </div>
      <p className="text-xs text-muted-foreground">Nos posts de curso o bot usa estes nomes (e o assunto real de cada um) em vez de inventar.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------

interface LogoAnalysis {
  url: string;
  formato?: string;
  cores: string[];
  paletas: { escura: BrandPalette; clara: BrandPalette } | null;
}

const LOGO_ACCEPT = "image/png,application/pdf,.pdf,image/jpeg,image/webp,image/svg+xml";

function LogoField({
  control,
  setValue,
  register,
  error,
}: FormBits & { register: ReturnType<typeof useForm<BrandProfileInput>>["register"]; error?: string }) {
  const [logoUrl, logoScale] = useWatch({ control, name: ["logoUrl", "logoScale"] });
  const [verLink, setVerLink] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const r = await fetch("/api/brand/logo", { method: "POST", body });
      const j = await lerResposta<Partial<LogoAnalysis> & { url: string }>(r, "Não foi possível enviar a logo. Tente de novo.");
      setValue("logoUrl", j.url, dirty);
      window.dispatchEvent(new CustomEvent("logo-analisado", { detail: { ...j, aplicar: true } }));
    } catch (e) {
      setUploadError(mensagemDeErro(e, "Não foi possível enviar a logo. Tente de novo."));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = ""; // permite reenviar o mesmo arquivo
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        className={`grid gap-3 rounded-2xl transition-shadow sm:grid-cols-2 ${dragging ? "ring-2 ring-primary ring-offset-4 ring-offset-background" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f && !uploading) upload(f);
        }}
      >
        {[
          { label: "Fundo escuro", bg: "bg-[#1a1416]", icon: <Moon className="size-3.5" /> },
          { label: "Fundo claro", bg: "bg-[#f6efe9]", icon: <Sun className="size-3.5" /> },
        ].map((t) => (
          <div key={t.label} className={`relative flex h-36 items-center justify-center overflow-hidden rounded-xl border ${t.bg}`}>
            <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[11px] text-white">
              {t.icon}
              {t.label}
            </span>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={logoUrl} src={logoUrl} alt="Logo" style={{ height: `${Math.round(28 * (logoScale ?? 1.8))}px` }} className="max-w-[80%] object-contain" />
            ) : (
              <span className="text-xs text-neutral-400">Sem logo</span>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileRef} type="file" accept={LOGO_ACCEPT} className="hidden" aria-label="Arquivo do logo" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button type="button" variant="outline" className="gap-2" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          {uploading ? "Analisando a logo…" : logoUrl ? "Trocar logo" : "Enviar logo"}
        </Button>
        {logoUrl && (
          <Button type="button" variant="ghost" className="gap-1 text-muted-foreground" onClick={() => setValue("logoUrl", "", dirty)}>
            <X className="size-4" /> Remover
          </Button>
        )}
        {uploadError && <span className="text-sm text-destructive">{uploadError}</span>}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        Envie do celular ou do computador (ou arraste para as prévias): foto recortada, com fundo transparente, ou PDF, até 8 MB. As cores
        da logo são lidas na hora — você ajusta antes de salvar.
      </p>

      {/* Link técnico da imagem: escondido atrás de um link discreto (abre sozinho se tiver erro). */}
      {verLink || error ? (
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="logoUrl">Link da imagem da logo</FieldLabel>
          <Input id="logoUrl" type="url" placeholder="https://…/logo.png" {...register("logoUrl")} />
          <FieldError errors={[error ? { message: error } : undefined]} />
        </Field>
      ) : (
        <button type="button" onClick={() => setVerLink(true)} className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          Usar link da imagem
        </button>
      )}
    </div>
  );
}

/** Tamanho fino da logo nas artes (Configurações avançadas). */
function LogoScaleField({ control }: { control: Control<BrandProfileInput> }) {
  return (
    <Controller
        control={control}
        name="logoScale"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">Tamanho do logo nas artes</span>
              <span className="tabular-nums text-muted-foreground">
                {field.value.toFixed(1)}× {field.value === LOGO_SCALE.padrao && "(padrão)"}
              </span>
            </div>
            <input
              type="range"
              min={LOGO_SCALE.min}
              max={LOGO_SCALE.max}
              step={0.1}
              value={field.value}
              onChange={(e) => field.onChange(Number(e.target.value))}
              className="accent-primary"
            />
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Discreto</span>
              <span>Padrão 1.8×</span>
              <span>Grande 3×</span>
            </div>
          </div>
        )}
      />
  );
}

// ---------------------------------------------------------------------------
// Paleta
// ---------------------------------------------------------------------------

/** Campo hexadecimal com rascunho: aceita digitar à vontade e só aplica um #RRGGBB válido. */
function HexInput({ value, label, onCommit }: { value: string; label: string; onCommit: (hex: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  // Cor trocada por fora (seletor, paleta pronta, logo): o rascunho acompanha.
  if (value !== synced) {
    setSynced(value);
    setDraft(value);
  }
  const clean = (v: string) => v.trim().replace(/^#?/, "#").toUpperCase();
  const expand = (t: string) => (/^#[0-9A-F]{3}$/.test(t) ? `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}` : t);
  const valid = /^#[0-9A-F]{6}$/.test(expand(clean(draft)));
  return (
    <input
      value={draft}
      aria-label={label}
      aria-invalid={!valid}
      spellCheck={false}
      maxLength={7}
      onChange={(e) => {
        setDraft(e.target.value);
        const hex = clean(e.target.value);
        if (/^#[0-9A-F]{6}$/.test(hex) && hex !== value) {
          setSynced(hex);
          onCommit(hex);
        }
      }}
      onBlur={() => {
        const hex = expand(clean(draft));
        if (/^#[0-9A-F]{6}$/.test(hex)) {
          if (hex !== value) {
            setSynced(hex);
            onCommit(hex);
          }
          setDraft(hex);
        } else setDraft(value);
      }}
      className={`mt-1 w-24 rounded border bg-transparent px-1.5 py-0.5 font-mono text-xs uppercase ${valid ? "" : "border-destructive"}`}
    />
  );
}

function PaletteField({ control, setValue }: FormBits) {
  const [paleta, presetId, logoUrl, categoria, nicho] = useWatch({
    control,
    name: ["paleta", "presetId", "logoUrl", "nichoCategoria", "nicho"],
  });
  const [extraindo, setExtraindo] = useState(false);
  const [sugestoes, setSugestoes] = useState<{ nome: string; paleta: BrandPalette }[]>([]);
  const [coresLogo, setCoresLogo] = useState<string[]>([]);
  const [desfazer, setDesfazer] = useState<{ paleta: BrandPalette; presetId: string | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef({ paleta, presetId });
  useEffect(() => {
    atual.current = { paleta, presetId };
  }, [paleta, presetId]);

  const apply = (p: BrandPalette, id: string | null) => {
    setValue("paleta", p, dirty);
    setValue("presetId", id, dirty);
  };

  // Mostra as cores lidas do logo e, num upload novo, já aplica a paleta derivada dele
  // mantendo o tom (escuro/claro) que a marca usa hoje. Nada é salvo até "Salvar kit".
  useEffect(() => {
    const onLogo = (e: Event) => {
      const j = (e as CustomEvent<LogoAnalysis & { aplicar?: boolean }>).detail;
      setCoresLogo(j.cores ?? []);
      if (!j.paletas) {
        setSugestoes([]);
        if (j.aplicar) setErro("Não encontrei cores suficientes na logo — escolha cores prontas abaixo.");
        return;
      }
      setErro(null);
      setSugestoes([{ nome: "Do logo · escura", paleta: j.paletas.escura }, { nome: "Do logo · clara", paleta: j.paletas.clara }]);
      if (j.aplicar) {
        const anterior = atual.current;
        const fundoClaro = contrastRatio(anterior.paleta.fundo, "#000000") > contrastRatio(anterior.paleta.fundo, "#FFFFFF");
        setDesfazer({ paleta: anterior.paleta, presetId: anterior.presetId });
        apply(fundoClaro ? j.paletas.clara : j.paletas.escura, null);
      }
    };
    window.addEventListener("logo-analisado", onLogo);
    return () => window.removeEventListener("logo-analisado", onLogo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const extrair = async () => {
    if (!logoUrl) {
      setErro("Envie a logo primeiro.");
      return;
    }
    setExtraindo(true);
    setErro(null);
    try {
      const r = await fetch("/api/brand/logo?extrair=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: logoUrl }) });
      const j = await lerResposta<LogoAnalysis>(r, "Não encontrei cores na logo.");
      if (!j.paletas) throw new Error("Não encontrei cores na logo.");
      setCoresLogo(j.cores ?? []);
      setSugestoes([{ nome: "Do logo · escura", paleta: j.paletas.escura }, { nome: "Do logo · clara", paleta: j.paletas.clara }]);
    } catch (e) {
      setErro(mensagemDeErro(e, "Não foi possível puxar as cores agora."));
    } finally {
      setExtraindo(false);
    }
  };

  const cat = (categoria === "auto" ? categoryFromNiche(nicho ?? "") : categoria) as NicheCategory;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PALETTE_PRESETS.map((p) => (
          <PaletteSwatch key={p.id} nome={p.nome} paleta={p.paleta} selected={presetId === p.id} onClick={() => apply(p.paleta, p.id)} />
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-2" onClick={extrair} disabled={extraindo}>
          {extraindo ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          Puxar cores da logo
        </Button>
        <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => apply(NICHE_PALETTES[cat], null)}>
          <Sparkles className="size-4" />
          <span className="truncate" title={`Cores pensadas para ${NICHE_INFO[cat].nome}`}>Sugerir cores do nicho</span>
        </Button>
        {erro && <span className="self-center text-sm text-destructive">{erro}</span>}
      </div>

      {coresLogo.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Cores encontradas na logo</span>
            {desfazer && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  apply(desfazer.paleta, desfazer.presetId);
                  setDesfazer(null);
                }}
              >
                Desfazer e voltar às cores anteriores
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {coresLogo.map((c) => (
              <span key={c} className="flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 font-mono text-xs">
                <span className="size-5 rounded-full border" style={{ backgroundColor: c }} />
                {c}
              </span>
            ))}
          </div>
          {desfazer && (
            <p className="text-xs text-muted-foreground">
              Apliquei cores tiradas da logo. Ajuste qualquer cor abaixo ou troque pela versão clara/escura — só vale depois de salvar.
            </p>
          )}
        </div>
      )}

      {sugestoes.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {sugestoes.map((s) => (
            <PaletteSwatch key={s.nome} nome={s.nome} paleta={s.paleta} selected={false} onClick={() => apply(s.paleta, null)} />
          ))}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {PALETTE_ROLES.map((role) => {
          const value = paleta?.[role.key] ?? "#000000";
          const ratio = role.key === "fundo" ? null : contrastRatio(value, paleta.fundo);
          return (
            <div key={role.key} className="flex items-center gap-3 rounded-xl border p-3">
              <label className="relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-lg border shadow-inner" style={{ backgroundColor: value }}>
                <input
                  type="color"
                  value={value}
                  onChange={(e) => {
                    setValue(`paleta.${role.key}`, e.target.value.toUpperCase(), dirty);
                    setValue("presetId", null, dirty);
                  }}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label={role.nome}
                />
              </label>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-sm font-medium">
                  {role.nome}
                  {ratio !== null && (
                    <span
                      title={`Contraste ${ratio.toFixed(1)}:1 com o fundo`}
                      className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-normal ${ratio >= MIN_CONTRAST ? "bg-emerald-300/10 text-emerald-300" : "bg-amber-300/10 text-amber-300"}`}
                    >
                      {ratio >= MIN_CONTRAST ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}
                      {ratio >= MIN_CONTRAST ? "Boa leitura" : "Contraste baixo"}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">{role.ajuda}</div>
                <HexInput
                  value={value}
                  label={`${role.nome} (hexadecimal)`}
                  onCommit={(hex) => {
                    setValue(`paleta.${role.key}`, hex, dirty);
                    setValue("presetId", null, dirty);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        &ldquo;Contraste baixo&rdquo; quer dizer que o texto pode ficar difícil de ler sobre o fundo — nesse caso o bot escurece ou clareia a cor
        sozinho na arte para manter a leitura.
      </p>
    </div>
  );
}

function PaletteSwatch({ nome, paleta, selected, onClick }: { nome: string; paleta: BrandPalette; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col overflow-hidden rounded-xl border text-left transition ${selected ? "border-primary ring-2 ring-primary/30" : "hover:border-foreground/30"}`}
    >
      <div className="flex h-14 items-end gap-1 p-2" style={{ backgroundColor: paleta.fundo }}>
        <span className="text-sm font-semibold leading-none" style={{ color: paleta.titulo, fontFamily: "Georgia, serif" }}>Aa</span>
        <span className="ml-auto size-4 rounded-full" style={{ backgroundColor: paleta.destaque }} />
        <span className="size-4 rounded-full border border-white/20" style={{ backgroundColor: paleta.texto }} />
      </div>
      <div className="flex items-center justify-between px-2 py-1.5 text-xs font-medium">
        {nome}
        {selected && <Check className="size-3.5 text-primary" />}
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Estilo
// ---------------------------------------------------------------------------

function LayoutField({ control, setValue }: FormBits) {
  const layoutPadrao = useWatch({ control, name: "layoutPadrao" });
  const opcoes: { id: BrandProfileInput["layoutPadrao"]; nome: string; descricao: string }[] = [
    { id: "auto", nome: "Automático (recomendado)", descricao: `Alterna entre ${ESTILOS_DO_RODIZIO.length} visuais do dia a dia para o feed não ficar repetitivo; o Campanha Pro entra sozinho nas campanhas de impacto.` },
    ...LAYOUT_STYLES.map((s) => ({ id: s, ...LAYOUT_STYLE_INFO[s] })),
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={layoutPadrao === o.id}
          onClick={() => setValue("layoutPadrao", o.id, dirty)}
          className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${o.id === "auto" ? "sm:col-span-2" : ""} ${layoutPadrao === o.id ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:border-foreground/30"}`}
        >
          <span className="flex items-center justify-between text-sm font-medium">
            {o.nome}
            {layoutPadrao === o.id && <Check className="size-4 text-primary" />}
          </span>
          <span className="text-xs text-muted-foreground">{o.descricao}</span>
        </button>
      ))}
    </div>
  );
}

/** Arquiteturas e atmosferas do Kit Editorial (só leitura: quem escolhe é o Diretor de Arte). */
function KitEditorialField() {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {ARQUITETURAS.map((a) => (
          <div key={a} className="flex flex-col gap-1 rounded-xl border p-3">
            <span className="text-sm font-medium">{ARQUITETURA_INFO[a].nome}</span>
            <span className="text-xs text-muted-foreground">{ARQUITETURA_INFO[a].descricao}</span>
          </div>
        ))}
      </div>
      <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Atmosferas: {ATMOSFERAS.map((a) => ATMOSFERA_INFO[a].nome).join(" · ")}, sempre nas cores da marca. No WhatsApp, peça
        “mais escuro”, “mais claro”, “usa a cor da marca” ou “troca o estilo” para mudar.
      </p>
    </div>
  );
}

/** Rodízio manual de visuais e 2 opções por pedido (Configurações avançadas). */
function RodizioField({ control, setValue, kitEditorial = false }: FormBits & { kitEditorial?: boolean }) {
  const layoutPadrao = useWatch({ control, name: "layoutPadrao" });
  const rodizio = useWatch({ control, name: "estilosRodizio" }) ?? [];
  const duasOpcoes = useWatch({ control, name: "duasOpcoes" }) ?? true;
  const alternar = (s: LayoutStyle) =>
    setValue("estilosRodizio", rodizio.includes(s) ? rodizio.filter((x) => x !== s) : ESTILOS_DO_RODIZIO.filter((x) => x === s || rodizio.includes(x)), dirty);
  return (
    <div className="flex flex-col gap-3">
      {!kitEditorial && layoutPadrao !== "auto" && (
        <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Estas opções valem quando o visual das artes está no Automático.</p>
      )}
      {!kitEditorial && <span className="text-sm font-medium">Visuais que se alternam</span>}
      {!kitEditorial && <span className="text-xs text-muted-foreground">
        {rodizio.length
          ? `Os posts novos alternam só entre os ${rodizio.length} visual(is) marcado(s).`
          : "Nenhum marcado: os posts alternam entre todos os visuais (ou os sugeridos pela análise do perfil)."}
      </span>}
      {kitEditorial && (
        <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          O Diretor de Arte varia arquitetura e atmosfera a cada post; a opção 2 sempre mostra outra arquitetura ou outro clima.
        </p>
      )}
      <div className={kitEditorial ? "hidden" : "flex flex-wrap gap-2"}>
        {ESTILOS_DO_RODIZIO.map((s) => {
          const on = rodizio.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => alternar(s)}
              className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:border-foreground/30"}`}
            >
              {on && <Check className="size-3.5 text-primary" />}
              {LAYOUT_STYLE_INFO[s].nome}
            </button>
          );
        })}
      </div>
      <div className={`flex items-start justify-between gap-4 ${kitEditorial ? "" : "mt-2 border-t pt-4"}`}>
        <span className="flex flex-col gap-1">
          <span className="text-sm font-medium" id="duas-opcoes-label">Primeira arte em 2 opções</span>
          <span className="text-xs text-muted-foreground">
            Cada post novo chega em dois visuais; você responde 1 ou 2 e já segue para a legenda.
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={duasOpcoes}
          aria-labelledby="duas-opcoes-label"
          onClick={() => setValue("duasOpcoes", !duasOpcoes, dirty)}
          className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${duasOpcoes ? "bg-primary" : "bg-muted-foreground/30"}`}
        >
          <span className={`inline-block size-5 rounded-full bg-background shadow transition-transform ${duasOpcoes ? "translate-x-5" : "translate-x-0.5"}`} />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Prévia ao vivo
// ---------------------------------------------------------------------------

function LivePreview({ control }: { control: Control<BrandProfileInput> }) {
  const v = useWatch({ control });
  const [layout, setLayout] = useState<LayoutStyle>(v.layoutPadrao && v.layoutPadrao !== "auto" ? v.layoutPadrao : "editorial");
  const [formato, setFormato] = useState<"feed" | "story">("feed");
  // Composição dentro do estilo (a mesma variação que o bot alterna entre os posts).
  const [comp, setComp] = useState(0);
  const escolherEstilo = (s: LayoutStyle) => {
    setLayout(s);
    setComp(0);
  };
  const [foto, setFoto] = useState(0);
  const [selo, setSelo] = useState("20% OFF");
  const [loading, setLoading] = useState(true);

  // Estilo padrão mudou no formulário: a prévia acompanha (ajuste durante a renderização,
  // sem efeito — https://react.dev/learn/you-might-not-need-an-effect).
  const [padraoVisto, setPadraoVisto] = useState(v.layoutPadrao);
  if (v.layoutPadrao !== padraoVisto) {
    setPadraoVisto(v.layoutPadrao);
    if (v.layoutPadrao && v.layoutPadrao !== "auto") {
      setLayout(v.layoutPadrao);
      setComp(0);
    }
  }

  const servicos = v.servicos ?? [];
  const headline = servicos.length >= 2 ? `${servicos[0]} e ${servicos[1]}` : servicos[0] || "Sua promoção em destaque";

  const src = useMemo(() => {
    const p = v.paleta ?? {};
    const q = new URLSearchParams({
      layout,
      comp: String(comp),
      formato,
      fundo: p.fundo ?? "",
      titulo: p.titulo ?? "",
      destaque: p.destaque ?? "",
      texto: p.texto ?? "",
      logo: v.logoUrl ?? "",
      escala: String(v.logoScale ?? LOGO_SCALE.padrao),
      nicho: v.nicho ?? "",
      categoria: v.nichoCategoria && v.nichoCategoria !== "auto" ? v.nichoCategoria : "",
      headline,
      sub: v.cidade ? `Agende em ${v.cidade.split("·")[0].trim()}` : "Agende seu horário",
      selo,
      insta: v.instaName ?? "",
      nome: v.nomeMarca ?? "",
      foto: String(foto),
    });
    return `/api/preview?${q}`;
  }, [v.paleta, v.logoUrl, v.logoScale, v.nicho, v.nichoCategoria, v.instaName, v.nomeMarca, v.cidade, layout, comp, formato, foto, selo, headline]);

  // Debounce: só troca a imagem depois que o usuário para de mexer.
  const [debounced, setDebounced] = useState(src);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(src);
      setLoading(true);
    }, 450);
    return () => clearTimeout(t);
  }, [src]);

  return (
    <aside className="lg:sticky lg:top-20 lg:self-start">
      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base">
            Prévia ao vivo
            <span className="text-xs font-normal text-muted-foreground">arte real</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
            {LAYOUT_STYLES.map((s) => (
              <button
                key={s}
                type="button"
                title={LAYOUT_STYLE_INFO[s].nome}
                onClick={() => escolherEstilo(s)}
                className={`rounded-md px-1 py-1.5 text-[11px] font-medium capitalize transition ${layout === s ? "bg-background shadow" : "text-muted-foreground"}`}
              >
                {LAYOUT_STYLE_INFO[s].nome.split(" ")[0]}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Composição</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Composição do estilo">
              {COMPOSICOES[layout].map((nome, i) => (
                <button
                  key={nome}
                  type="button"
                  role="radio"
                  aria-checked={comp === i}
                  onClick={() => setComp(i)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${comp === i ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:border-foreground/30"}`}
                >
                  {nome}
                </button>
              ))}
            </div>
          </div>
          <div className={`relative mx-auto w-full overflow-hidden rounded-xl border bg-muted ${formato === "story" ? "aspect-[9/16] max-w-[260px]" : "aspect-square"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={debounced} alt="Prévia da arte" className="size-full object-cover" onLoad={() => setLoading(false)} onError={() => setLoading(false)} />
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-muted p-1">
              <button type="button" onClick={() => setFormato("feed")} className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${formato === "feed" ? "bg-background shadow" : "text-muted-foreground"}`}>
                <Square className="size-3.5" /> Feed
              </button>
              <button type="button" onClick={() => setFormato("story")} className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${formato === "story" ? "bg-background shadow" : "text-muted-foreground"}`}>
                <Smartphone className="size-3.5" /> Story
              </button>
            </div>
            <Button type="button" variant="outline" size="sm" className="ml-auto gap-1" onClick={() => setFoto((f) => f + 1)}>
              <Shuffle className="size-3.5" /> Outra foto
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Selo de exemplo
            <input value={selo} onChange={(e) => setSelo(e.target.value.slice(0, 14))} className="w-28 rounded border bg-transparent px-2 py-1 text-foreground" placeholder="20% OFF" />
          </label>
          <p className="text-xs text-muted-foreground">
            {LAYOUT_STYLE_INFO[layout].descricao} No WhatsApp, o título, o selo e a foto vêm do pedido do cliente.
          </p>
        </CardContent>
      </Card>
    </aside>
  );
}

/** Prévia ao vivo do Kit Editorial: as arquiteturas e atmosferas novas, com as fotos reais do estúdio. */
function LivePreviewKit({ control }: { control: Control<BrandProfileInput> }) {
  const v = useWatch({ control });
  const [arquitetura, setArquitetura] = useState<Arquitetura>("educativo_callout");
  const [atmosfera, setAtmosfera] = useState<Atmosfera>("soft-marca");
  const [formato, setFormato] = useState<"feed" | "story">("feed");
  const [selo, setSelo] = useState("20% OFF");
  const [loading, setLoading] = useState(true);
  const servicos = v.servicos ?? [];
  const headline = servicos[0] || "Sua beleza em destaque";

  const src = useMemo(() => {
    const p = v.paleta ?? {};
    const q = new URLSearchParams({
      arquitetura,
      atmosfera,
      formato,
      fundo: p.fundo ?? "",
      titulo: p.titulo ?? "",
      destaque: p.destaque ?? "",
      texto: p.texto ?? "",
      logo: v.logoUrl ?? "",
      escala: String(v.logoScale ?? LOGO_SCALE.padrao),
      nicho: v.nicho ?? "",
      headline,
      sub: "Agende seu horário",
      selo,
      insta: v.instaName ?? "",
      nome: v.nomeMarca ?? "",
    });
    return `/api/preview?${q}`;
  }, [v.paleta, v.logoUrl, v.logoScale, v.nicho, v.instaName, v.nomeMarca, arquitetura, atmosfera, formato, selo, headline]);

  const [debounced, setDebounced] = useState(src);
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(src);
      setLoading(true);
    }, 450);
    return () => clearTimeout(t);
  }, [src]);

  return (
    <aside className="lg:sticky lg:top-20 lg:self-start">
      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base">
            Prévia ao vivo
            <span className="text-xs font-normal text-muted-foreground">Kit Editorial</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Arquitetura">
            {ARQUITETURAS.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={arquitetura === a}
                onClick={() => setArquitetura(a)}
                className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${arquitetura === a ? "bg-background shadow" : "text-muted-foreground"}`}
              >
                {ARQUITETURA_INFO[a].nome}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Atmosfera</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Atmosfera">
              {ATMOSFERAS.map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={atmosfera === a}
                  onClick={() => setAtmosfera(a)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${atmosfera === a ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:border-foreground/30"}`}
                >
                  {ATMOSFERA_INFO[a].nome}
                </button>
              ))}
            </div>
          </div>
          <div className={`relative mx-auto w-full overflow-hidden rounded-xl border bg-muted ${formato === "story" ? "aspect-[9/16] max-w-[260px]" : "aspect-[4/5]"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={debounced} alt="Prévia da arte" className="size-full object-cover" onLoad={() => setLoading(false)} onError={() => setLoading(false)} />
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-muted p-1">
              <button type="button" onClick={() => setFormato("feed")} className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${formato === "feed" ? "bg-background shadow" : "text-muted-foreground"}`}>
                <Square className="size-3.5" /> Feed
              </button>
              <button type="button" onClick={() => setFormato("story")} className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${formato === "story" ? "bg-background shadow" : "text-muted-foreground"}`}>
                <Smartphone className="size-3.5" /> Story
              </button>
            </div>
            {arquitetura === "promocao_oferta" && (
              <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                Oferta
                <input value={selo} onChange={(e) => setSelo(e.target.value.slice(0, 14))} className="w-24 rounded border bg-transparent px-2 py-1 text-foreground" placeholder="20% OFF" />
              </label>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {ARQUITETURA_INFO[arquitetura].descricao} No WhatsApp, os textos, a oferta e a foto vêm do pedido; o Diretor de Arte escolhe sozinho.
          </p>
        </CardContent>
      </Card>
    </aside>
  );
}
