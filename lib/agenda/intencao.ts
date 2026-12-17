// Agenda pelo WhatsApp: leitura DETERMINÍSTICA dos pedidos (funções puras, testáveis sem banco
// nem GPT). A ordem de prioridade é a blindagem "Agenda ≠ Post":
//   1. sinal claro de post/arte/legenda/promoção  → nunca é agenda (segue o fluxo de posts);
//   2. comando de agenda reconhecido               → agenda (consulta, marcar, concluir, cancelar, bloquear);
//   3. palavras de agenda sem comando claro        → "dúvida" (o classificador leve decide);
//   4. o resto                                     → fluxo normal do bot.
// Datas e horas no fuso do estúdio (America/Bahia = -03:00, o mesmo de lib/studio/format).

import { hojeISO, somarDias } from "@/lib/studio/format";
import { diaDaSemana } from "@/lib/studio/horarios";
import { nomeBonito } from "@/lib/studio/texto-pt";
import type { HorariosConfig } from "@/lib/studio/types";

export type Periodo = "manha" | "tarde" | "noite" | "dia";

export type ComandoAgenda =
  | { tipo: "consultar"; dia: string }
  | { tipo: "semana"; dia: string }
  | { tipo: "livres"; dia: string; resto: string }
  | { tipo: "agendar"; dia?: string; hora?: string; resto: string; /** texto original (acentos e maiúsculas do nome) */ texto?: string }
  | { tipo: "remarcar"; dia?: string; hora?: string; resto: string; texto?: string; /** botão 🔄 Remarcar: o agendamento exato */ id?: string }
  | { tipo: "concluir"; dia?: string; hora?: string; resto: string }
  | { tipo: "cancelar"; dia?: string; hora?: string; resto: string }
  | { tipo: "bloquear"; dia?: string; de?: string; ate?: string; periodo?: Periodo }
  | { tipo: "desbloquear"; dia?: string };

export type TipoComando = ComandoAgenda["tipo"];

/** Vocativos e muletas do começo da fala ("Chat, marca…", "Fala chat…", "Oi Emily, …"). */
const VOCATIVO = /^(?:(?:fala|oi|ola|ei|eai|e ai|opa|alo|chat|chate|chati|chatt|chatbot|xat|xate|bot|robo|robozinho|assistente|amiga|amigo|emily|por favor|entao|olha|escuta|ah|hum|ok|okay)\s+)+/;

const NUMEROS: [string, number][] = [
  ["vinte e tres", 23], ["vinte e duas", 22], ["vinte e dois", 22], ["vinte e uma", 21], ["vinte e um", 21], ["vinte", 20],
  ["dezenove", 19], ["dezoito", 18], ["dezessete", 17], ["dezesseis", 16], ["quinze", 15], ["quatorze", 14], ["catorze", 14], ["treze", 13],
  ["doze", 12], ["onze", 11], ["dez", 10], ["nove", 9], ["oito", 8], ["sete", 7], ["seis", 6], ["cinco", 5], ["quatro", 4], ["tres", 3],
  ["duas", 2], ["dois", 2], ["uma", 1], ["um", 1],
];
const NUM_RE = NUMEROS.map(([w]) => w).join("|");
const valorFalado = (w: string) => String(NUMEROS.find(([x]) => x === w)?.[1] ?? w);
const NUM_ANTES_DE_HORA = new RegExp(`\\b(${NUM_RE})(?=\\s+(?:horas?|hrs?|da manha|da tarde|da noite|de manha|de tarde|de noite|e meia|e quinze|e trinta|em ponto)\\b)`, "g");
const NUM_APOS_PREP = new RegExp(`\\b(as|pras|para as|pra|ate as|das|a partir das|depois das|antes das)\\s+(${NUM_RE})\\b`, "g");

/** "cinco da tarde" → "5 da tarde", "às duas" → "às 2", "nove horas" → "9 horas" (só em contexto de hora). */
export function numerosFalados(n: string): string {
  return n
    .replace(NUM_ANTES_DE_HORA, (w) => valorFalado(w))
    .replace(NUM_APOS_PREP, (_m, p: string, w: string) => `${p} ${valorFalado(w)}`)
    .replace(/\b(\d{1,2}) e (quinze|trinta)\b/g, (_m, h: string, w: string) => `${h}:${w === "quinze" ? "15" : "30"}`);
}

/** minúsculas, sem acentos, sem pontuação (mantém ":" e "/" de horas e datas), sem saudações nem vocativos. */
export function normAgenda(s: string): string {
  const n = s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}:/]+/gu, " ")
    .replace(/\b(bom dia|boa tarde|boa noite)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return numerosFalados(n.replace(VOCATIVO, "")).trim();
}

// ---------------------------------------------------------------------------
// Datas e horas
// ---------------------------------------------------------------------------

const SEMANA: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const pad = (n: number) => String(n).padStart(2, "0");

function dataValida(ano: number, mes: number, dia: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCMonth() === mes - 1 ? `${ano}-${pad(mes)}-${pad(dia)}` : null;
}

/** Dia citado ("hoje", "amanhã", "quinta", "dia 27", "27/11") → YYYY-MM-DD, com o trecho achado. */
export function lerDia(n: string, hoje = hojeISO()): { dia: string; trecho: string } | null {
  let m = /\bdepois de amanha\b/.exec(n);
  if (m) return { dia: somarDias(hoje, 2), trecho: m[0] };
  m = /\bamanha\b/.exec(n);
  if (m) return { dia: somarDias(hoje, 1), trecho: m[0] };
  m = /\b(hoje|hj)\b/.exec(n);
  if (m) return { dia: hoje, trecho: m[0] };
  m = /\b(?:(?:na|no|nessa|nesta|essa|esta|proxima|proximo)\s+)?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:\s+feira)?(\s+que vem)?\b/.exec(n);
  if (m) {
    let diff = (SEMANA[m[1]] - diaDaSemana(hoje) + 7) % 7;
    if (diff === 0 && (m[2] || /proxim/.test(m[0]))) diff = 7;
    return { dia: somarDias(hoje, diff), trecho: m[0] };
  }
  const [ano, mes, diaHoje] = hoje.split("-").map(Number);
  m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(n);
  if (m) {
    const a = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : ano;
    let d = dataValida(a, Number(m[2]), Number(m[1]));
    if (d && !m[3] && d < hoje) d = dataValida(a + 1, Number(m[2]), Number(m[1]));
    if (d) return { dia: d, trecho: m[0] };
  }
  m = new RegExp(`\\bdia (\\d{1,2})(?: de (${MESES.join("|")}))?\\b`).exec(n);
  if (m) {
    const d = Number(m[1]);
    if (m[2]) {
      const mm = MESES.indexOf(m[2]) + 1;
      let r = dataValida(ano, mm, d);
      if (r && r < hoje) r = dataValida(ano + 1, mm, d);
      if (r) return { dia: r, trecho: m[0] };
    } else {
      const r = d >= diaHoje ? dataValida(ano, mes, d) : mes === 12 ? dataValida(ano + 1, 1, d) : dataValida(ano, mes + 1, d);
      if (r) return { dia: r, trecho: m[0] };
    }
  }
  return null;
}

const HORA = String.raw`(\d{1,2})(?:\s?(?::|h)\s?(\d{2})?)?(?:\s?(?:horas?|hrs?)\b)?`;

/** Converte "14", "14:30", "2" + "da tarde" em "HH:MM" (horário de estúdio: "às 2" = 14:00). */
function paraHHMM(h: number, m: number, sufixo: string): string | null {
  if (h > 23 || m > 59) return null;
  if (/tarde|noite/.test(sufixo) && h < 12) h += 12;
  else if (!/manha/.test(sufixo) && h >= 1 && h < 8) h += 12;
  return `${pad(h)}:${pad(m)}`;
}

/** Faixa citada ("das 14h às 18h", "de 9 até 12", "entre 13h e 15h"). */
export function lerFaixa(n: string): { de: string; ate: string; trecho: string } | null {
  const m = new RegExp(`\\b(?:das|de|entre)\\s+${HORA}\\s+(?:as|ate|a|e)\\s+${HORA}(\\s+da (?:manha|tarde|noite))?`).exec(n);
  if (!m) return null;
  const suf = m[5] ?? "";
  const de = paraHHMM(Number(m[1]), Number(m[2] ?? 0), suf);
  const ate = paraHHMM(Number(m[3]), Number(m[4] ?? 0), suf);
  if (!de || !ate || ate <= de) return null;
  return { de, ate, trecho: m[0] };
}

/**
 * Horário citado, inclusive falado em áudio: "14h", "14:30", "14h30", "17 horas", "às 17", "às 5" (= 17:00),
 * "5 horas da tarde", "2 da tarde", "9 da manhã", "nove horas", "meio-dia", "meio-dia e meia", "duas e meia".
 */
export function lerHora(n: string): { hora: string; trecho: string } | null {
  const meio = /\bmeio dia(?: e (meia|quinze|\d{2}))?\b/.exec(n);
  const almoco = /\b(depois|apos|logo depois) do almoco\b/.exec(n);
  if (almoco) return { hora: "13:00", trecho: almoco[0] };
  if (meio) return { hora: `12:${meio[1] === "meia" ? "30" : meio[1] === "quinze" ? "15" : (meio[1] ?? "00")}`, trecho: meio[0] };
  const re = /\b(?:(as|a|pras|para as|pra|ate as|a partir das|depois das|antes das|por volta das)\s+)?(\d{1,2})(?:\s?(:|h)\s?(\d{2})?)?(\s?(?:horas?|hrs?))?(?:\s+e\s+(meia))?(\s+horas?)?(\s+(?:da|de) (?:manha|tarde|noite))?(\s+em ponto)?\b/g;
  for (let m = re.exec(n); m; m = re.exec(n)) {
    const [trecho, prep, hh, sep, mm, horas, meia, horas2, periodo] = m;
    // Só é hora com um indicador: preposição de hora, ":"/"h", "horas", "e meia" ou o período do dia.
    if (!prep && !sep && !horas && !meia && !horas2 && !periodo) continue;
    // "27/11" e "dia 27" são datas, não horas.
    const antes = n.slice(0, m.index);
    if (/\bdia\s*$/.test(antes) || /\/\s*$/.test(antes) || n[m.index + trecho.length] === "/") continue;
    const hora = paraHHMM(Number(hh), meia ? 30 : Number(mm || 0), periodo ?? "");
    if (hora) return { hora, trecho };
  }
  return null;
}

export function lerPeriodo(n: string): { periodo: Periodo; trecho: string } | null {
  let m = /\b(o dia (todo|inteiro)|dia (todo|inteiro)|todo o dia|o dia)\b/.exec(n);
  if (m) return { periodo: "dia", trecho: m[0] };
  m = /\b(de|pela|a|na|da|parte da) manha\b|\bmanha\b/.exec(n);
  if (m) return { periodo: "manha", trecho: m[0] };
  m = /\b(de|pela|a|na|da|parte da) tarde\b|\btarde\b/.exec(n);
  if (m) return { periodo: "tarde", trecho: m[0] };
  m = /\b(de|pela|a|na|da) noite\b|\bnoite\b/.exec(n);
  if (m) return { periodo: "noite", trecho: m[0] };
  return null;
}

/** Início e fim ("HH:MM") de um período no expediente do estúdio. */
export function faixaDoPeriodo(p: Periodo, cfg: Pick<HorariosConfig, "inicio" | "fim" | "almoco_inicio" | "almoco_fim">): { de: string; ate: string } {
  if (p === "manha") return { de: cfg.inicio, ate: cfg.almoco_inicio ?? "12:00" };
  if (p === "tarde") return { de: cfg.almoco_fim ?? "12:00", ate: cfg.fim };
  if (p === "noite") return { de: cfg.fim > "18:00" ? cfg.fim : "18:00", ate: "23:59" };
  return { de: "00:00", ate: "23:59" };
}

// ---------------------------------------------------------------------------
// Blindagem e comandos
// ---------------------------------------------------------------------------

/** Pedido de post, arte, legenda ou divulgação: NUNCA vira comando de agenda. */
const SINAL_POST =
  /\b(post|posts|postar|posta|postagem|arte|artes|story|stories|storie|legenda|feed|carrossel|reels?|divulga\w*|anuncio\w*|publica\w*|campanha|promo\w*|banner|flyer|panfleto|criativo|imagem|foto|fotos|instagram|insta)\b|agendas? abertas?|vagas? (limitadas|abertas)|ultimas vagas|poucas vagas|\bgarant[ae]\b|\baproveit\w*|agende (ja|seu|sua|o seu|a sua|agora|o|a)\b|link na bio|\bdesconto|%|\boff\b|\b(poster|cartaz|card|selo|layout|logo|logomarca|titulo|subtitulo|fonte|cores?|fundo|black friday|natal|dia das maes|dia dos namorados|kit)\b|\b(da|na|nossa|minha|sua|de) marca\b|\bbio\b|\b(no|do|o|ao|pro) texto\b|\bescrev\w*|\bfal[ae] (mais )?sobre\b/;

export function sinalDePost(text: string): boolean {
  return SINAL_POST.test(normAgenda(text));
}

const PEDIDO = String.raw`^(?:(?:por favor|pf|pfv|ai|entao|emily|amiga|me|voce|oi|ola|ei|e)\s+)*(?:(?:pode|podes|consegue|da pra|quero|queria|preciso|vou|vamos|tem como|favor)\s+)?(?:(?:me|por favor)\s+)?`;
const VERBO = (v: string) => new RegExp(`${PEDIDO}(?:${v})\\b`);

const V_CONCLUIR = VERBO("conclui|concluir|conclua|concluiu|finaliza|finalizar|finalize|fecha|fechar|feche|encerra|encerrar|encerre|da baixa|dar baixa|baixa|terminei|finalizei|encerrei");
const V_CANCELAR = VERBO("cancela|cancelar|cancele|desmarca|desmarcar|desmarque");
const V_BLOQUEAR = VERBO("bloqueia|bloquear|bloqueie|bloqueio|tranca|trancar|tranque|fecha|fechar|feche");
const V_DESBLOQUEAR = VERBO("desbloqueia|desbloquear|desbloqueie|libera|liberar|libere|reabre|reabrir");
const V_REMARCAR = VERBO("remarca|remarcar|remarque|reagenda|reagendar|reagende");
const V_AGENDAR = VERBO("marca|marque|marcar|agenda|agende|agendar|encaixa|encaixe|encaixar|reserva|reserve|reservar|coloca|coloque|colocar|bota|bote|botar|anota|anote|anotar");

/** Palavras que não são nome de cliente (sobra do pedido depois de tirar data, hora e serviço). */
const NAO_NOME = new Set(
  ("a o as os da do das dos de pra pro para com e em no na nos nas num numa um uma por favor pf pfv me ai la so que se ja ate " +
    // Verbos de ligação e vocabulário de post/legenda ("…estão disponíveis no link da bio" nunca vira "Estão Link Bio").
    "estao sao sera serao fica ficam ficou foi foram era eram ser estar link links bio site whatsapp zap perfil disponivel " +
    "horario horarios hora horas h atendimento atendimentos agendamento agendamentos cliente clientes clienta procedimento servico " +
    "hoje hj amanha depois feira semana manha tarde noite dia proximo proxima vem esse essa este esta isso isto tudo todos todas " +
    "ultimo ultima ultimos aquele aquela mesmo mesma meu minha meus minhas dela dele ela ele " +
    "marca marque marcar agenda agende agendar encaixa encaixe encaixar reserva reserve reservar coloca coloque colocar bota bote botar anota anote anotar " +
    "conclui concluir conclua concluiu finaliza finalizar finalize fecha fechar feche encerra encerrar encerre baixa dar terminei finalizei encerrei " +
    "cancela cancelar cancele desmarca desmarcar desmarque pode podes consegue quero queria preciso vou vamos tem como favor " +
    "pedido arte post legenda titulo logo cor cores fundo texto frase preco opcao versao alteracao mudanca ajuste foto " +
    "almoco cafe depois antes logo " +
    "remarca remarcar remarque reagenda reagendar reagende chat chate bot fala " +
    "bloqueia bloquear bloqueie bloqueio tranca trancar tranque desbloqueia desbloquear desbloqueie libera liberar libere reabre reabrir folga " +
    "livre livres vago vagos vaga vagas disponivel disponiveis sobrando aberto quais qual quanto quantos quantas tenho temos quem ver mostra " +
    "aprovado aprovada aprovar aprovo aprova ok okay sim nao gostei amei lindo linda perfeito show top valeu beleza certo isso " +
    "domingo segunda terca quarta quinta sexta sabado oi ola ei emily amiga voce entao obrigada obrigado").split(" "),
);

/** Nome da cliente que sobrou no pedido ("marca a Lorena Prado…" → "Lorena Prado"); "" se não há. */
export function nomeNoPedido(resto: string): string {
  return normAgenda(resto)
    .split(" ")
    .filter((w) => w && !NAO_NOME.has(w) && !/\d/.test(w) && w.length > 1)
    .slice(0, 3)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

function semTrechos(n: string, trechos: (string | undefined)[]): string {
  let r = ` ${n} `;
  for (const t of trechos) if (t) r = r.replace(t, " ");
  return r.replace(/\s+/g, " ").trim();
}

/** "marca da Emily", "marca nova", "marca registrada": o substantivo, não o verbo marcar. */
const MARCA_SUBSTANTIVO = /^(?:.*\s)?marca\s+(da|de|do|das|dos|nova|novas|propria|registrada|pessoal|d agua)\b/;
const V_COLOCAR = /^(?:\S+\s+){0,4}?(coloca|coloque|colocar|bota|bote|botar|anota|anote|anotar|reserva|reserve|reservar)\b/;
const VERBO_E_PESSOA = new RegExp(
  `${PEDIDO}(?:marca|marque|marcar|agenda|agende|agendar|encaixa|encaixe|encaixar|coloca|coloque|colocar|bota|bote|botar|anota|anote|anotar|reserva|reserve|reservar)\\s+(?:a cliente|o cliente|a|o|pra|para|pro)\\s+(\\S+)`,
);

/**
 * "marca o André…", "encaixa a Maria…": verbo de agendar + artigo + nome de pessoa (mesmo sem data,
 * hora ou procedimento). Para "coloca/bota" (comuns em ajuste de arte) o nome precisa vir com
 * maiúscula no texto original ("coloca a Lorena").
 */
export function pessoaAposVerbo(n: string, original: string): boolean {
  const m = VERBO_E_PESSOA.exec(n);
  if (!m || NAO_NOME.has(m[1]) || m[1].length < 3 || /\d/.test(m[1])) return false;
  if (!V_COLOCAR.test(n)) return true;
  return original.split(/[^\p{L}]+/u).some((w) => w && w[0] !== w[0].toLowerCase() && normAgenda(w) === m[1]);
}

/** Lê um comando de agenda (null = não é agenda, ou é pedido de post). */
export function lerComandoAgenda(text: string, hoje = hojeISO(), opts: { servicos?: readonly string[] } = {}): ComandoAgenda | null {
  const n = normAgenda(text);
  if (!n || SINAL_POST.test(n)) return null;
  const d = lerDia(n, hoje);
  const faixa = lerFaixa(n);
  const h = faixa ? null : lerHora(n);
  const resto = semTrechos(n, [d?.trecho, faixa?.trecho, h?.trecho]);
  const temNome = Boolean(nomeNoPedido(resto));
  const alvo = /\b(atendimento|horario|agendamento)\b/.test(n) || Boolean(h) || temNome;

  // "fecha a agenda sexta" / "fecha sexta de tarde" = bloquear; "fecha o atendimento da Lorena" = concluir.
  const fechaAgenda = /^(?:.*\s)?(fecha|fechar|feche)\s+(a\s+)?(agenda|o dia|a tarde|a manha|o horario|horario)\b/.test(n);
  const soFecha = /^(?:.*\s)?(fecha|fechar|feche)\b/.test(n) && !/\b(atendimento|da|do|das|dos)\b/.test(n);
  if (V_CONCLUIR.test(n) && !fechaAgenda && alvo && !soFecha) {
    return { tipo: "concluir", dia: d?.dia, hora: h?.hora, resto };
  }
  if (V_CANCELAR.test(n) && (alvo || d)) return { tipo: "cancelar", dia: d?.dia, hora: h?.hora, resto };
  if (V_DESBLOQUEAR.test(n) && (d || /\b(agenda|horario|bloqueio)\b/.test(n))) return { tipo: "desbloquear", dia: d?.dia };
  const folga = /\b(nao vou atender|nao vou trabalhar|nao atendo|vou folgar|folga|day off)\b/.test(n);
  if ((V_BLOQUEAR.test(n) && !temNome) || fechaAgenda || (folga && d)) {
    const p = lerPeriodo(semTrechos(n, [d?.trecho]));
    if (d || faixa || h || p) {
      if (faixa) return { tipo: "bloquear", dia: d?.dia, de: faixa.de, ate: faixa.ate };
      if (h) return { tipo: "bloquear", dia: d?.dia, de: h.hora };
      return { tipo: "bloquear", dia: d?.dia, periodo: p?.periodo ?? "dia" };
    }
    if (/\b(agenda|horario|dia)\b/.test(n)) return { tipo: "bloquear" };
  }
  const servicoCitado = (opts.servicos ?? []).some((s) => contemServico(n, s));
  // "agenda de hoje" / "agenda da semana" é consulta, não o verbo "agendar".
  const agendaConsulta = /^(?:.*\s)?agenda\s+(de|da|do|desta|dessa|pra|para|semana|hoje|amanha|hj)\b/.test(n) || /^(?:.*\s)?agenda$/.test(n);
  if (V_REMARCAR.test(n) && (d || h || temNome)) return { tipo: "remarcar", dia: d?.dia, hora: h?.hora, resto, texto: text };
  if (V_AGENDAR.test(n) && !agendaConsulta && !MARCA_SUBSTANTIVO.test(n) && (d || h || servicoCitado || /\bhorario\b/.test(n) || pessoaAposVerbo(n, text))) {
    return { tipo: "agendar", dia: d?.dia, hora: h?.hora, resto, texto: text };
  }
  // "horários disponíveis para dezembro" sem pergunta pode ser texto de post: só com "?" ou "livres".
  const pergunta = /\?/.test(text) || /\b(livres?|vagos?)\b/.test(n);
  const livres =
    (pergunta && /\b(horarios?|vagas?|hora)\b.*\b(livres?|vagos?|vagas?|disponive(l|is)|sobrando|em aberto|sobrou)\b/.test(n)) ||
    /\b(tem|tenho|quais|qual|que|quantos|quantas|ainda tem|sobrou|sobra)\b.*\b(horarios?|vagas?|encaixe)\b/.test(n) ||
    /\b(livre|livres)\b.*\b(hoje|amanha|semana|domingo|segunda|terca|quarta|quinta|sexta|sabado|dia)\b/.test(n);
  if (livres) return { tipo: "livres", dia: d?.dia ?? hoje, resto };
  const consulta =
    agendaConsulta ||
    /\b(minha agenda|a agenda|na agenda|meus atendimentos|meus agendamentos|minhas clientes de|minha semana|meu dia)\b/.test(n) ||
    /\b(o que|quem|quantas? clientes?|quantos atendimentos)\s+(eu\s+)?(tenho|temos|tem|atendo|vou atender)\b/.test(n) ||
    /\b(tenho|temos)\s+(alguem|cliente|clientes|atendimento|atendimentos|algum atendimento|algo marcado|horario marcado)\b/.test(n) ||
    /\b(quais|qual|quantos|quantas)\s+(sao\s+)?(os\s+|as\s+)?(meus\s+|minhas\s+)?(atendimentos|agendamentos|clientes)\b/.test(n);
  if (consulta) {
    if (/\bsemana\b/.test(n)) {
      const proxima = /\b(semana que vem|proxima semana)\b/.test(n);
      return { tipo: "semana", dia: proxima ? somarDias(hoje, ((8 - diaDaSemana(hoje)) % 7) || 7) : hoje };
    }
    return { tipo: "consultar", dia: d?.dia ?? hoje };
  }
  return null;
}

/** Classificador leve: "agenda" (comando claro), "post" (sinal de post), "duvida" (fala de agenda sem comando) ou "nenhum". */
export function classificarAgenda(text: string, hoje = hojeISO(), opts: { servicos?: readonly string[] } = {}): "agenda" | "post" | "duvida" | "nenhum" {
  const n = normAgenda(text);
  if (!n) return "nenhum";
  if (SINAL_POST.test(n)) return "post";
  if (lerComandoAgenda(text, hoje, opts)) return "agenda";
  // Verbo de agenda + pessoa, data ou hora em qualquer lugar da frase: dúvida (o classificador decide).
  if (pistasDeAgenda(text, hoje)) return "duvida";
  return /\b(agenda\w*|atendimento\w*|horarios?|vagas?|marcad[ao]s?|livres?|cancel\w*|desmarc\w*|conclu\w*|finaliz\w*|bloque\w*|folga\w*|encaix\w*|remarc\w*)\b/.test(n) ? "duvida" : "nenhum";
}

const VERBO_SOLTO = /\b(marca|marque|marcar|agenda|agende|agendar|encaixa|encaixe|encaixar|remarca|remarcar|desmarca|desmarcar|cancela|cancelar|conclui|concluir|finaliza|finalizar|bloqueia|bloquear|desbloqueia|desbloquear|reserva|reservar)\b/;

/**
 * Pistas fortes de agenda sem comando lido: verbo de agenda + (pessoa | data | hora), ou data/hora
 * junto de "cliente"/"atendimento". Nunca com sinal de post. Serve para chamar o classificador (ou
 * perguntar "agendamento ou post?") em vez de deixar cair em novo post.
 */
export function pistasDeAgenda(text: string, hoje = hojeISO()): boolean {
  const n = normAgenda(text);
  if (!n || SINAL_POST.test(n) || MARCA_SUBSTANTIVO.test(n)) return false;
  const tempo = Boolean(lerDia(n, hoje) || lerHora(n) || lerPeriodo(n));
  const pessoa = /\b(a|o|da|do|pra|pro|com a|com o)\s+[a-z]{3,}/.test(n) && nomeNoPedido(n).length > 0;
  return (VERBO_SOLTO.test(n) && (tempo || pessoa)) || (tempo && /\b(cliente|clientes|atendimento|atendimentos|horario|agendamento)\b/.test(n));
}

// ---------------------------------------------------------------------------
// Catálogo e clientes
// ---------------------------------------------------------------------------

const LIGA = new Set(["com", "de", "da", "do", "e", "the", "das", "dos"]);
const tokensDe = (s: string) => normAgenda(s).split(" ").filter((w) => w.length >= 3 && !LIGA.has(w));

function contemServico(n: string, nome: string): boolean {
  const palavras = new Set(n.split(" "));
  const t = tokensDe(nome);
  return t.length > 0 && t.every((w) => palavras.has(w));
}

export type Achado<T> = { tipo: "um"; item: T; tokens: string[] } | { tipo: "varios"; lista: T[] } | null;

/** Procedimento do catálogo citado no pedido ("brow" → Brow Lamination; "design" → pergunta qual). */
export function encontrarServico<T extends { nome: string }>(texto: string, servicos: readonly T[]): Achado<T> {
  const palavras = new Set(normAgenda(texto).split(" "));
  const notas = servicos.map((s) => {
    const t = tokensDe(s.nome);
    const achou = t.filter((w) => palavras.has(w));
    return { s, t, achou, cheio: t.length > 0 && achou.length === t.length };
  });
  const cheios = notas.filter((x) => x.cheio);
  if (cheios.length) {
    const max = Math.max(...cheios.map((x) => x.t.length));
    const top = cheios.filter((x) => x.t.length === max);
    return top.length === 1 ? { tipo: "um", item: top[0].s, tokens: top[0].t } : { tipo: "varios", lista: top.map((x) => x.s) };
  }
  const max = Math.max(0, ...notas.map((x) => x.achou.length));
  if (!max) return null;
  const top = notas.filter((x) => x.achou.length === max);
  return top.length === 1 ? { tipo: "um", item: top[0].s, tokens: top[0].achou } : { tipo: "varios", lista: top.map((x) => x.s) };
}

/** Clientes cujo nome contém todas as palavras citadas (início de palavra: "Lor" acha "Lorena"). */
export function encontrarClientes<T extends { nome: string }>(nome: string, clientes: readonly T[]): T[] {
  const busca = normAgenda(nome).split(" ").filter(Boolean);
  if (!busca.length) return [];
  return clientes.filter((c) => {
    const t = normAgenda(c.nome).split(" ");
    return busca.every((b) => t.some((w) => w.startsWith(b)));
  });
}

/** Tira do texto as palavras do serviço achado (para sobrar só o nome da cliente). */
export function semPalavras(texto: string, palavras: readonly string[]): string {
  const fora = new Set(palavras);
  return normAgenda(texto).split(" ").filter((w) => !fora.has(w)).join(" ");
}

// ---------------------------------------------------------------------------
// Conflitos, horários próximos e respostas curtas
// ---------------------------------------------------------------------------

export interface Intervalo {
  inicio: number; // ms
  fim: number;
}

export const sobrepoe = (a: Intervalo, b: Intervalo) => a.inicio < b.fim && a.fim > b.inicio;

/** Os `n` horários livres mais próximos do pedido (em ordem do dia). */
export function maisProximos(livres: readonly string[], hora: string, n = 3): string[] {
  const min = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  const alvo = min(hora);
  return [...livres].sort((a, b) => Math.abs(min(a) - alvo) - Math.abs(min(b) - alvo) || a.localeCompare(b)).slice(0, n).sort();
}

/** Resposta curta a uma confirmação pendente ("sim", "pode", "não", "deixa"). */
export function respostaSimNao(text: string, tipo: "agendar" | "cancelar" | "bloquear" | "remarcar"): "sim" | "nao" | null {
  const n = normAgenda(text).replace(/\b(por favor|pf|pfv|obrigada|obrigado)\b/g, "").replace(/\s+/g, " ").trim();
  if (!n) return null;
  if (/^(sim|s|isso|isso mesmo|confirma|confirmo|confirmar|confirmado|confirmada|pode|pode sim|pode confirmar|ok|okay|beleza|fechado|certo|claro|bora|manda|perfeito|sim pode|sim confirma|pode marcar|pode agendar|pode bloquear|bloqueia|sim bloqueia|marca|pode cancelar|sim cancela|cancela sim)$/.test(n)) {
    if (tipo !== "cancelar" && /cancel/.test(n)) return "nao";
    return "sim";
  }
  if (/^(nao|n|nao precisa|deixa|deixa pra la|esquece|manter|mantem|mantenha|melhor nao|nao marca|nao cancela|nao bloqueia|para|desiste|cancela|cancelar|nao quero)$/.test(n)) {
    if (tipo === "cancelar" && /^(cancela|cancelar)$/.test(n)) return "sim";
    return "nao";
  }
  return null;
}

/**
 * Resposta curta a uma pergunta do bot ("Que horário?" → "15h"; "Qual cliente?" → "Lorena"):
 * completa o comando guardado, com o que veio na resposta valendo mais.
 */
export function mesclarResposta(cmd: ComandoAgenda, resposta: string, hoje = hojeISO()): ComandoAgenda | null {
  const n = normAgenda(resposta);
  if (!n || SINAL_POST.test(n) || n.split(" ").length > 12) return null;
  const d = lerDia(n, hoje);
  const faixa = lerFaixa(n);
  const h = faixa ? null : lerHora(n);
  const resto = semTrechos(n, [d?.trecho, faixa?.trecho, h?.trecho]);
  // Resposta que não traz dia, hora, período nem nome ("obrigada", "aprovado"): não é para a agenda.
  if (!d && !faixa && !h && !lerPeriodo(n) && !nomeNoPedido(resto)) return null;
  switch (cmd.tipo) {
    case "agendar":
    case "remarcar":
      // O nome já dito vem antes (nomeNoPedido pega as primeiras palavras): a resposta só completa.
      return { ...cmd, dia: d?.dia ?? cmd.dia, hora: h?.hora ?? cmd.hora, resto: `${cmd.resto} ${resto}`.trim(), texto: `${cmd.texto ?? ""} ${resposta}`.trim() };
    case "concluir":
    case "cancelar":
      return { ...cmd, dia: d?.dia ?? cmd.dia, hora: h?.hora ?? cmd.hora, resto: `${resto} ${cmd.resto}`.trim() };
    case "bloquear": {
      const p = lerPeriodo(semTrechos(n, [d?.trecho]));
      if (faixa) return { tipo: "bloquear", dia: d?.dia ?? cmd.dia, de: faixa.de, ate: faixa.ate };
      if (h) return { tipo: "bloquear", dia: d?.dia ?? cmd.dia, de: h.hora };
      return { ...cmd, dia: d?.dia ?? cmd.dia, periodo: p?.periodo ?? cmd.periodo ?? (d ? "dia" : undefined) };
    }
    default:
      return null;
  }
}

// nomeBonito ("andre" → "Andre") vem do módulo compartilhado com a vitrine.
export { nomeBonito };

/** Nome com os acentos e maiúsculas da fala original ("Andre Nascimento Matos" + "…marca o André…" → "André …"). */
export function nomeComoFalado(nome: string, original: string | undefined): string {
  if (!original) return nome;
  const palavras = original.split(/[^\p{L}'-]+/u).filter(Boolean);
  const achado = nome.split(" ").map((w) => palavras.find((p) => normAgenda(p) === normAgenda(w)) ?? w).join(" ");
  return nomeBonito(achado.toLowerCase() === achado ? achado : achado.replace(/(^|\s)(\p{Ll})/gu, (_m, s: string, l: string) => s + l.toUpperCase()));
}

/** Escolha numerada ("1", "o 2", "número 3", "a primeira", "dois") → índice 0-based, ou null. */
export function escolhaNumerada(text: string, total: number): number | null {
  const n = normAgenda(text).replace(/\b(o|a|numero|opcao|op|e o|e a)\b/g, " ").replace(/\s+/g, " ").trim();
  const ordinais = ["primeir", "segund", "terceir", "quart", "quint", "sext", "setim", "oitav", "non", "decim"];
  let i = /^\d{1,2}$/.test(n) ? Number(n) - 1 : ordinais.findIndex((o) => new RegExp(`^${o}[oa]$`).test(n));
  if (i < 0) {
    const w = NUMEROS.find(([x]) => x === n);
    i = w ? w[1] - 1 : -1;
  }
  return i >= 0 && i < total ? i : null;
}
