// Consolidação de mensagens em sequência, por cliente.
//
// Quem manda "muda a cor" e, um segundo depois, "e aumenta a logo" (ou dois áudios seguidos)
// quer UM ajuste com as duas coisas — não duas respostas que se atropelam. Cada mensagem entra
// num lote por chave (telefone); o lote é processado depois de `janelaMs` sem novas mensagens
// (com teto de `maxEsperaMs`). Lotes da mesma chave rodam em fila, nunca em paralelo: uma
// mensagem que chega durante o processamento vira o próximo lote e já enxerga o estado novo.
//
// Vale dentro de um processo (o servidor do bot). Entre processos, a idempotência por
// message_id (lib/storage/message-claim.ts) continua impedindo respostas duplicadas.

interface Lote<T> {
  itens: T[];
  timer: ReturnType<typeof setTimeout> | null;
  inicio: number;
  /** Teto de espera do lote (o maior pedido pelos itens: foto sem legenda espera mais). */
  teto: number;
  pronto: Promise<void>;
  liberar: () => void;
}

export interface BatcherOptions {
  janelaMs: number;
  maxEsperaMs: number;
}

/** Janelas de agrupamento por tipo de mensagem (ms). */
export const JANELAS_LOTE = {
  /** Texto/áudio: junta o que vem em sequência ("muda a cor" + "e aumenta a logo"). */
  texto: 2_000,
  /** Toque em botão: resposta quase imediata. */
  botao: 400,
  /**
   * Foto SEM legenda: quem manda a foto costuma digitar o pedido logo depois ("usa essa foto",
   * "coloca no post de cílios"): espera um pouco mais para foto + texto/áudio virarem um turno só.
   */
  fotoSemLegenda: 6_000,
  /** Teto de espera de um lote comum. */
  teto: 6_000,
  /** Teto quando o lote tem foto sem legenda (dá tempo de o texto chegar e da janela dele). */
  tetoFoto: 12_000,
} as const;

/** Janela e teto de espera para uma mensagem do WhatsApp (pelo tipo e pela legenda da foto). */
export function janelaDaMensagem(m: { type: string; image?: { caption?: string } }): { janelaMs: number; maxEsperaMs: number } {
  if (m.type === "interactive" || m.type === "button") return { janelaMs: JANELAS_LOTE.botao, maxEsperaMs: JANELAS_LOTE.teto };
  if (m.type === "image" && !m.image?.caption?.trim()) return { janelaMs: JANELAS_LOTE.fotoSemLegenda, maxEsperaMs: JANELAS_LOTE.tetoFoto };
  return { janelaMs: JANELAS_LOTE.texto, maxEsperaMs: JANELAS_LOTE.teto };
}

export function createBatcher<T>(processar: (chave: string, itens: T[]) => Promise<void>, opts: BatcherOptions) {
  const abertos = new Map<string, Lote<T>>();
  const filas = new Map<string, Promise<void>>();

  function fechar(chave: string, lote: Lote<T>) {
    if (abertos.get(chave) === lote) abertos.delete(chave);
    const anterior = filas.get(chave) ?? Promise.resolve();
    const atual = anterior
      .catch(() => {})
      .then(() => processar(chave, lote.itens))
      .catch((e) => console.error(`[batcher] falha ao processar o lote de …${chave.slice(-4)}:`, e))
      .finally(() => {
        lote.liberar();
        if (filas.get(chave) === atual) filas.delete(chave);
      });
    filas.set(chave, atual);
  }

  /**
   * Junta o item ao lote aberto da chave (ou abre um). Resolve quando o lote dele terminar —
   * quem chama pode aguardar (ex.: dentro do after() do webhook) sem processar de novo.
   */
  function adicionar(chave: string, item: T, janelaMs = opts.janelaMs, maxEsperaMs = opts.maxEsperaMs): Promise<void> {
    let lote = abertos.get(chave);
    if (!lote) {
      let liberar!: () => void;
      const pronto = new Promise<void>((r) => (liberar = r));
      lote = { itens: [], timer: null, inicio: Date.now(), teto: maxEsperaMs, pronto, liberar };
      abertos.set(chave, lote);
    }
    // O teto do lote é o maior pedido pelos itens (foto sem legenda dá tempo ao texto que vem depois).
    lote.teto = Math.max(lote.teto, maxEsperaMs);
    lote.itens.push(item);
    if (lote.timer) clearTimeout(lote.timer);
    const restante = Math.max(0, lote.teto - (Date.now() - lote.inicio));
    const l = lote;
    lote.timer = setTimeout(() => fechar(chave, l), Math.min(janelaMs, restante));
    return lote.pronto;
  }

  return { adicionar, pendentes: (chave: string) => abertos.get(chave)?.itens.length ?? 0 };
}
