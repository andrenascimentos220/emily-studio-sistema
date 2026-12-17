// Desfazer/refazer com teto de passos e de memória. O estado é pequeno; o que pesa é a máscara, que vai
// compactada e é compartilhada entre os passos em que ela não mudou.

export const PASSOS_MAX = 20;
export const BYTES_MAX = 12 * 1024 * 1024;

export interface Passo<E> {
  estado: E;
  /** Máscara compactada (null = nada pintado). Mesma referência = mesma máscara. */
  mascara: Uint8Array | null;
}

export interface Historico<E> {
  passado: Passo<E>[];
  atual: Passo<E>;
  futuro: Passo<E>[];
}

export const novoHistorico = <E>(atual: Passo<E>): Historico<E> => ({ passado: [], atual, futuro: [] });

export function bytesDoHistorico<E>(h: Historico<E>): number {
  const unicas = new Set([...h.passado, h.atual, ...h.futuro].map((p) => p.mascara).filter((m) => m !== null));
  let t = 0;
  for (const m of unicas) t += m.byteLength;
  return t;
}

/** Registra um passo novo: apaga o "refazer" e descarta os mais antigos quando passa do teto. */
export function registrar<E>(h: Historico<E>, passo: Passo<E>, o: { passos?: number; bytes?: number } = {}): Historico<E> {
  const novo: Historico<E> = { passado: [...h.passado, h.atual].slice(-(o.passos ?? PASSOS_MAX)), atual: passo, futuro: [] };
  while (novo.passado.length > 1 && bytesDoHistorico(novo) > (o.bytes ?? BYTES_MAX)) novo.passado.shift();
  return novo;
}

export function desfazer<E>(h: Historico<E>): Historico<E> {
  const anterior = h.passado.at(-1);
  return anterior ? { passado: h.passado.slice(0, -1), atual: anterior, futuro: [h.atual, ...h.futuro] } : h;
}

export function refazer<E>(h: Historico<E>): Historico<E> {
  const [proximo, ...resto] = h.futuro;
  return proximo ? { passado: [...h.passado, h.atual], atual: proximo, futuro: resto } : h;
}

export function bytesIguais(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}
