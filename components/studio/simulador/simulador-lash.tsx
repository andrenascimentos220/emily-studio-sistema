"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Columns2,
  Crosshair,
  Eye,
  EyeOff,
  FlipHorizontal,
  ImagePlus,
  Images,
  Loader2,
  NotebookPen,
  Plus,
  RotateCcw,
  RotateCw,
  ScanFace,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { desenharCena, montar, type Cena } from "@/lib/simulador/canvas";
import {
  ENQUADRE_PADRAO,
  INCLINACAO_MAX,
  ZOOM_MAX,
  acompanhar,
  ehPadrao,
  limitar,
  renderizarEm,
  transicao,
  type Enquadre,
} from "@/lib/simulador/enquadre";
import { carregarFoto } from "@/lib/simulador/foto";
import { AJUSTE_PADRAO, centroOlho, larguraOlho, olhosPadrao, type Ajuste, type Lado, type LinhaOlho } from "@/lib/simulador/geometria";
import { detectarOlhos, preCarregarDetector } from "@/lib/simulador/landmarks";
import {
  CORES,
  CURVATURAS,
  ESCOLHA_PADRAO,
  MAPPINGS,
  ORDEM_CORES,
  ORDEM_CURVATURAS,
  ORDEM_MAPPINGS,
  ORDEM_TECNICAS,
  TECNICAS,
  rotuloEscolha,
  type Escolha,
} from "@/lib/simulador/presets";
import { cn } from "@/lib/utils";
import { AnotarCliente } from "./anotar-cliente";
import { AntesDepois } from "./antes-depois";
import { AmostraCor, MiniaturaCurvatura, MiniaturaOlho } from "./miniaturas";

// Simulador Lash (painel). Foto, detecção, cílios e a arte do Antes e depois acontecem no
// aparelho: a foto da cliente nunca é enviada. Layout mobile-first: no celular a foto fica presa
// no topo enquanto os controles rolam embaixo; no tablet/desktop, foto e controles lado a lado.

type Cliente = { id: string; nome: string; telefone: string | null };
type Deteccao = "detectando" | "auto" | "manual";
type ModoTela = "depois" | "antes" | "dividir";
type Aba = "foto" | "tecnica" | "mapping" | "curvatura" | "cor" | "ajuste";

// Seis abas cabem em 375 px com rótulos curtos (o título do bloco continua completo).
const ABAS: [Aba, string][] = [
  ["foto", "Foto"],
  ["tecnica", "Técnica"],
  ["mapping", "Mapping"],
  ["curvatura", "Curva"],
  ["cor", "Cor"],
  ["ajuste", "Ajuste"],
];

const AJUSTES_PADRAO: Record<Lado, Ajuste> = { esq: AJUSTE_PADRAO, dir: AJUSTE_PADRAO };
const NOME_OLHO: Record<Lado, string> = { esq: "Olho esquerdo", dir: "Olho direito" };

export function SimuladorLash({ clientes, arroba }: { clientes: Cliente[]; arroba: string | null }) {
  const [foto, setFoto] = useState<HTMLCanvasElement | null>(null);
  const [olhos, setOlhos] = useState<Record<Lado, LinhaOlho> | null>(null);
  const [deteccao, setDeteccao] = useState<Deteccao>("manual");
  const [ajustes, setAjustes] = useState<Record<Lado, Ajuste>>(AJUSTES_PADRAO);
  const [escolha, setEscolha] = useState<Escolha>(ESCOLHA_PADRAO);
  const [ativo, setAtivo] = useState<Lado>("esq");
  const [modo, setModo] = useState<ModoTela>("depois");
  const [corte, setCorte] = useState(0.5);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [menuFoto, setMenuFoto] = useState(false);
  const [exportar, setExportar] = useState<Cena | null>(null);
  const [anotar, setAnotar] = useState(false);
  const [aba, setAba] = useState<Aba>("tecnica");
  const [arrastando, setArrastando] = useState(false);
  const [enquadre, setEnquadre] = useState<Enquadre>(ENQUADRE_PADRAO);
  /** Sobe a cada redesenho da foto de trabalho (o canvas é reaproveitado, então o objeto não muda). */
  const [quadro, setQuadro] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const galeriaRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const arraste = useRef<
    | { tipo: "olho"; lado: Lado; x0: number; y0: number; dx0: number; dy0: number }
    | { tipo: "corte" }
    | { tipo: "foto"; x0: number; y0: number; px0: number; py0: number; dist0: number; zoom0: number }
    | null
  >(null);
  const pedido = useRef(0);
  /** Foto original (já em pé, ≤1600 px) e o enquadre atual, para os gestos lerem sem esperar o React. */
  const original = useRef<HTMLCanvasElement | null>(null);
  const enquadreRef = useRef<Enquadre>(ENQUADRE_PADRAO);
  const dedos = useRef(new Map<number, { x: number; y: number }>());

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `quadro` marca o redesenho do canvas reaproveitado
  const cena = useMemo<Cena | null>(() => (foto && olhos ? { foto, olhos, ajustes, escolha } : null), [foto, olhos, ajustes, escolha, quadro]);
  const montagem = useMemo(() => (cena ? montar(cena) : null), [cena]);

  // Redesenha a cada mudança (um quadro por vez: arrastar o slider não acumula trabalho).
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cena || !montagem || !cv) return;
    const id = requestAnimationFrame(() => {
      if (cv.width !== cena.foto.width || cv.height !== cena.foto.height) {
        cv.width = cena.foto.width;
        cv.height = cena.foto.height;
      }
      const ctx = cv.getContext("2d");
      if (ctx) desenharCena(ctx, cena, montagem, modo === "dividir" ? { tipo: "dividir", corte } : { tipo: modo });
    });
    return () => cancelAnimationFrame(id);
  }, [cena, montagem, modo, corte]);

  /** Roda a detecção na foto de trabalho (já girada/enquadrada) e encaixa os cílios nos olhos. */
  const reencaixar = useCallback(async () => {
    const cv = foto ?? null;
    const orig = original.current;
    if (!cv || !orig) return;
    const n = ++pedido.current;
    const naHora = enquadreRef.current;
    setDeteccao("detectando");
    let achados = await detectarOlhos(cv);
    if (n !== pedido.current) return;
    if (achados && enquadreRef.current !== naHora) {
      // a foto mexeu durante a detecção: leva o resultado para o enquadre atual
      achados = acompanhar(transicao(orig.width, orig.height, naHora, enquadreRef.current), achados, AJUSTES_PADRAO).olhos;
    }
    if (achados) {
      setOlhos(achados);
      setAjustes((a) => ({ esq: { ...AJUSTE_PADRAO, intensidade: a.esq.intensidade }, dir: { ...AJUSTE_PADRAO, intensidade: a.dir.intensidade } }));
      setDeteccao("auto");
    } else {
      setDeteccao("manual");
    }
  }, [foto]);

  const abrirArquivo = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const n = ++pedido.current;
    setMenuFoto(false);
    setErro(null);
    setAbrindo(true);
    try {
      const nova = await carregarFoto(file);
      if (n !== pedido.current) {
        nova.width = 0; // libera a memória já (o Safari demora a recolher canvas)
        return;
      }
      if (original.current) original.current.width = 0;
      original.current = nova;
      enquadreRef.current = ENQUADRE_PADRAO;
      // O canvas de trabalho é reaproveitado entre fotos e enquadres.
      const trabalho = foto ?? document.createElement("canvas");
      renderizarEm(trabalho, nova, ENQUADRE_PADRAO);
      setEnquadre(ENQUADRE_PADRAO);
      setFoto(trabalho);
      setQuadro((q) => q + 1);
      setOlhos(olhosPadrao(trabalho.width, trabalho.height));
      setAjustes(AJUSTES_PADRAO);
      setModo("depois");
      setCorte(0.5);
      setDeteccao("detectando");
      setAbrindo(false);
      const achados = await detectarOlhos(trabalho);
      if (n !== pedido.current) return;
      if (achados) {
        setOlhos(achados);
        setDeteccao("auto");
      } else {
        setDeteccao("manual");
      }
    } catch (e) {
      if (n !== pedido.current) return;
      setAbrindo(false);
      setErro(e instanceof Error && e.message ? e.message : "Não consegui abrir esta foto. Tente outra.");
    }
  }, [foto]);

  const escolherFoto = (origem: "camera" | "galeria") => {
    preCarregarDetector(); // começa a baixar o motor enquanto ela escolhe a foto
    const input = (origem === "camera" ? cameraRef : galeriaRef).current;
    if (!input) return;
    input.value = ""; // a mesma foto pode ser escolhida de novo
    input.click();
  };

  // ---- Enquadre da foto (girar, inclinar, zoom, posição) ---------------------
  /** Redesenha a foto de trabalho e leva olhos e arraste junto (mesma matriz). */
  const mudarEnquadre = useCallback(
    (mudar: (e: Enquadre) => Enquadre) => {
      const orig = original.current;
      if (!orig || !foto) return;
      const de = enquadreRef.current;
      const para = limitar(orig.width, orig.height, mudar(de));
      if (para.quartos === de.quartos && para.inclinacao === de.inclinacao && para.zoom === de.zoom && para.px === de.px && para.py === de.py) return;
      const m = transicao(orig.width, orig.height, de, para);
      enquadreRef.current = para;
      renderizarEm(foto, orig, para);
      setEnquadre(para);
      setQuadro((q) => q + 1);
      setOlhos((o) => (o ? acompanhar(m, o, AJUSTES_PADRAO).olhos : o));
      setAjustes((a) => acompanhar(m, { esq: [], dir: [] }, a).ajustes);
    },
    [foto],
  );

  const girar = (passo: 1 | -1) => {
    mudarEnquadre((e) => ({ ...e, quartos: e.quartos + passo, px: 0, py: 0 }));
    void reencaixar(); // os cílios acompanham o novo ângulo sozinhos
  };

  const resetarFoto = () => {
    const estava = enquadreRef.current;
    mudarEnquadre(() => ENQUADRE_PADRAO);
    if (estava.quartos !== 0) void reencaixar();
  };

  // ---- Toque/arraste na foto ------------------------------------------------
  const pontoNaFoto = (e: React.PointerEvent) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height, rx: (e.clientX - r.left) / r.width };
  };

  /** Aba Foto: 1 dedo arrasta a foto, 2 dedos dão zoom (pinça). Recomeça a cada dedo que entra/sai. */
  const iniciarGestoFoto = () => {
    const pts = [...dedos.current.values()];
    if (!pts.length) return;
    const c = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    const e = enquadreRef.current;
    arraste.current = { tipo: "foto", x0: c.x, y0: c.y, px0: e.px, py0: e.py, dist0: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0, zoom0: e.zoom };
  };

  const aoTocar = (e: React.PointerEvent<HTMLElement>) => {
    if (!montagem || !foto) return;
    const p = pontoNaFoto(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // sem captura (ponteiro já solto/sintético): o arraste segue pelos eventos do próprio elemento
    }
    dedos.current.set(e.pointerId, { x: p.x, y: p.y });
    if (modo === "dividir" && dedos.current.size === 1 && Math.abs(p.rx - corte) < 0.06) {
      arraste.current = { tipo: "corte" };
      return;
    }
    if (aba === "foto") {
      iniciarGestoFoto();
      return;
    }
    if (modo === "antes" || dedos.current.size > 1) return;
    // O olho mais perto do toque passa a ser o ativo e acompanha o dedo.
    const dist = (l: Lado) => {
      const c = centroOlho(montagem.linhas[l]);
      return Math.hypot(c.x - p.x, c.y - p.y);
    };
    const lado: Lado = dist("esq") <= dist("dir") ? "esq" : "dir";
    setAtivo(lado);
    arraste.current = { tipo: "olho", lado, x0: p.x, y0: p.y, dx0: ajustes[lado].dx, dy0: ajustes[lado].dy };
    setArrastando(true);
  };

  const aoMover = (e: React.PointerEvent<HTMLElement>) => {
    const a = arraste.current;
    if (!a) return;
    const p = pontoNaFoto(e);
    if (dedos.current.has(e.pointerId)) dedos.current.set(e.pointerId, { x: p.x, y: p.y });
    if (a.tipo === "corte") {
      setCorte(Math.min(0.95, Math.max(0.05, p.rx)));
      return;
    }
    if (a.tipo === "foto") {
      const pts = [...dedos.current.values()];
      if (!pts.length) return;
      const c = { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length };
      const zoom = a.dist0 && pts.length > 1 ? (a.zoom0 * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / a.dist0 : undefined;
      mudarEnquadre((en) => ({ ...en, zoom: zoom ?? en.zoom, px: a.px0 + c.x - a.x0, py: a.py0 + c.y - a.y0 }));
      return;
    }
    setAjustes((atual) => ({ ...atual, [a.lado]: { ...atual[a.lado], dx: a.dx0 + p.x - a.x0, dy: a.dy0 + p.y - a.y0 } }));
  };

  const aoSoltar = (e: React.PointerEvent<HTMLElement>) => {
    dedos.current.delete(e.pointerId);
    if (arraste.current?.tipo === "foto" && dedos.current.size > 0) {
      iniciarGestoFoto(); // saiu um dedo da pinça: segue arrastando com o outro, sem pulo
      return;
    }
    arraste.current = null;
    setArrastando(false);
  };

  // ---- Ajustes ---------------------------------------------------------------
  const ajustar = (campo: keyof Ajuste, valor: number) => setAjustes((a) => ({ ...a, [ativo]: { ...a[ativo], [campo]: valor } }));

  const espelhar = () =>
    setAjustes((a) => {
      const fonte = a[ativo];
      const outro: Lado = ativo === "esq" ? "dir" : "esq";
      return { ...a, [outro]: { ...a[outro], tamanho: fonte.tamanho, altura: fonte.altura, intensidade: fonte.intensidade, giro: -fonte.giro } };
    });

  const recentralizar = () =>
    setAjustes((a) => ({
      esq: { ...AJUSTE_PADRAO, intensidade: a.esq.intensidade },
      dir: { ...AJUSTE_PADRAO, intensidade: a.dir.intensidade },
    }));

  const restaurar = () => {
    setAjustes(AJUSTES_PADRAO);
    setEscolha(ESCOLHA_PADRAO);
    setModo("depois");
    setCorte(0.5);
  };

  const aj = ajustes[ativo];
  // Círculo do olho só enquanto ajusta (aba Ajuste ou arrastando): o preview fica limpo.
  const mostrarMarcador = modo === "depois" && (aba === "ajuste" || arrastando);
  const marcador = montagem && foto && mostrarMarcador ? centroOlho(montagem.linhas[ativo]) : null;
  const raioMarcador = montagem && foto ? (larguraOlho(montagem.linhas[ativo]) / foto.width) * 100 * 0.62 : 0;
  /** No celular, só a aba ativa aparece; no desktop (lg), todos os blocos lado a lado. */
  const painel = (id: Aba) => cn(aba !== id && "max-lg:hidden");

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-3 overflow-x-clip lg:gap-4">
      {/* Barra superior compacta */}
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate font-heading text-xl font-semibold leading-tight sm:text-3xl">Simulador Lash</h1>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] leading-tight text-muted-foreground sm:text-xs">
            <ShieldCheck className="size-3 shrink-0 text-primary" />
            <span className="truncate">No aparelho · a foto não é salva</span>
          </p>
        </div>
        <div className="relative flex shrink-0 items-center gap-1.5">
          {foto && (
            <Button type="button" variant="outline" className="h-10 touch-manipulation gap-1.5 px-2.5 sm:px-3" onClick={() => setAnotar(true)} aria-label="Anotar na cliente">
              <NotebookPen className="size-4" />
              <span className="max-sm:hidden">Anotar na cliente</span>
            </Button>
          )}
          <Button type="button" className="h-10 touch-manipulation gap-1 px-3" onClick={() => setMenuFoto((v) => !v)} aria-expanded={menuFoto} aria-haspopup="menu">
            <Plus className="size-4" /> Nova foto
          </Button>
          {menuFoto && (
            <div role="menu" className="absolute right-0 top-12 z-50 flex w-56 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-2xl border bg-popover p-1.5 shadow-xl">
              <button type="button" role="menuitem" onClick={() => escolherFoto("camera")} className="flex touch-manipulation items-center gap-2.5 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-muted">
                <Camera className="size-4 text-primary" /> Tirar foto agora
              </button>
              <button type="button" role="menuitem" onClick={() => escolherFoto("galeria")} className="flex touch-manipulation items-center gap-2.5 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-muted">
                <Images className="size-4 text-primary" /> Escolher da galeria
              </button>
            </div>
          )}
        </div>
      </div>

      <input ref={galeriaRef} type="file" accept="image/*,.heic,.heif" hidden data-entrada="galeria" onChange={(e) => { void abrirArquivo(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*,.heic,.heif" capture="environment" hidden data-entrada="camera" onChange={(e) => { void abrirArquivo(e.target.files?.[0]); e.target.value = ""; }} />

      {erro && <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{erro}</p>}

      {!foto ? (
        <div className="flex flex-col items-center gap-5 rounded-3xl border border-dashed border-primary/30 bg-card/60 px-5 py-12 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-primary/12 text-primary">
            {abrindo ? <Loader2 className="size-7 animate-spin" /> : <Sparkles className="size-7" />}
          </span>
          <div className="flex max-w-sm flex-col gap-2">
            <h2 className="font-heading text-xl font-semibold">Comece com uma foto da cliente</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">De frente, olhos abertos e boa luz. Os olhos são encontrados sozinhos e você ajusta com o dedo.</p>
          </div>
          <div className="grid w-full max-w-sm grid-cols-1 gap-2 sm:grid-cols-2">
            <Button type="button" className="h-12 touch-manipulation gap-2" onClick={() => escolherFoto("camera")} disabled={abrindo}>
              <Camera className="size-4" /> Tirar foto
            </Button>
            <Button type="button" variant="outline" className="h-12 touch-manipulation gap-2" onClick={() => escolherFoto("galeria")} disabled={abrindo}>
              <ImagePlus className="size-4" /> Da galeria
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6">
          {/* Foto: presa no topo no celular/tablet (logo abaixo das abas do painel), sempre à vista. */}
          <section
            data-palco
            className="flex min-w-0 flex-col gap-2 max-lg:sticky max-lg:z-20 max-lg:border-b max-lg:border-white/10 max-lg:bg-background max-lg:pb-2 max-lg:pt-1.5 max-md:top-[3.3rem] md:max-lg:top-14 lg:sticky lg:top-24"
          >
            <div className="flex min-w-0 justify-center">
              <div className="relative max-w-full overflow-hidden rounded-2xl border bg-black/40">
                <div className="relative" data-foto>
                  <canvas
                    ref={canvasRef}
                    aria-label="Foto da cliente com a simulação dos cílios"
                    onPointerDown={aoTocar}
                    onPointerMove={aoMover}
                    onPointerUp={aoSoltar}
                    onPointerCancel={aoSoltar}
                    className={cn(
                      "block h-auto max-h-[44dvh] w-auto max-w-full touch-none select-none sm:max-h-[48dvh] lg:max-h-[72dvh]",
                      aba === "foto" ? "cursor-move" : modo !== "antes" && "cursor-grab active:cursor-grabbing",
                    )}
                  />
                  {marcador && foto && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute rounded-full border border-dashed border-white/75 shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
                      style={{
                        left: `${(marcador.x / foto.width) * 100}%`,
                        top: `${(marcador.y / foto.height) * 100}%`,
                        width: `${raioMarcador * 2}%`,
                        aspectRatio: "1",
                        transform: "translate(-50%, -50%)",
                      }}
                    />
                  )}
                  {modo === "dividir" && (
                    <>
                      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0" style={{ left: `${corte * 100}%` }}>
                        <div className="absolute inset-y-0 -translate-x-1/2 border-l-2 border-white/90 shadow-[0_0_6px_rgba(0,0,0,0.5)]" />
                      </div>
                      {/* Alça do divisor: só ela (e a foto) bloqueia o gesto de rolagem. */}
                      <span
                        aria-hidden
                        onPointerDown={aoTocar}
                        onPointerMove={aoMover}
                        onPointerUp={aoSoltar}
                        onPointerCancel={aoSoltar}
                        className="absolute top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full bg-white text-neutral-900 shadow-lg"
                        style={{ left: `${corte * 100}%` }}
                      >
                        <Columns2 className="size-4" />
                      </span>
                      {/* Rótulos presos aos cantos da FOTO (nunca à linha): não cortam na borda. */}
                      {/* Cada etiqueta some quando o lado dela fica estreito (a linha passaria por cima). */}
                      <span data-rotulo className={cn("pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white transition-opacity", corte < 0.3 && "opacity-0")}>Antes</span>
                      <span data-rotulo className={cn("pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white transition-opacity", corte > 0.7 && "opacity-0")}>Depois</span>
                    </>
                  )}
                  {modo === "antes" && (
                    <span data-rotulo className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">Antes</span>
                  )}
                </div>
              </div>
            </div>

            {/* Modos: cabem inteiros em 360 px (rótulos curtos, sem ícone no celular). */}
            <div role="toolbar" aria-label="Visualização" data-modos className="flex w-full min-w-0 gap-1 rounded-full border bg-card p-1 lg:mx-auto lg:w-fit">
              {(
                [
                  ["depois", "Com cílios", Eye],
                  ["antes", "Antes", EyeOff],
                  ["dividir", "Dividir", Columns2],
                ] as const
              ).map(([id, nome, Icone]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={modo === id}
                  onClick={() => setModo((m) => (m === id && id !== "depois" ? "depois" : id))}
                  className={cn(
                    "flex h-9 min-w-0 flex-auto touch-manipulation items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium transition sm:px-3",
                    modo === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icone className="size-3.5 max-sm:hidden" /> {nome}
                </button>
              ))}
              <button
                type="button"
                onClick={() => cena && setExportar(cena)}
                className="flex h-9 min-w-0 flex-auto touch-manipulation items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-primary/12 px-2 text-xs font-semibold text-primary transition hover:bg-primary/20 sm:px-3"
              >
                <Sparkles className="size-3.5 max-sm:hidden" /> Antes e depois
              </button>
            </div>
            <p className="min-h-4 truncate text-center text-[11px] text-muted-foreground sm:text-xs" aria-live="polite">
              {abrindo ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3 animate-spin" /> Abrindo a foto…
                </span>
              ) : aba === "foto" ? (
                "Arraste para enquadrar · pinça para zoom"
              ) : deteccao === "detectando" ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3 animate-spin" /> Encontrando os olhos…
                </span>
              ) : deteccao === "auto" ? (
                "Olhos encontrados · arraste na foto para ajustar"
              ) : (
                "Olhos não encontrados · arraste os cílios até cada olho"
              )}
            </p>
          </section>

          {/* Controles: abas no celular/tablet, tudo à vista no desktop. */}
          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            <div role="tablist" aria-label="Opções do simulador" data-abas className="grid grid-cols-6 gap-0.5 rounded-2xl border bg-card/80 p-1 lg:hidden">
              {ABAS.map(([id, nome]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={aba === id}
                  onClick={() => setAba(id)}
                  className={cn(
                    "h-9 min-w-0 touch-manipulation truncate rounded-xl px-0 text-[11px] font-medium transition",
                    aba === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {nome}
                </button>
              ))}
            </div>

            <Bloco id="tecnica" titulo="Técnica" valor={TECNICAS[escolha.tecnica].nome} className={painel("tecnica")} onUsar={setAba}>
              <div className="flex min-w-0 snap-x gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] lg:grid lg:grid-cols-3 lg:overflow-visible">
                {ORDEM_TECNICAS.map((id) => (
                  <Opcao key={id} ativa={escolha.tecnica === id} onClick={() => setEscolha((e) => ({ ...e, tecnica: id }))} className="w-[6.5rem] shrink-0 snap-start lg:w-auto">
                    <MiniaturaOlho escolha={{ ...escolha, tecnica: id, mapping: "natural" }} className="h-12 w-full" />
                    <span className="text-xs font-semibold leading-tight">{TECNICAS[id].nome}</span>
                    <span className="text-[10px] leading-tight text-muted-foreground">{TECNICAS[id].resumo}</span>
                  </Opcao>
                ))}
              </div>
            </Bloco>

            <Bloco id="mapping" titulo="Mapping" valor={MAPPINGS[escolha.mapping].nome} className={painel("mapping")} onUsar={setAba}>
              <div className="grid grid-cols-4 gap-2">
                {ORDEM_MAPPINGS.map((id) => (
                  <Opcao key={id} ativa={escolha.mapping === id} onClick={() => setEscolha((e) => ({ ...e, mapping: id }))}>
                    <MiniaturaOlho escolha={{ tecnica: "fio-a-fio", mapping: id, curvatura: escolha.curvatura, cor: escolha.cor }} className="h-10 w-full" />
                    <span className="text-xs font-semibold leading-tight">{MAPPINGS[id].nome}</span>
                    <span className="text-[10px] leading-tight text-muted-foreground">{MAPPINGS[id].resumo}</span>
                  </Opcao>
                ))}
              </div>
            </Bloco>

            <div className="grid min-w-0 gap-4 lg:gap-6">
              <Bloco id="curvatura" titulo="Curvatura" valor={CURVATURAS[escolha.curvatura].resumo} className={painel("curvatura")} onUsar={setAba}>
                <div className="grid grid-cols-4 gap-2">
                  {ORDEM_CURVATURAS.map((id) => (
                    <Opcao key={id} ativa={escolha.curvatura === id} onClick={() => setEscolha((e) => ({ ...e, curvatura: id }))}>
                      <MiniaturaCurvatura curvatura={id} className="size-9" />
                      <span className="font-heading text-base font-semibold leading-none">{id}</span>
                      <span className="text-[10px] leading-tight text-muted-foreground">{CURVATURAS[id].resumo}</span>
                    </Opcao>
                  ))}
                </div>
              </Bloco>
              <Bloco id="cor" titulo="Cor" valor={CORES[escolha.cor].nome} className={painel("cor")} onUsar={setAba}>
                <div className="grid grid-cols-2 gap-2">
                  {ORDEM_CORES.map((id) => (
                    <Opcao key={id} ativa={escolha.cor === id} onClick={() => setEscolha((e) => ({ ...e, cor: id }))}>
                      <AmostraCor cor={id} className="block size-8 rounded-full ring-1 ring-white/20" />
                      <span className="text-xs font-semibold">{CORES[id].nome}</span>
                    </Opcao>
                  ))}
                </div>
              </Bloco>
            </div>

            <Bloco id="ajuste" titulo="Ajuste fino" valor={NOME_OLHO[ativo]} className={painel("ajuste")} onUsar={setAba}>
              <div className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card/70 p-4">
                <div role="radiogroup" aria-label="Olho em ajuste" className="grid grid-cols-2 rounded-full border bg-background/60 p-1">
                  {(["esq", "dir"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={ativo === l}
                      onClick={() => setAtivo(l)}
                      className={cn("h-9 touch-manipulation rounded-full text-xs font-medium transition", ativo === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                    >
                      {NOME_OLHO[l]}
                    </button>
                  ))}
                </div>
                <Controle rotulo="Tamanho" valor={`${aj.tamanho.toFixed(2)}x`} min={0.6} max={1.8} passo={0.01} atual={aj.tamanho} onChange={(v) => ajustar("tamanho", v)} />
                <Controle rotulo="Altura" valor={`${aj.altura > 0 ? "+" : ""}${Math.round(aj.altura * 100)}`} min={-1} max={1} passo={0.01} atual={aj.altura} onChange={(v) => ajustar("altura", v)} />
                <Controle rotulo="Giro" valor={`${aj.giro > 0 ? "+" : ""}${aj.giro.toFixed(1)}°`} min={-25} max={25} passo={0.5} atual={aj.giro} onChange={(v) => ajustar("giro", v)} />
                <Controle rotulo="Intensidade" valor={`${Math.round(aj.intensidade * 100)}%`} min={0.2} max={1} passo={0.01} atual={aj.intensidade} onChange={(v) => ajustar("intensidade", v)} />
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                  <Button type="button" variant="outline" className="col-span-2 h-11 touch-manipulation gap-1.5 xl:col-span-1" onClick={espelhar}>
                    <FlipHorizontal className="size-4" /> Ajustar o outro olho
                  </Button>
                  <Button type="button" variant="outline" className="h-11 touch-manipulation gap-1.5" onClick={recentralizar}>
                    <Crosshair className="size-4" /> Recentralizar
                  </Button>
                  <Button type="button" variant="ghost" className="h-11 touch-manipulation gap-1.5 text-muted-foreground" onClick={restaurar}>
                    <RotateCcw className="size-4" /> Restaurar padrão
                  </Button>
                </div>
              </div>
            </Bloco>

            <Bloco id="foto" titulo="Foto" valor={ehPadrao(enquadre) ? "Original" : `${enquadre.zoom.toFixed(1)}x · ${((enquadre.quartos * 90 + enquadre.inclinacao + 540) % 360) - 180}°`} className={painel("foto")} onUsar={setAba}>
              <div className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card/70 p-4">
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" className="h-11 touch-manipulation gap-1.5" onClick={() => girar(-1)}>
                    <RotateCcw className="size-4" /> Girar -90°
                  </Button>
                  <Button type="button" variant="outline" className="h-11 touch-manipulation gap-1.5" onClick={() => girar(1)}>
                    <RotateCw className="size-4" /> Girar +90°
                  </Button>
                </div>
                <Controle
                  rotulo="Inclinação"
                  valor={`${enquadre.inclinacao > 0 ? "+" : ""}${enquadre.inclinacao.toFixed(1)}°`}
                  min={-INCLINACAO_MAX}
                  max={INCLINACAO_MAX}
                  passo={0.5}
                  atual={enquadre.inclinacao}
                  onChange={(v) => mudarEnquadre((e) => ({ ...e, inclinacao: v }))}
                />
                <Controle rotulo="Zoom" valor={`${enquadre.zoom.toFixed(2)}x`} min={1} max={ZOOM_MAX} passo={0.01} atual={enquadre.zoom} onChange={(v) => mudarEnquadre((e) => ({ ...e, zoom: v }))} />
                <p className="text-xs leading-relaxed text-muted-foreground">Com a aba Foto aberta, arraste a foto para enquadrar e use dois dedos para o zoom.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" className="h-11 touch-manipulation gap-1.5" onClick={() => void reencaixar()} disabled={deteccao === "detectando"}>
                    <ScanFace className="size-4" /> Reencaixar olhos
                  </Button>
                  <Button type="button" variant="ghost" className="h-11 touch-manipulation gap-1.5 text-muted-foreground" onClick={resetarFoto} disabled={ehPadrao(enquadre)}>
                    <RotateCcw className="size-4" /> Resetar foto
                  </Button>
                </div>
              </div>
            </Bloco>

            <p className="rounded-2xl border bg-card/60 px-4 py-3 text-center text-sm font-medium">{rotuloEscolha(escolha)}</p>
          </div>
        </div>
      )}

      {exportar && <AntesDepois cena={exportar} arroba={arroba} onClose={() => setExportar(null)} />}
      {anotar && <AnotarCliente clientes={clientes} escolha={escolha} onClose={() => setAnotar(false)} />}
    </div>
  );
}

function Bloco({ id, titulo, valor, className, onUsar, children }: { id: Aba; titulo: string; valor?: string; className?: string; onUsar: (id: Aba) => void; children: React.ReactNode }) {
  return (
    // Mexer num bloco o torna a "aba" ativa também no desktop (ex.: o círculo do olho só no Ajuste).
    <section className={cn("flex min-w-0 flex-col gap-2.5", className)} role="tabpanel" aria-label={titulo} onPointerDownCapture={() => onUsar(id)} onFocusCapture={() => onUsar(id)}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">{titulo}</h2>
        {valor && <span className="truncate text-xs font-medium text-primary">{valor}</span>}
      </div>
      {children}
    </section>
  );
}

function Opcao({ ativa, onClick, className, children }: { ativa: boolean; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={onClick}
      className={cn(
        "flex min-w-0 touch-manipulation flex-col items-center gap-1 rounded-2xl border px-1.5 py-2.5 text-center transition focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        ativa ? "border-primary bg-primary/12 text-foreground" : "border-border bg-card/60 text-foreground/80 hover:border-primary/40",
        className,
      )}
    >
      {children}
    </button>
  );
}

function Controle({ rotulo, valor, min, max, passo, atual, onChange }: { rotulo: string; valor: string; min: number; max: number; passo: number; atual: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex items-center justify-between text-xs">
        <span className="font-medium">{rotulo}</span>
        <span className="tabular-nums text-muted-foreground">{valor}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={passo}
        value={atual}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full cursor-pointer touch-manipulation accent-[var(--primary)]"
      />
    </label>
  );
}
