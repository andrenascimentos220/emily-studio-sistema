// O que pode ir para o log do servidor. Mensagens do WhatsApp e comandos de agenda trazem nome,
// telefone e às vezes a saúde da cliente: no log fica só o tamanho. WHATSAPP_LOG_BODY=1 mostra o
// conteúdo para uma depuração pontual.

export function conteudo(valor: unknown, env: Record<string, string | undefined> = process.env): string {
  const texto = typeof valor === "string" ? valor : (JSON.stringify(valor) ?? String(valor));
  return env.WHATSAPP_LOG_BODY === "1" ? texto : `[${texto.length} caracteres]`;
}

/** Deixa só o final dos telefones em textos técnicos (ex.: resposta de erro da Meta). */
export function semNumeros(texto: string): string {
  return texto.replace(/\d{10,15}/g, (t) => `…${t.slice(-4)}`);
}

/** Esconde o telefone no caminho das fotos recebidas (fotos-clientes/<telefone>/…). */
export function semTelefone(url: string | null | undefined): string {
  return String(url ?? "").replace(/\d{10,15}(?=\/)/g, (t) => `…${t.slice(-4)}`);
}
