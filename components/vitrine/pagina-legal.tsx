import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Vitrine } from "@/lib/data/public/vitrine";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";
import { TEMA_INFO, temaCssVars } from "@/lib/studio/temas";
import { tonsEditoriais } from "@/lib/studio/vitrine-tons";
import { instaUrl, whatsLink } from "./links";

// Moldura das páginas legais (/privacidade e /termos) no MESMO visual da vitrine: tema da marca,
// Playfair nos títulos, Montserrat no texto, coluna de leitura confortável. White-label: nome,
// cidade e contato vêm da configuração (getVitrine), com fallback neutro.

/** Data da última revisão dos textos legais (mude junto com o conteúdo). */
export const LEGAL_ATUALIZADO_EM = "28 de novembro de 2026";

export interface DadosLegais {
  nome: string;
  local: string;
  /** Link direto para falar com o estúdio (WhatsApp, ou Direct do Instagram), se houver. */
  contatoUrl: string | null;
  contatoRotulo: string;
}

export function dadosLegais(v: Vitrine | null): DadosLegais {
  if (!v) return { nome: MARCA_NEUTRA.nome, local: "", contatoUrl: null, contatoRotulo: "os canais de atendimento do estúdio" };
  const local = [v.endereco, v.cidade].filter(Boolean).join(" · ");
  if (v.whatsapp) {
    return { nome: v.nomeMarca, local, contatoUrl: whatsLink(v, "Olá! Tenho uma solicitação sobre os meus dados pessoais (LGPD)."), contatoRotulo: "o WhatsApp do estúdio" };
  }
  if (v.instaName) return { nome: v.nomeMarca, local, contatoUrl: instaUrl(v), contatoRotulo: "o Instagram do estúdio" };
  return { nome: v.nomeMarca, local, contatoUrl: null, contatoRotulo: "os canais de atendimento do estúdio" };
}

export function PaginaLegal({
  v,
  titulo,
  resumo,
  children,
}: {
  v: Vitrine | null;
  titulo: string;
  resumo: string;
  children: React.ReactNode;
}) {
  const temaId = v?.tema ?? "grafite-rosa";
  const tema = { ...temaCssVars(temaId), ...tonsEditoriais(TEMA_INFO[temaId]).vars } as React.CSSProperties;
  const nome = v?.nomeMarca || MARCA_NEUTRA.nome;
  return (
    <main className="theme-studio vitrine-publica flex min-h-full flex-1 flex-col bg-background text-foreground" style={tema}>
      <header className="border-b border-[var(--borda)]">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/studio" className="flex items-center gap-2 rounded-full text-xs font-medium uppercase tracking-[0.16em] text-foreground/75 transition hover:text-foreground">
            <ArrowLeft className="size-4 text-[var(--brand-rosa)]" /> Voltar à vitrine
          </Link>
          <span className="truncate font-heading text-base font-semibold">{nome}</span>
        </div>
      </header>

      <article className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-16 sm:px-6 sm:py-24">
        <header className="flex flex-col gap-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--brand-rosa)]">{nome}</p>
          <h1 className="font-heading text-4xl font-semibold leading-tight text-balance sm:text-5xl">{titulo}</h1>
          <p className="max-w-2xl text-base leading-relaxed text-foreground/75">{resumo}</p>
          <p className="text-xs text-muted-foreground">Atualizado em {LEGAL_ATUALIZADO_EM}</p>
        </header>
        <div className="flex flex-col gap-4">{children}</div>
      </article>

      <footer className="mt-auto border-t border-[var(--borda)] bg-[var(--superficie)]">
        <nav aria-label="Informações legais" className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-2 px-4 py-8 text-xs text-muted-foreground sm:px-6">
          <Link href="/studio" className="transition hover:text-foreground">Vitrine</Link>
          <Link href="/privacidade" className="transition hover:text-foreground">Privacidade</Link>
          <Link href="/termos" className="transition hover:text-foreground">Termos</Link>
        </nav>
      </footer>
    </main>
  );
}

/** Bloco de uma seção (cartão discreto, título em Playfair). */
export function SecaoLegal({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-[var(--borda)] bg-[var(--superficie)] p-6 sm:p-8">
      <h2 className="font-heading text-2xl font-semibold leading-snug">{titulo}</h2>
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-foreground/80 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/** Link para o canal de contato (ou o texto, se não houver link). */
export function Contato({ d }: { d: DadosLegais }) {
  if (!d.contatoUrl) return <>{d.contatoRotulo}</>;
  return (
    <a href={d.contatoUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--brand-rosa)] underline decoration-[var(--brand-rosa)]/40 underline-offset-4 hover:decoration-[var(--brand-rosa)]">
      {d.contatoRotulo}
    </a>
  );
}
