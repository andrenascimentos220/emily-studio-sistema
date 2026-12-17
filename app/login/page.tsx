import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { FOTOS, FotoAmbiente } from "@/components/studio/fotos";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Entrar · Painel do estúdio",
  robots: { index: false },
};

export default function LoginPage() {
  return (
    <div className="theme-studio relative isolate flex min-h-full flex-1 bg-background text-foreground">
      {/* Celular: a foto vira ambientação desfocada atrás do formulário. */}
      <div className="lg:hidden">
        <FotoAmbiente foto={FOTOS.tablet} />
      </div>

      {/* Desktop: foto em meia tela, com degradê até o fundo do formulário. */}
      <div className="relative hidden w-1/2 overflow-hidden lg:block">
        <Image src={FOTOS.tablet} alt="Emily Matos organizando a agenda no tablet" fill priority placeholder="blur" sizes="50vw" className="object-cover object-top" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-transparent via-[#1b1f25]/30 to-[#1b1f25]" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#1b1f25]/90 to-transparent" />
        <p className="absolute bottom-10 left-10 max-w-xs font-heading text-2xl font-semibold leading-snug text-[#f4f4f4]">
          Sua agenda, suas clientes e seus resultados num só lugar.
        </p>
      </div>

      <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center gap-2 text-center">
            <span className="text-[11px] font-semibold uppercase tracking-[0.4em] text-primary">Acesso privado</span>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">Emily Matos Studio</h1>
            <p className="text-sm text-muted-foreground">Agenda, clientes, financeiro e posts.</p>
          </div>
          <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl border bg-card" />}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
