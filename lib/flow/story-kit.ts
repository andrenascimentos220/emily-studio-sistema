// Kit rápido de STORY (arte 9:16 aprovada): story não tem legenda de feed nem bloco de hashtags.
// Em vez do textão, a cliente recebe 1 frase curta para o adesivo de link / chamada e, quando o
// tema pede, 1 ideia curta de enquete ou caixinha de perguntas para engajar. Determinístico
// (sem GPT): rápido, sem inventar preço, data ou condição que a cliente não disse.

import { normalizeText } from "@/lib/design/copy";

export interface TemaDoStory {
  texto_destaque?: string;
  acao_promocional?: string;
  servicos?: string[];
  selo?: string;
}

export interface KitDeStory {
  /** Frase curta do adesivo de link / chamada (≤ 32 caracteres). */
  chamada: string;
  /** Ideia de enquete ou caixinha (ou null quando não faz sentido para o tema). */
  engajamento: { tipo: "enquete" | "caixinha"; texto: string; opcoes?: [string, string] } | null;
}

const CURSO = /\b(curso|cursos|turma|turmas|formacao|workshop|aula|aulas|mentoria|capacitacao|treinamento|masterclass|vagas?)\b/;
const AGENDA = /\b(agenda|agendas|horario|horarios|agendamento|agende|marque|marcar)\b/;
const OFERTA = /\b(promo\w*|desconto|off|black|liquida\w*|oferta|combo|pacote)\b|\d+\s*%|r\$/;

const CHAMADAS = {
  curso: ["Garanta sua vaga aqui 👇", "Quero minha vaga 👇", "Vagas pelo link 👇"],
  agenda: ["Agende pelo link 👇", "Reserve seu horário 👇", "Me chama no WhatsApp 💬"],
  oferta: ["Garanta o seu aqui 👇", "Me chama no WhatsApp 💬", "Aproveite pelo link 👇"],
  geral: ["Me chama no WhatsApp 💬", "Agende pelo link 👇", "Fale comigo aqui 💬"],
} as const;

const curto = (s: string, max = 22) => {
  const limpo = s.trim().replace(/\s+/g, " ");
  return limpo.length <= max ? limpo : `${limpo.slice(0, max - 1).trimEnd()}…`;
};

/** Kit do story para o tema do post; `variante` roda as frases ("escreve outra" = a próxima). */
export function kitDeStory(tema: TemaDoStory, variante = 0): KitDeStory {
  const texto = normalizeText([tema.texto_destaque, tema.acao_promocional, tema.selo, ...(tema.servicos ?? [])].filter(Boolean).join(" "));
  const tipo = CURSO.test(texto) ? "curso" : AGENDA.test(texto) ? "agenda" : OFERTA.test(texto) ? "oferta" : "geral";
  const lista = CHAMADAS[tipo];
  const chamada = lista[((Math.trunc(variante) % lista.length) + lista.length) % lista.length];
  const servicos = (tema.servicos ?? []).map((s) => s.trim()).filter(Boolean);

  let engajamento: KitDeStory["engajamento"] = null;
  if (tipo === "curso") {
    engajamento = { tipo: "caixinha", texto: "Qual sua maior dúvida sobre o curso?" };
  } else if (servicos.length >= 2) {
    engajamento = { tipo: "enquete", texto: "Qual você faria primeiro?", opcoes: [curto(servicos[0]), curto(servicos[1])] };
  } else if (servicos.length === 1) {
    engajamento = variante % 2
      ? { tipo: "caixinha", texto: `Me pergunte sobre ${servicos[0].toLowerCase()}` }
      : { tipo: "enquete", texto: `Já fez ${servicos[0].toLowerCase()}?`, opcoes: ["Já fiz 😍", "Quero fazer!"] };
  }
  return { chamada, engajamento };
}

/** Texto do kit para o WhatsApp (curto, sem hashtags, sem legenda de feed). */
export function textoDoKitDeStory(kit: KitDeStory): string {
  const linhas = [`🔗 *Adesivo de link / chamada:* ${kit.chamada}`];
  if (kit.engajamento?.tipo === "enquete") {
    linhas.push(`📊 *Enquete:* ${kit.engajamento.texto}${kit.engajamento.opcoes ? ` (${kit.engajamento.opcoes.join(" / ")})` : ""}`);
  } else if (kit.engajamento) {
    linhas.push(`💬 *Caixinha de perguntas:* ${kit.engajamento.texto}`);
  }
  return linhas.join("\n");
}
