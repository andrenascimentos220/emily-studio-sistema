import { AJUSTES_NEUTROS, normalizarAjustes, type Ajustes, type Corretivo } from "./tipos";

// Pontos de partida de 1 toque. Cada um troca TODOS os ajustes de luz, cor e detalhe (aplicar dois em
// sequência nunca acumula) e tudo continua editável nos controles. O recorte e a marca não mudam.

export type PresetId = "original" | "pele-natural" | "luz-neutra" | "editorial-quente" | "fios-nitidos";

export interface Preset {
  id: PresetId;
  nome: string;
  descricao: string;
  ajustes: Partial<Ajustes>;
  corretivo?: Partial<Corretivo>;
}

export const PRESETS: readonly Preset[] = [
  { id: "original", nome: "Original", descricao: "Sem ajustes de luz e cor", ajustes: {} },
  {
    id: "pele-natural",
    nome: "Pele Natural",
    descricao: "Luz macia e pele uniforme, com textura",
    ajustes: { exposicao: 6, realces: -18, sombras: 14, contraste: 4, vibracao: 10, textura: -8, nitidez: 9 },
    corretivo: { intensidade: 55, textura: 62, brilho: 35 },
  },
  {
    id: "luz-neutra",
    nome: "Luz Neutra",
    descricao: "Tira o amarelado do ring light",
    ajustes: { temperatura: -24, matiz: 5, exposicao: 5, realces: -22, brancos: 8, saturacao: -4, vibracao: 8, nitidez: 10 },
  },
  {
    id: "editorial-quente",
    nome: "Editorial Quente",
    descricao: "Tom dourado e contraste de revista",
    ajustes: { temperatura: 16, matiz: 3, contraste: 16, realces: -14, sombras: 8, pretos: -8, vibracao: 14, clareza: 6, nitidez: 11, granulacao: 7 },
  },
  {
    id: "fios-nitidos",
    nome: "Fios Nítidos",
    descricao: "Realça cílios e sobrancelhas",
    ajustes: { contraste: 8, sombras: 10, pretos: -14, textura: 12, clareza: 10, nitidez: 36, realces: -10 },
  },
] as const;

export const presetPorId = (id: PresetId): Preset => PRESETS.find((p) => p.id === id)!;

export function aplicarPreset(p: Preset): Ajustes {
  return normalizarAjustes(p.ajustes);
}

/** Qual preset está exatamente aplicado (null = a usuária já mexeu em algum controle). */
export function presetAtivo(a: Ajustes): PresetId | null {
  const chaves = Object.keys(AJUSTES_NEUTROS) as (keyof Ajustes)[];
  return PRESETS.find((p) => {
    const alvo = aplicarPreset(p);
    return chaves.every((k) => k === "opacidade" || alvo[k] === a[k]);
  })?.id ?? null;
}
