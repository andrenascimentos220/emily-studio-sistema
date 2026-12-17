// Regras rígidas de texto da arte: título curto e forte, subtítulo complementar e diferente.

import type { NicheCategory } from "@/lib/images/niche-photos";
import { ehTemaComemorativo } from "@/lib/design/seasonal";

export const COPY_RULES = {
  /**
   * Título (texto_destaque): até 7 palavras / 44 caracteres, caixa alta. Cabe dois serviços
   * ("EXTENSÃO DE CÍLIOS E SOBRANCELHAS"); o valor da oferta vai no selo, não no título.
   */
  tituloMaxPalavras: 7,
  tituloMaxCaracteres: 44,
  /** Subtítulo: uma frase curta numa única linha (726×55 px). */
  subtituloMaxPalavras: 8,
  subtituloMaxCaracteres: 48,
  /** Acima disso o subtítulo é considerado repetição do título. */
  subtituloMaxSobreposicao: 0.6,
} as const;

/** Frases complementares elegantes, usadas quando o subtítulo do GPT é inválido. */
export const NICHE_TAGLINES: Record<NicheCategory, string> = {
  estetica_facial: "Cuidado que realça a sua pele",
  beleza_cilios_maquiagem: "Seu olhar em evidência",
  unhas_manicure: "Detalhes que fazem a diferença",
  cabeleireiro_salao: "Seu cabelo em boas mãos",
  barbearia: "Estilo e precisão em cada corte",
};

/**
 * Frases de apoio curadas por nicho (até 8 palavras, sem data nem promessa): variam o
 * subtítulo de reserva e servem de exemplo de tom para o GPT.
 */
export const NICHE_FRASES_APOIO: Record<NicheCategory, readonly string[]> = {
  estetica_facial: ["Cuidado que realça a sua pele", "Pele leve, viçosa e bem cuidada", "Protocolos pensados para a sua pele", "Seu momento de cuidado começa aqui"],
  beleza_cilios_maquiagem: ["Seu olhar em evidência", "Olhar marcante sem esforço", "Sobrancelhas desenhadas para o seu rosto", "Cílios naturais, olhar elegante"],
  unhas_manicure: ["Detalhes que fazem a diferença", "Unhas impecáveis por mais tempo", "Acabamento fino em cada detalhe", "Suas mãos merecem esse cuidado"],
  cabeleireiro_salao: ["Seu cabelo em boas mãos", "Cor, corte e brilho do seu jeito", "Fios saudáveis e cheios de vida", "Um novo visual feito para você"],
  barbearia: ["Estilo e precisão em cada corte", "Corte alinhado, barba no ponto", "Acabamento de quem entende do ofício", "Seu estilo, do jeito certo"],
};

/** Texto do botão por tipo de negócio (cabe sem quebra na caixa de 323 px). */
export const NICHE_CTA: Record<NicheCategory, string> = {
  estetica_facial: "AGENDE AGORA",
  beleza_cilios_maquiagem: "AGENDE AGORA",
  unhas_manicure: "AGENDE AGORA",
  cabeleireiro_salao: "AGENDE AGORA",
  barbearia: "AGENDE AGORA",
};

/**
 * Variações curadas do botão por nicho (todas ≤ 18 caracteres, tom de estúdio, sem gíria de
 * bot). A primeira é sempre a de NICHE_CTA; cada post usa uma, escolhida pela semente estável
 * do post — o mesmo post não muda de botão entre ajustes.
 */
export const NICHE_CTA_VARIANTES: Record<NicheCategory, readonly string[]> = {
  estetica_facial: ["AGENDE AGORA", "AGENDE SUA SESSÃO", "AGENDE SEU HORÁRIO", "RESERVE SUA VAGA", "CHAME NO WHATS"],
  beleza_cilios_maquiagem: ["AGENDE AGORA", "AGENDE SEU HORÁRIO", "GARANTA SUA VAGA", "RESERVE SUA VAGA", "CHAME NO WHATS"],
  unhas_manicure: ["AGENDE AGORA", "AGENDE SEU HORÁRIO", "RESERVE SUA VAGA", "GARANTA SUA VAGA", "CHAME NO WHATS"],
  cabeleireiro_salao: ["AGENDE AGORA", "AGENDE SEU HORÁRIO", "RESERVE SUA VAGA", "FALE NO WHATSAPP", "CHAME NO WHATS"],
  barbearia: ["AGENDE AGORA", "GARANTA SEU CORTE", "MARQUE SEU HORÁRIO", "CHAME NO WHATS"],
};

/**
 * Botões que a cliente pode fixar como padrão no painel (briefing criativo). Todos ≤ 18
 * caracteres e frases completas — "" = variar pelas opções curadas do nicho.
 */
export const CTAS_PADRAO = [
  "AGENDE SEU HORÁRIO",
  "RESERVE SUA VAGA",
  "FALE NO WHATSAPP",
  "AGENDE AGORA",
  "GARANTA SUA VAGA",
  "CHAME NO WHATS",
] as const;

/** Botão do post: variação curada do nicho pela semente (sem semente = a clássica). */
export function nicheCta(categoria: NicheCategory, semente?: number): string {
  // Categoria de um registro antigo (fora dos 5 nichos) cai na de estética, sem quebrar.
  const cat: NicheCategory = Object.hasOwn(NICHE_CTA, categoria) ? categoria : "estetica_facial";
  const opcoes = NICHE_CTA_VARIANTES[cat];
  if (typeof semente !== "number" || !Number.isFinite(semente)) return NICHE_CTA[cat];
  return opcoes[Math.abs(Math.trunc(semente)) % opcoes.length];
}

/** Palavras que não podem terminar um texto cortado ("Promoção de" → "Promoção"). */
const CONNECTORS = new Set([
  "a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "no", "na", "nos",
  "nas", "com", "para", "pra", "por", "pelo", "pela", "um", "uma", "só", "ao", "à",
]);

/**
 * Palavras que não fecham uma frase: conectivos, possessivos e advérbios que sobram quando um
 * trecho é cortado ("Reserve o seu", "Transforme seu olhar mesmo", "Agende já nesta").
 */
const PONTA_SOLTA = new Set(
  [
    ...CONNECTORS, "seu", "sua", "seus", "suas", "meu", "minha", "nosso", "nossa", "teu", "tua", "mesmo", "mesma", "ainda",
    "nesta", "neste", "nessa", "nesse", "esta", "este", "essa", "esse", "que",
  ].map((w) => normalizeText(w)),
);
/** No começo só caem advérbios/conectivos órfãos ("mesmo, agende…"); artigo pode abrir frase. */
const INICIO_SOLTO = new Set(["mesmo", "mesma", "ainda", "e", "so", "com", "de"]);

/** O texto termina numa palavra que não fecha frase ("Reserve o seu", "olhar mesmo")? */
export function terminaSolto(texto: string): boolean {
  const ultima = normalizeText(texto).split(" ").pop() ?? "";
  return PONTA_SOLTA.has(ultima);
}

/** Tira das pontas as palavras que não fecham/abrem frase (preserva a caixa e os acentos). */
export function semPontasSoltas(texto: string): string {
  const palavras = texto.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const chave = (w: string) => normalizeText(w);
  while (palavras.length && (!chave(palavras[palavras.length - 1]) || PONTA_SOLTA.has(chave(palavras[palavras.length - 1])))) palavras.pop();
  while (palavras.length && (!chave(palavras[0]) || INICIO_SOLTO.has(chave(palavras[0])))) palavras.shift();
  return palavras.join(" ").replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/gu, "");
}

const ORDINALS: Record<string, string> = {
  "1ª": "primeira", "2ª": "segunda", "3ª": "terceira",
  "1º": "primeiro", "2º": "segundo", "3º": "terceiro",
};

/** Normaliza para comparar textos: minúsculas, sem acentos nem pontuação. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();
}

function tokens(s: string): Set<string> {
  return new Set(normalizeText(s).split(" ").filter((w) => w && !CONNECTORS.has(w)));
}

/** Limpa espaços, aspas, emojis e ordinais (a fonte em caixa alta mostra "2ª" como "2A"). */
function clean(s: string): string {
  return s
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/["“”«»]/g, "")
    .replace(/\b([123])\s*([ªº])/g, (m) => ORDINALS[m.replace(/\s/g, "")] ?? m)
    .replace(/[ªº]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Corta em palavras inteiras respeitando os limites e sem terminar em conectivo. */
function fit(s: string, maxWords: number, maxChars: number): string {
  const words = s.split(" ").filter(Boolean).slice(0, maxWords);
  while (words.length > 1 && words.join(" ").length > maxChars) words.pop();
  const truncated = words.length < s.split(" ").filter(Boolean).length;
  while (words.length > 1 && CONNECTORS.has(normalizeText(words.at(-1)!))) words.pop();
  let out = words.join(" ");
  // Ao cortar, remove pontuação pendente ("Cílios:" → "Cílios"); "!" e "%" ficam.
  out = truncated ? out.replace(/[\s,;:.\-–—]+$/u, "") : out.replace(/[\s,;:.]+$/u, "");
  return out;
}

/** Aberturas retóricas que podem sair sem mudar o sentido ("Você já pensou em como cílios…" → "Cílios…"). */
const ABERTURA_RETORICA =
  /^(?:voc[eê]s?\s+(?:j[aá]\s+)?(?:pensou|pensaram|sabia|sabiam|imaginou|imaginaram|reparou|percebeu)\s+(?:(?:em|que|no|na|nos|nas)\s+)?(?:como\s+|quanto\s+|o\s+quanto\s+)?|sabia\s+que\s+|descubra\s+(?:como\s+|por\s+que\s+|o\s+que\s+)?|entenda\s+(?:como\s+|por\s+que\s+)?|veja\s+(?:como\s+)?|conhe[cç]a\s+)/iu;

const cabe = (s: string, maxWords: number, maxChars: number) => s.split(" ").filter(Boolean).length <= maxWords && s.length <= maxChars;
const comMaiuscula = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);

/**
 * Como {@link fit}, mas NUNCA corta uma frase no meio deixando-a sem sentido. Quando o texto não
 * cabe: 1) a primeira oração completa que cabe ("Cílios feitos mudam o olhar. Agende já" → a 1ª
 * frase); 2) sem a abertura retórica ("Você já pensou em como cílios feitos podem mudar o seu olhar?"
 * → "Cílios feitos podem mudar o seu olhar?"); 3) só então o corte por palavras sem pontas soltas.
 * O texto que não cabe de jeito nenhum deve ser reescrito antes (lib/ai condensarTextosDaArte).
 */
export function fraseQueCabe(texto: string, maxWords: number, maxChars: number): string {
  const s = texto.replace(/\s+/g, " ").trim();
  if (cabe(s, maxWords, maxChars)) return fit(s, maxWords, maxChars);
  const ok = (c: string) => c.split(" ").filter(Boolean).length >= 2 && cabe(c, maxWords, maxChars);
  // 1) Orações inteiras (pontuação forte, travessão), acumulando enquanto couber.
  const oracoes = s.split(/(?<=[.!?;:])\s+|\s+[–—]\s+/u).map((o) => o.trim()).filter(Boolean);
  if (oracoes.length > 1) {
    let acc = "";
    for (const o of oracoes) {
      const prox = acc ? `${acc} ${o}` : o;
      if (!cabe(prox, maxWords, maxChars)) break;
      acc = prox;
    }
    if (ok(acc)) return fit(acc, maxWords, maxChars);
  }
  // 2) Sem a abertura retórica (mantém o "?" de pergunta).
  const semAbertura = s.replace(ABERTURA_RETORICA, "");
  if (semAbertura !== s && semAbertura.length > 3) {
    const r = fraseQueCabe(comMaiuscula(semAbertura), maxWords, maxChars);
    if (ok(r)) return r;
  }
  // 3) Antes da vírgula (a oração principal), se fizer sentido sozinha.
  const virgula = s.split(/,\s+/)[0];
  if (virgula !== s && ok(virgula) && !terminaSolto(virgula)) return fit(virgula, maxWords, maxChars);
  // 4) Último recurso: corte por palavras sem terminar em conectivo/palavra solta.
  return semPontasSoltas(fit(s, maxWords, maxChars)) || fit(s, maxWords, maxChars);
}

/** Limites do título: o padrão (capa) ou maiores (layout de lista, que tem 3 linhas de título). */
export interface LimitesTitulo {
  palavras: number;
  caracteres: number;
}

/** Título final: limpo, até 7 palavras / 44 caracteres (ou os limites do layout), caixa alta. */
export function formatTitle(texto: string, limites?: LimitesTitulo): string {
  const out = fraseQueCabe(clean(texto), limites?.palavras ?? COPY_RULES.tituloMaxPalavras, limites?.caracteres ?? COPY_RULES.tituloMaxCaracteres);
  return out.toLocaleUpperCase("pt-BR");
}

/** Fração das palavras do subtítulo que já aparecem no título (0 a 1). */
export function overlapWithTitle(subtitulo: string, titulo: string): number {
  const sub = tokens(subtitulo);
  if (sub.size === 0) return 1;
  const tit = tokens(titulo);
  let common = 0;
  for (const w of sub) if (tit.has(w)) common++;
  return common / sub.size;
}

/** Expressões de tempo que o GPT costuma inventar ("só hoje", "amanhã", "sexta"). */
const TIME_WORDS = [
  "hoje", "amanha", "agora mesmo", "fim de semana", "final de semana", "esta semana",
  "essa semana", "segunda feira", "terca", "quarta feira", "quinta feira", "sexta",
  "sabado", "domingo", "ultimos dias", "ultimo dia", "por tempo limitado",
];

/** Expressões de tempo presentes no texto mas ausentes da mensagem original do cliente. */
export function inventedTimeWords(texto: string, mensagemOriginal: string): string[] {
  const t = ` ${normalizeText(texto)} `;
  const fonte = ` ${normalizeText(mensagemOriginal)} `;
  return TIME_WORDS.filter((w) => t.includes(` ${w} `) && !fonte.includes(` ${w} `));
}

// ---------------------------------------------------------------------------
// Momento de postagem × data da oferta
// ---------------------------------------------------------------------------
// "faz um post de cílios pra segunda-feira" = QUANDO publicar (não vai na arte);
// "promoção de cílios só na segunda" / "válido até sexta" = condição da OFERTA (vai na arte).

// "segunda/terça…" sem "-feira" só é dia se não vier seguido de outra palavra ("segunda pizza" é
// ordinal); "segunda de manhã", "sexta à noite", "terça cedo" continuam sendo dia.
const DIA =
  "(?:hoje|amanh[ãa]|depois\\s+de\\s+amanh[ãa]|(?:segunda|ter[çc]a|quarta|quinta|sexta)" +
  "(?:[\\s-]*feira|(?!\\s+(?!(?:e|ou|que|cedo|de\\s+manh[ãa]|[àa]\\s+(?:tarde|noite)|pela|por\\s+volta|[ao]s?|uma?|com|sem)(?![\\p{L}]))\\p{L}))|s[áa]bado|domingo|" +
  "(?:o\\s+|este\\s+|esse\\s+|pr[óo]ximo\\s+)?(?:fim|final)\\s+de\\s+semana|semana\\s+que\\s+vem|dia\\s+\\d{1,2}(?:\\/\\d{1,2})?)";
/** Algo que se publica / o ato de publicar. */
const PUBLICAR = "(?:post(?:ar|agem|zinho)?s?|arte|story|stories|storie|publica(?:r|[çc][ãa]o)|divulga(?:r|[çc][ãa]o)|soltar|feed|reels?)";
/** Palavras que, logo antes do dia, indicam condição da oferta ("só na segunda", "até sexta"). */
const MARCA_OFERTA = /(?<![\p{L}])(?:s[óo]|somente|apenas|exclusiv\p{L}*|v[áa]lid\p{L}*|vale|at[ée]|toda|todas|todo|todos|durante|nest[ae]|dia\s+de|a\s+partir\s+d[eoa])\s*$/iu;

export interface MomentoPostagem {
  /** Trecho da mensagem que fala de quando postar ("pra segunda-feira"). */
  trecho: string;
  /** O dia/momento em si ("segunda-feira"). */
  quando: string;
}

/**
 * Detecta na mensagem o dia/momento em que a cliente quer PUBLICAR (não é condição da oferta):
 * "post de promoção de cílios pra segunda-feira", "quero postar amanhã", "arte para o fim de
 * semana". Devolve null quando o dia é condição da oferta ("promoção só na segunda").
 */
export function momentoDePostagem(mensagem: string): MomentoPostagem | null {
  // \b do JS só conhece ASCII ("amanhã" não fecharia a palavra): delimitadores Unicode.
  const I = "(?<![\\p{L}\\d])";
  const F = "(?![\\p{L}\\d])";
  const padroes = [
    // "post … pra/para (a/o) <dia>"  (janela curta entre o post e o dia, sem trocar de frase)
    new RegExp(`${I}${PUBLICAR}${F}[^.!?\\n]{0,60}?${I}((?:pra|para|pro)\\s+(?:a\\s+|o\\s+)?(${DIA}))${F}`, "iu"),
    // "postar/publicar/soltar (na/no/em) <dia>"
    new RegExp(`${I}(?:postar|publicar|soltar|divulgar|subir|posta|publica|solta|divulga|sobe)${F}\\s+(?:(?:ele|ela|isso|a\\s+arte|o\\s+post)\\s+)?((?:n[ao]s?\\s+|em\\s+|d[ao]\\s+)?(${DIA}))${F}`, "iu"),
    // "<dia> eu posto / vou postar"
    new RegExp(`${I}((${DIA}))\\s+(?:eu\\s+)?(?:posto|vou\\s+postar|publico|vou\\s+publicar)${F}`, "iu"),
  ];
  for (const re of padroes) {
    const m = re.exec(mensagem);
    if (!m) continue;
    const antes = mensagem.slice(0, m.index + m[0].indexOf(m[1]));
    if (MARCA_OFERTA.test(antes)) continue;
    return { trecho: m[1].trim(), quando: m[2].trim() };
  }
  return null;
}

/** Mensagem sem o trecho do momento de postagem (o que sobra descreve só a oferta). */
export function semMomentoDePostagem(mensagem: string, momento: MomentoPostagem | null = momentoDePostagem(mensagem)): string {
  if (!momento) return mensagem;
  return mensagem.replace(momento.trecho, " ").replace(/\s{2,}/g, " ").trim();
}

/**
 * Tira de um texto da arte as expressões de tempo que não são condição da oferta (ex.: "NA
 * SEGUNDA-FEIRA" vinda do dia de postar), com a preposição que as acompanha.
 */
export function removerDatasForaDaOferta(texto: string, mensagemOferta: string, diaDePostar?: string | null): string {
  // Data comemorativa ("campanha de Natal", "pro Dia das Mães") é o TEMA da campanha, nunca o
  // dia de postar: não sai da arte mesmo se o GPT a devolveu como quando_postar.
  if (ehTemaComemorativo(diaDePostar)) diaDePostar = null;
  const inventadas = inventedTimeWords(texto, mensagemOferta);
  // O dia de postar sai mesmo sem "-feira" ("pra segunda"), a não ser que também seja da oferta.
  const dia = diaDePostar ? normalizeText(diaDePostar).replace(/\s*feira$/, "") : "";
  if (dia && !` ${normalizeText(mensagemOferta)} `.includes(` ${dia} `) && !inventadas.includes(dia)) inventadas.push(dia);
  if (!inventadas.length) return texto;
  let out = texto;
  for (const w of inventadas) {
    const palavra = w
      .split(" ")
      .map((p) => p.replace(/[aeiouc]/g, (v) => `[${v}${ACENTOS[v] ?? ""}]`))
      .join("[\\s-]*");
    // A expressão inteira sai: "ainda hoje", "hoje mesmo", "só na sexta" (nada de "mesmo" pendurado).
    out = out.replace(
      new RegExp(
        `(?:\\s*(?<![\\p{L}])(?:s[óo]\\s+)?(?:ainda\\s+)?(?:n[ao]s?|pra|para|pro|nest[ae]|ess[ae]|est[ae]|at[ée]|de|em)(?![\\p{L}]))?` +
          `\\s*(?<![\\p{L}])(?:ainda\\s+)?${palavra}(?:[\\s-]*feira)?(?:\\s+mesm[oa])?(?![\\p{L}])`,
        "giu",
      ),
      " ",
    );
  }
  // Sobras nas pontas ("…olhar nesta", "mesmo, agende") saem; se a frase ainda terminar sem
  // fecho, devolve vazio e o motor cai para a frase de apoio do nicho.
  const limpo = semPontasSoltas(out.replace(/\s{2,}/g, " "));
  return terminaSolto(limpo) ? "" : limpo;
}
const ACENTOS: Record<string, string> = { a: "áàâã", e: "éê", i: "í", o: "óôõ", u: "úü", c: "ç" };

/**
 * Texto do selo de oferta: "20% OFF", "R$ 35", "R$ 49,90". Só aceita valores cujos números
 * aparecem na mensagem do cliente (ou na oferta, quando não há mensagem), para nunca
 * inventar desconto. Sem valor válido, devolve null.
 */
export function badgeText(
  candidato: string | null | undefined,
  oferta: string,
  mensagemOriginal?: string,
): string | null {
  const fonte = `${mensagemOriginal ?? ""} ${oferta}`;
  const numerosFonte = new Set(fonte.match(/\d+(?:[.,]\d+)?/g) ?? []);
  const valido = (s: string) => {
    const nums = s.match(/\d+(?:[.,]\d+)?/g) ?? [];
    return nums.length > 0 && nums.every((n) => numerosFonte.has(n));
  };

  const c = clean(candidato ?? "").toLocaleUpperCase("pt-BR");
  if (c && c.length <= 14 && valido(c)) return c.replace(/\s+/g, " ");

  const preco = /R\$\s?(\d+(?:[.,]\d{1,2})?)/i.exec(fonte) ?? /(\d+(?:[.,]\d{1,2})?)\s?reais\b/i.exec(fonte);
  if (preco) return `R$ ${preco[1]}`;
  const pct = /(\d{1,3})\s?%/.exec(fonte) ?? /(\d{1,3})\s?por\s?cento/i.exec(fonte);
  if (pct) return `${pct[1]}% OFF`;
  return null;
}

/** Com selo, tira do título o valor repetido: "20% OFF EM EXTENSÃO DE CÍLIOS" → "EXTENSÃO DE CÍLIOS". */
export function stripBadgeFromTitle(titulo: string, badge: string | null): string {
  if (!badge) return titulo;
  const sem = titulo
    .replace(/^\d{1,3}\s?%\s*(OFF|DE DESCONTO)?\s*(EM|NA|NO|NAS|NOS|PARA)?\s+/u, "")
    .replace(/^(POR\s+)?R\$\s?\d+(?:[.,]\d{1,2})?\s*(EM|NA|NO|NAS|NOS|PARA)?\s+/u, "")
    .replace(/\s+(POR|COM)\s+R\$\s?\d+(?:[.,]\d{1,2})?$/u, "")
    .replace(/\s+(COM\s+)?\d{1,3}\s?%\s*(OFF|DE DESCONTO)?$/u, "")
    .trim();
  return sem.split(" ").length >= 2 ? sem : titulo;
}

/** Radical de comparação de uma palavra (singular/plural, acentos): "sobrancelhas" → "sobranc". */
const stem = (w: string) => normalizeText(w).slice(0, 7);

/** Palavra que identifica o serviço ("extensão de cílios" → "cilios"; "design de sobrancelha" → "sobrancelha"). */
function serviceKey(servico: string): string | null {
  const generic = new Set(["extensao", "design", "aplicacao", "servico", "tratamento", "limpeza", "corte", "promocao"]);
  const words = normalizeText(servico).split(" ").filter((w) => w.length > 3 && !CONNECTORS.has(w));
  return words.find((w) => !generic.has(w)) ?? words[0] ?? null;
}

/** Serviços citados pelo cliente que não aparecem no título nem no subtítulo. */
export function missingServices(servicos: readonly string[], titulo: string, subtitulo: string): string[] {
  const texto = normalizeText(`${titulo} ${subtitulo}`).split(" ").map(stem);
  return servicos.filter((s) => {
    const key = serviceKey(s);
    return key !== null && !texto.includes(stem(key));
  });
}

/** Nome curto do serviço para o subtítulo ("extensão de cílios" → "Extensão de cílios"). */
export function shortService(servico: string): string {
  const s = clean(servico).toLocaleLowerCase("pt-BR");
  return s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
}

/** Termos de serviço de beleza (para reconhecer um "cardápio" mesmo sem a lista do pedido). */
const TERMO_SERVICO = /\b(cilio|cilios|lash|lifting|sobrancelha|sobrancelhas|brow|lamination|henna|design|extensao|micropigmentacao|limpeza|peeling|drenagem|massagem|manicure|pedicure|unha|unhas|gel|esmaltacao|escova|corte|coloracao|mechas|progressiva|barba|depilacao|hidratacao)\b/;

/**
 * Subtítulo "tripa": 3+ itens separados por "•", "·", "|", "/" ou "+" ("Extensão de cílios •
 * Design de sobrancelhas • Brow…"), ou 2+ serviços enfileirados (com "•" ou vírgulas). Na arte o
 * subtítulo é uma frase curta, não um cardápio.
 */
export function subtituloEhLista(sub: string, servicos: readonly string[] = []): boolean {
  const fortes = sub.split(/\s*[•·|/+]\s*/u).map((p) => p.trim()).filter(Boolean);
  if (fortes.length >= 3) return true;
  const partes = fortes.length >= 2 ? fortes : sub.split(/\s*[,;]\s*|\s+e\s+/u).map((p) => p.trim()).filter(Boolean);
  if (partes.length < 2) return false;
  const chaves = servicos.map(serviceKey).filter((k): k is string => Boolean(k)).map(stem);
  const ehServico = (p: string) => TERMO_SERVICO.test(normalizeText(p)) || normalizeText(p).split(" ").map(stem).some((w) => chaves.includes(w));
  const deServico = partes.filter(ehServico).length;
  // Dois serviços com "+" é o combo da arte ("Cílios + Sobrancelhas"); com "•" é cardápio.
  if (fortes.length >= 2) return /[•·|]/u.test(sub) && deServico >= 2;
  return deServico >= 3;
}

/** O pedido fala de TODOS os procedimentos/serviços (sem um específico). */
export function falaDeTodosOsServicos(texto: string): boolean {
  return /\b(todos|todas)\s+(os|as)\s+(procedimentos|servicos|tratamentos|atendimentos|tecnicas)\b|\b(qualquer|toda)\s+(procedimento|servico)\b|\bem tudo\b/.test(normalizeText(texto));
}

/** Versão curta da frase de "todos os procedimentos" (cabe junto do nome da data). */
export const SUB_TODOS_CURTO = "Todos os procedimentos";

/** O texto já diz que vale para tudo ("todos os procedimentos", "em tudo", "qualquer serviço"). */
export function citaTodosOsServicos(texto: string): boolean {
  return falaDeTodosOsServicos(texto) || /\b(procedimentos|tudo)\b/.test(normalizeText(texto));
}

/** Vocativo/gíria informal que não cabe numa arte editorial ("para todas as meninas", "galera"). */
const TERMO_INFORMAL = /\b(meninas?|mulherada|galera|gatas?|gatinhas?|migas?|lindezas?|divas?|mores|gurias?|manas?|povo)\b/;

/** Subtítulo com tom infantil/informal: troca por uma frase editorial. */
export function subtituloInformal(sub: string): boolean {
  return TERMO_INFORMAL.test(normalizeText(sub));
}

/** Subtítulo editorial para o post de vários serviços (curto, 1 linha, ≤ 45 caracteres). */
export function subtituloDeVariosServicos(temOferta: boolean, categoria: NicheCategory): string {
  return temOferta ? "Todos os procedimentos com condição especial" : NICHE_TAGLINES[categoria];
}

export interface SubtitleResult {
  texto: string;
  /** "gpt" = subtítulo sugerido; "tagline" = frase do nicho (o sugerido era inválido). */
  origem: "gpt" | "tagline";
  motivo?: string;
}

/**
 * Subtítulo final: frase curta (até 8 palavras / 48 caracteres), estritamente diferente
 * do título. Se repetir o título ou ficar vazio, usa a frase elegante do nicho.
 */
export function formatSubtitle(
  candidato: string,
  tituloFinal: string,
  categoria: NicheCategory,
  /** Mensagem do cliente (texto ou transcrição): datas fora dela são consideradas inventadas. */
  mensagemOriginal?: string,
): SubtitleResult {
  const tagline = (motivo: string): SubtitleResult => ({
    texto: NICHE_TAGLINES[categoria],
    origem: "tagline",
    motivo,
  });

  const texto = fraseQueCabe(
    clean(candidato).replace(/[.!]+$/u, ""),
    COPY_RULES.subtituloMaxPalavras,
    COPY_RULES.subtituloMaxCaracteres,
  );
  if (!normalizeText(texto)) return tagline("subtítulo vazio");

  const nt = normalizeText(tituloFinal);
  const ns = normalizeText(texto);
  if (ns === nt || nt.includes(ns) || ns.includes(nt)) {
    return tagline("subtítulo repete o título");
  }
  const overlap = overlapWithTitle(texto, tituloFinal);
  if (overlap > COPY_RULES.subtituloMaxSobreposicao) {
    return tagline(`subtítulo ${Math.round(overlap * 100)}% igual ao título`);
  }
  if (mensagemOriginal) {
    const inventadas = inventedTimeWords(texto, mensagemOriginal);
    if (inventadas.length) {
      return tagline(`subtítulo com data que o cliente não disse: ${inventadas.join(", ")}`);
    }
  }
  return { texto, origem: "gpt" };
}
