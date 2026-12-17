import type { MetadataRoute } from "next";
import { getVitrine } from "@/lib/data/public/vitrine";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";
import { TEMA_INFO } from "@/lib/studio/temas";

// Manifesto do app instalável (PWA): o PAINEL abre em tela cheia, com cara de app nativo.
// White-label: nome e cores vêm da marca/tema configurados no painel (fallback neutro).

/** Nome curto (até 12 letras) para caber embaixo do ícone: "Emily Matos Studio" → "Emily Matos". */
function nomeCurto(nome: string): string {
  let curto = "";
  for (const palavra of nome.split(/\s+/).filter(Boolean)) {
    const tentativa = curto ? `${curto} ${palavra}` : palavra;
    if (tentativa.length > 12) break;
    curto = tentativa;
  }
  return curto || nome.slice(0, 12);
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const v = await getVitrine().catch(() => null);
  const tema = TEMA_INFO[v?.tema ?? "grafite-rosa"];
  const nome = v?.nomeMarca || MARCA_NEUTRA.nomeApp;
  return {
    id: "/dashboard",
    name: nome,
    short_name: nomeCurto(nome),
    description: "Agenda, clientes, financeiro e artes do estúdio na palma da mão.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "pt-BR",
    background_color: tema.fundo,
    theme_color: tema.fundo,
    icons: [
      { src: "/app-icon?s=192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon?s=512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon?s=512&m=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
