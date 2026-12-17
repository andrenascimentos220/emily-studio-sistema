"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Entrada suave ao rolar (opacidade + leve subida), sem bibliotecas. Respeita "reduzir movimento"
 * e, sem IntersectionObserver, já mostra o conteúdo. Revela uma vez só.
 */
export function Revelar({ children, className, atraso = 0 }: { children: React.ReactNode; className?: string; atraso?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setVisivel(true));
      return () => cancelAnimationFrame(id);
    }
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setVisivel(true);
          obs.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: visivel ? `${atraso}ms` : undefined }}
      className={cn("transition-[opacity,transform] duration-700 ease-out motion-reduce:transition-none", visivel ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0", className)}
    >
      {children}
    </div>
  );
}
