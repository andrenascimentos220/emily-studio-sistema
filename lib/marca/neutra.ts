// Fallbacks NEUTROS (white-label). Quando um dado da marca ainda não foi preenchido no painel,
// a vitrine, o metadata e o app instalável (PWA) usam estes textos — nunca o nome, a cidade, o
// WhatsApp ou a cor de um estúdio específico. Os dados reais vêm sempre do Kit da marca e da
// configuração da vitrine.

export const MARCA_NEUTRA = {
  /** Nome exibido quando o Kit da marca ainda não tem nome. */
  nome: "Estúdio de beleza",
  /** Nome curto do app instalado na tela inicial (o painel). */
  nomeApp: "Meu estúdio",
  /** Descrição genérica para buscadores e prévias de link. */
  descricao: "Procedimentos, cursos e agendamento online.",
} as const;

/** Descrição da vitrine para prévias de link: texto do topo → cidade → genérica. */
export function descricaoVitrine(topoTexto?: string | null, cidade?: string | null): string {
  const texto = topoTexto?.trim();
  if (texto) return texto;
  const local = cidade?.trim();
  return local ? `Procedimentos, cursos e agendamento online em ${local}.` : MARCA_NEUTRA.descricao;
}
