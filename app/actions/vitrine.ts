"use server";

import { headers } from "next/headers";
import { agendarPelaVitrine, AgendamentoErro, horariosDoDia, type Comprovante } from "@/lib/data/public/agendamento";
import { idSchema, dataSchema } from "@/lib/validations/studio";

// Actions PÚBLICAS da vitrine (/studio): qualquer pessoa pode chamar, então cada uma valida
// tudo, limita a frequência por IP e só devolve o necessário (horários livres e o
// comprovante da própria reserva).

export type ResultadoPublico<T> = { ok: true; data: T } | { ok: false; message: string };

// Limite simples em memória por IP (suficiente para um estúdio; reinicia com o servidor).
const janelas = new Map<string, number[]>();
function permitido(chave: string, max: number, porMs: number): boolean {
  const agora = Date.now();
  const lista = (janelas.get(chave) ?? []).filter((t) => agora - t < porMs);
  if (lista.length >= max) return false;
  lista.push(agora);
  janelas.set(chave, lista);
  if (janelas.size > 5000) janelas.delete(janelas.keys().next().value!);
  return true;
}

async function origem() {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return { ip, painelUrl: host ? `${proto}://${host}` : undefined };
}

export async function horariosLivresAction(servicoId: unknown, dia: unknown): Promise<ResultadoPublico<string[]>> {
  const s = idSchema.safeParse(servicoId);
  const d = dataSchema.safeParse(dia);
  if (!s.success || !d.success) return { ok: false, message: "Escolha o procedimento e a data." };
  const { ip } = await origem();
  if (!permitido(`horarios:${ip}`, 90, 60_000)) return { ok: false, message: "Muitas consultas seguidas. Aguarde um instante." };
  try {
    return { ok: true, data: await horariosDoDia(s.data, d.data) };
  } catch (e) {
    return { ok: false, message: e instanceof AgendamentoErro ? e.message : "Não foi possível carregar os horários agora." };
  }
}

export async function agendarAction(input: unknown): Promise<ResultadoPublico<Comprovante>> {
  const { ip, painelUrl } = await origem();
  if (!permitido(`agendar:${ip}`, 6, 10 * 60_000)) {
    return { ok: false, message: "Muitas tentativas seguidas. Tente de novo em alguns minutos ou fale com o estúdio pelo WhatsApp." };
  }
  try {
    return { ok: true, data: await agendarPelaVitrine(input as never, { painelUrl }) };
  } catch (e) {
    if (e instanceof AgendamentoErro) return { ok: false, message: e.message };
    if (e && typeof e === "object" && "issues" in e) {
      const issue = (e as { issues: { message: string }[] }).issues[0];
      return { ok: false, message: issue?.message ?? "Confira os dados do formulário." };
    }
    console.error("[vitrine] erro inesperado ao agendar:", e);
    return { ok: false, message: "Não foi possível concluir o agendamento. Tente novamente." };
  }
}
