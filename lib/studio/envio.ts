// Envio de fotos do painel (navegador). Resolve dois problemas reais do celular:
//  - a Vercel recusa corpo acima de 4,5 MB antes de chegar na rota, e uma foto de iPhone passa disso:
//    a imagem é reduzida no aparelho antes de subir;
//  - sem internet, o fetch rejeita com "Load failed"/"Failed to fetch": vira uma frase em português.

/** Folga sob o limite de 4,5 MB da Vercel (o formulário acrescenta cabeçalhos). */
export const LIMITE_ENVIO_BYTES = 4 * 1024 * 1024;

export const SEM_CONEXAO = "Sem conexão com a internet. Confira o sinal e tente de novo.";

/** Frase para a tela a partir de qualquer erro (o texto técnico do navegador nunca aparece). */
export function mensagemDeErro(e: unknown, padrao: string): string {
  if (e instanceof TypeError) return SEM_CONEXAO;
  if (e instanceof SyntaxError) return padrao;
  return e instanceof Error && e.message ? e.message : padrao;
}

/** Lê a resposta de uma rota do painel; lança um erro já em português quando ela falha. */
export async function lerResposta<T>(r: Response, padrao: string): Promise<T> {
  const j = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
  if (r.ok && j) return j;
  if (j?.error) throw new Error(j.error);
  if (r.status === 413) throw new Error("O arquivo é grande demais para enviar. Use uma versão menor.");
  if (r.status === 401) throw new Error("Sua sessão expirou. Entre de novo no painel.");
  throw new Error(padrao);
}

/** Medidas que cabem em `lado` sem ampliar. */
export function caberEm(w: number, h: number, lado: number): { w: number; h: number } {
  const escala = Math.min(1, lado / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * escala)), h: Math.max(1, Math.round(h * escala)) };
}

/**
 * Reduz a imagem no aparelho quando ela passa de `limite`. PNG com `transparencia` continua PNG;
 * o resto vira JPEG. Formato que o navegador não abre segue como está (o servidor explica o motivo).
 */
export async function prepararImagem(arquivo: File, o: { lado?: number; limite?: number; transparencia?: boolean } = {}): Promise<File> {
  const limite = o.limite ?? LIMITE_ENVIO_BYTES;
  if (arquivo.size <= limite || !arquivo.type.startsWith("image/") || arquivo.type === "image/svg+xml") return arquivo;
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return arquivo;
  try {
    const png = Boolean(o.transparencia) && arquivo.type === "image/png";
    let lado = o.lado ?? 2400;
    for (let i = 0; i < 4; i++, lado = Math.round(lado * 0.7)) {
      const { w, h } = caberEm(bitmap.width, bitmap.height, lado);
      const tela = document.createElement("canvas");
      tela.width = w;
      tela.height = h;
      const ctx = tela.getContext("2d");
      if (!ctx) return arquivo;
      if (!png) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(bitmap, 0, 0, w, h);
      const tipo = png ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, tipo, 0.9));
      tela.width = tela.height = 0; // o Safari só devolve a memória do canvas assim
      if (blob && blob.size <= limite) return new File([blob], arquivo.name.replace(/\.\w+$/, png ? ".png" : ".jpg"), { type: tipo });
    }
    return arquivo;
  } finally {
    bitmap.close();
  }
}
