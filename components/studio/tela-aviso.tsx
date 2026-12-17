import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** Tela inteira ou bloco para erro e "não encontrado": o que houve e o próximo passo, sem termo técnico. */
export function TelaAviso({
  titulo,
  texto,
  destino,
  children,
}: {
  titulo: string;
  texto: string;
  destino: { href: string; rotulo: string };
  /** Ação principal (ex.: "Tentar de novo"). */
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      <div className="flex flex-col gap-3">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">{titulo}</h1>
        <p className="text-muted-foreground">{texto}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {children}
        <Link href={destino.href} className={buttonVariants({ variant: "outline", size: "lg", className: "h-10 px-4" })}>
          {destino.rotulo}
        </Link>
      </div>
    </div>
  );
}
