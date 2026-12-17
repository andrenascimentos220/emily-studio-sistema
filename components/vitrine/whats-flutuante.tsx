"use client";

import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * WhatsApp a 1 toque no celular para dúvidas rápidas. Só aparece depois que a cliente rola além do
 * topo (lá já existe o botão de WhatsApp), para não cobrir o "Agendar online".
 */
export function WhatsFlutuante({ href }: { href: string }) {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const ver = () => setVisivel(window.scrollY > 700);
    ver();
    window.addEventListener("scroll", ver, { passive: true });
    return () => window.removeEventListener("scroll", ver);
  }, []);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Falar no WhatsApp"
      tabIndex={visivel ? 0 : -1}
      aria-hidden={!visivel}
      className={cn(
        "fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 flex size-13 items-center justify-center rounded-full border border-[var(--brand-rosa)]/45 bg-[linear-gradient(145deg,color-mix(in_oklch,var(--brand-malva)_62%,var(--background)),color-mix(in_oklch,var(--brand-malva)_22%,var(--background)))] text-[var(--brand-rosa)] shadow-[0_14px_32px_-10px_var(--aura),0_8px_24px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md transition duration-300 hover:border-[var(--brand-rosa)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand-rosa)]/50 active:scale-95 lg:hidden",
        visivel ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
      )}
    >
      <MessageCircle className="size-[22px]" strokeWidth={1.75} />
    </a>
  );
}
