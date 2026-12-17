import type { Metadata } from "next";
import { Suspense } from "react";
import { VitrinePublica } from "@/components/vitrine/vitrine-publica";
import { getVitrine, type Vitrine } from "@/lib/data/public/vitrine";
import { descricaoVitrine, MARCA_NEUTRA } from "@/lib/marca/neutra";

// Vitrine PÚBLICA (link da bio). Sem login. Só lê getVitrine(), que devolve identidade da
// marca, textos editáveis e o portfólio ativo — nada de clientes, agenda ou financeiro.
// O desenho fica em components/vitrine (reaproveitável para rotas por marca, ex.: /[slug]).
// White-label: nome, cidade e foto da prévia de link vêm da configuração (fallback neutro).

/** Foto da prévia de link (WhatsApp/Instagram): a de destaque se tiver fundo, senão a 1ª da galeria, senão a logo. */
function fotoPrevia(v: Vitrine): string | null {
  if (v.foto && !v.fotoRecortada) return v.foto;
  return v.galeria[0]?.url ?? v.logoUrl ?? null;
}

export async function generateMetadata(): Promise<Metadata> {
  const v = await getVitrine();
  const nome = v?.nomeMarca || MARCA_NEUTRA.nome;
  const descricao = descricaoVitrine(v?.topoTexto, v?.cidade);
  const foto = v ? fotoPrevia(v) : null;
  return {
    title: `${nome} · Agende seu horário`,
    description: descricao,
    openGraph: { title: nome, description: descricao, siteName: nome, locale: "pt_BR", type: "website", ...(foto ? { images: [{ url: foto }] } : {}) },
    twitter: { card: foto ? "summary_large_image" : "summary", title: nome, description: descricao, ...(foto ? { images: [foto] } : {}) },
  };
}
export default function VitrinePage() {
  return (
    <Suspense fallback={<VitrineSkeleton />}>
      <VitrineConteudo />
    </Suspense>
  );
}

function VitrineSkeleton() {
  return (
    <main className="theme-studio flex min-h-full flex-1 flex-col items-center gap-6 bg-background px-4 pt-12" aria-busy="true" aria-label="Carregando">
      <div className="h-24 w-48 animate-pulse rounded-2xl bg-muted" />
      <div className="aspect-[4/5] w-full max-w-sm animate-pulse rounded-3xl bg-muted" />
      <div className="h-12 w-full max-w-sm animate-pulse rounded-full bg-muted" />
    </main>
  );
}

async function VitrineConteudo() {
  const v = await getVitrine();
  if (!v) {
    return (
      <main className="theme-studio flex min-h-full flex-1 items-center justify-center p-6 text-center">
        <p className="text-muted-foreground">Vitrine em preparação. Volte em breve! ✨</p>
      </main>
    );
  }
  return <VitrinePublica v={v} />;
}
