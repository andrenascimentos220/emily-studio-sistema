"use client";

import { useEffect, useRef, useState } from "react";
import { Move } from "lucide-react";
import { aplicar, saidaParaTela, tamanhoGirado, VISTA_INICIAL, type Alca, type Vista } from "@/lib/photo-editor/geometria";
import { SemWebGL } from "@/lib/photo-editor/motor";
import type { Resumo, Sessao } from "@/lib/photo-editor/sessao";
import type { MarcaDagua, Retangulo } from "@/lib/photo-editor/tipos";
import { cn } from "@/lib/utils";

export interface Pincel {
  ativo: boolean;
  /** Corretivo pinta a máscara; Limpar apaga um pontinho por toque. */
  ferramenta: "corretivo" | "limpar";
  apagar: boolean;
  /** Raio em px da tela. */
  raio: number;
  /** Mostra o círculo no centro enquanto o tamanho é ajustado. */
  previa: boolean;
}

type P = { x: number; y: number };
const meio = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const LUPA = 112;
const FOLGA_LOGO = 18; // px em volta da logo que também pegam o dedo

/** Área da foto: desenho, pincel, zoom com dois dedos e recorte. */
export function Palco({ sessao, resumo, pincel, marcando, aoFalhar }: { sessao: Sessao; resumo: Resumo; pincel: Pincel; marcando: boolean; aoFalhar: (msg: string) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const lupa = useRef<HTMLCanvasElement>(null);
  const anel = useRef<HTMLDivElement>(null);
  const dedos = useRef(new Map<number, P>());
  const gesto = useRef<{ tipo: "pintar" | "limpar" | "logo" | "mover" | "pinca" | "esperar"; de: P; dist: number; vista: Vista; andou: boolean; marca?: MarcaDagua } | null>(null);
  const ultimoToque = useRef({ t: 0, x: 0, y: 0 });
  const [pintando, setPintando] = useState<null | "esq" | "dir">(null);

  const versao = resumo.tela;

  useEffect(() => {
    const f = () => sessao.visibilidade(document.hidden);
    const voltou = (e: PageTransitionEvent) => e.persisted && sessao.visibilidade(false);
    document.addEventListener("visibilitychange", f);
    window.addEventListener("pageshow", voltou);
    return () => {
      document.removeEventListener("visibilitychange", f);
      window.removeEventListener("pageshow", voltou);
    };
  }, [sessao]);
  useEffect(() => {
    dedos.current.clear(); // canvas novo: os toques do anterior não terminam nele
    gesto.current = null;
    const el = caixa.current!;
    const cv = tela.current!;
    try {
      sessao.montar(cv, lupa.current);
    } catch (e) {
      console.error("[retoque] motor:", e instanceof Error ? e.message : e);
      if (versao > 0) return sessao.telaFalhou(); // já havia edição aberta: insiste em vez de fechar
      aoFalhar(e instanceof SemWebGL ? "Este navegador não tem os recursos gráficos do editor. Atualize o iOS ou abra no Safari mais recente." : "Não consegui preparar a foto neste aparelho. Feche outros apps e tente de novo.");
      return;
    }
    const medir = () => sessao.medir(el.clientWidth, el.clientHeight);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    // Segura o "voltar" por arraste na borda e o zoom da página no iPhone (precisa ser não passivo).
    const segurar = (e: Event) => e.preventDefault();
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      sessao.aproximar({ x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    cv.addEventListener("touchstart", segurar, { passive: false });
    cv.addEventListener("gesturestart", segurar);
    cv.addEventListener("wheel", roda, { passive: false });
    return () => {
      ro.disconnect();
      cv.removeEventListener("touchstart", segurar);
      cv.removeEventListener("gesturestart", segurar);
      cv.removeEventListener("wheel", roda);
      sessao.desmontar(sessao.ler().tela !== versao); // canvas trocado: devolve a memória do antigo
    };
  }, [sessao, aoFalhar, versao]);

  const ponto = (e: { clientX: number; clientY: number }): P => {
    const r = tela.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const moverAnel = (p: P | null) => {
    if (!anel.current) return;
    // Aparece na hora e some devagar: num toque rápido é o que mostra onde ele caiu.
    anel.current.style.transitionDuration = p ? "0s" : pincel.ferramenta === "limpar" ? ".45s" : ".1s";
    anel.current.style.opacity = p ? "1" : "0";
    if (p) anel.current.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
  };
  const naLogo = (p: P) => {
    const r = sessao.logoNaTela();
    return !!r && p.x > r.x - FOLGA_LOGO && p.x < r.x + r.w + FOLGA_LOGO && p.y > r.y - FOLGA_LOGO && p.y < r.y + r.h + FOLGA_LOGO;
  };
  const ladoDaLupa = (p: P) => (p.x < LUPA + 40 && p.y < LUPA + 60 ? "dir" : "esq");

  const descer = (e: React.PointerEvent) => {
    if (resumo.automatico || (e.pointerType === "mouse" && e.button !== 0)) return;
    tela.current!.setPointerCapture(e.pointerId);
    const p = ponto(e);
    dedos.current.set(e.pointerId, p);
    const lista = [...dedos.current.values()];
    if (lista.length === 2) {
      const g = gesto.current;
      if (g?.tipo === "logo" && g.marca) sessao.ajustarMarca(g.marca); // era uma pinça começando em cima da logo
      sessao.interromperTraco();
      setPintando(null);
      moverAnel(null);
      gesto.current = { tipo: "pinca", de: meio(lista[0], lista[1]), dist: Math.max(20, dist(lista[0], lista[1])), vista: sessao.vistaAtual, andou: true };
    } else if (lista.length === 1) {
      const tipo = pincel.ativo ? (pincel.ferramenta === "limpar" ? "limpar" : "pintar") : marcando && naLogo(p) ? "logo" : "mover";
      gesto.current = { tipo, de: p, dist: 0, vista: sessao.vistaAtual, andou: false, marca: resumo.estado.marca };
      if (tipo === "limpar") {
        sessao.iniciarLimpeza(p.x, p.y, pincel.raio, pincel.apagar);
        moverAnel(p);
      }
      if (tipo === "pintar") {
        sessao.iniciarTraco(p.x, p.y, pincel.raio, pincel.apagar);
        setPintando(ladoDaLupa(p));
        moverAnel(p);
      }
    }
  };

  const mover = (e: React.PointerEvent) => {
    const p = ponto(e);
    if (!dedos.current.has(e.pointerId)) {
      if (e.pointerType === "mouse" && pincel.ativo) moverAnel(p);
      return;
    }
    dedos.current.set(e.pointerId, p);
    const g = gesto.current;
    if (!g) return;
    if (g.tipo === "pintar") {
      // Pontos intermediários que o navegador juntou: traço rápido continua redondo.
      const juntos = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const c of juntos.length ? juntos : [e.nativeEvent]) {
        const q = ponto(c);
        sessao.pintarAte(q.x, q.y, pincel.raio, pincel.apagar);
      }
      const lado = ladoDaLupa(p);
      if (lado !== pintando) setPintando(lado);
      moverAnel(p);
    } else if (g.tipo === "limpar") {
      if (dist(p, g.de) > 6) g.andou = true;
      if (!g.andou) return; // toque parado: só um ponto, sem lupa
      sessao.limparAte(p.x, p.y, pincel.raio, pincel.apagar);
      const lado = ladoDaLupa(p);
      if (lado !== pintando) setPintando(lado);
      moverAnel(p);
    } else if (g.tipo === "logo" && g.marca) {
      if (dist(p, g.de) > 3) g.andou = true;
      if (g.andou) sessao.arrastarLogo(g.marca, p.x - g.de.x, p.y - g.de.y);
    } else if (g.tipo === "pinca" && dedos.current.size >= 2) {
      const [a, b] = [...dedos.current.values()];
      const m = meio(a, b);
      const k = dist(a, b) / g.dist;
      const c = resumo.palco;
      const zoom = Math.min(5, Math.max(1, g.vista.zoom * k));
      const f = zoom / g.vista.zoom;
      sessao.moverVista({ zoom, x: m.x - c.w / 2 - (g.de.x - c.w / 2 - g.vista.x) * f, y: m.y - c.h / 2 - (g.de.y - c.h / 2 - g.vista.y) * f });
    } else if (g.tipo === "mover") {
      if (dist(p, g.de) > 8) g.andou = true;
      sessao.moverVista({ ...g.vista, x: g.vista.x + p.x - g.de.x, y: g.vista.y + p.y - g.de.y });
    }
  };

  const subir = (e: React.PointerEvent) => {
    if (!dedos.current.delete(e.pointerId)) return;
    const g = gesto.current;
    if (g?.tipo === "pintar") {
      sessao.terminarTraco();
      setPintando(null);
      if (e.pointerType !== "mouse") moverAnel(null);
    } else if (g?.tipo === "limpar") {
      sessao.terminarLimpeza();
      setPintando(null);
      moverAnel(null);
    } else if (g?.tipo === "logo") {
      sessao.confirmar();
    } else if (g?.tipo === "mover" && !g.andou && e.type === "pointerup") {
      // Dois toques rápidos: aproxima no ponto ou volta à foto inteira.
      const p = ponto(e);
      const u = ultimoToque.current;
      if (e.timeStamp - u.t < 320 && dist(p, u) < 30) {
        sessao.aproximar(p, sessao.vistaAtual.zoom > 1.05 ? 0.01 : 2.5);
        ultimoToque.current = { t: 0, x: 0, y: 0 };
      } else ultimoToque.current = { t: e.timeStamp, ...p };
    }
    // O dedo que sobrou da pinça não pinta nem arrasta até sair da tela.
    gesto.current = dedos.current.size ? { tipo: "esperar", de: g!.de, dist: 0, vista: sessao.vistaAtual, andou: true } : null;
  };

  const verCirculo = pincel.ativo && pincel.previa;
  return (
    <div ref={caixa} className="relative min-h-0 flex-1 overflow-hidden">
      <canvas
        key={versao}
        ref={tela}
        aria-label="Foto em edição"
        role="img"
        onPointerDown={descer}
        onPointerMove={mover}
        onPointerUp={subir}
        onPointerCancel={subir}
        onPointerLeave={() => !dedos.current.size && moverAnel(null)}
        onContextMenu={(e) => e.preventDefault()}
        className={cn("retoque-foto", "absolute inset-0 size-full", pincel.ativo && "cursor-none")}
      />
      <div
        ref={anel}
        aria-hidden
        className={cn("pointer-events-none absolute left-0 top-0 rounded-full border-2 border-white opacity-0 transition-opacity", pincel.ferramenta === "limpar" && "bg-white/35", "shadow-[0_0_0_1px_rgb(0_0_0/.55),inset_0_0_0_1px_rgb(0_0_0/.35)]")}
        style={{ width: pincel.raio * 2, height: pincel.raio * 2 }}
      />
      {verCirculo && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary/30 shadow-[0_0_0_1px_rgb(0_0_0/.55)]"
          style={{ width: pincel.raio * 2, height: pincel.raio * 2 }}
        />
      )}
      {/* Lupa: o dedo cobre justamente o que está sendo pintado. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-3 overflow-hidden rounded-full border-2 border-white/90 shadow-lg transition-opacity",
          pintando === "dir" ? "right-3" : "left-3",
          pintando ? "opacity-100" : "opacity-0",
        )}
        style={{ width: LUPA, height: LUPA }}
      >
        <canvas ref={lupa} width={LUPA * 2} height={LUPA * 2} className="size-full" />
        <span className="absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgb(0_0_0/.6)]" />
      </div>
      {marcando && <MolduraLogo sessao={sessao} />}
      {resumo.recortando && resumo.palco.w > 0 && <Recorte sessao={sessao} resumo={resumo} />}
    </div>
  );
}

/** Guia em volta da logo (só na aba Marca). Não recebe toques: quem arrasta é a própria foto. */
function MolduraLogo({ sessao }: { sessao: Sessao }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      sessao.acompanhar(() => {
        const el = ref.current;
        const r = sessao.logoNaTela();
        if (!el) return;
        el.style.opacity = r ? "1" : "0";
        if (!r) return;
        el.style.transform = `translate(${r.x - 6}px, ${r.y - 6}px)`;
        el.style.width = `${r.w + 12}px`;
        el.style.height = `${r.h + 12}px`;
      }),
    [sessao],
  );
  return (
    <div ref={ref} aria-hidden data-moldura-logo className="pointer-events-none absolute left-0 top-0 rounded-lg border border-dashed border-white/90 opacity-0 shadow-[0_0_0_1px_rgb(0_0_0/.35)]">
      <span className="absolute -right-2.5 -top-2.5 grid size-5 place-items-center rounded-full bg-white text-[#1b1f25] shadow">
        <Move className="size-3" strokeWidth={2.4} />
      </span>
    </div>
  );
}

const CANTOS: { id: Alca; pos: string; traco: string }[] = [
  { id: "se", pos: "-left-[22px] -top-[22px] cursor-nwse-resize", traco: "left-5 top-5 border-l-[3px] border-t-[3px]" },
  { id: "sd", pos: "-right-[22px] -top-[22px] cursor-nesw-resize", traco: "right-5 top-5 border-r-[3px] border-t-[3px]" },
  { id: "ie", pos: "-bottom-[22px] -left-[22px] cursor-nesw-resize", traco: "bottom-5 left-5 border-b-[3px] border-l-[3px]" },
  { id: "id", pos: "-bottom-[22px] -right-[22px] cursor-nwse-resize", traco: "bottom-5 right-5 border-b-[3px] border-r-[3px]" },
];

/** Moldura do recorte sobre a foto inteira: arrasta pelo meio, redimensiona pelos cantos. */
function Recorte({ sessao, resumo }: { sessao: Sessao; resumo: Resumo }) {
  const arraste = useRef<{ id: number; alca: Alca; x: number; y: number; corte: Retangulo } | null>(null);
  const { geometria } = resumo.estado;
  const girado = tamanhoGirado(sessao.foto, geometria.giro);
  const m = saidaParaTela(girado, resumo.palco, VISTA_INICIAL);
  const a = aplicar(m, geometria.corte.x * girado.w, geometria.corte.y * girado.h);
  const w = geometria.corte.w * girado.w * m.a;
  const h = geometria.corte.h * girado.h * m.d;

  const pegar = (e: React.PointerEvent<HTMLElement>) => {
    const alca = e.currentTarget.dataset.alca as Alca;
    e.stopPropagation();
    if (arraste.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arraste.current = { id: e.pointerId, alca, x: e.clientX, y: e.clientY, corte: geometria.corte };
  };
  const mover = (e: React.PointerEvent) => {
    const g = arraste.current;
    if (g?.id === e.pointerId) sessao.arrastarCorte(g.corte, g.alca, e.clientX - g.x, e.clientY - g.y);
  };
  const soltar = (e: React.PointerEvent) => {
    if (arraste.current?.id !== e.pointerId) return;
    arraste.current = null;
    sessao.confirmar();
  };
  return (
    <div className={cn("retoque-foto", "absolute inset-0 overflow-hidden")}>
      <div
        data-alca="mover"
        onPointerDown={pegar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        className="absolute cursor-move shadow-[0_0_0_9999px_rgb(16_19_23/.72)]"
        style={{ left: a.x, top: a.y, width: w, height: h }}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 border border-white/90">
          <span className="absolute inset-y-0 left-1/3 w-1/3 border-x border-white/35" />
          <span className="absolute inset-x-0 top-1/3 h-1/3 border-y border-white/35" />
        </div>
        {CANTOS.map((c) => (
          <div key={c.id} data-alca={c.id} onPointerDown={pegar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} className={cn("absolute size-11", c.pos)}>
            <span aria-hidden className={cn("absolute size-5 border-white", c.traco)} />
          </div>
        ))}
      </div>
    </div>
  );
}
