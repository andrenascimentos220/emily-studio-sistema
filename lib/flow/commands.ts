import { normalizeText } from "@/lib/design/copy";

/** Aprovação explícita ("APROVAR", "aprovado", "pode postar"…), reconhecida sem o GPT. */
export function isApprovalCommand(text: string): boolean {
  return /^(aprovar|aprovado|aprovada|aprovo|aprova|pode postar|pode publicar|publicar|publica|ok pode postar|ok pode publicar)$/.test(
    normalizeText(text),
  );
}

/** Reclamação sobre a arte ("não gostei", "não mudou nada", "tá feio", "muito simples"). */
export function isComplaint(text: string): boolean {
  return /\b(nao gostei|nao curti|nao ficou|nao mudou|mesma coisa|igualzinh|ta feio|ficou feio|feio|horrivel|ruim|muito simples|ta simples|simplesinh|amador|sem graca)\b/.test(
    normalizeText(text),
  );
}

/** Pedido que depende do último post ("faz de novo", "refaz", "outra versão", "volta aquela arte"). */
export function isRedoRequest(text: string): boolean {
  return /\b(faz de novo|faca de novo|fazer de novo|refaz|refazer|refaca|outra versao|nova versao|tenta de novo|tentar de novo|volta (a|aquela|aquele|o|com)|retoma|pode voltar|aquela arte|aquele post|essa mesma|esse mesmo)\b/.test(
    normalizeText(text),
  );
}

/** O pedido fala da foto/imagem de fundo (só então o GPT pode trocar a foto). */
export function mentionsPhoto(text: string): boolean {
  return /\b(foto|fotos|imagem|imagens|banco|figura|retrato)\b/.test(normalizeText(text));
}

/** Pedido EXPLÍCITO de foto do banco (só assim a foto da cliente sai da arte). */
export function asksForStockPhoto(text: string): boolean {
  return /\b(banco|foto (de voces|sua|profissional|pronta|generica|de banco|de modelo)|fotos (de voces|profissionais|prontas)|outra foto qualquer|tira (a )?minha foto|sem (a )?minha foto|nao (usa|use|quero) (a )?minha foto)\b/.test(
    normalizeText(text),
  );
}

/** A cliente se refere à foto DELA ("usa a minha foto", "a foto que te mandei"). */
export function refersToOwnPhoto(text: string): boolean {
  const t = normalizeText(text);
  if (/\b(tira|sem|nao (usa|use|quero)) (a )?minha foto\b/.test(t)) return false;
  return /\b(minha foto|minhas fotos|foto minha|foto que (te |lhe )?(mandei|enviei|passei)|a foto que eu (mandei|enviei)|essa foto|esta foto|a mesma foto|minha imagem)\b/.test(t);
}

const STOP = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "em", "na", "no", "com", "para", "pra", "por", "um", "uma"]);
const palavras = (t: string) => normalizeText(t).split(" ").filter((w) => w.length > 1 && !STOP.has(w));

/**
 * A mensagem corrige/completa um texto da arte? ("na verdade é X", "o certo é X", "faltou
 * 'fio a fio'", "corrige o título", ou a própria frase do título reescrita/completada).
 * Usado como rede de segurança quando o interpretador não devolve nenhuma ação.
 */
export function looksLikeTextCorrection(text: string, titulo: string, subtitulo: string): boolean {
  const t = normalizeText(text);
  if (/\b(na verdade|o certo|o correto|corrig\w*|corrij\w*|errad\w*|erro de|faltou|falta (a palavra|o|a)|complet\w*|ta escrito|esta escrito|troca (a palavra|o nome)|nao e .+ e|em vez de|ao inves de|o titulo (e|eh|fica|seria)|a frase (e|eh|fica|seria)|coloca (assim|escrito))\b/.test(t)) {
    return true;
  }
  // Repetiu (quase) a frase da arte com mudanças: mensagem curta que reaproveita as palavras.
  const msg = palavras(text);
  if (msg.length === 0 || msg.length > 12) return false;
  for (const alvo of [titulo, subtitulo]) {
    const ref = new Set(palavras(alvo));
    if (ref.size < 2) continue;
    const comuns = msg.filter((w) => ref.has(w)).length;
    if (comuns >= Math.max(2, Math.ceil(ref.size * 0.5)) && normalizeText(text) !== normalizeText(alvo)) return true;
  }
  return false;
}

/**
 * A imagem enviada é REFERÊNCIA de estilo, não foto para a arte ("faz nesse estilo", "pega as
 * cores desse post", "usa como referência", "não precisa juntar as duas"). "usa essa foto" não é.
 */
export function asksForReference(text: string): boolean {
  const t = normalizeText(text);
  // "no estilo luxury", "usa a cor rosa" e "mantém a mesma cor" NÃO são referência: o alvo
  // precisa de um demonstrativo ("nesse estilo") ou de um verbo de cópia ("pega as cores").
  const ALVO = "(estilo|estilos|modelo|formato|layout|jeito|pegada|vibe|clima|padrao|tema|cor|cores|paleta|tons|design|ideia|identidade|visual)";
  const FORMA = "(estilo|modelo|formato|layout|pegada|vibe|clima|padrao|design|identidade)";
  const ART = "( (o|a|os|as|esse|essa|esses|essas|nesse|nessa|desse|dessa|de|no|na|em|so|apenas|mesmo|mesma))*";
  return (
    new RegExp(`\\b(nesse|neste|desse|deste|nessa|nesta|dessa|desta|nesses|nessas|desses|dessas) ${ALVO}\\b`).test(t) ||
    new RegExp(`\\b(o mesmo|a mesma|seguindo o|seguindo a) ${FORMA}\\b`).test(t) ||
    new RegExp(`\\b(pegando|pega|pegar|pegue|segue|seguindo|seguir|siga|copia|copiar|copiando|inspira\\w*|baseado|baseada|aproveita\\w*)${ART} ${ALVO}\\b`).test(t) ||
    /\b(referencia|referencias|inspiracao|como (base|modelo|exemplo)|mood ?board)\b/.test(t) ||
    /\b(inspirad[oa]|baseado|baseada) (em |n|d)(essa|esse|esta|este|isso|aquela|aquele)\b/.test(t) ||
    /\b(igual|parecid[oa]|semelhante|no estilo|na pegada) (a |o |com |de |do |da )?(essa|esse|esta|este|isso|dessa|desse|deste|desta|a imagem|a foto|o post|a arte|o print)\b/.test(t) ||
    /\b(nao|sem) (precisa )?(fundir|funde|funda|juntar|junta|junte|misturar|mistura|colar|cola|cole|sobrepor|colocar (a|essa|uma) (arte|imagem) dentro|coloca (a|essa|uma) (arte|imagem) dentro)\b/.test(t)
  );
}

/** Na referência, a cliente pediu as CORES dela ("pega as cores", "mesma paleta", "nesses tons"). */
export function asksForReferenceColors(text: string): boolean {
  return /\b(cor|cores|paleta|tons|tom|colorid\w*)\b/.test(normalizeText(text));
}

/** O pedido fala de estilo/layout/disposição da arte. */
export function mentionsLayout(text: string): boolean {
  return /\b(estilo|layout|modelo|template|disposi\w*|organiza\w*|composi\w*|moldura|outra cara|outro jeito|do outro lado|lado a lado|em cima|embaixo)\b/.test(normalizeText(text));
}

/** O selo da oferta citado: "selo", "desconto", "o 30%", "30 por cento", "o 30 off". */
const SELO = /\b(selo|selos|etiqueta|desconto|porcentagem)\b|\d+\s*%|\b\d+\s*(por cento|off)\b|\boff\b/;

const ELEMENTO_FIXO: [RegExp, string][] = [
  [SELO, "o selo"],
  [/\b(logo|logotipo|logomarca|marca)\b/, "a logo"],
  [/\b(botao|botoes|cta)\b/, "o botão"],
  [/\b(titulo|subtitulo|texto|textos|frase|escrita|letras|arroba|@)\b/, "o texto"],
];
const POSICAO_LIVRE =
  /\b(canto|cantinho|esquerd\w*|direit\w*|lado|em cima|embaixo|no topo|na base|no meio|centro|centraliz\w*|mais (pra|para) (cima|baixo|o lado)|sobe|desce|move|mover|muda (de lugar|a posicao)|mudar (de lugar|a posicao)|troca de lugar|posicao|reposiciona\w*|arrasta\w*)\b/;

/**
 * Pedido de MOVER um elemento fixo do layout (selo, logo, botão, texto) para outra posição
 * ("coloca o selo no canto esquerdo", "sobe a logo"): o renderizador não faz. Devolve a
 * descrição curta para avisar a cliente (ex.: "mover o selo de lugar"), ou null.
 * Mudar o TAMANHO da logo ou trocar o estilo/disposição não conta.
 */
export function pedidoDeMoverElemento(text: string): string | null {
  for (const trecho of normalizeText(text).split(/\b(?:e|mas|tambem|depois)\b|[,;.!?]/)) {
    if (!POSICAO_LIVRE.test(trecho) || /\b(foto|imagem|rosto)\b/.test(trecho)) continue;
    if (/\b(maior|menor|aumenta|diminui|tamanho|estilo|layout|disposicao|composicao)\b/.test(trecho)) continue;
    const el = ELEMENTO_FIXO.find(([re]) => re.test(trecho));
    if (el) return `mover ${el[1]} de lugar`;
  }
  return null;
}

/** O pedido cita o selo da oferta ("o 30%", "o selo", "o desconto"): nunca é mover a foto. */
export function mentionsSelo(text: string): boolean {
  return SELO.test(normalizeText(text));
}

/**
 * Pedido sobre o SELO de desconto: "remove o 30% off ou reposiciona ele" (remover = esconder o
 * selo, sem aviso de falha) ou só "coloca o 30% mais para cima" (mover: o renderizador não move o
 * selo — oferece tirar ou trocar a disposição). Nunca vira posicao_foto. null = não fala do selo.
 */
export function pedidoDoSelo(text: string): { remover: boolean; mover: boolean } | null {
  const t = normalizeText(text);
  if (!SELO.test(t)) return null;
  // "muda o texto do selo para 30% off" / "desconto de 30%" é texto da oferta, não posição.
  const remover = /\b(remove\w*|remova|tira\w*|apaga\w*|esconde\w*|exclui\w*|elimina\w*|some com|sem (o|a)|nao (quero|precisa)( d?o)?)\b/.test(t);
  const mover = POSICAO_LIVRE.test(t);
  if (!remover && !mover) return null;
  // "coloca o selo de volta" é mostrar de novo, não remover.
  if (/\b(de volta|volta (o|a))\b/.test(t) && !remover) return null;
  return { remover, mover: mover && !remover };
}

/** Palavras genéricas que não identificam um pedido (aparecem em qualquer ajuste). */
const GENERICAS = new Set([
  "foto", "fotos", "imagem", "imagens", "arte", "post", "mais", "menos", "muda", "mudar", "deixa", "deixar", "coloca", "colocar",
  "troca", "trocar", "faz", "fazer", "estilo", "outra", "outro", "pouco", "quero", "pode", "favor", "dentro", "mesmo", "mesma",
  "consigo", "ainda", "isso", "esse", "essa", "aqui", "agora", "tambem", "porem",
]);
const radicaisDoPedido = (t: string) =>
  normalizeText(t).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !GENERICAS.has(w)).map((w) => w.slice(0, 5));

/**
 * Avisos de "não suportado" SÓ do pedido deste turno. O interpretador lê o histórico e às vezes
 * repete o recado anterior ("deixar os cílios mais cheios") em mensagens seguintes como "muda a
 * foto" ou "muda o estilo". Sai o item que já foi avisado pelo bot nas últimas falas e cujas
 * palavras próprias não aparecem na mensagem atual; o resto (pedido novo) fica.
 */
export function naoSuportadoDoTurno(mensagem: string, itens: string[], historico: readonly { de: string; texto: string }[]): string[] {
  if (!itens.length) return itens;
  const ditoPeloBot = new Set(historico.filter((t) => t.de === "bot").slice(-4).flatMap((t) => radicaisDoPedido(t.texto)));
  const agora = new Set(radicaisDoPedido(mensagem));
  return itens.filter((item) => {
    const rs = radicaisDoPedido(item);
    if (!rs.length) return true;
    const jaAvisado = rs.filter((r) => ditoPeloBot.has(r)).length >= Math.ceil(rs.length / 2);
    const pedidoAgora = rs.some((r) => agora.has(r));
    return pedidoAgora || !jaAvisado;
  });
}

/**
 * Avisos de "não consigo" que nunca valem: pesquisar/buscar conteúdo (o bot escreve com o próprio
 * conhecimento de estética) e lista/tópicos/espaço na arte (texto_arte + Editorial List fazem).
 */
const NUNCA_NAO_SUPORTADO = /pesquis|\bbusc|procur|internet|google|\bweb\b|\bsites?\b|lista|t[oó]picos?|\bite(m|ns)\b|benef[ií]cios|espa[cç]o|caber|layout de lista/i;

export function semFalsosNaoSuportados(itens: readonly string[]): string[] {
  return itens.filter((s) => !NUNCA_NAO_SUPORTADO.test(s));
}

/**
 * Tira dos avisos de "Só não consegui" o que DE FATO foi aplicado neste ajuste (ex.: "trocar a
 * imagem" quando a foto trocou; "mudar o título" quando o título mudou).
 */
export function avisosDoQueNaoFoiFeito(itens: readonly string[], feito: { fotoTrocou: boolean; textoMudou: boolean }): string[] {
  return semFalsosNaoSuportados(itens).filter((s) => {
    const n = normalizeText(s);
    // Retoque DENTRO da foto continua não suportado mesmo com a foto trocada.
    const retoque = /\b(cilios? mais|olheira|cor do (olho|cabelo)|maquiag|retoc|volume)\b/.test(n);
    if (feito.fotoTrocou && !retoque && /\b(troc\w*|mud\w*|outra|nova|substitu\w*|usar|coloc\w*)\b.*\b(foto|imagem|fotografia)\b|\b(foto|imagem)\b.*\b(troc\w*|outra|nova)\b/.test(n)) return false;
    if (feito.textoMudou && /\b(troc\w*|mud\w*|reescrev\w*|escrev\w*|coloc\w*|alter\w*)\b.*\b(titulo|subtitulo|texto|frase|chamada)\b/.test(n)) return false;
    return true;
  });
}

/** O pedido fala de cor/fundo da arte. */
function mentionsColor(text: string): boolean {
  return /\b(cor|cores|fundo|marrom|preto|preta|branco|branca|bege|nude|rosa|rose|vinho|dourado|grafite|cinza|verde|azul|claro|clara|escuro|escura|tom|tons|paleta|degrade|gradiente|colorid)/.test(
    normalizeText(text),
  );
}

/** Pedido de zoom/enquadramento da foto. */
function framingRequest(text: string): "menos" | "mais" | "alinhar" | null {
  const t = normalizeText(text);
  if (/\b(tira (um pouco )?(o |do )?zoom|menos zoom|diminui (o )?zoom|afasta|mostra mais|ta cortad|ficou cortad|cortou|muito perto|muito proxim)/.test(t)) return "menos";
  if (/\b(mais zoom|aumenta (o )?zoom|aproxima|mais perto|mais de perto|da (um )?zoom)/.test(t)) return "mais";
  if (/\b(desalinhad|alinha|centraliza|centralizad|torta|torto|enquadr)/.test(t)) return "alinhar";
  return null;
}

/** Pedido que cita o conteúdo da arte (título, texto, preço…): não é reclamação vaga. */
function mentionsContent(t: string): boolean {
  return /\b(nome|titulo|texto|frase|escrito|escrita|palavra|preco|valor|desconto|data|dia|horario|selo|oferta|promocao|subtitulo|legenda|hashtag|logo|marca)\b/.test(t);
}

/**
 * Reclamação sem dizer o que mudar ("não gostei", "tá simples", "ficou feio"): só aqui o
 * sistema pode trocar o estilo por conta própria.
 */
export function isVagueComplaint(text: string): boolean {
  if (!isComplaint(text)) return false;
  const t = normalizeText(text);
  return !mentionsContent(t) && !mentionsPhoto(text) && !mentionsColor(text) && !framingRequest(text);
}

/** Palavras de saudação/cortesia (texto normalizado, sem acentos). */
const GREETING_WORDS = new Set([
  "oi", "oii", "oiii", "ola", "opa", "eai", "e", "ai", "hey", "hello", "salve", "bom", "boa",
  "dia", "tarde", "noite", "tudo", "bem", "bom", "td", "blz", "beleza", "como", "vai", "vc",
  "voce", "esta", "ta", "tranquilo", "querida", "querido", "amiga", "amigo",
  "fala", "chat", "eae", "galera", "pessoal", "gente", "tudobem",
]);

/**
 * Mensagem que é só uma saudação ("Oi", "Olá, tudo bem?", "Bom dia!"), sem pedido de post.
 * Aceita no máximo uma palavra fora do vocabulário de saudação (ex: o nome: "oi Emily").
 */
export function isGreeting(text: string): boolean {
  const words = normalizeText(text).replace(/\be a[ie]\b/g, "eai").split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 6) return false;
  if (!words.some((w) => /^(oi+|ola|opa|eai|eae|hey|hello|salve|bom|boa|fala)$/.test(w))) return false;
  return words.filter((w) => !GREETING_WORDS.has(w)).length <= 1;
}

/** Primeiro nome a partir do nome do perfil do WhatsApp ("maria clara 💕" → "Maria"). */
export function firstName(profileName: string | null | undefined): string | null {
  const first =
    profileName
      ?.trim()
      .split(/\s+/)
      .map((w) => w.replace(/[^\p{L}'-]/gu, ""))
      .find((w) => /\p{L}/u.test(w)) ?? "";
  if (first.length < 2 || first.length > 20) return null;
  return first.charAt(0).toLocaleUpperCase("pt-BR") + first.slice(1).toLocaleLowerCase("pt-BR");
}


/**
 * Pedido de fundo GENÉRICO (sem cor exata): "fundo rosinha", "mais feminino", "fundo claro".
 * Com a paleta oficial em variações, vira a variação da marca em vez de um hex solto.
 */
export function genericBackgroundTone(text: string): "rosado" | "claro" | "escuro" | null {
  if (/#[0-9a-f]{3,6}\b/i.test(text)) return null; // cor exata (normalizeText tira o "#")
  const t = normalizeText(text);
  if (/\b(preto|preta|branco|branca|verde|azul|vinho|dourado|bege|nude|marrom|cinza|grafite|roxo|lilas|amarelo|laranja|vermelh\w*|pink|pink forte|champanhe|terracota)\b/.test(t)) return null;
  if (/\b(rosa|rosinha|rosado|rosada|rose|feminin\w*)\b/.test(t)) return "rosado";
  if (/\bmais (claro|clara|escuro|escura|clarinho)\b/.test(t)) return null; // clarear/escurecer o fundo atual
  if (/\b(fundo|versao|arte|post) (claro|clara|clarinho|clarinha)\b/.test(t)) return "claro";
  if (/\b(fundo|versao|arte|post) (escuro|escura|escurinho)\b/.test(t)) return "escuro";
  return null;
}

/**
 * Escolha entre as 2 opções da primeira arte ("1", "a segunda", "quero a 2", "fico com a
 * primeira, mas com fundo claro"). Devolve a opção e o resto do pedido (ajuste a aplicar na opção
 * escolhida; vazio = só escolheu/aprovou), ou null se a mensagem não é uma escolha.
 */
export function escolhaDeOpcao(text: string): { opcao: 1 | 2; resto: string } | null {
  const t = normalizeText(text);
  const m = t.match(
    /^(?:(?:eu\s+)?(?:quero|prefiro|preferi|gostei mais da|gostei da|amei a|curti a|curti mais a|fico com|vou de|vou com|escolho|pode ser|manda)\s+)?(?:(?:a|o|da|do)\s+)?(?:(?:opcao|op|arte|numero|versao|n)\s+)?(1|2|um|dois|primeira|segunda)\b(.*)$/,
  );
  if (!m) return null;
  const opcao: 1 | 2 = /^(2|dois|segunda)$/.test(m[1]) ? 2 : 1;
  const depois = m[2].trim();
  // "1" solto só vale como escolha se nada vem depois ou se vem um conector ("2 mas com…"):
  // "2 sessões por 100" é pedido novo, não escolha.
  if (depois && !/^(mas|com|so|porem|e|ficou|ta|esta|essa|pode|por favor|pfv|pf)\b/.test(depois)) return null;
  const resto = depois
    .replace(/^(mas|porem|so que|so|e)\s+/, "")
    .replace(/^(ficou|ta|esta)\s+(linda|lindo|perfeita|perfeito|otima|otimo|maravilhosa|show|top|boa|massa)\b.*$/, "")
    .replace(/^(essa|esta)?\s*(mesmo|mesma|ai|aqui)?\s*(pode (postar|seguir|ser|mandar)|por favor|pfv|pf)?$/, "")
    .trim();
  return { opcao, resto };
}
