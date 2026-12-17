"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crop, ImagePlus, Loader2, Sun, WandSparkles } from "lucide-react";
import { abrirFoto, carregarLogo, ErroFoto } from "@/lib/photo-editor/foto";
import { Sessao } from "@/lib/photo-editor/sessao";
import { Editor } from "./editor";

const RECURSOS = [
  { icon: WandSparkles, titulo: "Corretivo de pele", texto: "Automático ou com o dedo. Olhos, cílios, sobrancelhas e boca ficam intactos." },
  { icon: Sun, titulo: "Luz, cor e nitidez", texto: "Corrige o amarelado do ring light e define os fios." },
  { icon: Crop, titulo: "Recorte para o Instagram", texto: "Feed 4:5, story 9:16 ou quadrado, com a logo do estúdio se quiser." },
];

/** Entrada do editor: escolhe a foto e abre a tela cheia. Nada é enviado ao servidor. */
export function Retoque({ logoUrl, demonstracao = false }: { logoUrl: string | null; demonstracao?: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const aberta = useRef<Sessao | null>(null);
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [logo, setLogo] = useState<HTMLCanvasElement | "falhou" | null>(null);

  useEffect(() => {
    if (!sessao || !logoUrl || logo) return;
    let vale = true;
    carregarLogo(logoUrl).then((cv) => vale && setLogo(cv ?? "falhou"));
    return () => {
      vale = false;
    };
  }, [sessao, logoUrl, logo]);
  useEffect(() => {
    if (sessao && logo && logo !== "falhou") sessao.definirLogo(logo);
  }, [sessao, logo]);

  /** Devolve a memória depois que o canvas sai da tela. */
  const encerrar = useCallback(() => {
    const s = aberta.current;
    aberta.current = null;
    if (s) setTimeout(() => s.encerrar(), 0);
  }, []);
  // Sair da página com o editor aberto (voltar do navegador) também encerra.
  useEffect(() => encerrar, [encerrar]);

  const fechar = useCallback(() => {
    setSessao(null);
    encerrar();
  }, [encerrar]);
  const falhar = useCallback(
    (msg: string) => {
      setErro(msg);
      fechar();
    },
    [fechar],
  );

  const escolher = async (file: File | undefined) => {
    if (!file) return;
    setErro(null);
    setAbrindo(true);
    try {
      const nova = new Sessao(await abrirFoto(file));
      aberta.current = nova;
      setSessao(nova);
    } catch (e) {
      setErro(e instanceof ErroFoto ? e.message : "Não consegui abrir esta foto. Tente outra.");
    } finally {
      setAbrindo(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <input
        ref={campo}
        type="file"
        accept="image/*,.heic,.heif"
        hidden
        onChange={(e) => {
          void escolher(e.target.files?.[0]);
          e.target.value = ""; // permite escolher a mesma foto de novo
        }}
      />
      <div className="flex flex-col items-center gap-6 rounded-3xl border border-white/10 bg-card/70 px-6 py-12 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-primary/12 text-primary">
          {abrindo ? <Loader2 className="size-7 animate-spin" /> : <ImagePlus className="size-7" />}
        </span>
        <div className="flex flex-col gap-2">
          <p className="font-heading text-2xl font-semibold">Comece por uma foto</p>
          <p className="max-w-xs text-sm text-muted-foreground">A edição acontece no seu aparelho. A foto original não é alterada.</p>
        </div>
        <button type="button" disabled={abrindo} onClick={() => campo.current?.click()} className="h-12 w-full max-w-xs rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/85 disabled:opacity-60">
          {abrindo ? "Abrindo a foto" : "Escolher foto"}
        </button>
        {erro && <p role="alert" className="max-w-sm text-sm text-destructive">{erro}</p>}
      </div>
      <ul className="grid gap-6 sm:grid-cols-3">
        {RECURSOS.map(({ icon: Icone, titulo, texto }) => (
          <li key={titulo} className="flex gap-4 sm:flex-col sm:gap-3">
            <Icone className="mt-0.5 size-5 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-medium">{titulo}</p>
              <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
            </div>
          </li>
        ))}
      </ul>
      {sessao && <Editor sessao={sessao} temLogo={!!logoUrl && logo !== "falhou"} logoPronta={!!logo && logo !== "falhou"} demonstracao={demonstracao} aoFechar={fechar} aoFalhar={falhar} />}
    </div>
  );
}
