"use client";

import { useEffect, useState } from "react";
import { BellRing, BellOff, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/studio/page-parts";

// "Ativar avisos neste celular": notificação push nativa (PWA) a cada novo agendamento da vitrine.
// Canal independente do WhatsApp. No iPhone só funciona com o app aberto pela Tela de Início.

type Estado = "carregando" | "sem-suporte" | "sem-chave" | "ios-instalar" | "negado" | "desativado" | "ativo";

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function ehIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function emModoApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

async function registro(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

async function postar(url: string, corpo?: unknown): Promise<{ ok: boolean; error?: string }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  return { ok: r.ok, error: j.error };
}

export function AvisosPush() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const suporta = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      let proximo: Estado;
      if (!suporta) proximo = ehIOS() && !emModoApp() ? "ios-instalar" : "sem-suporte";
      else if (!CHAVE_PUBLICA) proximo = "sem-chave";
      else if (Notification.permission === "denied") proximo = "negado";
      else {
        const sub = await (await registro()).pushManager.getSubscription().catch(() => null);
        proximo = sub ? "ativo" : "desativado";
        // Ressincroniza em silêncio (o servidor pode ter apagado uma inscrição expirada).
        if (sub) postar("/api/push/subscribe", sub.toJSON()).catch(() => {});
      }
      if (vivo) setEstado(proximo);
    })().catch(() => vivo && setEstado("sem-suporte"));
    return () => {
      vivo = false;
    };
  }, []);

  async function ativar() {
    setOcupado(true);
    setMensagem(null);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setEstado(permissao === "denied" ? "negado" : "desativado");
        return;
      }
      const reg = await registro();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(CHAVE_PUBLICA) }));
      const r = await postar("/api/push/subscribe", sub.toJSON());
      if (!r.ok) {
        await sub.unsubscribe().catch(() => {});
        setMensagem(r.error ?? "Não foi possível ativar os avisos.");
        return;
      }
      setEstado("ativo");
      setMensagem("Avisos ativados neste aparelho.");
    } catch {
      setMensagem("Não foi possível ativar os avisos neste navegador.");
    } finally {
      setOcupado(false);
    }
  }

  async function desativar() {
    setOcupado(true);
    setMensagem(null);
    try {
      const sub = await (await registro()).pushManager.getSubscription();
      if (sub) {
        await postar("/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      setEstado("desativado");
    } catch {
      setMensagem("Não foi possível desativar agora.");
    } finally {
      setOcupado(false);
    }
  }

  async function testar() {
    setOcupado(true);
    setMensagem(null);
    try {
      const r = await postar("/api/push/test");
      setMensagem(r.ok ? "Aviso de teste enviado. Ele chega em alguns segundos." : (r.error ?? "Não foi possível enviar o teste."));
    } catch {
      setMensagem("Sem conexão para enviar o teste.");
    } finally {
      setOcupado(false);
    }
  }

  if (estado === "carregando" || estado === "sem-chave") return null;

  const ativo = estado === "ativo";
  const descricao: Record<Exclude<Estado, "carregando" | "sem-chave">, string> = {
    ativo: "Cada novo agendamento da vitrine chega aqui na hora.",
    desativado: "Receba cada novo agendamento da vitrine na hora, mesmo sem o WhatsApp.",
    negado: "Os avisos estão bloqueados. Libere as notificações deste site nos ajustes do aparelho.",
    "sem-suporte": "Este navegador não recebe avisos. Use o Chrome no Android ou o app no iPhone.",
    "ios-instalar": "No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra o app por lá para ativar os avisos.",
  };

  return (
    <section aria-label="Avisos no celular" className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-4">
          {ativo ? <BellRing /> : <BellOff />}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-base font-semibold">Avisos neste celular</h2>
            <Badge tone={ativo ? "success" : "default"}>{ativo ? "Ativo" : "Desativado"}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{descricao[estado]}</p>
          {mensagem && (
            <p role="status" className="mt-2 text-xs text-primary">
              {mensagem}
            </p>
          )}
        </div>
      </div>

      {(estado === "desativado" || ativo) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {ativo ? (
            <>
              <Button size="sm" variant="outline" onClick={testar} disabled={ocupado}>
                <Send /> Testar aviso
              </Button>
              <Button size="sm" variant="ghost" onClick={desativar} disabled={ocupado}>
                Desativar
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={ativar} disabled={ocupado}>
              <BellRing /> Ativar avisos neste celular
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
