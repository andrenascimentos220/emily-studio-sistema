"use client";

import { useEffect, useState } from "react";
import { Images, Palette, ScanSearch } from "lucide-react";

const TABS = [
  { id: "kit", nome: "Kit da marca", icon: Palette },
  { id: "perfil", nome: "Analisar Perfil", icon: ScanSearch },
  { id: "fotos", nome: "Fotos do estúdio", icon: Images },
] as const;
type TabId = (typeof TABS)[number]["id"];

/**
 * Abas da tela de configurações. Os painéis ficam montados (só um visível) para não perder o
 * que foi digitado ao trocar de aba. A aba ativa vai para a URL (#perfil, #fotos).
 */
export function SettingsTabs({ kit, perfil, fotos }: { kit: React.ReactNode; perfil: React.ReactNode; fotos: React.ReactNode }) {
  const [ativa, setAtiva] = useState<TabId>("kit");

  // Abre direto na aba do link (#perfil, #fotos) depois de montar (o servidor não vê o hash).
  useEffect(() => {
    const deLink = () => {
      const aba = TABS.find((t) => t.id !== "kit" && `#${t.id}` === window.location.hash);
      if (aba) setAtiva(aba.id);
    };
    deLink();
    window.addEventListener("hashchange", deLink);
    return () => window.removeEventListener("hashchange", deLink);
  }, []);

  const trocar = (id: TabId) => {
    setAtiva(id);
    window.history.replaceState(null, "", id === "kit" ? window.location.pathname : `#${id}`);
  };

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="Configurações" className="flex w-full gap-1 rounded-xl border bg-muted/40 p-1 sm:w-fit">
        {TABS.map(({ id, nome, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={ativa === id}
            aria-controls={`painel-${id}`}
            onClick={() => trocar(id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition sm:flex-none ${
              ativa === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className={`size-4 ${ativa === id ? "text-primary" : ""}`} />
            {nome}
          </button>
        ))}
      </div>
      {TABS.map(({ id }) => (
        <div key={id} role="tabpanel" id={`painel-${id}`} aria-labelledby={`tab-${id}`} hidden={ativa !== id}>
          {id === "kit" ? kit : id === "perfil" ? perfil : fotos}
        </div>
      ))}
    </div>
  );
}
