// Story/post de "Agenda Aberta": o que a dona pediu (puro, testável, sem servidor).
//  - Pedido de ARTE com horários livres ("cria um story com meus horários livres de amanhã",
//    "faz um story de agenda aberta da semana", "arte com as vagas de sexta") → gerador de arte.
//  - Consulta pura de agenda ("quais meus horários de amanhã?") NÃO casa aqui: segue para a Agenda.
//  - Edições antes da aprovação ("tira sábado", "tira o horário das 18h", "muda a foto de fundo",
//    "deixa mais claro", "faz no formato do feed").
// Só LÊ datas e horas com as funções da agenda (lib/agenda/intencao): nenhuma regra dela muda.

import { lerDia, lerHora, normAgenda } from "@/lib/agenda/intencao";

export type FormatoAgendaAberta = "story" | "feed";
export type FundoAgendaAberta = "claro" | "escuro" | "foto";

export interface PedidoAgendaAberta {
  formato: FormatoAgendaAberta;
  /** Um dia (YYYY-MM-DD) ou os próximos dias com atendimento. */
  periodo: { tipo: "dia"; dia: string } | { tipo: "proximos"; inicio: string };
  /** Fundo pedido já no pedido ("com fundo escuro", "com a minha foto"). */
  fundo?: FundoAgendaAberta;
}

/** Peça visual pedida (verbo de criação + suporte). */
const PECA = /\b(story|stories|storie|stori|post|postagem|arte|artes|imagem|card|banner|flyer|feed|publicacao)\b/;
const CRIAR = /\b(cria|criar|crie|faz|faca|fazer|faze|monta|montar|monte|gera|gerar|gere|prepara|preparar|prepare|quero|queria|preciso|manda|mande|desenha|bota|posta|postar|divulga\w*)\b/;
/** Assunto: horários livres / vagas / agenda aberta. */
const ASSUNTO =
  /\b(agendas? abertas?|horarios? (livres?|vagos?|disponive(l|is)|em aberto)|vagas?( livres?| disponive(l|is))?|meus horarios|horarios da (semana|agenda)|horarios de (hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)|horarios? que (tenho|tem|sobr\w*)|encaixes?)\b/;
/** Assuntos de curso: "vagas para o curso" é outro post (o Kit normal cuida). */
const CURSO = /\b(curso|cursos|turma|turmas|formacao|workshop|aula|aulas|mentoria|masterclass|treinamento)\b/;

/** É pedido de ARTE de agenda aberta? (null = não é; consulta pura de agenda nunca casa) */
export function lerPedidoAgendaAberta(texto: string, hoje: string): PedidoAgendaAberta | null {
  const n = normAgenda(texto);
  if (!n || CURSO.test(n)) return null;
  const temPeca = PECA.test(n);
  const temAssunto = ASSUNTO.test(n);
  // "story de agenda aberta" já basta; "arte com as vagas de sexta" precisa da peça + assunto.
  const pedidoClaro = temPeca && temAssunto && (CRIAR.test(n) || /^(story|stories|arte|post)\b/.test(n) || /\bagendas? abertas?\b/.test(n));
  if (!pedidoClaro) return null;

  const formato: FormatoAgendaAberta = /\b(feed|post|postagem|publicacao|quadrad\w*|4 ?(x|por) ?5)\b/.test(n) && !/\b(story|stories|storie|stori)\b/.test(n) ? "feed" : "story";
  const semana = /\b(semana|proximos dias|esses dias|estes dias|da agenda)\b/.test(n);
  const d = semana ? null : lerDia(n, hoje);
  return {
    formato,
    periodo: d ? { tipo: "dia", dia: d.dia } : { tipo: "proximos", inicio: hoje },
    ...(fundoCitado(n) ? { fundo: fundoCitado(n)! } : {}),
  };
}

function fundoCitado(n: string): FundoAgendaAberta | null {
  if (/\b(minha foto|essa foto|esta foto|foto do estudio|foto de fundo|com foto|com uma foto|com a foto)\b/.test(n)) return "foto";
  if (/\b(fundo|mais)\s+(escuro|preto|dark)\b|\bescur[oa]\b/.test(n)) return "escuro";
  if (/\b(fundo|mais)\s+(claro|branco|clarinho|limpo|liso)\b|\bmais clar[oa]\b|\bclarear\b/.test(n)) return "claro";
  return null;
}

export type EdicaoAgendaAberta =
  | { tipo: "tirarDia"; dia: string }
  | { tipo: "tirarHora"; hora: string; dia?: string }
  | { tipo: "tom"; tom: "claro" | "escuro" }
  | { tipo: "foto"; ligar: boolean }
  | { tipo: "trocarFoto" }
  | { tipo: "formato"; formato: FormatoAgendaAberta };

const SEMANA: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

/** O dia da ARTE citado no trecho: pelo nome da semana ("sábado" = o sábado que está na arte) ou pela data. */
function diaCitadoNaArte(trecho: string, hoje: string, dias: readonly string[]): string | undefined {
  const semana = /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.exec(trecho);
  if (semana) return dias.find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === SEMANA[semana[1]]);
  const d = lerDia(trecho, hoje);
  return d && dias.includes(d.dia) ? d.dia : undefined;
}

const TIRAR = /\b(tira|tirar|tire|remove|remover|remova|apaga|apagar|apague|exclui|excluir|exclua|sem o|sem a|sem)\b/;

/**
 * Ajustes da arte de agenda aberta em aprovação. `dias` = os dias que estão na arte (para "tira
 * sábado" achar o sábado certo). Lista vazia = a frase não é um ajuste desta arte.
 */
export function lerEdicoesAgendaAberta(texto: string, hoje: string, dias: readonly string[]): EdicaoAgendaAberta[] {
  const n = normAgenda(texto);
  if (!n) return [];
  const edicoes: EdicaoAgendaAberta[] = [];

  if (/\b(muda|mudar|mude|troca|trocar|troque|outra|outro)\b.*\bfoto\b|\bfoto\b.*\b(outra|diferente)\b/.test(n)) edicoes.push({ tipo: "trocarFoto" });
  else if (/\b(sem foto|sem a foto|tira a foto|tirar a foto|tire a foto|remove a foto|fundo liso|so cor|so a cor)\b/.test(n)) edicoes.push({ tipo: "foto", ligar: false });
  else if (/\b(com foto|com a foto|com uma foto|usa (a|uma|minha) foto|coloca (a|uma|minha) foto|bota (a|uma) foto|foto de fundo|foto do estudio)\b/.test(n)) edicoes.push({ tipo: "foto", ligar: true });
  const tom = fundoCitado(n);
  if (tom === "claro" || tom === "escuro") edicoes.push({ tipo: "tom", tom });
  if (/\b(formato|para o|pro|no|em)\s+(do\s+)?feed\b|\bvira post\b/.test(n)) edicoes.push({ tipo: "formato", formato: "feed" });
  else if (/\b(formato|para o|pro|no|em)\s+(de\s+|do\s+)?(story|stories|storie)\b/.test(n)) edicoes.push({ tipo: "formato", formato: "story" });

  if (TIRAR.test(n)) {
    // Cada trecho depois de "tira" pode ter dia e/ou hora ("tira sábado e o das 18h de sexta").
    const trechos = n.split(/\b(?:e|tambem|alem disso)\b/).map((s) => s.trim()).filter(Boolean);
    let diaAnterior: string | undefined;
    for (const trecho of trechos) {
      const h = lerHora(trecho.replace(/\b(dia \d{1,2}|\d{1,2}\/\d{1,2})\b/g, " "));
      const diaDaArte = diaCitadoNaArte(trecho, hoje, dias);
      if (h && /\b(as|das|da|o|horario|\d{1,2}h|\d{1,2}:\d{2})\b/.test(trecho)) {
        edicoes.push({ tipo: "tirarHora", hora: h.hora, ...(diaDaArte ? { dia: diaDaArte } : {}) });
        diaAnterior = diaDaArte;
      } else if (diaDaArte) {
        edicoes.push({ tipo: "tirarDia", dia: diaDaArte });
      } else if (diaAnterior && h) {
        edicoes.push({ tipo: "tirarHora", hora: h.hora, dia: diaAnterior });
      }
    }
  }
  return edicoes;
}
