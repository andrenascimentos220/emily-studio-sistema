import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AlertTriangle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireStudio } from "@/lib/auth/session";
import { kitEditorialAtivo } from "@/lib/design/kit";
import { getBrandProfile } from "@/lib/data/brand-profile";
import {
  DEFAULT_BRAND_PROFILE,
  type BrandProfileInput,
} from "@/lib/validations/brand-settings";
import { getProfileInsights, getWeeklyPlan } from "@/lib/data/profile-insights";
import { getMemoriaAprendida } from "@/lib/data/brand-memory";
import { descreverMemoria } from "@/lib/design/approval-memory";
import { mondayOf } from "@/lib/planning/weekly";
import { carregarFotosEstudio } from "@/lib/data/studio-photos";
import { catalogoDaMarca } from "@/lib/data/studio/catalogo";
import { etiquetasDisponiveis } from "@/lib/design/studio-photos";
import { BrandSettingsForm } from "./brand-settings-form";
import { ProfileAnalysis } from "./profile-analysis";
import { SettingsTabs } from "./settings-tabs";
import { StudioPhotos } from "./studio-photos";

export const metadata: Metadata = {
  title: "Marca e posts · Painel do estúdio",
};

export default function SettingsPage() {
  return (
    <div className="toque flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <span className="w-fit rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
          Configurações
        </span>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Marca e conteúdo
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Tudo o que o bot usa para criar seus posts no WhatsApp: os dados, a logo e as
          cores do estúdio, a análise do seu Instagram (tom das legendas e grade da semana)
          e as fotos reais do estúdio.
        </p>
      </div>

      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsLoader />
      </Suspense>
    </div>
  );
}

async function SettingsLoader() {
  // Dados sempre frescos, lidos no momento da requisição.
  await connection();
  await requireStudio();

  let profile: BrandProfileInput | null;
  try {
    profile = await getBrandProfile();
  } catch (error) {
    console.error("[settings] falha ao carregar:", error);
    return <SettingsLoadError />;
  }

  // Base do perfil e grade da semana atual (opcionais: falha aqui não derruba o Kit da marca).
  const brandId = profile?.id;
  const [insights, plan, memoria, fotosEstudio, catalogo] = brandId
    ? await Promise.all([
        getProfileInsights(brandId).catch(() => null),
        getWeeklyPlan(brandId, mondayOf(new Date())).catch(() => null),
        getMemoriaAprendida(brandId),
        carregarFotosEstudio(brandId).catch(() => []),
        // Procedimentos e cursos ativos do Catálogo: base dos serviços e cursos do Kit.
        catalogoDaMarca(brandId).catch(() => ({ servicos: [], cursos: [] })),
      ])
    : [null, null, null, [], { servicos: [], cursos: [] }];

  // Kit Editorial (RENDER_ENGINE=takumi): o Diretor de Arte decide o visual; um estilo antigo salvo
  // como fixo volta para o automático no formulário (e no banco, ao salvar). Zero mistura com o legado.
  const kitEditorial = kitEditorialAtivo();
  const base = profile ?? DEFAULT_BRAND_PROFILE;
  const iniciais = kitEditorial && (base.layoutPadrao !== "auto" || base.estilosRodizio?.length) ? { ...base, layoutPadrao: "auto" as const, estilosRodizio: [] } : base;

  return (
    <SettingsTabs
      kit={<BrandSettingsForm kitEditorial={kitEditorial} initialValues={iniciais} catalogo={catalogo} memoria={memoria ? { total: memoria.total, linhas: descreverMemoria(memoria, { semEstilos: kitEditorial }) } : null} />}
      perfil={<ProfileAnalysis temMarca={Boolean(brandId)} initialInsights={insights} initialPlan={plan} />}
      fotos={<StudioPhotos initialFotos={fotosEstudio} etiquetas={etiquetasDisponiveis(profile?.servicos)} temMarca={Boolean(brandId)} />}
    />
  );
}

function SettingsLoadError() {
  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="size-4" />
          Não foi possível carregar as configurações
        </CardTitle>
        <CardDescription>
          Nada foi perdido. Confira a internet e atualize a página em alguns segundos; se continuar, avise o suporte.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function SettingsSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardContent className="flex flex-col gap-6 py-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="h-4 w-32 animate-pulse rounded bg-muted" />
              <div className="h-9 w-full animate-pulse rounded-lg bg-muted" />
            </div>
          ))}
        </CardContent>
      </Card>
      <div className="aspect-[4/5] w-full animate-pulse rounded-2xl bg-muted" />
    </div>
  );
}
