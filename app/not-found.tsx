import type { Metadata } from "next";
import { TelaAviso } from "@/components/studio/tela-aviso";

export const metadata: Metadata = { title: "Página não encontrada", robots: { index: false } };

export default function NaoEncontrado() {
  return (
    <main className="theme-studio flex min-h-dvh flex-1 bg-background text-foreground">
      <TelaAviso titulo="Página não encontrada" texto="O endereço pode ter mudado ou estar incompleto." destino={{ href: "/studio", rotulo: "Ver a vitrine" }} />
    </main>
  );
}
