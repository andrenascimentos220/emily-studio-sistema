// Links de contato da vitrine (puros: usados no servidor e no navegador).
import type { Vitrine } from "@/lib/data/public/vitrine";

type Contato = Pick<Vitrine, "whatsapp" | "instaName">;

/** WhatsApp com a mensagem pronta (sem WhatsApp cadastrado: Direct do Instagram). */
export function whatsLink(v: Contato, msg: string): string {
  return v.whatsapp ? `https://wa.me/${v.whatsapp}?text=${encodeURIComponent(msg)}` : `https://ig.me/m/${encodeURIComponent(v.instaName)}`;
}

export const instaUrl = (v: Contato) => `https://instagram.com/${encodeURIComponent(v.instaName)}`;

export const duracaoTexto = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}` : `${min}min`);

/** Botão principal: rosa com leve gradiente, brilho interno e sombra ambiente na cor da marca. */
export const CTA =
  "bg-[color:var(--cta-inicio)] bg-[image:linear-gradient(135deg,var(--cta-inicio),var(--cta-fim))] text-[var(--cta-texto)] shadow-[0_14px_34px_-12px_var(--cta-sombra),inset_0_1px_0_rgba(255,255,255,0.38)] transition active:scale-[0.98] motion-reduce:active:scale-100 hover:brightness-[1.04] hover:shadow-[0_18px_40px_-12px_var(--cta-sombra),inset_0_1px_0_rgba(255,255,255,0.45)]";
