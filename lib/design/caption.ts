// Legenda pronta para o Instagram: título, corpo, chamada para ação, contatos da marca e
// hashtags. O corpo e as hashtags vêm do GPT; abertura, chamada e bloco de contato variam
// (escolha estável por legenda) para os posts não saírem todos com a mesma cara.

import type { NicheCategory } from "@/lib/images/niche-photos";
import { normalizeText } from "@/lib/design/copy";
import type { DesignSpec } from "@/lib/design/engine";
import type { PessoaLegenda } from "@/lib/design/brand-dna";
import { capitalizarProcedimentos, categoriaDoProcedimento, type CategoriaProcedimento } from "@/lib/design/kit";

/** Chamada para ação "clássica" de cada nicho (primeira variante). */
// O agendamento é pelo LINK DA BIO (a vitrine com os horários livres); o {canal} ("WhatsApp" quando há
// telefone, senão "direct") fica para dúvidas. Assim a dona não precisa pedir essa troca em todo post.
export const CAPTION_CTA: Record<NicheCategory, string> = {
  estetica_facial: "📲 Agende sua avaliação pelo link da bio. Dúvidas, me chame no {canal}.",
  beleza_cilios_maquiagem: "📲 Os horários da semana estão no link da bio. Dúvidas, me chame no {canal}.",
  cabeleireiro_salao: "📲 Agende seu horário pelo link da bio. Dúvidas, me chame no {canal}.",
  unhas_manicure: "📲 Reserve seu horário pelo link da bio. Dúvidas, me chame no {canal}.",
  barbearia: "📲 Marque seu horário pelo link da bio. Dúvidas, me chame no {canal}.",
};

/** Outras chamadas de agenda (link da bio primeiro; {canal} para quem prefere conversar). */
const CTA_AGENDA: string[] = [
  "📅 Os horários desta semana estão no link da bio — escolha o seu.",
  "Agendamento pelo link da bio ✨ Se preferir, me chama no {canal}.",
  "Seu horário está a um toque: link da bio 📲",
  "Agenda aberta no link da bio. Qualquer dúvida, me chama no {canal} 💬",
];

/** Hashtags-base por nicho, somadas às do GPT (no nicho de cílios/sobrancelhas, pela categoria do post). */
const NICHE_HASHTAGS: Record<NicheCategory, string[]> = {
  estetica_facial: ["estetica", "esteticafacial", "skincare"],
  beleza_cilios_maquiagem: ["cilios", "sobrancelhas", "lashdesigner"],
  cabeleireiro_salao: ["cabelo", "salaodebeleza", "cabeleireira"],
  unhas_manicure: ["unhas", "naildesigner", "nailart"],
  barbearia: ["barbearia", "barber", "cortemasculino"],
};

export const CAPTION_RULES = {
  maxHashtags: 15,
  /** Limite do Instagram para legendas. */
  maxCaracteres: 2200,
} as const;

/**
 * Estruturas de legenda. Cada post (e cada reescrita) usa uma diferente da anterior, para a
 * copy não ficar presa ao mesmo molde.
 */
export const ABORDAGENS_LEGENDA = {
  pergunta: "Abra com uma PERGUNTA curta que a cliente se faz (uma dor ou desejo real), responda com a oferta e feche com um convite leve.",
  cena: "Abra descrevendo uma CENA concreta do dia a dia (ex.: acordar já pronta, a foto do evento), conecte ao serviço e feche com um convite.",
  resultado: "Abra direto pelo RESULTADO que a cliente sente/vê, depois o detalhe da oferta, e feche com uma chamada natural.",
  bastidor: "Fale do CUIDADO e da técnica por trás do serviço (como é feito, materiais, atenção ao detalhe), depois a oferta e o convite.",
  lista: "Uma frase de abertura curta + 3 motivos em linhas curtas (cada uma começando com um emoji discreto ou '•') + convite final.",
  direta: "Curta e direta: 2 parágrafos, o primeiro com a oferta e o benefício, o segundo com o convite. Sem rodeios.",
  conversa: "Tom de conversa, como se a profissional falasse com uma cliente querida (primeira pessoa, frases curtas), terminando com um convite.",
} as const;
export type AbordagemLegenda = keyof typeof ABORDAGENS_LEGENDA;
export const ABORDAGENS = Object.keys(ABORDAGENS_LEGENDA) as AbordagemLegenda[];

/** Sorteia uma abordagem diferente da anterior. */
export function proximaAbordagem(anterior?: string | null, aleatorio: () => number = Math.random): AbordagemLegenda {
  const opcoes = ABORDAGENS.filter((a) => a !== anterior);
  return opcoes[Math.floor(aleatorio() * opcoes.length) % opcoes.length];
}

/** Frases feitas que deixam toda legenda igual (proibidas nos prompts e verificadas no código). */
export const CLICHES_LEGENDA = [
  "aproveite nossa promocao",
  "aproveite essa promocao",
  "aproveite esta promocao",
  "e a sua chance",
  "e sua chance",
  "realcar ainda mais",
  "realce ainda mais",
  "sua beleza e autoestima",
  "beleza e autoestima",
  "oportunidade unica",
  "nao perca",
  "imperdivel",
  "corra ja",
  "venha conferir",
  "nao deixe essa",
  "nao deixe de",
  "por apenas",
  // Frases de IA genéricas ("Dê o primeiro passo para a transformação que você merece").
  "primeiro passo",
  "voce merece",
  "transformacao que",
  "permita-se",
  "permita se",
  "jornada de",
  // Vistos nas legendas de curso/Black Friday (teste real no WhatsApp).
  "proximo passo",
  "sonha em se tornar",
  "verdadeira especialista",
  "transforme seu olhar",
  "transformar olhares",
  "realce seu olhar",
  // Tom de anúncio genérico (teste real: "experimentar essa maravilha!", "arrasar em qualquer ocasião!").
  "essa maravilha",
  "experimentar essa",
  "arrasar em",
  "arrase em",
  "pronta para arrasar",
  "qualquer ocasiao",
  "de tirar o folego",
];

// ---------------------------------------------------------------------------
// Categoria do procedimento: sobrancelhas × cílios (hashtags de uma nunca entram na outra)
// ---------------------------------------------------------------------------

export { categoriaDoProcedimento, type CategoriaProcedimento } from "@/lib/design/kit";

const TAG_CILIOS = /(cilio|lash|extensaodecilio|volumerusso|volumebrasileiro|fioafio|foxeyes|rimel|lashlifting)/;
const TAG_SOBRANCELHA = /(sobrancelh|brow|henna|designdesobrancelh|microblading|nanoblading)/;

/** Hashtags-base do nicho de cílios/sobrancelhas para cada categoria. */
const BASE_POR_CATEGORIA: Record<CategoriaProcedimento, string[]> = {
  sobrancelhas: ["sobrancelhas", "designdesobrancelhas", "browdesigner"],
  cilios: ["cilios", "extensaodecilios", "lashdesigner"],
  combo: ["cilios", "sobrancelhas", "lashdesigner"],
};

/** Tira as hashtags da OUTRA categoria (post de sobrancelha sem #cilios, e vice-versa; combo mantém tudo). */
export function hashtagsDaCategoria(tags: readonly string[], categoria: CategoriaProcedimento | null): string[] {
  if (!categoria || categoria === "combo") return [...tags];
  const proibida = categoria === "sobrancelhas" ? TAG_CILIOS : TAG_SOBRANCELHA;
  return tags.filter((t) => !proibida.test(cleanHashtag(t)));
}

/**
 * "Black Friday" é feminino (a sexta-feira): "Nesta Black Friday", "na Black Friday", "da Black
 * Friday" — nunca "Neste/No/Do Black Friday" (erro que o GPT repete).
 */
export function generoBlackFriday(texto: string): string {
  const FEM: Record<string, string> = { neste: "nesta", nesse: "nessa", no: "na", do: "da", deste: "desta", desse: "dessa", o: "a", um: "uma", este: "esta", esse: "essa", ao: "à", pelo: "pela" };
  return texto.replace(/\b(neste|nesse|no|do|deste|desse|o|um|este|esse|ao|pelo)(\s+)(black\s*friday)\b/gi, (_m, art: string, esp: string, bf: string) => {
    const novo = FEM[art.toLowerCase()];
    const caixa = art === art.toUpperCase() && art.length > 1 ? novo.toUpperCase() : art[0] === art[0].toUpperCase() ? novo[0].toUpperCase() + novo.slice(1) : novo;
    return `${caixa}${esp}${bf}`;
  });
}

/** Post de curso / formação / turma (voz de formação profissional, não de atendimento). */
export function ehPostDeCurso(dados: { texto_destaque?: string; acao_promocional?: string; servicos?: string[]; subtitulo?: string }): boolean {
  return /\b(curso|cursos|formacao|formacoes|turma|turmas|workshop|mentoria|masterclass|treinamento|capacitacao|aluna|alunas)\b/.test(
    normalizeText([dados.texto_destaque, dados.acao_promocional, dados.subtitulo, ...(dados.servicos ?? [])].filter(Boolean).join(" ")),
  );
}

/** Instrução de voz para posts de curso (prompts da extração, da frase da arte e da legenda). */
export const VOZ_DE_FORMACAO =
  "POST DE CURSO/FORMAÇÃO: fale com futuras PROFISSIONAIS (alunas), não com a cliente final. Use a voz de formação: " +
  "técnica, método, prática, turma, vagas, certificação (só cite vagas, certificado, apostila ou datas se a cliente disse). " +
  "PROIBIDO chamada de atendimento para cliente final (\"transforme seu olhar\", \"realce seu olhar\", \"agende seu horário\"): " +
  "a chamada é garantir a vaga / chamar no WhatsApp para a turma.";

/**
 * Polimento determinístico dos clichês que têm troca neutra ("por apenas R$ 120" → "por R$ 120"):
 * o GPT insiste neles, e reescrever a legenda inteira por uma palavra não compensa.
 */
export function polirLegenda(texto: string): string {
  return generoBlackFriday(texto.replace(/\b(por|Por|POR) apenas\b/g, "$1").replace(/\bapenas (R\$)/g, "$1"));
}

/**
 * Rede final: se o GPT insistiu num clichê depois da nova tentativa, a FRASE que o contém sai
 * (a legenda fica sem ele, sem reescrever o resto). Nunca esvazia um parágrafo inteiro.
 */
export function semFrasesComCliche(texto: string): string {
  if (!clichesNaLegenda(texto).length) return texto;
  return texto
    .split(/\n/)
    .map((linha) => {
      if (!clichesNaLegenda(linha).length) return linha;
      const frases = linha.match(/[^.!?]+[.!?]*\s*/g) ?? [linha];
      const limpas = frases.filter((f) => !clichesNaLegenda(f).length);
      return limpas.length ? limpas.join("").trim() : "";
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Clichês encontrados no texto (normalizado, sem acentos). */
export function clichesNaLegenda(texto: string): string[] {
  const t = normalizeText(texto);
  return CLICHES_LEGENDA.filter((c) => t.includes(c));
}

// ---------------------------------------------------------------------------
// Fidelidade da legenda: dia de postar, voz em 1ª pessoa, hashtags do post
// ---------------------------------------------------------------------------

/** Palavra-chave do dia de postar ("segunda-feira" → "segunda"; "amanhã" → "amanha"). */
function chaveDoDia(dia: string): string {
  return normalizeText(dia).replace(/^(n[ao]s?|na|no|pra|para|pro|em|de|d[ao]) /, "").replace(/\s*feira$/, "").trim();
}

/** Palavras de "quando" que não cabem no corpo quando a cliente só disse o dia de PUBLICAR. */
const QUANDO_GENERICO = ["amanha", "hoje", "hoje a noite"];

/**
 * Trecho da legenda que cita o dia de postar sem ele ser condição da oferta ("segunda-feira",
 * "amanhã"), ou null. A legenda pode ir ao ar em outro dia: a data só entra se for da oferta.
 */
export function diaDePostarNaLegenda(legenda: string, diaDePostar: string | null | undefined, oferta = ""): string | null {
  if (!diaDePostar?.trim()) return null;
  const t = ` ${normalizeText(legenda)} `;
  const o = ` ${normalizeText(oferta)} `;
  const chaves = [chaveDoDia(diaDePostar), ...QUANDO_GENERICO].filter((c, i, a) => c.length >= 4 && a.indexOf(c) === i);
  return chaves.find((c) => t.includes(` ${c} `) && !o.includes(` ${c} `)) ?? null;
}

/** Tira da legenda as frases que citam o dia de postar (rede de segurança depois do GPT). */
export function semDiaDePostar(legenda: string, diaDePostar: string | null | undefined, oferta = ""): string {
  if (!diaDePostarNaLegenda(legenda, diaDePostar, oferta)) return legenda;
  const paragrafos = legenda.split(/\n\s*\n/).map((p) =>
    p
      .split(/(?<=[.!?…])\s+/)
      .filter((frase) => !diaDePostarNaLegenda(frase, diaDePostar, oferta))
      .join(" ")
      .trim(),
  );
  return paragrafos.filter(Boolean).join("\n\n");
}

/** A legenda fala da própria marca em 3ª pessoa ("No Emily Matos Studio, usamos…")? */
export function marcaEmTerceiraPessoa(legenda: string, nomeMarca: string | null | undefined): boolean {
  const nome = normalizeText(nomeMarca ?? "").trim();
  if (nome.length < 3) return false;
  // O nome inteiro ou as 2 primeiras palavras dele ("emily matos") no corpo = falando de si em 3ª pessoa.
  const curto = nome.split(" ").slice(0, 2).join(" ");
  const t = ` ${normalizeText(legenda)} `;
  return t.includes(` ${nome} `) || (curto.length >= 6 && curto !== nome && t.includes(` ${curto} `));
}

/** Hashtags de curso/turma: só entram em post que divulga curso. */
const TAG_DE_CURSO = /(curso|cursos|turma|workshop|mentoria|formacao|aula|aulas|capacitacao)/;
const POST_DE_CURSO = /\b(curso|cursos|turma|workshop|mentoria|formacao|aula|aulas|capacitacao|alunas?)\b/;

/**
 * Termos de serviço do catálogo de beleza: hashtag com um deles só entra se o post fala daquele
 * serviço (nada de despejar o catálogo inteiro num post de um procedimento só).
 */
const TERMOS_DE_SERVICO = [
  "limpezadepele", "peeling", "microagulhamento", "drenagem", "massagem", "botox", "preenchimento",
  "harmonizacao", "depilacao", "dermaplaning", "radiofrequencia", "criolipolise", "lipo", "modeladora",
  "lashlifting", "extensaodecilios", "volumerusso", "fioafio", "henna", "browlamination", "micropigmentacao",
  "designdesobrancelha", "maquiagem", "make", "alongamento", "fibradevidro", "gel", "blindagem", "esmaltacao",
  "pedicure", "spadospes", "progressiva", "botoxcapilar", "mechas", "luzes", "morena", "coloracao", "escova",
  "hidratacao", "cronograma", "penteado", "barba", "degrade", "navalhado", "pigmentacao", "selagem",
];

/**
 * Hashtags fiéis ao post: tira as de curso (quando o post não é de curso) e as de serviços que o
 * post não cita. `tema` = título, subtítulo, oferta, serviços e corpo do post.
 */
export function hashtagsDoPost(tags: readonly string[], tema: string): string[] {
  const t = normalizeText(tema);
  const compacto = t.replace(/[^a-z0-9]/g, "");
  const ehCurso = POST_DE_CURSO.test(t);
  return tags.filter((tag) => {
    const c = cleanHashtag(tag);
    if (!ehCurso && TAG_DE_CURSO.test(c)) return false;
    const servico = TERMOS_DE_SERVICO.find((s) => c.includes(s));
    if (!servico) return true;
    // Serviço citado no post (as palavras coladas, ou o radical) → a hashtag é do post.
    return compacto.includes(servico) || compacto.includes(servico.slice(0, Math.max(5, servico.length - 3)));
  });
}

/** Semelhança (0–1) entre duas legendas, pelas palavras em comum. */
export function semelhancaLegendas(a: string, b: string): number {
  const palavras = (s: string) => new Set(normalizeText(s).split(" ").filter((w) => w.length > 3));
  const A = palavras(a);
  const B = palavras(b);
  if (!A.size || !B.size) return 0;
  let comum = 0;
  for (const w of A) if (B.has(w)) comum++;
  return comum / Math.min(A.size, B.size);
}

/** Hashtag limpa: minúsculas, sem acentos, espaços nem símbolos. */
export function cleanHashtag(tag: string): string {
  return normalizeText(tag.replace(/^#+/, "")).replace(/[^a-z0-9]/g, "");
}

/** Título da legenda em caixa de frase: "20% OFF EM EXTENSÃO DE CÍLIOS" → "20% OFF em extensão de cílios". */
function captionTitle(titulo: string): string {
  const lower = titulo.toLocaleLowerCase("pt-BR");
  // Mantém siglas curtas como "OFF" e valores; capitaliza só a primeira letra.
  const withOff = lower.replace(/\boff\b/g, "OFF");
  return withOff.charAt(0).toLocaleUpperCase("pt-BR") + withOff.slice(1);
}

/** O último parágrafo do corpo já convida a agendar/pedir? Então não repete a chamada fixa. */
function corpoTemChamada(corpo: string): boolean {
  const ultimo = normalizeText(corpo.split(/\n\s*\n/).pop() ?? "");
  return /\b(agend|marc|reserv|chama|chame|me manda|manda (um|uma)|whats|direct|dm|link da bio|link na bio|garant|peca|pedido|encomend)/.test(ultimo);
}

/**
 * Telefone brasileiro legível: "5573999990123" / "73999990123" → "(73) 99999-0123";
 * fixo "7332910000" → "(73) 3291-0000". Outros formatos ficam como vieram.
 */
export function formatPhoneBR(telefone: string): string {
  let d = telefone.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return telefone.trim();
}

function hash(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface CaptionInput {
  legenda: string;
  hashtags: readonly string[];
  /** Dados do post (fonte do tema das hashtags). */
  texto_destaque?: string;
  subtitulo?: string;
  acao_promocional?: string;
  servicos?: readonly string[];
}

/** Chamadas de agenda na voz da equipe (pessoa da legenda = "nós"). */
const CTA_AGENDA_NOS: string[] = [
  "📅 Os horários desta semana estão no link da bio — escolha o seu.",
  "Agendamento pelo link da bio ✨ Se preferir, fala com a gente no {canal}.",
  "Seu horário está a um toque: link da bio 📲",
  "Agenda aberta no link da bio. Qualquer dúvida, chama a gente no {canal} 💬",
];

/** Monta a legenda final (texto puro, pronto para copiar e colar no Instagram). */
export function buildInstagramCaption(spec: DesignSpec, input: CaptionInput, opcoes: { pessoa?: PessoaLegenda | null } = {}): string {
  const corpo = capitalizarProcedimentos(input.legenda, input.servicos ?? [])
    .replace(/\r/g, "")
    // Hashtags só no bloco final: remove as que o GPT deixar no corpo.
    .replace(/[ \t]*#[\p{L}\p{N}_]+/gu, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const tags: string[] = [];
  const tema = [input.texto_destaque, input.subtitulo, input.acao_promocional, ...(input.servicos ?? []), corpo, spec.titulo].filter(Boolean).join(" ");
  // Categoria pelo que o post DIVULGA (serviços, título, oferta); o corpo só desempata.
  const categoria =
    categoriaDoProcedimento([input.texto_destaque, input.subtitulo, input.acao_promocional, ...(input.servicos ?? []), spec.titulo].filter(Boolean).join(" ")) ??
    categoriaDoProcedimento(corpo);
  const base = spec.categoria === "beleza_cilios_maquiagem" && categoria ? BASE_POR_CATEGORIA[categoria] : NICHE_HASHTAGS[spec.categoria];
  for (const t of hashtagsDaCategoria([...hashtagsDoPost(input.hashtags, tema), ...base], categoria)) {
    const c = cleanHashtag(t);
    if (c.length >= 3 && !tags.includes(c)) tags.push(c);
    if (tags.length >= CAPTION_RULES.maxHashtags) break;
  }

  // Variação estável: a mesma legenda sempre monta igual; legendas diferentes variam.
  const h = hash(corpo + spec.titulo);
  // Caixa de frase, mas com a grafia editorial dos procedimentos ("Brow Lamination", nunca "Brow lamination").
  const titulo = capitalizarProcedimentos(captionTitle(spec.titulo), input.servicos ?? []);
  const abertura = [`✨ ${titulo} ✨`, `${titulo} ✨`, titulo][h % 3];

  const canal = spec.telefone ? "WhatsApp" : "direct";
  const ctaNicho = opcoes.pessoa === "primeira_plural" ? CAPTION_CTA[spec.categoria].replace("me chame", "fale com a gente") : CAPTION_CTA[spec.categoria];
  const ctas = [ctaNicho, ...(opcoes.pessoa === "primeira_plural" ? CTA_AGENDA_NOS : CTA_AGENDA)].map((c) => c.replace("{canal}", canal));
  const cta = corpoTemChamada(corpo) ? null : ctas[(h >>> 3) % ctas.length];

  const assinatura = [spec.nomeMarca, spec.handle].filter(Boolean).join(" · ") || null;
  const tel = spec.telefone ? formatPhoneBR(spec.telefone) : null;
  const contatos = [
    // Ícones, uma informação por linha.
    () => [tel && `📞 ${tel}`, spec.cidade && `📍 ${spec.cidade}`, assinatura],
    // Linha corrida.
    () => [[tel && `WhatsApp ${tel}`, spec.cidade].filter(Boolean).join(" · ") || null, assinatura],
    // Endereço primeiro.
    () => [spec.cidade && `📍 Atendimento em ${spec.cidade}`, tel && `💬 ${tel}`, spec.handle ?? spec.nomeMarca],
  ][(h >>> 6) % 3]();

  const blocos = [
    abertura,
    corpo,
    [cta, ...contatos].filter(Boolean).join("\n"),
    tags.map((t) => `#${t}`).join(" "),
  ].filter(Boolean);

  return blocos.join("\n\n").slice(0, CAPTION_RULES.maxCaracteres);
}
