// Envio da reserva da vitrine (navegador). Sem resposta do servidor não dá para saber se a reserva
// foi gravada: a conexão pode ter caído na ida ou só na volta. Por isso há três finais, não dois.

export type EnvioReserva<T> =
  | { tipo: "ok"; data: T }
  | { tipo: "recusada"; message: string; trocarHorario: boolean }
  | { tipo: "incerta"; message: string };

/** Tempo máximo de espera (o servidor também avisa o estúdio antes de responder). */
export const ESPERA_RESERVA_MS = 45_000;

export const RESERVA_INCERTA =
  "A conexão caiu antes da resposta, então seu horário pode já estar reservado. Confirme com o estúdio pelo WhatsApp antes de marcar outro.";

export const RESERVA_TALVEZ_SUA =
  "Este horário já está ocupado, e pode ser pela sua própria reserva de agora há pouco. Confirme com o estúdio pelo WhatsApp antes de marcar outro.";

export const HORARIOS_SEM_CONEXAO = "Não foi possível carregar os horários. Confira sua internet e toque no dia de novo.";

const HORARIO_TOMADO = /reservar este horário|ocupado|Escolha outro/i;

/**
 * Envia a reserva e traduz o resultado. `jaIncerta` = a tentativa anterior deste MESMO horário ficou
 * sem resposta: se agora ele aparece ocupado, a vaga pode ser da própria cliente.
 */
export async function enviarReserva<T>(
  enviar: () => Promise<{ ok: true; data: T } | { ok: false; message: string }>,
  { jaIncerta = false, esperaMs = ESPERA_RESERVA_MS }: { jaIncerta?: boolean; esperaMs?: number } = {},
): Promise<EnvioReserva<T>> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    const limite = new Promise<never>((_, falhar) => {
      relogio = setTimeout(() => falhar(new Error("tempo esgotado")), esperaMs);
    });
    const r = await Promise.race([enviar(), limite]);
    if (r.ok) return { tipo: "ok", data: r.data };
    const tomado = HORARIO_TOMADO.test(r.message);
    if (tomado && jaIncerta) return { tipo: "incerta", message: RESERVA_TALVEZ_SUA };
    return { tipo: "recusada", message: r.message, trocarHorario: tomado };
  } catch {
    return { tipo: "incerta", message: RESERVA_INCERTA };
  } finally {
    clearTimeout(relogio);
  }
}
