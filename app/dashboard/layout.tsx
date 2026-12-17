import Link from "next/link";
import { Suspense } from "react";
import { ExternalLink, LogOut } from "lucide-react";
import { sair } from "@/app/actions/auth";
import { Avisos } from "@/components/studio/avisos";
import { FOTOS, FotoAmbiente } from "@/components/studio/fotos";
import { DashboardNav, DashboardNavFallback } from "./nav";

// Layout do painel (rotas protegidas pelo proxy.ts + requireStudio em cada página).
// Nada aqui lê a sessão: com Cache Components, a leitura fica dentro do <Suspense> de
// cada página, para o esqueleto do painel aparecer na hora.

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="theme-studio relative isolate flex min-h-full flex-1 flex-col bg-background text-foreground">
      {/* Ambientação sutil com a foto da Emily (desfocada e quase toda coberta): os dados vêm primeiro. */}
      <FotoAmbiente foto={FOTOS.retrato} intensidade="sutil" />

      {/* Celular (< 768 px): a faixa da marca rola para fora; quem fica preso no topo são as abas. */}
      <header className="z-30 border-b bg-background/80 backdrop-blur-xl md:sticky md:top-0">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/dashboard" className="flex items-baseline gap-2">
            <span className="font-heading text-lg font-semibold tracking-wide">Emily Matos</span>
            <span className="text-[10px] font-medium uppercase tracking-[0.35em] text-primary">Studio</span>
          </Link>
          <div className="flex items-center gap-1">
            <Link
              href="/studio"
              target="_blank"
              className="hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground sm:flex"
            >
              <ExternalLink className="size-3.5" /> Ver vitrine
            </Link>
            <form action={sair}>
              <button
                type="submit"
                className="flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <LogOut className="size-3.5" /> Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-10 lg:py-10">
        <aside className="max-md:sticky max-md:top-0 max-md:z-40 max-md:-mx-4 max-md:-mt-6 max-md:border-b max-md:border-white/10 max-md:bg-background/85 max-md:px-4 max-md:py-2 max-md:backdrop-blur-xl lg:sticky lg:top-24 lg:h-fit lg:w-52 lg:shrink-0">
          <Suspense fallback={<DashboardNavFallback />}>
            <DashboardNav />
          </Suspense>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <Avisos />
    </div>
  );
}
