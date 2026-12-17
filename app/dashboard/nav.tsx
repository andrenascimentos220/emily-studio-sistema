"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Globe, LayoutDashboard, Palette, PiggyBank, ScanEye, Store, Users, Wallet, WandSparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const ITENS = [
  { href: "/dashboard", nome: "Resumo", icon: LayoutDashboard, exato: true },
  { href: "/dashboard/agenda", nome: "Agenda", icon: CalendarDays },
  { href: "/dashboard/clientes", nome: "Clientes", icon: Users },
  { href: "/dashboard/catalogo", nome: "Catálogo", icon: Store },
  { href: "/dashboard/simulador", nome: "Simulador", icon: ScanEye },
  { href: "/dashboard/retoque", nome: "Retoque", icon: WandSparkles },
  { href: "/dashboard/vitrine", nome: "Vitrine e horários", icon: Globe },
  { href: "/dashboard/financeiro", nome: "Financeiro", icon: Wallet },
  { href: "/dashboard/pessoal", nome: "Pessoal", icon: PiggyBank },
  { href: "/dashboard/settings", nome: "Marca e posts", icon: Palette },
] as const;

/** Navegação com a seção ativa destacada (lê a URL: fica dentro de um <Suspense>). */
export function DashboardNav() {
  return <NavLinks pathname={usePathname()} />;
}

/** Mesma navegação sem destaque: aparece na hora, enquanto a URL não está disponível. */
export function DashboardNavFallback() {
  return <NavLinks pathname={null} />;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  const ref = useRef<HTMLElement>(null);
  // Faixa horizontal (celular/tablet): rola só a faixa para a aba ativa ficar à vista (a página não se mexe).
  useEffect(() => {
    const nav = ref.current;
    const ativo = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !ativo || window.innerWidth >= 768 || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = ativo.offsetLeft - (nav.clientWidth - ativo.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav ref={ref} aria-label="Seções do painel" className="relative -mx-4 overflow-x-auto overscroll-x-contain scroll-smooth px-4 max-md:[scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {ITENS.map(({ href, nome, icon: Icon, ...rest }) => {
          const ativo = pathname !== null && ("exato" in rest ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition",
                  ativo ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {nome}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
