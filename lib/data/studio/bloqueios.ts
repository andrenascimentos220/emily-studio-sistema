import "server-only";
import { requireStudio } from "@/lib/auth/session";
import { bloqueiosEntre, criarBloqueio, listarBloqueios, removerBloqueios, type Bloqueio } from "@/lib/agenda/bloqueios";
import { AvisoError } from "@/lib/data/studio/db";
import { hojeISO, intervaloDoDia, paraTimestamp, partesLocais, somarDias } from "@/lib/studio/format";
import type { BloqueioInput } from "@/lib/validations/studio";

// Folgas e bloqueios pelo painel (/dashboard/vitrine e /dashboard/agenda). Usa o MESMO
// armazenamento do bot do WhatsApp (lib/agenda/bloqueios.ts): um bloqueio criado em qualquer
// lugar aparece nos dois e é respeitado pela vitrine (/studio) e pelo bot.

export interface BloqueioPainel {
  id: string;
  dia: string;
  /** "Dia inteiro" ou "14:00–18:00" */
  faixa: string;
  diaInteiro: boolean;
  motivo: string;
  /** Criado pelo bot do WhatsApp? */
  peloWhatsApp: boolean;
}

export function paraPainel(b: Bloqueio): BloqueioPainel {
  const ini = partesLocais(b.inicio);
  const fim = partesLocais(b.fim);
  const diaInteiro = ini.hora === "00:00" && (fim.hora === "00:00" || fim.hora === "23:59");
  const peloWhatsApp = b.motivo === "WhatsApp";
  return {
    id: b.id,
    dia: ini.dia,
    faixa: diaInteiro ? "Dia inteiro" : `${ini.hora}–${fim.hora === "23:59" ? "fim do dia" : fim.hora}`,
    diaInteiro,
    motivo: peloWhatsApp ? "" : b.motivo,
    peloWhatsApp,
  };
}

/** Bloqueios de hoje em diante (para a seção da vitrine). */
export async function listarBloqueiosFuturos(): Promise<BloqueioPainel[]> {
  const { brandId } = await requireStudio();
  const agora = Date.now();
  return (await listarBloqueios(brandId)).filter((b) => Date.parse(b.fim) > agora).map(paraPainel);
}

/** Bloqueios que tocam um dia (só para exibir na agenda: uma falha de leitura não derruba a página). */
export async function listarBloqueiosDoDia(dia: string): Promise<BloqueioPainel[]> {
  const { brandId } = await requireStudio();
  const { de, ate } = intervaloDoDia(dia);
  return (await listarBloqueios(brandId)).filter((b) => Date.parse(b.inicio) < Date.parse(ate) && Date.parse(b.fim) > Date.parse(de)).map(paraPainel);
}

/** Cria o bloqueio de uma marca (sem sessão: o teste e a action usam a mesma regra). */
export async function criarBloqueioDaMarca(brandId: string, v: BloqueioInput): Promise<BloqueioPainel> {
  if (v.dia < hojeISO()) throw new AvisoError("Essa data já passou.");
  const inicio = paraTimestamp(v.dia, v.dia_inteiro ? "00:00" : v.de);
  const fim = v.dia_inteiro ? paraTimestamp(somarDias(v.dia, 1), "00:00") : paraTimestamp(v.dia, v.ate);
  const igual = (await bloqueiosEntre(brandId, inicio, fim)).find((b) => b.inicio === new Date(inicio).toISOString() && b.fim === new Date(fim).toISOString());
  if (igual) return paraPainel(igual);
  return paraPainel(await criarBloqueio(brandId, { inicio, fim, motivo: v.motivo }));
}

export async function criarBloqueioDoPainel(v: BloqueioInput): Promise<BloqueioPainel> {
  const { brandId } = await requireStudio();
  return criarBloqueioDaMarca(brandId, v);
}

export async function removerBloqueioDoPainel(id: string): Promise<void> {
  const { brandId } = await requireStudio();
  if (!(await removerBloqueios(brandId, [id]))) throw new AvisoError("Esse bloqueio já tinha sido removido.");
}
