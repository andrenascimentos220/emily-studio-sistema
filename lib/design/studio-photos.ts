// Fotos do estúdio (aba "Fotos do estúdio" do painel): até 20 fotos REAIS da marca, com etiquetas
// simples (os serviços do catálogo + "Cursos / Formação" + "Geral / Estúdio"). Funções puras —
// o armazenamento fica em lib/data/studio-photos.ts.
//
// Ordem de prioridade da foto de um post novo:
//   1. foto enviada pela cliente no WhatsApp (o pipeline cuida dela; sempre vence);
//   2. fotos do estúdio compatíveis com o tema do post, em rodízio pela semente (fotoSeed);
//   3. banco curado do nicho (Pexels), só quando o estúdio não tem foto compatível.

import { normalizeText } from "@/lib/design/copy";
import { analiseValida, type AnaliseFoto } from "@/lib/design/kit";

export const MAX_FOTOS_ESTUDIO = 20;
export const NOTA_MAX = 60;
export const TAG_CURSOS = "Cursos / Formação";
export const TAG_GERAL = "Geral / Estúdio";
/** Retrato da profissional/proprietária: "usa a foto da Emily", "uma foto minha", estilo Campanha Pro. */
export const TAG_RETRATO = "Profissional / Retrato";
/** Serviços sugeridos quando a marca ainda não cadastrou o catálogo. */
export const SERVICOS_SUGERIDOS = ["Extensão de cílios", "Design de sobrancelhas", "Lash lifting", "Brow lamination"];

export interface FotoEstudio {
  id: string;
  url: string;
  /** Etiquetas: serviços do catálogo, "Cursos / Formação", "Geral / Estúdio". Vazio = geral. */
  tags: string[];
  /** Nota curta opcional (até 60 caracteres). */
  nota?: string;
  criadaEm: string;
  /** PNG com fundo transparente (recortado): a arte pode destacar a pessoa sem a caixa da foto. */
  semFundo?: boolean;
  /** Análise de visão (tipo, ponto focal, alvos de callout, zona livre), feita 1 vez por foto. */
  analise?: AnaliseFoto;
}

/** Etiquetas oferecidas no painel: os serviços da marca + Cursos / Formação + Geral / Estúdio + Profissional / Retrato. */
export function etiquetasDisponiveis(servicos: readonly string[] | null | undefined): string[] {
  const base = (servicos ?? []).map((s) => s.trim()).filter(Boolean);
  const lista = base.length ? base : SERVICOS_SUGERIDOS;
  const vistos = new Set<string>();
  return [...lista, TAG_CURSOS, TAG_GERAL, TAG_RETRATO].filter((t) => {
    const k = normalizeText(t);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** Valida uma foto vinda do JSON salvo (formato antigo ou corrompido = descartada). */
export function fotoEstudioValida(x: unknown): FotoEstudio | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id || typeof o.url !== "string" || !/^https?:\/\//.test(o.url)) return null;
  const tags = Array.isArray(o.tags) ? limparTags(o.tags) : typeof o.categoria === "string" ? limparTags([o.categoria]) : [];
  const nota = typeof o.nota === "string" ? limparNota(o.nota) : "";
  return {
    id: o.id, url: o.url, tags, ...(nota ? { nota } : {}),
    criadaEm: typeof o.criadaEm === "string" ? o.criadaEm : new Date(0).toISOString(),
    ...(o.semFundo === true ? { semFundo: true } : {}),
    ...(analiseValida(o.analise) ? { analise: analiseValida(o.analise)! } : {}),
  };
}

/** Catálogo salvo → lista válida, sem ids repetidos, no máximo 20 fotos. */
export function normalizarCatalogo(bruto: unknown): FotoEstudio[] {
  const lista = Array.isArray(bruto) ? bruto : bruto && typeof bruto === "object" ? (bruto as { fotos?: unknown }).fotos : null;
  if (!Array.isArray(lista)) return [];
  const ids = new Set<string>();
  const out: FotoEstudio[] = [];
  for (const item of lista) {
    const f = fotoEstudioValida(item);
    if (!f || ids.has(f.id)) continue;
    ids.add(f.id);
    out.push(f);
    if (out.length === MAX_FOTOS_ESTUDIO) break;
  }
  return out;
}

export function limparTags(tags: readonly unknown[]): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const s = t.trim().replace(/\s+/g, " ").slice(0, 40);
    const k = normalizeText(s);
    if (!s || vistos.has(k)) continue;
    vistos.add(k);
    out.push(s);
    if (out.length === 8) break;
  }
  return out;
}

export function limparNota(nota: string): string {
  return nota.trim().replace(/\s+/g, " ").slice(0, NOTA_MAX);
}

/** Quantas fotos ainda cabem no catálogo (0 = cheio). */
export function vagasNoCatalogo(fotos: readonly FotoEstudio[]): number {
  return Math.max(0, MAX_FOTOS_ESTUDIO - fotos.length);
}

// ---------------------------------------------------------------------------
// Tema do post × etiquetas
// ---------------------------------------------------------------------------

/** Texto do post usado para casar com as etiquetas (título, subtítulo, oferta, serviços, pedido). */
export interface TemaDoPost {
  texto_destaque?: string;
  subtitulo?: string;
  acao_promocional?: string;
  servicos?: string[];
  mensagem_original?: string;
}

const CURSO = /\b(curso|cursos|turma|turmas|formacao|formacoes|workshop|aula|aulas|mentoria|capacitacao|treinamento|certificad\w*|aluna|alunas|masterclass)\b/;
const TODOS = /\b(todos os (procedimentos|servicos)|todos os nossos|qualquer (procedimento|servico)|todo o estudio|estudio todo)\b/;
const PALAVRAS_FRACAS = new Set(["design", "de", "da", "do", "das", "dos", "e", "com", "para", "fio", "a", "o"]);
const ehCurso = (t: string) => normalizeText(t) === normalizeText(TAG_CURSOS);
const ehGeral = (t: string) => normalizeText(t) === normalizeText(TAG_GERAL);

/** Radicais de uma etiqueta de serviço ("Extensão de cílios" → ["extens", "cilios"]). */
function radicais(tag: string): string[] {
  return normalizeText(tag).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
    .filter((p) => p.length >= 3 && !PALAVRAS_FRACAS.has(p))
    .map((p) => p.slice(0, 6));
}

/** Quanto a etiqueta de serviço casa com o texto do post (0 = nada). "Design" sozinho não conta. */
function casamento(tag: string, texto: string): number {
  const rs = radicais(tag);
  if (!rs.length) return 0;
  const palavras = texto.split(" ");
  const achados = rs.filter((r) => palavras.some((p) => p.startsWith(r))).length;
  return achados / rs.length;
}

/** Texto normalizado do tema do post. */
function textoDoTema(tema: TemaDoPost): string {
  return normalizeText([tema.texto_destaque, tema.subtitulo, tema.acao_promocional, ...(tema.servicos ?? []), tema.mensagem_original].filter(Boolean).join(" "))
    .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

export type TipoDoTema = "curso" | "servico" | "geral";

/**
 * Fotos do estúdio em ordem de prioridade para o tema do post, em camadas:
 *  - curso / turma / formação: [fotos de Cursos], [fotos Gerais];
 *  - um serviço ("extensão de cílios"): [fotos desse serviço (melhor casamento primeiro)], [Gerais];
 *  - geral / "todos os procedimentos": [todas as fotos de procedimentos e gerais] (as só de curso ficam de fora).
 * Foto sem etiqueta conta como geral. Camadas vazias são omitidas; nenhuma camada = sem foto compatível.
 */
export function camadasDoEstudio(fotos: readonly FotoEstudio[], tema: TemaDoPost): { tipo: TipoDoTema; camadas: FotoEstudio[][] } {
  const texto = textoDoTema(tema);
  const geral = (f: FotoEstudio) => !f.tags.length || f.tags.some(ehGeral);
  const soCurso = (f: FotoEstudio) => f.tags.length > 0 && f.tags.every(ehCurso);
  const naoVazias = (cs: FotoEstudio[][]) => cs.filter((c) => c.length);
  if (CURSO.test(texto)) {
    return { tipo: "curso", camadas: naoVazias([fotos.filter((f) => f.tags.some(ehCurso)), fotos.filter((f) => geral(f) && !f.tags.some(ehCurso))]) };
  }
  // Nota de cada foto = o melhor casamento entre as etiquetas de serviço dela e o texto do post.
  const nota = (f: FotoEstudio) => Math.max(0, ...f.tags.filter((t) => !ehCurso(t) && !ehGeral(t)).map((t) => casamento(t, texto)));
  const doServico = fotos.filter((f) => nota(f) >= 0.5);
  if (doServico.length && !TODOS.test(texto)) {
    const melhor = Math.max(...doServico.map(nota));
    const primeiro = doServico.filter((f) => nota(f) === melhor);
    const segundo = doServico.filter((f) => nota(f) < melhor);
    return { tipo: "servico", camadas: naoVazias([primeiro, segundo, fotos.filter((f) => geral(f) && !doServico.includes(f))]) };
  }
  // Post de 1–2 serviços sem foto marcada para eles (ex.: unhas num estúdio de cílios): só as
  // fotos gerais — nunca a foto de OUTRO serviço. Com 3+ serviços ou "todos os procedimentos", é geral.
  const servicosCitados = (tema.servicos ?? []).filter((s) => s.trim());
  if (!doServico.length && servicosCitados.length > 0 && servicosCitados.length < 3 && !TODOS.test(texto)) {
    return { tipo: "servico", camadas: naoVazias([fotos.filter(geral)]) };
  }
  return { tipo: "geral", camadas: naoVazias([fotos.filter((f) => !soCurso(f))]) };
}

/**
 * Foto do estúdio para um post novo: rodízio pela semente dentro da camada mais compatível
 * (posts seguidos usam fotos diferentes). null = sem foto compatível (vai para o banco do nicho).
 */
export function escolherFotoEstudio(fotos: readonly FotoEstudio[] | null | undefined, tema: TemaDoPost, seed: number, nomeMarca?: string | null): FotoEstudio | null {
  if (!fotos?.length) return null;
  // "Faz um post com a foto da Emily": a foto da pessoa pedida vem antes do tema.
  const pessoa = tema.mensagem_original ? pedidoDeFotoDaPessoa(tema.mensagem_original, nomeMarca) : null;
  const daPessoa = pessoa ? fotosDaPessoa(fotos, pessoa) : [];
  const [primeira] = daPessoa.length ? [daPessoa] : camadasDoEstudio(fotos, tema).camadas;
  if (!primeira?.length) return null;
  const i = ((Math.trunc(seed) % primeira.length) + primeira.length) % primeira.length;
  return primeira[i];
}

/**
 * "Troca a foto" com fotos do estúdio: a próxima foto real compatível que ainda não apareceu neste
 * post (camadas em ordem, a partir da atual), antes de cair no banco do nicho. null = acabaram as
 * fotos do estúdio compatíveis (o pipeline usa o banco genérico).
 */
export function proximaFotoEstudio(
  fotos: readonly FotoEstudio[] | null | undefined,
  tema: TemaDoPost,
  atual: string | null | undefined,
  usadas: readonly string[] = [],
): FotoEstudio | null {
  if (!fotos?.length) return null;
  const ordem = camadasDoEstudio(fotos, tema).camadas.flat();
  const vistas = new Set([...(atual ? [atual] : []), ...usadas]);
  // Fora da lista (foto do banco/da cliente na arte): começa pela primeira da ordem.
  const desde = ordem.findIndex((f) => f.url === atual);
  for (let k = 1; k <= ordem.length; k++) {
    const f = ordem[(desde + k) % ordem.length];
    if (!vistas.has(f.url)) return f;
  }
  return null;
}

// ---------------------------------------------------------------------------
// "Usa a foto da Emily" / "coloca foto da proprietária" / "usa uma foto minha"
// ---------------------------------------------------------------------------

export const ehRetrato = (t: string) => normalizeText(t) === normalizeText(TAG_RETRATO);

/** Quem pede a foto: os termos citados (nome, para buscar na nota) e se é a dona/profissional. */
export interface PedidoFotoDaPessoa {
  termos: string[];
  dona: boolean;
}

const DONA = /\b(proprietaria|dona do estudio|dona|profissional|lash ?designer|designer|eu mesma|de mim|euzinha|foto minha|fotos minhas|uma foto minha|minha foto|meu retrato|retrato)\b/;
/** Palavras depois de "foto da/do" que não são nome de gente. */
const NAO_E_NOME = new Set([
  "banco", "cliente", "clientes", "modelo", "opcao", "versao", "estudio", "turma", "curso", "cursos", "promocao", "antes", "depois",
  "cilios", "sobrancelha", "sobrancelhas", "unha", "unhas", "arte", "outra", "primeira", "segunda", "anterior", "mesma", "minha",
  "nossa", "sua", "recepcao", "sala", "maca", "aula", "formacao", "pele", "boca", "olho", "olhos", "procedimento", "resultado", "mao",
]);

/**
 * Pedido de foto de UMA PESSOA cadastrada nas fotos do estúdio: "usa a foto da Emily" (nome →
 * nota da foto; nome da marca → retrato da profissional), "coloca foto da proprietária", "usa uma
 * foto minha". null = não pede foto de pessoa.
 */
export function pedidoDeFotoDaPessoa(texto: string, nomeMarca?: string | null): PedidoFotoDaPessoa | null {
  const t = normalizeText(texto).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ");
  if (!/\b(foto|fotos|imagem|retrato)\b/.test(t) && !/\b(eu mesma|de mim)\b/.test(t)) return null;
  const marca = new Set(normalizeText(nomeMarca ?? "").split(" ").filter((w) => w.length >= 3 && w !== "studio" && w !== "estudio"));
  const termos: string[] = [];
  let dona = DONA.test(t);
  for (const m of t.matchAll(/\b(?:foto|fotos|imagem|retrato) (?:da|do|de) ([a-z]{3,})\b/g)) {
    const nome = m[1];
    if (NAO_E_NOME.has(nome) || DONA.test(nome)) continue;
    termos.push(nome);
    if (marca.has(nome)) dona = true;
  }
  if (!termos.length && !dona) return null;
  return { termos: [...new Set(termos)], dona };
}

/**
 * Fotos do estúdio para o pedido de foto de uma pessoa, em ordem: as que têm o termo na NOTA
 * ("Emily no atendimento"), depois as marcadas como Profissional / Retrato (se é a dona). Com
 * `preferirSemFundo`, as recortadas (PNG sem fundo) vêm primeiro em cada grupo.
 */
export function fotosDaPessoa(fotos: readonly FotoEstudio[] | null | undefined, pedido: PedidoFotoDaPessoa, preferirSemFundo = false): FotoEstudio[] {
  if (!fotos?.length) return [];
  const naNota = fotos.filter((f) => f.nota && pedido.termos.some((termo) => normalizeText(f.nota ?? "").split(" ").some((w) => w.startsWith(termo))));
  const retratos = pedido.dona ? fotos.filter((f) => f.tags.some(ehRetrato) && !naNota.includes(f)) : [];
  const ordenar = (l: FotoEstudio[]) => (preferirSemFundo ? [...l.filter((f) => f.semFundo), ...l.filter((f) => !f.semFundo)] : l);
  return [...ordenar(naNota), ...ordenar(retratos)];
}

/**
 * Foto do estúdio para o Campanha Pro: a pessoa pedida ("com a foto da Emily"), depois os retratos
 * da profissional (os recortados — PNG sem fundo — primeiro), qualquer foto recortada e, em post de
 * curso/formação, as fotos de Cursos. Rodízio pela semente dentro do grupo. null = cai na escolha
 * normal pelo tema.
 */
export function fotoParaCampanha(fotos: readonly FotoEstudio[] | null | undefined, tema: TemaDoPost, seed: number, nomeMarca?: string | null): FotoEstudio | null {
  if (!fotos?.length) return null;
  const pessoa = tema.mensagem_original ? pedidoDeFotoDaPessoa(tema.mensagem_original, nomeMarca) : null;
  const ehCursoTema = camadasDoEstudio(fotos, tema).tipo === "curso";
  const retratos = fotos.filter((f) => f.tags.some(ehRetrato));
  const grupos: FotoEstudio[][] = [
    pessoa ? fotosDaPessoa(fotos, pessoa, true) : [],
    retratos.filter((f) => f.semFundo),
    retratos,
    fotos.filter((f) => f.semFundo),
    ehCursoTema ? fotos.filter((f) => f.tags.some(ehCurso)) : [],
  ];
  const grupo = grupos.find((g) => g.length);
  if (!grupo) return null;
  return grupo[((Math.trunc(seed) % grupo.length) + grupo.length) % grupo.length];
}

/**
 * Foto do estúdio para os estilos que usam a foto INTEIRA (todos menos o Campanha Pro, ex.: a
 * opção 2 em Bloco de Cor): PNG recortado vira um retângulo achatado em fundo liso. Prefere a
 * foto normal (com fundo) equivalente; a recortada só fica se é a única que serve — ou se é a foto
 * da pessoa pedida ("foto da Emily") e não há outra dela com fundo.
 */
export function fotoComFundo(fotos: readonly FotoEstudio[] | null | undefined, tema: TemaDoPost, seed: number, nomeMarca?: string | null): FotoEstudio | null {
  const escolhida = escolherFotoEstudio(fotos, tema, seed, nomeMarca);
  if (!escolhida?.semFundo || !fotos?.length) return escolhida;
  const comFundo = fotos.filter((f) => !f.semFundo);
  if (!comFundo.length) return escolhida;
  const pessoa = tema.mensagem_original ? pedidoDeFotoDaPessoa(tema.mensagem_original, nomeMarca) : null;
  if (pessoa) {
    const dela = fotosDaPessoa(comFundo, pessoa);
    return dela.length ? dela[((Math.trunc(seed) % dela.length) + dela.length) % dela.length] : escolhida;
  }
  return escolherFotoEstudio(comFundo, tema, seed, nomeMarca) ?? escolhida;
}
