// Componentes do Kit Editorial (motor Takumi). Árvore {type, props} como lib/render/layouts.ts,
// mas usando o que o satori não tem: z-index, mask-image, backdrop-filter, filter e texto inline
// com destaque de palavra. Tudo recebe as cores da atmosfera (Tinta) — nada de cor fixa.

import type { PreparedLogo } from "@/lib/render/assets";
import { FONTE } from "@/lib/render/editorial/fontes";
import { rgba, type Tinta } from "@/lib/render/editorial/atmosferas";
import { brilho } from "@/lib/render/editorial/vetores";

type Estilo = Record<string, string | number>;
export type No = { type: string; props: { style?: Estilo; src?: string; children?: Filho | Filho[] } };
type Filho = No | string | null | false | undefined;

export function h(type: string, style: Estilo, ...filhos: Filho[]): No {
  const kids = filhos.filter((c): c is No | string => Boolean(c));
  return { type, props: { style, children: kids.length === 1 ? kids[0] : kids } };
}
export const caixa = (style: Estilo, ...filhos: Filho[]) => h("div", { display: "flex", ...style }, ...filhos);
export const texto = (style: Estilo, ...filhos: Filho[]) => h("div", { display: "block", ...style }, ...filhos);
export const img = (src: string, w: number, ht: number, style: Estilo = {}): No => ({ type: "img", props: { src, style: { width: w, height: ht, display: "block", ...style } } });
export const abs = (left: number, top: number, filho: No, extra: Estilo = {}) => caixa({ position: "absolute", left, top, ...extra }, filho);

/** "Olhar *mais aberto*": o trecho entre asteriscos ganha a cor de ênfase (mesma frase, mesma linha). */
export function comDestaque(frase: string, cor: string, peso = 700): Filho[] {
  return frase.split(/(\*[^*]+\*)/).filter(Boolean).map((parte) =>
    parte.startsWith("*") ? h("span", { color: cor, fontWeight: peso }, parte.slice(1, -1)) : parte,
  );
}

/** Rótulo em caixa alta com tracking (kicker / sobretítulo). */
export const kicker = (t: Tinta, frase: string, tam = 22, cor = t.acento) =>
  texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: tam, letterSpacing: tam * 0.28, color: cor, textTransform: "uppercase" }, frase);

/** Pílula translúcida (vidro fosco sobre a foto) com palavra-chave em destaque. */
export function pilula(t: Tinta, frase: string, o: { tam?: number; icone?: string; sobreFoto?: boolean } = {}): No {
  const tam = o.tam ?? 26;
  const vidroClaro = o.sobreFoto && !t.escuro;
  return caixa(
    {
      alignItems: "center", gap: Math.round(tam * 0.45), padding: `${Math.round(tam * 0.55)}px ${Math.round(tam * 0.95)}px`,
      borderRadius: 999,
      // Sobre a foto o vidro precisa de corpo: claro denso (atmosferas claras) ou escuro denso (luxo).
      backgroundColor: vidroClaro ? rgba("#FFFFFF", 0.62) : o.sobreFoto ? rgba(t.fundo, 0.62) : t.vidro, backdropFilter: "blur(16px) saturate(1.1)",
      border: `1.5px solid ${t.borda}`, boxShadow: `0 10px 30px -12px ${rgba("#000000", t.escuro ? 0.5 : 0.22)}`,
    },
    o.icone && img(o.icone, tam * 1.05, tam * 1.05),
    texto({ fontFamily: FONTE.sans, fontWeight: 500, fontSize: tam, lineHeight: 1.15, color: vidroClaro ? "#2B2F35" : t.texto, whiteSpace: "nowrap" }, ...comDestaque(frase, t.enfase, 700)),
  );
}

/** Botão/CTA limpo: sólido no acento ou contorno fino. */
export function botao(t: Tinta, frase: string, o: { tam?: number; solido?: boolean; icone?: string } = {}): No {
  const tam = o.tam ?? 24;
  const fundo = o.solido ? t.enfase : "transparent";
  const cor = o.solido ? t.fundo : t.titulo;
  return caixa(
    {
      alignItems: "center", gap: Math.round(tam * 0.5), height: Math.round(tam * 2.7), padding: `0 ${Math.round(tam * 1.5)}px`,
      borderRadius: 999, backgroundColor: fundo, border: o.solido ? "0px solid transparent" : `2px solid ${t.titulo}`,
      boxShadow: o.solido ? `0 14px 34px -14px ${rgba("#000000", 0.45)}` : "none",
    },
    o.icone && img(o.icone, tam * 1.25, tam * 1.25),
    texto({ fontFamily: FONTE.sans, fontWeight: 700, fontSize: tam, letterSpacing: tam * 0.16, color: cor, textTransform: "uppercase", whiteSpace: "nowrap" }, frase),
  );
}

/** Logo inteira (altura base; respeita a largura máxima) ou o nome da marca em serifa itálica. */
export function logo(t: Tinta, l: PreparedLogo | null, nome: string, altura: number, larguraMax: number): No {
  if (l) {
    let ah = altura;
    if (ah * l.aspect > larguraMax) ah = larguraMax / l.aspect;
    return img(l.src, Math.round(ah * l.aspect), Math.round(ah));
  }
  return texto({ fontFamily: FONTE.serifa, fontStyle: "italic", fontWeight: 500, fontSize: Math.round(altura * 0.42), color: t.titulo }, nome);
}

/** Foto em moldura (círculo, arco ou retângulo arredondado) com borda clara e sombra difusa. */
export function moldura(src: string, w: number, ht: number, t: Tinta, forma: "circulo" | "arco" | "arredondada", borda = 8): No {
  const raio = forma === "circulo" ? 9999 : forma === "arco" ? `${w / 2}px ${w / 2}px 28px 28px` : 32;
  return caixa(
    {
      width: w, height: ht, borderRadius: raio, overflow: "hidden", border: `${borda}px solid ${t.escuro ? rgba("#FFFFFF", 0.85) : "#FFFFFF"}`,
      boxShadow: `0 28px 60px -18px ${rgba("#000000", t.escuro ? 0.6 : 0.3)}, 0 6px 16px -6px ${rgba("#000000", 0.18)}`,
    },
    img(src, w - 2 * borda, ht - 2 * borda, { objectFit: "cover" }),
  );
}

/** Trio de brilhos ✦ (vetor) em tamanhos diferentes, para tarjas e cantos. */
export function brilhos(cor: string, base = 26): No {
  return caixa(
    { alignItems: "flex-start", gap: Math.round(base * 0.25) },
    img(brilho(cor, base), base, base),
    caixa({ marginTop: base * 0.7 }, img(brilho(cor, Math.round(base * 0.55)), Math.round(base * 0.55), Math.round(base * 0.55))),
  );
}

/** Fio horizontal fino com degradê (some nas pontas). */
export const fio = (cor: string, largura: number, espessura = 1.5) =>
  caixa({ width: largura, height: espessura, backgroundImage: `linear-gradient(90deg, ${rgba(cor, 0)}, ${cor}, ${rgba(cor, 0)})` });
