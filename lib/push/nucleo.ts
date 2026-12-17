// Núcleo do Web Push (sem banco, sem "server-only"): monta o aviso e envia para as inscrições
// de um estúdio com as dependências injetadas, para ser testado sem rede nem Supabase.
// Regra de ouro: NUNCA lança. Quem chama (agendamento da vitrine) não pode cair por causa do push.

export interface InscricaoPush {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface ChavesVapid {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface AvisoPush {
  title: string;
  body: string;
  /** Rota aberta ao tocar no aviso (sempre dentro do painel). */
  url: string;
  /** Avisos com a mesma tag se substituem no aparelho. */
  tag?: string;
}

export interface DepsPush {
  /** web-push.sendNotification (ou um dublê nos testes). */
  enviar: (
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    opts: { vapidDetails: ChavesVapid; TTL: number; urgency: "high" | "normal" },
  ) => Promise<unknown>;
  /** Apaga inscrições que o serviço de push disse não existirem mais (404/410). */
  remover: (endpoints: string[]) => Promise<void>;
  /** Marca o último envio aceito (opcional). */
  marcarUso?: (endpoints: string[]) => Promise<void>;
  log?: Pick<Console, "error" | "warn">;
}

export interface ResultadoPush {
  enviados: number;
  removidos: number;
  falhas: number;
  /** Motivo de não ter tentado (sem chaves ou sem aparelho inscrito). */
  pulado?: "sem-chaves" | "sem-inscricoes";
}

/** Lê as chaves VAPID do ambiente; null quando faltam (ex.: Preview sem as envs). */
export function chavesVapid(env: Record<string, string | undefined> = process.env): ChavesVapid | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

function statusDoErro(e: unknown): number | null {
  const s = (e as { statusCode?: unknown } | null)?.statusCode;
  return typeof s === "number" ? s : null;
}

/** Envia o mesmo aviso para todas as inscrições; remove as expiradas. Nunca lança. */
export async function enviarParaInscricoes(
  inscricoes: InscricaoPush[],
  aviso: AvisoPush,
  chaves: ChavesVapid | null,
  deps: DepsPush,
): Promise<ResultadoPush> {
  const log = deps.log ?? console;
  if (!chaves) return { enviados: 0, removidos: 0, falhas: 0, pulado: "sem-chaves" };
  if (!inscricoes.length) return { enviados: 0, removidos: 0, falhas: 0, pulado: "sem-inscricoes" };

  const payload = JSON.stringify(aviso);
  const resultados = await Promise.allSettled(
    inscricoes.map((s) =>
      deps.enviar({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        vapidDetails: chaves,
        TTL: 60 * 60 * 24,
        urgency: "high",
      }),
    ),
  );

  const aceitos: string[] = [];
  const expirados: string[] = [];
  let falhas = 0;
  resultados.forEach((r, i) => {
    if (r.status === "fulfilled") return void aceitos.push(inscricoes[i].endpoint);
    const status = statusDoErro(r.reason);
    if (status === 404 || status === 410) expirados.push(inscricoes[i].endpoint);
    else {
      falhas++;
      // Só o status e o host do serviço: o endpoint inteiro identifica o aparelho.
      log.error(`[push] envio falhou (status ${status ?? "?"}, ${hostDe(inscricoes[i].endpoint)})`);
    }
  });

  if (expirados.length) {
    try {
      await deps.remover(expirados);
    } catch (e) {
      log.error("[push] não consegui remover inscrições expiradas:", e instanceof Error ? e.message : e);
    }
  }
  if (aceitos.length && deps.marcarUso) {
    try {
      await deps.marcarUso(aceitos);
    } catch {
      /* só estatística */
    }
  }
  return { enviados: aceitos.length, removidos: expirados.length, falhas };
}

function hostDe(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "endpoint inválido";
  }
}

export interface DadosNovoAgendamento {
  cliente: string;
  servico: string;
  /** YYYY-MM-DD */
  dia: string;
  /** HH:MM */
  hora: string;
}

/** "Novo agendamento · Maria Souza" / "Design de sobrancelha — sexta, 12/12 às 14:00". */
export function avisoNovoAgendamento(d: DadosNovoAgendamento): AvisoPush {
  const data = new Date(`${d.dia}T12:00:00Z`);
  const semana = data.toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long" }).replace("-feira", "");
  const diaMes = data.toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
  return {
    title: `Novo agendamento · ${d.cliente}`.slice(0, 80),
    body: `${d.servico} — ${semana}, ${diaMes} às ${d.hora}`.slice(0, 160),
    url: `/dashboard/agenda?dia=${d.dia}`,
    tag: `agendamento-${d.dia}-${d.hora}`,
  };
}
