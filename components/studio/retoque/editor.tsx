"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft, Bandage, Blend, Brush, Contrast, Crop, Download, Eraser, Eye, TrianglesCenterlineDashedVertical, Loader2, Palette, Redo2, RefreshCcw, RotateCw, Scaling, SlidersHorizontal, Sparkles, Stamp, Sun, Trash2, Undo2, WandSparkles,
} from "lucide-react";
import { ErroAutomatico } from "@/lib/photo-editor/auto-skin-mask";
import { presetAtivo, PRESETS, type PresetId } from "@/lib/photo-editor/presets";
import type { Sessao } from "@/lib/photo-editor/sessao";
import { INCLINACAO_MAX, LIMITES, MARCA_PADRAO, OPACIDADE_LOGO, type ChaveAjuste, type EstiloLogo, type Geometria, type Proporcao } from "@/lib/photo-editor/tipos";
import { cn } from "@/lib/utils";
import { BotaoIcone, Deslizante, Faixa } from "./controles";
import { Palco } from "./palco";
import "./retoque.css";
import { FolhaSalvar } from "./salvar";

const ABAS = [
  { id: "corretivo", nome: "Corretivo", icon: Brush },
  { id: "limpar", nome: "Limpar", icon: Bandage },
  { id: "luz", nome: "Luz", icon: Sun },
  { id: "cor", nome: "Cor", icon: Palette },
  { id: "detalhe", nome: "Detalhe", icon: SlidersHorizontal },
  { id: "recorte", nome: "Recorte", icon: Crop },
  { id: "presets", nome: "Presets", icon: Sparkles },
  { id: "marca", nome: "Marca", icon: Stamp },
] as const;
type Aba = (typeof ABAS)[number]["id"];
type Grupo = "luz" | "cor" | "detalhe";

const NOMES: Record<ChaveAjuste, string> = {
  exposicao: "Exposição", contraste: "Contraste", realces: "Realces", sombras: "Sombras", brancos: "Brancos", pretos: "Pretos",
  temperatura: "Temperatura", matiz: "Matiz", saturacao: "Saturação", vibracao: "Vibração",
  textura: "Textura", clareza: "Clareza", nitidez: "Nitidez", granulacao: "Granulação", opacidade: "Opacidade geral",
};
const DICAS: Record<ChaveAjuste, string> = {
  exposicao: "Clareia ou escurece a foto toda, sem estourar o branco.",
  contraste: "Aumenta ou suaviza a diferença entre claro e escuro.",
  realces: "Para a esquerda, recupera áreas claras demais.",
  sombras: "Para a direita, abre as áreas escuras.",
  brancos: "Define o ponto mais claro da foto.",
  pretos: "Para a esquerda, deixa os fios mais densos.",
  temperatura: "Para a esquerda, tira o amarelado do ring light.",
  matiz: "Para a direita, tira o esverdeado da luz fria.",
  saturacao: "Força de todas as cores.",
  vibracao: "Realça cores apagadas e poupa o tom da pele.",
  textura: "Realça ou suaviza os detalhes finos.",
  clareza: "Dá volume e presença aos tons médios.",
  nitidez: "Define cílios e sobrancelhas fio a fio.",
  granulacao: "Grão fino de filme fotográfico.",
  opacidade: "Dosa de uma vez todos os ajustes de luz, cor e detalhe.",
};
const GRUPOS: Record<Grupo, ChaveAjuste[]> = {
  luz: ["exposicao", "contraste", "realces", "sombras", "brancos", "pretos", "opacidade"],
  cor: ["temperatura", "matiz", "saturacao", "vibracao", "opacidade"],
  detalhe: ["nitidez", "textura", "clareza", "granulacao", "opacidade"],
};

const DOSES = [
  { id: "intensidade", nome: "Intensidade" },
  { id: "tamanho", nome: "Tamanho do pincel" },
  { id: "textura", nome: "Textura da pele" },
  { id: "brilho", nome: "Tirar brilho" },
] as const;
type Dose = (typeof DOSES)[number]["id"];
const PINCEL = { min: 6, max: 72, padrao: 26 };
const TOQUE = { min: 5, max: 40, padrao: 12 };

const PROPORCOES: { id: Proporcao; nome: string }[] = [
  { id: "original", nome: "Original" },
  { id: "livre", nome: "Livre" },
  { id: "4:5", nome: "Feed 4:5" },
  { id: "9:16", nome: "Story 9:16" },
  { id: "1:1", nome: "Quadrado 1:1" },
];
const CANTOS = [
  { x: 0, y: 0, nome: "Superior esquerdo", pos: "left-1.5 top-1.5" },
  { x: 1, y: 0, nome: "Superior direito", pos: "right-1.5 top-1.5" },
  { x: 0, y: 1, nome: "Inferior esquerdo", pos: "bottom-1.5 left-1.5" },
  { x: 1, y: 1, nome: "Inferior direito", pos: "bottom-1.5 right-1.5" },
];
const ESTILOS: { id: EstiloLogo; nome: string }[] = [
  { id: "original", nome: "Original" },
  { id: "clara", nome: "Clara" },
  { id: "escura", nome: "Escura" },
];

const LIGADO = "bg-primary text-primary-foreground";

export function Editor({ sessao, temLogo, logoPronta, demonstracao, aoFechar, aoFalhar }: {
  sessao: Sessao;
  temLogo: boolean;
  logoPronta: boolean;
  /** Preview sem banco: a logo é de exemplo. */
  demonstracao: boolean;
  aoFechar: () => void;
  aoFalhar: (msg: string) => void;
}) {
  const r = useSyncExternalStore(sessao.assinar, sessao.ler, sessao.ler);
  const [aba, setAba] = useState<Aba>("corretivo");
  const [apagar, setApagar] = useState(false);
  const [raio, setRaio] = useState(PINCEL.padrao);
  const [apagarLimpeza, setApagarLimpeza] = useState(false);
  const [raioToque, setRaioToque] = useState(TOQUE.padrao);
  const [mexendoNoTamanho, setMexendoNoTamanho] = useState(false);
  const [dose, setDose] = useState<Dose>("intensidade");
  const [ajuste, setAjuste] = useState<Record<Grupo, ChaveAjuste>>({ luz: "exposicao", cor: "temperatura", detalhe: "nitidez" });
  const [marcaCtl, setMarcaCtl] = useState<"opacidade" | "tamanho">("opacidade");
  const [miniaturas, setMiniaturas] = useState<Partial<Record<PresetId, string>>>({});
  const [salvando, setSalvando] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  const { ajustes, corretivo, geometria, marca, limpezas } = r.estado;
  const limpando = aba === "limpar";
  const ocupado = r.automatico !== null;

  // Tela cheia: a página de trás não rola.
  useEffect(() => {
    const raiz = document.documentElement;
    const antes = raiz.style.overflow;
    raiz.style.overflow = "hidden";
    return () => {
      raiz.style.overflow = antes;
    };
  }, []);
  // Fechar a aba ou recarregar com edição pendente pede confirmação.
  useEffect(() => {
    if (!r.pendente) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [r.pendente]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) sessao.refazer();
      else sessao.desfazer();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [sessao]);
  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(null), recado.erro ? 6500 : 3500);
    return () => clearTimeout(t);
  }, [recado]);

  const avisar = useCallback((texto: string, erro = false) => setRecado({ texto, erro }), []);
  const soltar = () => sessao.confirmar();

  const trocarAba = (nova: Aba) => {
    sessao.confirmar();
    sessao.recortar(nova === "recorte");
    if (nova !== "corretivo" && r.verMascara) sessao.mostrarMascara(false);
    if (nova === "presets") {
      try {
        setMiniaturas(sessao.miniaturas());
      } catch {
        setMiniaturas({}); // sem prévia, os nomes continuam funcionando
      }
    }
    setAba(nova);
  };

  const automatico = async () => {
    setRecado(null);
    try {
      const n = await sessao.automatico();
      if (!n) return;
      setDose("intensidade");
      avisar(n > 1 ? `Pele de ${n} rostos marcada. Ajuste a intensidade.` : "Pele marcada. Ajuste a intensidade ou refine com a borracha.");
    } catch (e) {
      avisar(e instanceof ErroAutomatico ? e.message : "O Automático falhou nesta foto. Use o pincel.", true);
    }
  };

  const mudarGeometria = (m: Partial<Omit<Geometria, "corte">>) => {
    sessao.ajustarGeometria(m);
    soltar();
  };
  const mudarMarca = (m: Parameters<Sessao["ajustarMarca"]>[0]) => {
    sessao.ajustarMarca(m);
    soltar();
  };
  const verOriginal = () => sessao.mostrarOriginal(true);
  const verEditada = () => sessao.mostrarOriginal(false);

  const painelAjuste = (grupo: Grupo) => {
    const k = ajuste[grupo];
    const l = LIMITES[k];
    return (
      <>
        <Faixa
          rotulo={`Ajustes de ${grupo}`}
          itens={GRUPOS[grupo].map((id) => ({ id, nome: NOMES[id], mudou: ajustes[id] !== LIMITES[id].padrao }))}
          atual={k}
          aoEscolher={(id) => setAjuste((a) => ({ ...a, [grupo]: id }))}
        />
        <Deslizante key={k} rotulo={NOMES[k]} valor={ajustes[k]} min={l.min} max={l.max} neutro={l.padrao} sufixo={k === "opacidade" ? "%" : ""} aoMudar={(v) => sessao.ajustar(k, v)} aoSoltar={soltar} />
        {k !== "opacidade" && ajustes.opacidade < 100 ? (
          // Com a opacidade baixa os controles parecem quebrados: o motivo fica à vista.
          <button
            type="button"
            onClick={() => {
              sessao.ajustar("opacidade", 100);
              soltar();
            }}
            className="self-start text-left text-xs text-foreground/85"
          >
            Opacidade geral em {ajustes.opacidade}%. <span className="font-semibold text-primary underline underline-offset-2">Voltar a 100%</span>
          </button>
        ) : (
          <p className="text-xs text-muted-foreground">{DICAS[k]}</p>
        )}
      </>
    );
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Editor de fotos" className={cn("retoque-tela", "theme-studio fixed inset-0 z-50 flex h-dvh flex-col bg-[#14171b] text-foreground")}>
      {/* Topo */}
      <div className="flex items-center gap-0.5 px-2 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <BotaoIcone rotulo="Voltar" onClick={() => (r.pendente ? setConfirmarSaida(true) : aoFechar())}><ArrowLeft /></BotaoIcone>
        <div className="mx-auto flex items-center gap-0.5">
          <BotaoIcone rotulo="Desfazer" disabled={!r.podeDesfazer || ocupado} onClick={() => sessao.desfazer()}><Undo2 /></BotaoIcone>
          <BotaoIcone rotulo="Refazer" disabled={!r.podeRefazer || ocupado} onClick={() => sessao.refazer()}><Redo2 /></BotaoIcone>
          <BotaoIcone
            rotulo="Antes e depois: segure para ver a original"
            aria-pressed={r.original}
            className={cn("touch-none", r.original && LIGADO)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              verOriginal();
            }}
            onPointerUp={verEditada}
            onPointerCancel={verEditada}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && verOriginal()}
            onKeyUp={verEditada}
            onBlur={verEditada}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Contrast />
          </BotaoIcone>
          <BotaoIcone
            rotulo="Voltar tudo ao original"
            disabled={!r.podeDesfazer || ocupado}
            onClick={() => {
              sessao.resetar();
              avisar("Tudo voltou ao original. Toque em desfazer para recuperar.");
            }}
          >
            <RefreshCcw />
          </BotaoIcone>
        </div>
        <button
          type="button"
          disabled={ocupado}
          onClick={() => {
            sessao.confirmar();
            setSalvando(true);
          }}
          className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition active:opacity-80 disabled:opacity-50"
        >
          <Download className="size-4" /> Salvar
        </button>
      </div>

      {/* Foto */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <Palco sessao={sessao} resumo={r} aoFalhar={aoFalhar}
          marcando={aba === "marca" && marca.ativa && logoPronta && !r.original}
          pincel={{
            ferramenta: limpando ? "limpar" : "corretivo",
            ativo: (limpando || aba === "corretivo") && !r.original,
            apagar: limpando ? apagarLimpeza : apagar,
            raio: limpando ? raioToque : raio,
            previa: mexendoNoTamanho,
          }}
        />
        {r.original && <span className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white">Original</span>}
        {aba === "marca" && demonstracao && temLogo && !r.original && (
          <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/65 px-3 py-1 text-[11px] text-white">Marca de demonstração, só neste teste</p>
        )}
        {r.zoom > 1 && !r.original && (
          <button type="button" onClick={() => sessao.moverVista({ zoom: 1, x: 0, y: 0 })} aria-label="Voltar à foto inteira" className="absolute bottom-2 right-3 h-10 rounded-full bg-black/65 px-3.5 text-xs font-medium tabular-nums text-white">
            {r.zoom.toFixed(1).replace(".", ",")}x
          </button>
        )}
        {r.grafico !== "ok" ? (
          <div role="status" className="absolute inset-0 grid place-items-center bg-black/45 px-6">
            <div className="flex max-w-72 flex-col items-center gap-3 rounded-2xl bg-card px-6 py-5 text-center">
              {r.grafico === "voltando" ? (
                <>
                  <Loader2 className="size-6 animate-spin text-primary" />
                  <p className="text-sm font-medium">Recuperando a foto</p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium">O aparelho parou de desenhar a foto</p>
                  <p className="text-xs text-muted-foreground">Sua edição continua aqui. Feche outros apps e tente de novo.</p>
                  <button type="button" onClick={() => sessao.tentarDeNovo()} className="h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground">Tentar de novo</button>
                </>
              )}
            </div>
          </div>
        ) : ocupado ? (
          <div role="status" className="absolute inset-0 grid place-items-center bg-black/45 px-6">
            <div className="flex max-w-72 flex-col items-center gap-3 rounded-2xl bg-card px-6 py-5 text-center">
              <Loader2 className="size-6 animate-spin text-primary" />
              <p className="text-sm font-medium">{r.automatico === "baixando" ? "Preparando o Automático" : "Encontrando a pele"}</p>
              {r.automatico === "baixando" && <p className="text-xs text-muted-foreground">Só demora na primeira vez. A foto não sai do seu aparelho.</p>}
            </div>
          </div>
        ) : recado ? (
          <div role={recado.erro ? "alert" : "status"} className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
            <p className={cn("max-w-sm rounded-2xl px-4 py-2.5 text-center text-[13px] leading-snug", recado.erro ? "bg-[#4a2528] text-[#ffd9d9]" : "bg-black/75 text-white")}>{recado.texto}</p>
          </div>
        ) : (
          !r.original && ((aba === "corretivo" && !r.temMascara) || (limpando && !limpezas.length)) && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
              <p className="rounded-full bg-black/65 px-4 py-2 text-center text-xs text-white">{limpando ? "Toque em cima de cada pontinho" : "Pinte a pele com o dedo ou toque em Automático"}</p>
            </div>
          )
        )}
      </div>

      {/* Controles */}
      <div className="border-t border-white/8 bg-card">
        <div className="mx-auto flex h-40 w-full max-w-xl flex-col justify-center gap-2 px-4">
          {aba === "corretivo" && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={automatico}
                  disabled={ocupado}
                  className="mr-auto flex h-10 items-center gap-2 rounded-full border border-primary/60 px-4 text-[13px] font-semibold text-primary transition active:bg-primary/15 disabled:opacity-50"
                >
                  <WandSparkles className="size-4" /> Automático
                </button>
                <div role="group" aria-label="Ferramenta" className="flex rounded-full bg-white/6">
                  {([[false, "Pincel", Brush], [true, "Borracha", Eraser]] as const).map(([v, nome, Icone]) => (
                    <button key={nome} type="button" aria-label={nome} title={nome} aria-pressed={apagar === v} onClick={() => setApagar(v)} className={cn("flex size-10 items-center justify-center rounded-full transition", apagar === v ? "bg-foreground text-[#1b1f25]" : "text-foreground/80")}>
                      <Icone className="size-[18px]" />
                    </button>
                  ))}
                </div>
                <BotaoIcone rotulo="Ver área pintada" aria-pressed={r.verMascara} onClick={() => sessao.mostrarMascara(!r.verMascara)} className={r.verMascara ? LIGADO : "bg-white/6"}><Eye /></BotaoIcone>
                <BotaoIcone rotulo="Apagar toda a área pintada" disabled={!r.temMascara || ocupado} onClick={() => sessao.limparMascara()} className="bg-white/6"><Trash2 /></BotaoIcone>
              </div>
              <Faixa rotulo="Controle do corretivo" itens={DOSES} atual={dose} aoEscolher={setDose} />
              {dose === "tamanho" ? (
                <Deslizante
                  key={dose}
                  rotulo="Tamanho do pincel"
                  valor={raio}
                  min={PINCEL.min}
                  max={PINCEL.max}
                  volta={PINCEL.padrao}
                  aoPegar={() => setMexendoNoTamanho(true)}
                  aoMudar={setRaio}
                  aoSoltar={() => setMexendoNoTamanho(false)}
                />
              ) : (
                <Deslizante key={dose} rotulo={DOSES.find((d) => d.id === dose)!.nome} valor={corretivo[dose]} min={0} max={100} aoMudar={(v) => sessao.ajustarCorretivo({ [dose]: v })} aoSoltar={soltar} />
              )}
            </>
          )}
          {limpando && (
            <>
              <div role="group" aria-label="Ferramenta" className="grid grid-cols-2 rounded-full bg-white/6">
                {([[false, "Pincel", Bandage], [true, "Borracha", Eraser]] as const).map(([v, nome, Icone]) => (
                  <button key={nome} type="button" aria-pressed={apagarLimpeza === v} onClick={() => setApagarLimpeza(v)} className={cn("flex h-11 items-center justify-center gap-2 rounded-full text-[13px] font-semibold transition", apagarLimpeza === v ? "bg-foreground text-[#1b1f25]" : "text-foreground/80")}>
                    <Icone className="size-[18px]" /> {nome}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[13px] text-muted-foreground">Tamanho</span>
                <div className="min-w-0 flex-1">
                  <Deslizante rotulo="Tamanho do toque" valor={raioToque} min={TOQUE.min} max={TOQUE.max} volta={TOQUE.padrao} aoPegar={() => setMexendoNoTamanho(true)} aoMudar={setRaioToque} aoSoltar={() => setMexendoNoTamanho(false)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{apagarLimpeza ? "Devolve só o que foi limpo aqui. O corretivo continua." : "Aproxime com dois dedos: o círculo fica mais preciso."}</p>
            </>
          )}
          {(aba === "luz" || aba === "cor" || aba === "detalhe") && painelAjuste(aba)}
          {aba === "recorte" && (
            <>
              <Faixa rotulo="Proporção" itens={PROPORCOES} atual={geometria.proporcao} aoEscolher={(proporcao) => mudarGeometria({ proporcao })} />
              <div className="flex items-center gap-2">
                <BotaoIcone rotulo="Girar 90 graus" className="bg-white/6" onClick={() => mudarGeometria({ giro: ((geometria.giro + 90) % 360) as Geometria["giro"] })}><RotateCw /></BotaoIcone>
                <BotaoIcone rotulo="Espelhar" aria-pressed={geometria.espelhar} className={geometria.espelhar ? LIGADO : "bg-white/6"} onClick={() => mudarGeometria({ espelhar: !geometria.espelhar })}><TrianglesCenterlineDashedVertical /></BotaoIcone>
                <div className="min-w-0 flex-1 pl-2">
                  <Deslizante rotulo="Inclinação" valor={geometria.inclinacao} min={-INCLINACAO_MAX} max={INCLINACAO_MAX} neutro={0} passo={0.1} sufixo="°" aoMudar={(inclinacao) => sessao.ajustarGeometria({ inclinacao })} aoSoltar={soltar} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Arraste a moldura ou puxe os cantos.</p>
            </>
          )}
          {aba === "presets" && (
            <>
              <div role="group" aria-label="Presets" className={cn("retoque-faixa", "-mx-4 flex gap-2 overflow-x-auto px-4 pt-1")}>
                {PRESETS.map((p) => {
                  const ativo = presetAtivo(ajustes) === p.id;
                  return (
                    <button key={p.id} type="button" aria-pressed={ativo} title={p.descricao} onClick={() => sessao.usarPreset(p)} className="flex w-[4.5rem] shrink-0 flex-col items-center gap-1.5">
                      <span className={cn("size-14 overflow-hidden rounded-xl bg-white/8 ring-2", ativo ? "ring-primary" : "ring-transparent")}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- prévia gerada no aparelho (data:) */}
                        {miniaturas[p.id] && <img src={miniaturas[p.id]} alt="" draggable={false} className="size-full object-cover" />}
                      </span>
                      <span className={cn("flex h-7 items-start text-center text-[11px] leading-tight", ativo ? "font-semibold text-primary" : "text-foreground/85")}>{p.nome}</span>
                    </button>
                  );
                })}
              </div>
              <Deslizante rotulo="Opacidade geral" valor={ajustes.opacidade} min={0} max={100} neutro={100} sufixo="%" aoMudar={(v) => sessao.ajustar("opacidade", v)} aoSoltar={soltar} />
            </>
          )}
          {aba === "marca" &&
            (temLogo ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <button type="button" role="switch" aria-checked={marca.ativa} disabled={!logoPronta} onClick={() => mudarMarca({ ativa: !marca.ativa })} className="flex h-11 items-center gap-3 text-sm font-medium disabled:opacity-60">
                    <span className={cn("flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition", marca.ativa ? "bg-primary" : "bg-white/18")}>
                      <span className={cn("size-5 rounded-full bg-white transition-transform", marca.ativa && "translate-x-5")} />
                    </span>
                    {logoPronta ? "Usar logo" : "Carregando"}
                  </button>
                  <div role="group" aria-label="Canto da logo" className="flex gap-1.5">
                    {CANTOS.map((c) => {
                      const aqui = marca.x === c.x && marca.y === c.y;
                      return (
                        <button
                          key={c.nome}
                          type="button"
                          aria-label={c.nome}
                          aria-pressed={aqui}
                          disabled={!marca.ativa}
                          onClick={() => mudarMarca({ x: c.x, y: c.y })}
                          className={cn("relative size-10 rounded-lg border transition disabled:opacity-35", aqui ? "border-primary bg-primary/12" : "border-white/16")}
                        >
                          <span className={cn("absolute h-1.5 w-3 rounded-[2px]", c.pos, aqui ? "bg-primary" : "bg-white/50")} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className={cn("flex flex-col gap-2 transition-opacity", !marca.ativa && "opacity-35")} inert={!marca.ativa}>
                  <div className="flex items-center gap-2">
                    <div role="group" aria-label="Estilo da logo" className="grid min-w-0 flex-1 grid-cols-3 rounded-full bg-white/6">
                      {ESTILOS.map((e) => (
                        <button key={e.id} type="button" aria-pressed={marca.estilo === e.id} onClick={() => mudarMarca({ estilo: e.id })} className={cn("h-10 rounded-full text-[13px] font-medium transition", marca.estilo === e.id ? "bg-foreground text-[#1b1f25]" : "text-foreground/80")}>
                          {e.nome}
                        </button>
                      ))}
                    </div>
                    <button type="button" aria-pressed={marca.sombra} onClick={() => mudarMarca({ sombra: !marca.sombra })} className={cn("h-10 shrink-0 rounded-full border px-4 text-[13px] font-medium transition", marca.sombra ? "border-primary bg-primary/12 text-primary" : "border-white/16 text-foreground/80")}>
                      Sombra
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <div role="group" aria-label="Ajuste da logo" className="flex shrink-0">
                      {([["opacidade", "Opacidade", Blend], ["tamanho", "Tamanho", Scaling]] as const).map(([id, nome, Icone]) => (
                        <button key={id} type="button" aria-pressed={marcaCtl === id} onClick={() => setMarcaCtl(id)} className={cn("flex h-11 w-[3.75rem] flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-medium transition", marcaCtl === id ? "bg-white/10 text-primary" : "text-muted-foreground")}>
                          <Icone className="size-4" /> {nome}
                        </button>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <Deslizante
                        key={marcaCtl}
                        rotulo={marcaCtl === "tamanho" ? "Tamanho da logo" : "Opacidade da logo"}
                        valor={marca[marcaCtl]}
                        min={marcaCtl === "tamanho" ? 8 : OPACIDADE_LOGO.min}
                        max={marcaCtl === "tamanho" ? 45 : OPACIDADE_LOGO.max}
                        volta={marcaCtl === "tamanho" ? MARCA_PADRAO.tamanho : OPACIDADE_LOGO.padrao}
                        sufixo="%"
                        aoMudar={(v) => sessao.ajustarMarca({ [marcaCtl]: v })}
                        aoSoltar={soltar}
                      />
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 text-center">
                <p className="text-sm font-medium">Nenhuma logo disponível</p>
                <p className="max-w-xs text-xs text-muted-foreground">Envie a logo do estúdio em Marca e posts, no painel, para usar como marca d&apos;água.</p>
              </div>
            ))}
        </div>
        <nav aria-label="Ferramentas do editor" className="border-t border-white/8 pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto grid w-full max-w-xl grid-cols-8 px-1">
            {ABAS.map(({ id, nome, icon: Icone }) => (
              <button
                key={id}
                type="button"
                aria-pressed={aba === id}
                disabled={ocupado}
                onClick={() => trocarAba(id)}
                className={cn("flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-medium transition", aba === id ? "text-primary" : "text-muted-foreground")}
              >
                <Icone className="size-5" strokeWidth={aba === id ? 2.2 : 1.8} />
                {nome}
              </button>
            ))}
          </div>
        </nav>
      </div>

      {salvando && <FolhaSalvar sessao={sessao} aoFechar={() => setSalvando(false)} />}
      {confirmarSaida && (
        <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setConfirmarSaida(false)}>
          <div role="alertdialog" aria-modal="true" aria-label="Sair sem salvar" onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <p className="font-heading text-xl font-semibold">Sair sem salvar?</p>
            <p className="mt-2 text-sm text-muted-foreground">A foto do celular continua como era, mas a edição feita aqui se perde.</p>
            <div className="mt-6 flex flex-col gap-2">
              <button type="button" autoFocus onClick={() => setConfirmarSaida(false)} className="h-12 rounded-full bg-primary text-sm font-semibold text-primary-foreground">Continuar editando</button>
              <button type="button" onClick={aoFechar} className="h-12 rounded-full text-sm font-medium text-destructive">Sair sem salvar</button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
