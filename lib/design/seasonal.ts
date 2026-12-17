// Campanhas sazonais / datas comemorativas do segmento de beleza: uma exceção elegante à paleta
// da marca. Funções puras (testáveis sem Supabase nem GPT):
//  - reconhecer a data no pedido ("campanha de Natal", "promoção pro Dia das Mães");
//  - a paleta editorial da data (4 papéis, contraste ≥ 4.5:1) e a versão "equilíbrio"
//    (fundo da marca + acento da data) para a opção 2;
//  - pedidos de edição: "tema natalino", "usa as cores de Natal", "pode mudar tudo" depois de
//    falar das cores da data, e "volta para as cores da marca".
//
// A data comemorativa é o TEMA da campanha (vai no título/subtítulo e orienta a legenda), nunca
// o "dia de postar". As cores sazonais valem só para o post da campanha: não entram na memória
// de aprovações como gosto permanente do estúdio (lib/design/approval-memory).

import { adaptToBackground, contrastRatio, ensureContrast, isHexColor, MIN_CONTRAST, mixColors, tituloLegivel } from "@/lib/design/color";
import type { BrandPalette } from "@/lib/design/styles";

/** Igual a normalizeText (lib/design/copy), sem importá-la: copy.ts usa este módulo. */
function normalizeText(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, " ").trim();
}

export const DATAS_COMEMORATIVAS_IDS = [
  "natal", "ano_novo", "namorados", "maes", "mulher", "black_friday", "carnaval", "pascoa", "outubro_rosa",
  "pais", "sao_joao", "dia_cliente", "aniversario_estudio",
] as const;
export type DataComemorativaId = (typeof DATAS_COMEMORATIVAS_IDS)[number];

/**
 * Campanha fora dos presets (Primavera, Halloween, Setembro Amarelo, Dia da Amiga…): o nome e uma
 * paleta editorial gerada (GPT ou heurística), sempre validada pelo motor de contraste.
 */
export const ID_PERSONALIZADA = "personalizada" as const;
export type IdCampanha = DataComemorativaId | typeof ID_PERSONALIZADA;

/** Tema livre: nome da data/campanha e a paleta validada (contraste ≥ 4.5:1). */
export interface TemaLivre {
  nome: string;
  paleta: BrandPalette;
}

/** "tema" = paleta completa da data; "equilibrio" = fundo da marca com o acento da data. */
export type ModoSazonal = "tema" | "equilibrio";

/** Campanha sazonal aplicada a um post (vive no estado do post, nunca na marca). */
export interface Sazonal {
  id: IdCampanha;
  modo: ModoSazonal;
  /** Só na campanha personalizada: o nome e a paleta gerada. */
  tema?: TemaLivre;
}

export interface DataComemorativa {
  id: IdCampanha;
  /** Nome como a cliente fala ("Natal", "Dia das Mães"). */
  nome: string;
  /** Chamada curta para o subtítulo quando o texto da arte não cita a data. */
  chamada: string;
  /** Selo opcional (só quando a cliente não deu um valor de oferta). */
  selo: string;
  /** Nome da paleta (aparece na mensagem: "com as cores de Natal — Pinheiro & Dourado"). */
  nomePaleta: string;
  /** Paleta editorial completa: fundo, título, destaque, texto (contraste ≥ 4.5:1). */
  paleta: BrandPalette;
  /** Clima da legenda (vai para o GPT). */
  clima: string;
  /** Termos que identificam a data no texto normalizado (sem acento, minúsculo). */
  re: RegExp;
}

export const DATAS_COMEMORATIVAS: Record<DataComemorativaId, DataComemorativa> = {
  natal: {
    id: "natal",
    nome: "Natal",
    chamada: "Especial de Natal",
    selo: "NATAL",
    nomePaleta: "Pinheiro & Dourado",
    paleta: { fundo: "#1F3A2F", titulo: "#E6CC94", destaque: "#D9B77A", texto: "#F1E9DA" },
    clima: "Natal: aconchego, presente para si mesma, brilho delicado e fim de ano — sem clichê de 'magia do Natal'",
    re: /(?<![a-z])(?<!pre[\s-])natal(?:ino|ina|inos|inas)?(?![a-z])|(?<![a-z])noite feliz(?![a-z])/,
  },
  ano_novo: {
    id: "ano_novo",
    nome: "Ano Novo",
    chamada: "Especial de Ano Novo",
    selo: "ANO NOVO",
    nomePaleta: "Noite & Champanhe",
    paleta: { fundo: "#17161B", titulo: "#E8D3A6", destaque: "#D8BD86", texto: "#EEE8DE" },
    clima: "Ano Novo / Réveillon: recomeço, virada, chegar linda à festa, brilho champanhe",
    re: /(?<![a-z])(?:ano novo|reveillon|revellion|virada do ano|ano que vem chegando)(?![a-z])/,
  },
  namorados: {
    id: "namorados",
    nome: "Dia dos Namorados",
    chamada: "Dia dos Namorados",
    selo: "NAMORADOS",
    nomePaleta: "Bordô & Rosé",
    paleta: { fundo: "#541A27", titulo: "#F2D2D0", destaque: "#E8B4B4", texto: "#F6E8E4" },
    clima: "Dia dos Namorados: encontro especial, autoestima, se sentir linda a dois (ou para si)",
    re: /(?<![a-z])(?:dia dos namorados|namorados|valentine)(?![a-z])/,
  },
  maes: {
    id: "maes",
    nome: "Dia das Mães",
    chamada: "Especial Dia das Mães",
    selo: "DIA DAS MÃES",
    nomePaleta: "Rosé & Amora",
    paleta: { fundo: "#F6E9E5", titulo: "#7A3446", destaque: "#7E3A4C", texto: "#56363D" },
    clima: "Dia das Mães: cuidado, gratidão, presente para a mãe, um momento só dela",
    re: /(?<![a-z])(?:dia das maes|dias das maes|mes das maes|para as maes|pras maes|mamaes)(?![a-z])/,
  },
  mulher: {
    id: "mulher",
    nome: "Dia da Mulher",
    chamada: "Dia da Mulher",
    selo: "DIA DA MULHER",
    nomePaleta: "Lavanda & Ameixa",
    paleta: { fundo: "#EFE5EE", titulo: "#5A2752", destaque: "#65305D", texto: "#4B3447" },
    clima: "Dia Internacional da Mulher: força, autocuidado, celebrar quem ela é — sem tom de 'mulher guerreira' clichê",
    re: /(?<![a-z])(?:dia (?:internacional )?da mulher|dia das mulheres|mes da mulher|8 de marco|oito de marco)(?![a-z])/,
  },
  black_friday: {
    id: "black_friday",
    nome: "Black Friday",
    chamada: "Black Friday",
    selo: "BLACK FRIDAY",
    nomePaleta: "Ônix & Ouro",
    paleta: { fundo: "#121212", titulo: "#EBDCC6", destaque: "#D4B483", texto: "#E7E1D8" },
    clima: "Black Friday: oportunidade real e elegante, vagas limitadas, sem gritaria de liquidação",
    re: /(?<![a-z])(?:black ?friday|black fraide|black week|semana black|esquenta black)(?![a-z])/,
  },
  carnaval: {
    id: "carnaval",
    nome: "Carnaval",
    chamada: "Especial de Carnaval",
    selo: "CARNAVAL",
    nomePaleta: "Anil & Coral",
    paleta: { fundo: "#1E2846", titulo: "#F2CDB0", destaque: "#E9AE8C", texto: "#ECE6EE" },
    clima: "Carnaval: alegria, resistência no calor, beleza que dura a folia inteira",
    re: /(?<![a-z])(?:carnaval|carnavalesc[ao]s?|folia|pre carnaval|bloquinho)(?![a-z])/,
  },
  pascoa: {
    id: "pascoa",
    nome: "Páscoa",
    chamada: "Especial de Páscoa",
    selo: "PÁSCOA",
    nomePaleta: "Creme & Cacau",
    paleta: { fundo: "#F4EDE2", titulo: "#5A3A2C", destaque: "#6A4636", texto: "#574538" },
    clima: "Páscoa: renovação, doçura, presente diferente do chocolate",
    re: /(?<![a-z])(?:pascoa|pascoal|semana santa)(?![a-z])/,
  },
  outubro_rosa: {
    id: "outubro_rosa",
    nome: "Outubro Rosa",
    chamada: "Outubro Rosa",
    selo: "OUTUBRO ROSA",
    nomePaleta: "Rosa Laço & Vinho",
    paleta: { fundo: "#F8E7EB", titulo: "#9C2F4B", destaque: "#962D48", texto: "#5B3441" },
    clima: "Outubro Rosa: autocuidado e prevenção do câncer de mama, acolhimento, lembrete do autoexame — tom respeitoso",
    re: /(?<![a-z])outubro rosa(?![a-z])/,
  },
  pais: {
    id: "pais",
    nome: "Dia dos Pais",
    chamada: "Especial Dia dos Pais",
    selo: "DIA DOS PAIS",
    nomePaleta: "Petróleo & Conhaque",
    paleta: { fundo: "#1D2A31", titulo: "#E0C8A2", destaque: "#CDAA78", texto: "#E8E3DA" },
    clima: "Dia dos Pais: presente com cuidado e estilo, um momento para ele (ou para presentear o pai) — sem clichê de 'super-herói'",
    re: /(?<![a-z])(?:dia dos pais|dia dos papais|pro papai|para o papai|pros pais|para os pais)(?![a-z])/,
  },
  sao_joao: {
    id: "sao_joao",
    nome: "São João",
    chamada: "Especial de São João",
    selo: "SÃO JOÃO",
    nomePaleta: "Palha & Urucum",
    paleta: { fundo: "#F3E7D2", titulo: "#7C3220", destaque: "#86381F", texto: "#5A3D2B" },
    clima: "São João / festa junina: arraiá, chegar linda na festa, beleza que aguenta a noite toda — alegre, sem caricatura",
    re: /(?<![a-z])(?:sao joao|festa junina|festas juninas|junin[oa]s?|arraia|arraial|forro de sao joao)(?![a-z])/,
  },
  dia_cliente: {
    id: "dia_cliente",
    nome: "Dia do Cliente",
    chamada: "Especial Dia do Cliente",
    selo: "DIA DO CLIENTE",
    nomePaleta: "Ameixa & Pérola",
    paleta: { fundo: "#F4EEE8", titulo: "#4E3359", destaque: "#573A63", texto: "#4B4048" },
    clima: "Dia do Cliente: gratidão a quem confia no estúdio, um mimo de agradecimento — próximo e sincero",
    re: /(?<![a-z])(?:dia d[oa] cliente|dia dos clientes|dia das clientes|semana d[oa] cliente|mes d[oa] cliente)(?![a-z])/,
  },
  aniversario_estudio: {
    id: "aniversario_estudio",
    nome: "Aniversário do Estúdio",
    chamada: "Aniversário do Estúdio",
    selo: "ANIVERSÁRIO",
    nomePaleta: "Cacau & Champanhe",
    paleta: { fundo: "#241C1E", titulo: "#E8D0A5", destaque: "#D7B680", texto: "#EFE7DE" },
    clima: "Aniversário do estúdio: celebração, gratidão às clientes, presente de aniversário para elas — festivo e elegante",
    re: /(?<![a-z])(?:aniversario (?:do|de|da) (?:meu |nosso )?(?:estudio|studio|salao|espaco|clinica|loja|empresa|marca)|niver do (?:estudio|studio|salao|espaco)|\d+ anos (?:do|de) (?:meu |nosso )?(?:estudio|studio|salao|espaco)|aniversario de \d+ anos)(?![a-z])/,
  },
};

export function isDataComemorativaId(v: unknown): v is DataComemorativaId {
  return typeof v === "string" && (DATAS_COMEMORATIVAS_IDS as readonly string[]).includes(v);
}

export function isIdCampanha(v: unknown): v is IdCampanha {
  return v === ID_PERSONALIZADA || isDataComemorativaId(v);
}

function isPaleta(p: unknown): p is BrandPalette {
  if (typeof p !== "object" || p === null) return false;
  const o = p as Record<string, unknown>;
  return ["fundo", "titulo", "destaque", "texto"].every((k) => isHexColor(o[k]));
}

export function isSazonal(v: unknown): v is Sazonal {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (o.modo !== "tema" && o.modo !== "equilibrio") return false;
  if (isDataComemorativaId(o.id)) return true;
  const t = o.tema as Record<string, unknown> | undefined;
  return o.id === ID_PERSONALIZADA && typeof t?.nome === "string" && t.nome.trim().length > 0 && isPaleta(t.paleta);
}

/** Dados de exibição de qualquer campanha (preset ou personalizada). */
export function infoDaCampanha(s: Pick<Sazonal, "id" | "tema">): DataComemorativa {
  if (s.id !== ID_PERSONALIZADA) return DATAS_COMEMORATIVAS[s.id];
  const nome = s.tema?.nome?.trim() || "a data";
  const n = normalizeText(nome).replace(/[.*+?^${}()|[\]\\]/g, "");
  return {
    id: ID_PERSONALIZADA,
    nome,
    chamada: /^(dia|mes|semana|especial)\b/.test(n) ? nome : `Especial de ${nome}`,
    selo: nome.toLocaleUpperCase("pt-BR"),
    nomePaleta: "paleta editorial criada para a data",
    paleta: s.tema?.paleta ?? paletaBaseDoTema(nome),
    clima: `${nome}: o clima dessa data/estação, com elegância de estúdio — sem clichê`,
    re: new RegExp(`(?<![a-z])${n.split(" ").join("\\s+")}(?![a-z])`),
  };
}

// ---------------------------------------------------------------------------
// Temas livres (fora dos presets): reconhecer, nomear e gerar a paleta
// ---------------------------------------------------------------------------

const MESES = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const CORES_CAMPANHA = "branco|roxo|verde|amarelo|azul|laranja|vermelho|dourado|lilas|cinza|marrom|prata|preto";
/** Temas conhecidos fora dos presets (nome normalizado → como a cliente lê). */
const TEMAS_CONHECIDOS: [RegExp, string][] = [
  [/(?<![a-z])(?:halloween|haloween|dia das bruxas)(?![a-z])/, "Halloween"],
  [/(?<![a-z])primavera(?![a-z])/, "Primavera"],
  [/(?<![a-z])verao(?![a-z])/, "Verão"],
  [/(?<![a-z])outono(?![a-z])/, "Outono"],
  [/(?<![a-z])inverno(?![a-z])/, "Inverno"],
  [/(?<![a-z])volta as aulas(?![a-z])/, "Volta às Aulas"],
  [/(?<![a-z])ferias(?![a-z])/, "Férias"],
];
const MES_COLORIDO = new RegExp(`(?<![a-z])(${MESES}) (${CORES_CAMPANHA})(?![a-z])`);
/** "Dia da Amiga", "Dia das Crianças", "Dia Internacional da Beleza" (os presets vêm antes). */
const DIA_DE = /(?<![a-z])dia (?:internacional |nacional |mundial )?(do|da|dos|das) ([a-z]{3,})(?![a-z])/;
/** "dia do/da X" que não é data comemorativa. */
const DIA_DE_COMUM = /^(?:semana|mes|ano|pagamento|atendimento|agendamento|procedimento|servico|post|aplicacao|manutencao|retorno|sessao|folga|trabalho|evento|curso|promocao|consulta|avaliacao)$/;
const ACENTOS_NOME: Record<string, string> = {
  verao: "Verão", maes: "Mães", avos: "Avós", criancas: "Crianças", lilas: "Lilás", marco: "Março", sao: "São", joao: "João",
  ferias: "Férias", irmaos: "Irmãos", irmas: "Irmãs", sogras: "Sogras", noivas: "Noivas", esteticista: "Esteticista",
};
const PARTICULAS = new Set(["do", "da", "dos", "das", "de", "e"]);
function nomeLegivel(normalizado: string): string {
  return normalizado
    .split(" ")
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : ACENTOS_NOME[w] ?? w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Tema/data FORA dos presets citado no texto ("Halloween", "Setembro Amarelo", "Dia da Amiga"), ou null. */
export function temaLivreCitado(texto: string | null | undefined): string | null {
  if (!texto?.trim()) return null;
  const t = normalizeText(texto);
  if (dataComemorativaCitada(t)) return null;
  for (const [re, nome] of TEMAS_CONHECIDOS) if (re.test(t)) return nome;
  const mes = MES_COLORIDO.exec(t);
  if (mes) return nomeLegivel(`${mes[1]} ${mes[2]}`);
  const dia = DIA_DE.exec(t);
  if (dia && !DIA_DE_COMUM.test(dia[2])) return nomeLegivel(`dia ${dia[1]} ${dia[2]}`);
  return null;
}

/** O texto é o nome de uma data/tema comemorativo (preset ou livre)? Nunca é "dia de postar". */
export function ehTemaComemorativo(texto: string | null | undefined, temaDoPost?: string | null): boolean {
  if (!texto?.trim()) return false;
  if (dataComemorativaCitada(texto) || temaLivreCitado(texto)) return true;
  const t = normalizeText(texto);
  const tema = temaDoPost ? normalizeText(temaDoPost) : "";
  return Boolean(tema) && (t === tema || t.includes(tema) || tema.includes(t));
}

/** Matiz/saturação (HSL) para suavizar cores berrantes vindas do GPT. */
function suavizar(hex: string, maxSat = 0.72): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return hex.toUpperCase();
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  if (sat <= maxSat) return hex.toUpperCase();
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  const q = l < 0.5 ? l * (1 + maxSat) : l + maxSat - l * maxSat, p = 2 * l - q;
  const canal = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
  };
  return "#" + [canal(h + 1 / 3), canal(h), canal(h - 1 / 3)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Paletas de partida por palavra-chave do tema (dessaturadas, de estúdio — nunca neon). */
const BASES_TEMA: [RegExp, BrandPalette][] = [
  [/halloween|bruxa/, { fundo: "#1B1714", titulo: "#E3A867", destaque: "#D99A5B", texto: "#EDE3D6" }],
  [/primavera|flor/, { fundo: "#F3EEE6", titulo: "#4F6B4C", destaque: "#7A4458", texto: "#4A4A42" }],
  [/verao|praia|sol/, { fundo: "#F5EBDD", titulo: "#9A4A2C", destaque: "#94452A", texto: "#5A4334" }],
  [/outono/, { fundo: "#2E1F17", titulo: "#E0B07A", destaque: "#D19A63", texto: "#EFE4D6" }],
  [/inverno|frio/, { fundo: "#1F2A36", titulo: "#DCE6EE", destaque: "#B9CBD8", texto: "#E6ECF1" }],
  [/amarelo|dourado/, { fundo: "#2B2620", titulo: "#E8C766", destaque: "#E0BC55", texto: "#F0E9DA" }],
  [/azul/, { fundo: "#1D2B45", titulo: "#CBD9EE", destaque: "#A9C1E2", texto: "#E7EDF6" }],
  [/verde/, { fundo: "#1F3328", titulo: "#CFE0C8", destaque: "#A9C7A0", texto: "#E7EFE3" }],
  [/laranja/, { fundo: "#2A1D16", titulo: "#EDB48A", destaque: "#E29E6E", texto: "#F2E7DD" }],
  [/roxo|lilas/, { fundo: "#2A1F33", titulo: "#D9C6E8", destaque: "#C2A6DA", texto: "#EEE7F3" }],
  [/vermelho/, { fundo: "#3A1418", titulo: "#F0C9C4", destaque: "#E3A39C", texto: "#F4E7E4" }],
  [/branco|prata|cinza/, { fundo: "#F4F2EE", titulo: "#3B3A38", destaque: "#4A4642", texto: "#4D4A46" }],
  [/amiga|amigo|crianca|avos|irma/, { fundo: "#F6EAE6", titulo: "#7A3F4E", destaque: "#7E4352", texto: "#56393F" }],
];
const BASE_NEUTRA: BrandPalette = { fundo: "#F3ECE3", titulo: "#5B4636", destaque: "#6B5242", texto: "#5A4C42" };

/** Paleta de partida para um tema livre (sem GPT): pela palavra-chave, ou champanhe neutro. */
export function paletaBaseDoTema(nome: string): BrandPalette {
  const n = normalizeText(nome);
  return BASES_TEMA.find(([re]) => re.test(n))?.[1] ?? BASE_NEUTRA;
}

/**
 * Valida uma paleta de tema (do GPT ou da heurística): hex válidos (o que faltar vem da paleta
 * de partida do tema), cores berrantes suavizadas e contraste ≥ 4.5:1 para texto, título e
 * destaque sobre o fundo (e o fundo sobre o destaque, no botão).
 */
export function validarPaletaTema(p: Partial<Record<keyof BrandPalette, unknown>> | null | undefined, nome: string): BrandPalette {
  const base = paletaBaseDoTema(nome);
  const cor = (k: keyof BrandPalette) => suavizar(isHexColor(p?.[k]) ? (p![k] as string) : base[k]);
  const fundo = cor("fundo");
  const legivel = (c: string) => {
    const a = adaptToBackground(c, fundo, MIN_CONTRAST);
    return contrastRatio(a, fundo) >= MIN_CONTRAST ? a : ensureContrast(a, fundo);
  };
  return { fundo, titulo: legivel(cor("titulo")), destaque: legivel(cor("destaque")), texto: legivel(cor("texto")) };
}

/** Campanha personalizada a partir de um nome (e da paleta sugerida pelo GPT, se houver). */
export function campanhaPersonalizada(nome: string, paleta?: Partial<Record<keyof BrandPalette, unknown>> | null, modo: ModoSazonal = "tema"): Sazonal {
  const limpo = nome.replace(/\s+/g, " ").trim().slice(0, 40);
  return { id: ID_PERSONALIZADA, modo, tema: { nome: limpo, paleta: validarPaletaTema(paleta, limpo) } };
}

/**
 * Campanha do pedido de um post novo: preset citado (no texto ou no nome dado pelo GPT), senão o
 * tema livre do GPT (com a paleta dele, validada) desde que o pedido fale dele, senão o tema
 * livre reconhecido no texto (paleta da heurística). Null = post comum.
 */
export function campanhaDoPedido(
  texto: string,
  temaGpt?: { nome?: string; fundo?: string; titulo?: string; destaque?: string; texto?: string } | null,
): Sazonal | null {
  const preset = dataComemorativaCitada(texto);
  if (preset) return { id: preset, modo: "tema" };
  const nomeGpt = temaGpt?.nome?.trim() ?? "";
  const presetGpt = nomeGpt ? dataComemorativaCitada(nomeGpt) : null;
  const livre = temaLivreCitado(texto);
  const t = normalizeText(texto);
  const falouDoTemaGpt = nomeGpt && (Boolean(livre) || normalizeText(nomeGpt).split(" ").some((w) => w.length >= 4 && !PARTICULAS.has(w) && t.includes(w)));
  if (presetGpt && falouDoTemaGpt) return { id: presetGpt, modo: "tema" };
  if (nomeGpt && falouDoTemaGpt) return campanhaPersonalizada(livre && !normalizeText(nomeGpt).includes(normalizeText(livre)) ? livre : nomeGpt, temaGpt);
  return livre ? campanhaPersonalizada(livre) : null;
}

/** Data comemorativa citada no texto ("campanha de Natal", "pro Dia das Mães"), ou null. */
export function dataComemorativaCitada(texto: string | null | undefined): DataComemorativaId | null {
  if (!texto?.trim()) return null;
  const t = normalizeText(texto);
  // Ordem importa: "Outubro Rosa" antes de qualquer outra leitura; Natal ≠ "pré-natal".
  for (const id of DATAS_COMEMORATIVAS_IDS) if (DATAS_COMEMORATIVAS[id].re.test(t)) return id;
  return null;
}

/** Paleta da campanha: a completa da data ("tema") ou o fundo da marca com o acento da data. */
export function paletaSazonal(s: Sazonal, marca?: BrandPalette | null): BrandPalette {
  const data = infoDaCampanha(s);
  if (s.modo === "tema" || !marca) return data.paleta;
  // Equilíbrio: a identidade da marca (fundo e texto) com o título e o acento da data, legíveis.
  // Sobre fundo claro o dourado do Natal sumiria (ou viraria marrom): a cor de fundo da data
  // (verde-pinheiro, bordô…) assume o título e o acento — continua sendo a cor da data.
  const daData = (min: number, ...cores: string[]) => cores.find((c) => contrastRatio(c, marca.fundo) >= min);
  const tituloData = daData(3, data.paleta.titulo, data.paleta.destaque, data.paleta.fundo) ?? data.paleta.titulo;
  const destaqueData = daData(4.5, data.paleta.destaque, data.paleta.fundo, data.paleta.titulo) ?? data.paleta.destaque;
  // Fundo escuro da marca (grafite, malva noturno): o dourado puro da data vira "mostarda sobre
  // chumbo". Clareado com champanhe ele fica sofisticado e continua sendo a cor da data.
  const escuro = contrastRatio("#FFFFFF", marca.fundo) >= 7;
  const champanhe = (c: string) => (escuro ? mixColors(c, "#F4ECDF", 0.32) : c);
  const titulo = champanhe(tituloData);
  const destaque = champanhe(destaqueData);
  return {
    fundo: marca.fundo,
    texto: marca.texto,
    titulo: tituloLegivel(titulo, marca.fundo),
    destaque: adaptToBackground(destaque, marca.fundo),
  };
}

// ---------------------------------------------------------------------------
// Pedidos de edição
// ---------------------------------------------------------------------------

/** "cores/paleta/tema/clima/tons/decoração" — o pedido fala do visual temático. */
const VISUAL_TEMATICO = /(?<![a-z])(?:cor|cores|paleta|tema|tematic[ao]|clima|tons?|decora\w*|vibe|cara de|visual)(?![a-z])/;
/** Forma adjetiva que já é pedido de tema ("natalino", "carnavalesco"). */
const ADJETIVO_TEMA = /(?<![a-z])(?:natalin[oa]s?|carnavalesc[oa]s?|pascoal)(?![a-z])/;
/** "pode mudar tudo", "muda tudo", "todas as cores", "a arte inteira". */
const MUDAR_TUDO = /(?<![a-z])(?:(?:pode\s+)?(?:muda|mudar|trocar|troca|aplica|aplicar|usa|usar|coloca|colocar)?\s*(?:tudo|todas?(?:\s+as\s+cores)?|a arte (?:toda|inteira)|inteir[oa]|completo|completa|geral)|em tudo|tudo mesmo)(?![a-z])/;
/** "volta para as cores da marca", "tira o tema", "cores normais". */
const VOLTAR_MARCA =
  /(?<![a-z])(?:volt\w*\s+(?:(?:pra|para|a|as|o|ao)\s+)*(?:(?:minhas|minha|nossas?)\s+)?(?:cores|paleta|identidade|visual|padrao)(?:\s+(?:da|de|do)\s+(?:marca|estudio|sempre|antes))?|(?:cores|paleta)\s+(?:normal|normais|original|originais|padrao|de sempre|da marca|do estudio)|tir\w*\s+(?:o\s+)?(?:tema|clima|cores?)\s+(?:natalin\w*|de\s+\w+|tematic\w*|sazona\w*|da data|comemorativ\w*)|sem\s+(?:o\s+)?tema)(?![a-z])/;

export type PedidoSazonal = { tipo: "aplicar"; id: IdCampanha; nome?: string } | { tipo: "voltar_marca" };

/**
 * Pedido de edição sobre o tema da data, ou null:
 * - "tema natalino", "usa as cores de Natal", "deixa com clima de Carnaval" → aplicar a data;
 * - "pode mudar tudo" logo depois de falar das cores da data (anteriores) → aplicar a data;
 * - "volta para as cores da marca" com tema aplicado → voltar à paleta da marca.
 */
export function pedidoSazonal(
  texto: string,
  anteriores: readonly string[] = [],
  atual?: Sazonal | null,
): PedidoSazonal | null {
  const t = normalizeText(texto);
  if (!t) return null;
  if (VOLTAR_MARCA.test(t) && (atual || /(?<![a-z])marca(?![a-z])/.test(t))) return atual ? { tipo: "voltar_marca" } : null;
  const id = dataComemorativaCitada(t);
  if (id && (VISUAL_TEMATICO.test(t) || ADJETIVO_TEMA.test(t))) return { tipo: "aplicar", id };
  // Tema fora dos presets ("usa as cores de Halloween", "tema Primavera"): paleta gerada.
  const livre = id ? null : temaLivreCitado(t);
  if (livre && VISUAL_TEMATICO.test(t)) return { tipo: "aplicar", id: ID_PERSONALIZADA, nome: livre };
  // Resposta curta ("pode mudar tudo") ao pedido de cores temáticas feito logo antes.
  if (MUDAR_TUDO.test(t) && t.split(" ").length <= 8) {
    for (const a of [...anteriores].reverse()) {
      const na = normalizeText(a);
      const ida = dataComemorativaCitada(na);
      if (ida && (VISUAL_TEMATICO.test(na) || ADJETIVO_TEMA.test(na))) return { tipo: "aplicar", id: ida };
      const livreA = ida ? null : temaLivreCitado(na);
      if (livreA && VISUAL_TEMATICO.test(na)) return { tipo: "aplicar", id: ID_PERSONALIZADA, nome: livreA };
    }
    if (atual && atual.modo === "equilibrio") return { tipo: "aplicar", id: atual.id, ...(atual.tema ? { nome: atual.tema.nome } : {}) };
  }
  return null;
}

/** O pedido é SÓ a confirmação/tema (nada mais para o interpretador aplicar)? */
export function soPedidoSazonal(texto: string): boolean {
  const t = normalizeText(texto)
    .replace(VOLTAR_MARCA, " ")
    .replace(MUDAR_TUDO, " ")
    .replace(/(?<![a-z])(?:usa|usar|coloca|colocar|aplica|aplicar|deixa|deixar|faz|fazer|quero|pode|com|o|a|as|os|de|do|da|no|na|em|um|uma|e|pra|para|por favor|pfv|tema|tematic[ao]|clima|cores?|paleta|tons?|estilo|visual|vibe|natalin[oa]s?|carnavalesc[oa]s?)(?![a-z])/g, " ");
  let semData = DATAS_COMEMORATIVAS_IDS.reduce((acc, id) => acc.replace(new RegExp(DATAS_COMEMORATIVAS[id].re.source, "g"), " "), t);
  const livre = temaLivreCitado(texto);
  if (livre) semData = semData.replace(normalizeText(livre), " ");
  return semData.replace(/[^a-z0-9]+/g, "").length === 0;
}

/** O texto cita a campanha (preset pelo termo; personalizada pelo nome)? */
export function citaCampanha(texto: string, s: Pick<Sazonal, "id" | "tema">): boolean {
  return infoDaCampanha(s).re.test(normalizeText(texto));
}

/** Clima da campanha para a legenda (GPT), ou "". */
export function climaDaCampanha(c: Pick<Sazonal, "id" | "tema"> | DataComemorativaId | null | undefined): string {
  if (!c) return "";
  const d = infoDaCampanha(typeof c === "string" ? { id: c } : c);
  return `Campanha sazonal: ${d.nome}. Clima: ${d.clima}. Cite a data (${d.nome}) de forma natural no corpo da legenda — ela é o tema da campanha, não o dia de postar.`;
}
