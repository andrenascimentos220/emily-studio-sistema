import { ENCAIXAR_MESMO_ASSIM } from "@/lib/studio/types";

type Falha = { ok: false; message: string };

/**
 * Salva um atendimento pelo painel. Se o horário já está ocupado, o servidor devolve uma pergunta em
 * vez de gravar; só um "OK" explícito repete o pedido com encaixe = true.
 */
export async function salvarComEncaixe<T extends { ok: true }>(salvar: (encaixe: boolean) => Promise<T | Falha>, confirmar: (pergunta: string) => boolean): Promise<T | Falha> {
  const r = await salvar(false);
  if (r.ok || !r.message.endsWith(ENCAIXAR_MESMO_ASSIM)) return r;
  return confirmar(r.message) ? salvar(true) : { ok: false, message: "Nada foi salvo. Escolha outro horário." };
}
