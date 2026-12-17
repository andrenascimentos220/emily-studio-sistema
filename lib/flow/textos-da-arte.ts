// Regras puras (sem GPT, testáveis) para o texto DA ARTE e o tema do post:
//  - "tira o nome X" / "retire o texto X" / "remove X": casa o texto citado com a etiqueta (kicker),
//    o título, o subtítulo ou o botão (CTA) e remove de verdade;
//  - "não é sobre curso": tira o curso inventado (etiqueta, botão "GARANTA SUA VAGA", serviços);
//  - curso só quando ela FALA de curso/turma/alunas/vagas — nunca inventado pelo GPT;
//  - tema mudou (curso → Brow Lamination): etiqueta e botão são recalculados;
//  - "agora cria um para story" logo depois de aprovar: o story herda o post aprovado.

import { normalizeText } from "@/lib/design/copy";
import { categoriaDoProcedimento } from "@/lib/design/kit";
import type { PostData } from "@/lib/ai/openai";

const limpar = (t: string) => normalizeText(t).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Ela falou de curso de verdade (formação para alunas), e não só do procedimento. */
const FALA_DE_CURSO = /\b(curso|cursos|turma|turmas|aluna|alunas|vaga|vagas|formacao|formacoes|workshop|mentoria|masterclass|treinamento|capacitacao)\b/;

export function mencionaCurso(...textos: (string | null | undefined)[]): boolean {
  return FALA_DE_CURSO.test(limpar(textos.filter(Boolean).join(" ")));
}

/** "Não é sobre curso", "não é curso", "isso não é um curso", "não tem nada de curso". */
export function naoESobreCurso(text: string): boolean {
  const t = limpar(text);
  return /\bnao (e|eh|era|seria|tem nada|tem a ver|fala)( (sobre|de|um|uma|com|nada de))*( o| a)? (curso|turma|formacao)\b/.test(t) ||
    /\b(nao|nada) (e |eh )?(de |sobre )?curso\b/.test(t) || /\bsem (ser )?curso\b/.test(t);
}

/** Botão de curso/turma ("GARANTA SUA VAGA", "RESERVE SUA VAGA"): não serve para post de atendimento. */
export function ctaDeCurso(cta: string | null | undefined): boolean {
  return /\b(garant\w*|reserv\w*) (a )?(sua )?vaga\b|\bvagas?\b|\bturma\b|\binscri\w*/.test(limpar(cta ?? ""));
}

/** CTA de atendimento para a cliente final (post de procedimento). */
export const CTA_ATENDIMENTO = "AGENDE PELO LINK DA BIO";

const PALAVRAS_DE_CURSO = /\b(curso|cursos|turma|turmas|formacao|workshop|mentoria|masterclass|treinamento|capacitacao)\b/i;

/** Tira a palavra "curso/turma…" de uma frase ("Curso Advanced Brow" → "Advanced Brow"). */
function semPalavraDeCurso(s: string): string {
  return s.split(/\s+/).filter((w) => !PALAVRAS_DE_CURSO.test(normalizeText(w))).join(" ").replace(/^\s*(de|do|da)\s+/i, "").trim();
}

/** Ela citou um curso da marca pelo NOME ("post do Advanced Brow" sendo o curso cadastrado). */
function citaCursoDaMarca(mensagens: string[], cursos: readonly string[]): boolean {
  const t = ` ${limpar(mensagens.join(" "))} `;
  return cursos.some((c) => {
    const nome = limpar(c).split(" ").filter((w) => !PALAVRAS_DE_CURSO.test(w)).join(" ");
    return nome.length >= 4 && t.includes(` ${nome} `);
  });
}

/**
 * Curso inventado: ela NÃO falou de curso, mas os dados vieram como curso (o GPT puxou um curso da
 * marca). Tira o curso dos serviços, da oferta e dos textos da arte. Ela falou de curso: nada muda.
 */
export function semCursoInventado(
  dados: PostData,
  mensagensDela: string[],
  o: { cursos?: readonly string[]; forcar?: boolean } = {},
): { dados: PostData; mudou: boolean } {
  if (!o.forcar && (mencionaCurso(...mensagensDela) || citaCursoDaMarca(mensagensDela, o.cursos ?? []))) return { dados, mudou: false };
  const texto = [dados.texto_destaque, dados.subtitulo, dados.acao_promocional, ...(dados.servicos ?? [])].filter(Boolean).join(" ");
  if (!PALAVRAS_DE_CURSO.test(normalizeText(texto))) return { dados, mudou: false };
  const servicos = (dados.servicos ?? []).filter((s) => !PALAVRAS_DE_CURSO.test(normalizeText(s)));
  const novo: PostData = {
    ...dados,
    servicos,
    acao_promocional: dados.acao_promocional && PALAVRAS_DE_CURSO.test(normalizeText(dados.acao_promocional)) ? "" : dados.acao_promocional,
    texto_destaque: PALAVRAS_DE_CURSO.test(normalizeText(dados.texto_destaque)) ? semPalavraDeCurso(dados.texto_destaque) || servicos[0] || dados.texto_destaque : dados.texto_destaque,
    ...(dados.subtitulo && PALAVRAS_DE_CURSO.test(normalizeText(dados.subtitulo)) ? { subtitulo: "" } : {}),
  };
  return { dados: novo, mudou: true };
}

// ---------------------------------------------------------------------------
// "Tira o nome X": qual texto da arte ela citou
// ---------------------------------------------------------------------------

export type CampoDeTexto = "kicker" | "titulo" | "subtitulo" | "cta";
export interface TextosDaArte {
  kicker?: string | null;
  titulo?: string | null;
  subtitulo?: string | null;
  cta?: string | null;
}
export interface PedidoRemoverTexto {
  /** Campo que bate com o texto citado; null = não achei (mas é pedido de remover texto). */
  campo: CampoDeTexto | null;
  /** O texto citado, limpo ("advanced brow"). */
  citado: string;
  /** Ela disse que não é sobre curso. */
  naoECurso: boolean;
}

const VERBO_REMOVER = /\b(tir\w*|retir\w*|remov\w*|apag\w*|exclu\w*|delet\w*|some com|sumir com)\b/;
/** Assuntos com ação própria (benefícios, selo, logo, foto, legenda): não são "texto da arte". */
const OUTRO_ALVO = /\b(beneficios?|vantagens?|topicos?|selo|desconto|logo|logotipo|foto|fotos|imagem|legenda|hashtags?|fundo|cor|cores|lista|itens)\b/;
const VAZIAS = new Set(
  ("o a os as um uma nome texto palavra palavras frase escrito escrita ali aqui la esse essa este esta isso isto " +
    "de do da dos das em no na que pq porque pois e eh por favor pfv pf ai daqui dai em cima embaixo tambem so " +
    "nao sobre curso nada ver tem com mais isso para pra etiqueta kicker botao").split(" "),
);

function palavras(t: string): string[] {
  return limpar(t).split(" ").filter((w) => w.length >= 3 && !VAZIAS.has(w));
}

/**
 * "tira o nome ali advanced brow pq não é sobre curso" → campo kicker (se a etiqueta for "CURSO ADVANCED
 * BROW"), citado "advanced brow", naoECurso. Null = não é pedido de remover texto da arte.
 */
export function pedidoDeRemoverTexto(text: string, alvos: TextosDaArte): PedidoRemoverTexto | null {
  const t = limpar(text);
  const naoECurso = naoESobreCurso(text);
  const m = VERBO_REMOVER.exec(t);
  if (!m && !naoECurso) return null;
  // Depois do verbo, até a justificativa ("pq não é sobre curso", ", que…").
  const resto = m ? t.slice(m.index + m[0].length).split(/\b(pq|porque|pois|ja que|que nao|mas)\b/)[0] : "";
  if (m && OUTRO_ALVO.test(resto) && !/\b(nome|texto|palavra|escrito|etiqueta)\b/.test(resto)) return naoECurso ? { campo: null, citado: "", naoECurso } : null;
  const citadas = palavras(resto);
  const citadoCurso = /\bcurso\b/.test(resto);
  const explicito: CampoDeTexto | null = /\b(etiqueta|kicker|em cima do titulo|acima do titulo)\b/.test(t) ? "kicker" : /\bbotao\b/.test(resto) ? "cta" : null;
  let melhor: { campo: CampoDeTexto; nota: number } | null = null;
  for (const campo of ["kicker", "titulo", "subtitulo", "cta"] as const) {
    const alvo = alvos[campo];
    if (!alvo) continue;
    const doCampo = palavras(alvo);
    const temCurso = /\bcurso\b/.test(limpar(alvo));
    const iguais = citadas.filter((w) => doCampo.includes(w)).length + (citadoCurso && temCurso ? 1 : 0);
    if (!iguais) continue;
    // Quanto do CAMPO foi citado (a etiqueta "CURSO ADVANCED BROW" inteira > o título "Brow Lamination").
    const nota = iguais / Math.max(1, doCampo.length + (temCurso ? 1 : 0)) + (campo === "kicker" ? 0.01 : 0);
    if (!melhor || nota > melhor.nota) melhor = { campo, nota };
  }
  const campo = explicito ?? melhor?.campo ?? null;
  if (!m && !campo) return { campo: null, citado: "", naoECurso };
  if (m && !campo && !citadas.length && !naoECurso) return null;
  return { campo, citado: citadas.join(" "), naoECurso };
}

/** Tira o trecho citado de um texto ("Curso Advanced Brow Lamination" − "advanced brow"). */
export function semTrechoCitado(texto: string, citado: string): string {
  const alvo = new Set(citado.split(" ").filter(Boolean));
  return texto.split(/\s+/).filter((w) => !alvo.has(limpar(w))).join(" ").replace(/\s{2,}/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Tema do post: mudou? (recalcula etiqueta, botão e foto)
// ---------------------------------------------------------------------------

/** Assinatura do tema: categoria do procedimento + curso/atendimento. */
export function assinaturaDoTema(d: Pick<PostData, "texto_destaque" | "servicos" | "acao_promocional">): string {
  const texto = [d.texto_destaque, d.acao_promocional, ...(d.servicos ?? [])].filter(Boolean).join(" ");
  return `${categoriaDoProcedimento(texto) ?? "-"}|${PALAVRAS_DE_CURSO.test(normalizeText(texto)) ? "curso" : "atendimento"}|${limpar((d.servicos ?? [])[0] ?? "")}`;
}

export function temaMudou(antes: Pick<PostData, "texto_destaque" | "servicos" | "acao_promocional">, depois: Pick<PostData, "texto_destaque" | "servicos" | "acao_promocional">): boolean {
  return assinaturaDoTema(antes) !== assinaturaDoTema(depois);
}

// ---------------------------------------------------------------------------
// Story a partir do post recém-aprovado
// ---------------------------------------------------------------------------

const FALA_DE_STORY = /\b(story|stories|storie|storys|storis|estori\w*|stori)\b/;

/**
 * "Agora cria um para storie", "faz um story desse", "manda a versão story", "e pro stories?":
 * pedido de story SEM tema novo (herda o post aprovado). "Faz um story de Natal com 20% off" = tema novo.
 */
export function pedeStoryDoPostAprovado(text: string): boolean {
  const t = limpar(text);
  if (!FALA_DE_STORY.test(t)) return false;
  if (/\b(desse|deste|dele|dessa|desta|mesmo|mesma|igual|tambem|versao|esse post|este post|do post|que (vc|voce) fez|aprovad\w*)\b/.test(t)) return true;
  // Sobra algum assunto além do pedido de formato? ("story de natal", "story da promoção de cílios")
  const sobra = t.split(" ").filter((w) => w.length >= 3 && !FALA_DE_STORY.test(w) &&
    !/^(agora|cria|criar|crie|faz|faca|fazer|monta|montar|gera|gerar|manda|mandar|quero|queria|preciso|para|pra|pro|uma|umas|uns|tambem|por|favor|pfv|bem|vamos|bora|ent|entao|ok|beleza|perfeito|otimo|show|lindo|linda|amei|formato|vertical|post|arte|mais|tbm|tb)$/.test(w));
  return sobra.length === 0;
}

/** "No mesmo tema do brow lamination que você fez o post", "igual ao post que aprovei". */
export function pedeMesmoTemaDoPost(text: string): boolean {
  const t = limpar(text);
  return /\b(mesmo|mesma) (tema|assunto|post|procedimento|servico)\b/.test(t) || /\bque (vc|voce|tu) fez\b.{0,20}\bpost\b|\bpost que (vc|voce) fez\b|\bigual ao post\b|\bpost (que )?(eu )?aprove\w*/.test(t);
}

const ROTULO: Record<string, string> = { sobrancelhas: "Design de sobrancelhas", cilios: "Beleza do olhar", combo: "Olhar e sobrancelhas" };

/**
 * Etiqueta (kicker) coerente com o tema ATUAL: o 1º serviço que não é curso ("Brow Lamination") ou o
 * rótulo da categoria ("Design de sobrancelhas"). "" = sem pista (o motor usa o serviço).
 */
export function kickerDoTema(d: Pick<PostData, "texto_destaque" | "servicos" | "acao_promocional">): string {
  const servico = (d.servicos ?? []).find((s) => s.trim() && !PALAVRAS_DE_CURSO.test(normalizeText(s)));
  const cat = categoriaDoProcedimento([d.texto_destaque, d.acao_promocional, ...(d.servicos ?? [])].filter(Boolean).join(" "));
  // Manchete já é o nome do serviço: a etiqueta fica com a categoria (sem repetir).
  if (servico && cat && limpar(d.texto_destaque).includes(limpar(servico))) return ROTULO[cat];
  return servico ?? (cat ? ROTULO[cat] : "");
}
