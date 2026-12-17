"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Crosshair, Loader2, Minus, Move, Plus, RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import {
  arrastar,
  comZoom,
  enquadreInicial,
  folgaDeArraste,
  girar90,
  transformacaoDeSaida,
  ZOOM_MAX,
  ZOOM_MIN,
  type Enquadre,
} from "@/lib/studio/enquadramento";

// Enquadrador de foto (canvas + Pointer Events, sem dependências): arrastar, zoom 1x–2.5x, girar
// 90° e centralizar dentro de uma moldura com a MESMA proporção dos cartões da vitrine. A foto
// nunca deixa borda vazia (a matemática fica em lib/studio/enquadramento.ts). Exporta um JPEG
// 1200 px, já girado e recortado, que segue pelo upload de sempre.

const LARGURA_SAIDA = 1200;
const QUALIDADE = 0.9;
const PASSO_ZOOM = 0.25;

function desenhar(ctx: CanvasRenderingContext2D, img: CanvasImageSource, e: Enquadre, aspecto: number, largura: number) {
  const t = transformacaoDeSaida(e, aspecto, largura);
  ctx.save();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(t.escala, t.escala);
  ctx.translate(-t.x, -t.y);
  ctx.translate(t.rw / 2, t.rh / 2);
  ctx.rotate(t.rad);
  ctx.drawImage(img, -e.w / 2, -e.h / 2);
  ctx.restore();
}

/** Carrega a foto como objeto local (File direto; URL via fetch sem cache, sem "sujar" o canvas). */
async function carregar(fonte: File | string): Promise<{ img: HTMLImageElement; liberar: () => void }> {
  let url: string;
  if (typeof fonte === "string") {
    const sep = fonte.includes("?") ? "&" : "?";
    const r = await fetch(`${fonte}${sep}enquadrar=${Date.now()}`, { cache: "no-store", mode: "cors" });
    if (!r.ok) throw new Error("download");
    url = URL.createObjectURL(await r.blob());
  } else url = URL.createObjectURL(fonte);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("formato");
  }
  return { img, liberar: () => URL.revokeObjectURL(url) };
}

export function EnquadradorFoto({
  fonte,
  aspecto,
  onAplicar,
  onCancelar,
}: {
  /** Foto nova (File) ou a foto já salva (URL). */
  fonte: File | string;
  /** Proporção da moldura = proporção dos cartões da vitrine (ex.: 4/3). */
  aspecto: number;
  onAplicar: (arquivo: File) => void;
  onCancelar: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [e, setE] = useState<Enquadre | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [exportando, setExportando] = useState(false);
  // Dica quando o eixo do arraste não tem folga (ex.: foto em pé no 1x não anda para os lados).
  const [dica, setDica] = useState<string | null>(null);
  const dicaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisar = (texto: string) => {
    setDica(texto);
    if (dicaTimer.current) clearTimeout(dicaTimer.current);
    dicaTimer.current = setTimeout(() => setDica(null), 2600);
  };
  const canvas = useRef<HTMLCanvasElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const ponteiros = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    let liberar: (() => void) | null = null;
    let vivo = true;
    carregar(fonte)
      .then((r) => {
        if (!vivo) return r.liberar();
        liberar = r.liberar;
        setImg(r.img);
        setE(enquadreInicial(r.img.naturalWidth, r.img.naturalHeight, aspecto));
      })
      .catch((err: Error) =>
        vivo &&
        setErro(
          err.message === "formato"
            ? "Este navegador não abre esse formato de foto para enquadrar (ex.: HEIC do iPhone)."
            : "Não consegui carregar a foto para enquadrar. Verifique a conexão e tente de novo.",
        ),
      );
    return () => {
      vivo = false;
      liberar?.();
    };
  }, [fonte, aspecto]);

  // Desenha a prévia na resolução da tela (nítida em telas retina).
  const pintar = useCallback(() => {
    const c = canvas.current;
    const box = caixa.current;
    if (!c || !box || !img || !e) return;
    const largura = box.clientWidth;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(largura * dpr);
    const h = Math.round((largura / aspecto) * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d");
    if (ctx) desenhar(ctx, img, e, aspecto, w);
  }, [img, e, aspecto]);

  useEffect(() => {
    pintar();
    const box = caixa.current;
    if (!box) return;
    const obs = new ResizeObserver(() => pintar());
    obs.observe(box);
    return () => obs.disconnect();
  }, [pintar]);

  const largura = () => caixa.current?.clientWidth ?? 1;
  const zoom = (z: number) => setE((x) => (x ? comZoom(x, z, aspecto) : x));

  const aplicar = async () => {
    if (!img || !e) return;
    setExportando(true);
    try {
      const out = document.createElement("canvas");
      out.width = LARGURA_SAIDA;
      out.height = Math.round(LARGURA_SAIDA / aspecto);
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("canvas");
      desenhar(ctx, img, e, aspecto, LARGURA_SAIDA);
      const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/jpeg", QUALIDADE));
      if (!blob) throw new Error("jpeg");
      onAplicar(new File([blob], `foto-enquadrada-${Date.now()}.jpg`, { type: "image/jpeg" }));
    } catch {
      setErro("Não consegui gerar a foto enquadrada. Tente de novo.");
      setExportando(false);
    }
  };

  return (
    <Modal open onClose={onCancelar} title="Enquadrar foto da vitrine" description="Arraste a foto para escolher o enquadramento da vitrine">
      <div className="flex flex-col gap-4">
        <div
          ref={caixa}
          className="relative w-full touch-none select-none overflow-hidden rounded-2xl border bg-muted"
          style={{ aspectRatio: String(aspecto), cursor: arrastando ? "grabbing" : "grab" }}
          onPointerDown={(ev) => {
            if (!e) return;
            ev.currentTarget.setPointerCapture(ev.pointerId);
            ponteiros.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
            if (ponteiros.current.size === 2) {
              const [a, b] = [...ponteiros.current.values()];
              pinca.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: e.zoom };
            }
            setArrastando(true);
          }}
          onPointerMove={(ev) => {
            const antes = ponteiros.current.get(ev.pointerId);
            if (!antes || !e) return;
            ponteiros.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
            if (ponteiros.current.size === 2 && pinca.current) {
              // Pinça com 2 dedos: zoom proporcional à abertura.
              const [a, b] = [...ponteiros.current.values()];
              const p = pinca.current;
              zoom((p.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, p.dist));
              return;
            }
            const [dx, dy] = [ev.clientX - antes.x, ev.clientY - antes.y];
            const folga = folgaDeArraste(e, aspecto);
            if (Math.abs(dx) > Math.abs(dy) * 1.5 && Math.abs(dx) > 2 && !folga.x) avisar("Aumente um pouco o zoom para mover para os lados");
            else if (Math.abs(dy) > Math.abs(dx) * 1.5 && Math.abs(dy) > 2 && !folga.y) avisar("Aumente um pouco o zoom para mover para cima e para baixo");
            setE((x) => (x ? arrastar(x, dx, dy, largura(), aspecto) : x));
          }}
          onPointerUp={(ev) => {
            ponteiros.current.delete(ev.pointerId);
            if (ponteiros.current.size < 2) pinca.current = null;
            if (!ponteiros.current.size) setArrastando(false);
          }}
          onPointerCancel={(ev) => {
            ponteiros.current.delete(ev.pointerId);
            pinca.current = null;
            if (!ponteiros.current.size) setArrastando(false);
          }}
          onWheel={(ev) => e && zoom(e.zoom - Math.sign(ev.deltaY) * 0.1)}
          aria-label="Área de enquadramento: arraste para mover a foto"
          data-testid="enquadrador"
          data-cx={e ? Math.round(e.cx) : undefined}
          data-cy={e ? Math.round(e.cy) : undefined}
        >
          <canvas ref={canvas} className="block size-full" aria-hidden />
          {/* Grade de terços: discreta, aparece enquanto arrasta. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${arrastando ? "opacity-100" : "opacity-0"}`}
            style={{
              backgroundImage:
                "linear-gradient(to right, transparent calc(33.333% - 0.5px), rgba(255,255,255,.55) calc(33.333% - 0.5px), rgba(255,255,255,.55) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.666% - 0.5px), rgba(255,255,255,.55) calc(66.666% - 0.5px), rgba(255,255,255,.55) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px)), linear-gradient(to bottom, transparent calc(33.333% - 0.5px), rgba(255,255,255,.55) calc(33.333% - 0.5px), rgba(255,255,255,.55) calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px), transparent calc(66.666% - 0.5px), rgba(255,255,255,.55) calc(66.666% - 0.5px), rgba(255,255,255,.55) calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px))",
            }}
          />
          {!img && !erro && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          )}
          {dica && (
            <span role="status" className="pointer-events-none absolute inset-x-3 top-3 rounded-full bg-black/70 px-3 py-1.5 text-center text-xs text-white">
              {dica}
            </span>
          )}
          {img && !arrastando && (
            <span className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              <Move className="size-3.5" /> Arraste para ajustar
            </span>
          )}
        </div>

        {erro ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> {erro}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label="Diminuir zoom" disabled={!e || e.zoom <= ZOOM_MIN} onClick={() => e && zoom(e.zoom - PASSO_ZOOM)}>
                <Minus className="size-4" />
              </Button>
              <input
                type="range"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={0.01}
                value={e?.zoom ?? 1}
                onChange={(ev) => zoom(Number(ev.target.value))}
                aria-label="Zoom"
                className="h-10 min-w-0 flex-1 accent-primary"
                disabled={!e}
              />
              <Button type="button" variant="outline" size="icon" className="size-10 shrink-0" aria-label="Aumentar zoom" disabled={!e || e.zoom >= ZOOM_MAX} onClick={() => e && zoom(e.zoom + PASSO_ZOOM)}>
                <Plus className="size-4" />
              </Button>
              <span className="w-12 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{(e?.zoom ?? 1).toFixed(1)}x</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" className="h-10 gap-1.5" disabled={!e} onClick={() => setE((x) => (x ? girar90(x, aspecto) : x))}>
                <RotateCw className="size-4" /> Girar 90°
              </Button>
              <Button type="button" variant="outline" className="h-10 gap-1.5" disabled={!e} onClick={() => setE((x) => (x ? enquadreInicial(x.w, x.h, aspecto, x.rot) : x))}>
                <Crosshair className="size-4" /> Centralizar
              </Button>
            </div>
          </>
        )}

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" className="h-10" onClick={onCancelar} disabled={exportando}>
            Cancelar
          </Button>
          {erro && fonte instanceof File ? (
            <Button type="button" className="h-10 gap-1.5" onClick={() => onAplicar(fonte)}>
              <Check className="size-4" /> Enviar sem ajustar
            </Button>
          ) : (
            <Button type="button" className="h-10 gap-1.5" onClick={aplicar} disabled={!e || exportando} data-testid="aplicar-enquadramento">
              {exportando ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Aplicar enquadramento
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
