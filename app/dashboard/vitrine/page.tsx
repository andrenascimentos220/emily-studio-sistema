import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader, PageSkeleton } from "@/components/studio/page-parts";
import { getBrandProfile } from "@/lib/data/brand-profile";
import { listarBloqueiosFuturos } from "@/lib/data/studio/bloqueios";
import { getStudioConfigParaEditar } from "@/lib/data/studio/config";
import { lerLanding } from "@/lib/data/studio/vitrine-landing";
import { carregarFotosEstudio } from "@/lib/data/studio-photos";
import { urlPublica } from "@/lib/site-url";
import { BloqueiosPanel } from "./bloqueios-panel";
import { VitrineForm } from "./vitrine-form";

export const metadata: Metadata = { title: "Vitrine e horários · Painel do estúdio" };

export default function VitrinePage() {
  return (
    <div className="toque flex flex-col gap-8">
      <PageHeader eyebrow="Link da bio" title="Vitrine e horários" description="O que aparece na vitrine pública e quando as clientes podem agendar sozinhas." />
      <Suspense fallback={<PageSkeleton linhas={6} />}>
        <VitrineLoader />
      </Suspense>
    </div>
  );
}

async function VitrineLoader() {
  // Dados privados de cada requisição (Cache Components).
  await connection();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const [cfg, marca, bloqueios] = await Promise.all([getStudioConfigParaEditar(), getBrandProfile(), listarBloqueiosFuturos()]);
  const [landing, fotosEstudio] = await Promise.all([lerLanding(cfg.brand_id), carregarFotosEstudio(cfg.brand_id).catch(() => [])]);
  // Fotos recortadas (sem fundo) de "Fotos do estúdio": viram o hero editorial recortado da vitrine.
  const recortadas = fotosEstudio.filter((x) => x.semFundo).map((x, i) => ({ src: x.url, rotulo: x.nota || `Foto recortada ${i + 1}`, selo: "Sem fundo · destaque editorial" }));
  // Link para copiar: a URL pública configurada (nunca localhost quando houver NEXT_PUBLIC_SITE_URL).
  const link = `${urlPublica(host ? `${proto}://${host}` : undefined)}/studio`;
  return (
    <div className="flex flex-col gap-6">
      <VitrineForm cfg={cfg} linkVitrine={link} enderecoKit={marca?.endereco ?? ""} landing={landing} recortadas={recortadas} fotosEstudio={fotosEstudio.map((x) => ({ id: x.id, url: x.url, semFundo: Boolean(x.semFundo), rotulo: x.nota || x.tags[0] || "Foto do estúdio" }))} marca={{ nome: marca?.nomeMarca ?? "", nicho: marca?.nicho ?? "" }} />
      <BloqueiosPanel bloqueios={bloqueios} />
    </div>
  );
}
