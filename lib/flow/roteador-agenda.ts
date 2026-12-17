// Prioridade do roteador do WhatsApp entre a AGENDA e a EDIÇÃO do post (arte ou legenda em aprovação).
// Puro (sem servidor): usado pelo pipeline e pelos testes.
//
// Com um post em andamento, frase de EDIÇÃO de texto ("coloque que os horários da semana estão
// disponíveis no link da bio", "coloque no texto…", "fala sobre…") vai SEMPRE para o editor do post,
// mesmo citando "horário(s)": só um comando INEQUÍVOCO de agenda ("minha agenda", "horários de
// amanhã", "agendar a Lorena às 15h", "cancelar horário") interrompe o post.

import { normalizeText } from "@/lib/design/copy";

/** Palavras de abertura que não mudam o sentido ("Chat,", "por favor", "amiga"). */
const ABERTURA = String.raw`^(?:(?:chat|chate|fala chat|oi|ola|ei|amiga|emily|por favor|pf|pfv|entao|ai|e|agora|tambem|so|ah)\s+)*`;
/** Verbos de edição de texto no começo da frase ("coloque…", "pode colocar…", "escreve…"). */
const VERBO_EDICAO = new RegExp(
  `${ABERTURA}(?:(?:pode|podes|consegue|quero que|queria que|preciso que|tem como)\\s+)?` +
    "(?:coloc\\w*|bot[ae]r?|poe|por|escrev\\w*|reescrev\\w*|fal[ae]r? (?:mais )?sobre|fala que|fale que|muda\\w*|mude|troc\\w*|tir[ae]r?|tira|acrescent\\w*|adicion\\w*|inclu\\w*|deix[ae]r?|alter\\w*|corrig\\w*|ajust\\w*|melhor\\w*|cit[ae]r?|mencion\\w*|avis[ae]r?|destac\\w*|substitu\\w*|apag\\w*|remov\\w*)\\b",
);
/** Alvos de texto do post citados em qualquer ponto ("no texto", "na legenda", "link da bio"). */
const ALVO_DE_TEXTO = /\b(no texto|do texto|o texto|na legenda|da legenda|a legenda|na arte|da arte|no post|do post|na frase|no titulo|no subtitulo|link da (minha )?bio|link na bio|na (minha )?bio|disponive(l|is) no link)\b/;

/**
 * Comando INEQUÍVOCO de agenda (o único que interrompe um post em andamento): consulta da própria
 * agenda, horários de um dia, agendar/cancelar/remarcar alguém com hora, cancelar/desmarcar horário.
 */
export function comandoInequivocoDeAgenda(texto: string): boolean {
  const t = normalizeText(texto);
  if (!t) return false;
  if (/\b(minha agenda|agenda de (hoje|amanha)|agenda da semana|o que (eu )?tenho (hoje|amanha|na|no)|como (esta|ta) (minha|a) agenda|meus atendimentos)\b/.test(t)) return true;
  if (/^(quais )?(os )?horarios (livres )?(de|para|pra) (hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(t)) return true;
  if (/\b(cancela|cancelar|cancele|desmarca|desmarcar|desmarque|remarca|remarcar|remarque)\b.{0,30}\b(horario|atendimento|agendamento|cliente|as \d|\d{1,2}h)\b/.test(t)) return true;
  // Agendar/encaixar alguém COM hora ("agendar a Lorena às 15h", "marca a Helena amanhã 14:30").
  if (/^(agend\w*|marc\w*|encaix\w*)\b/.test(t.replace(new RegExp(ABERTURA), "")) && /\b(as )?\d{1,2}(h|:\d{2}| horas?)\b|\bas \d{1,2}\b/.test(t)) return true;
  return false;
}

/** Frase de edição do texto do post (verbo de edição no começo ou alvo de texto citado). */
export function pedidoDeEdicaoDeTexto(texto: string): boolean {
  const t = normalizeText(texto);
  if (!t) return false;
  return VERBO_EDICAO.test(t) || ALVO_DE_TEXTO.test(t);
}

/**
 * A mensagem deve PULAR a agenda e ir para o editor do post? Só com post/legenda em andamento,
 * frase de edição de texto e nenhum comando inequívoco de agenda.
 */
export function edicaoDoPostAntesDaAgenda(texto: string, postEmAndamento: boolean): boolean {
  return postEmAndamento && pedidoDeEdicaoDeTexto(texto) && !comandoInequivocoDeAgenda(texto);
}
