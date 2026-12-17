// Regras de texto da vitrine pública (/studio), puras e testáveis.

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Subtítulo (lista do combo) e descrição sem repetir a mesma coisa. Se a descrição só repete a
 * lista de serviços do combo, fica só o subtítulo; se a descrição já cita todos os serviços com
 * mais contexto, fica só a descrição (o subtítulo seria eco dela).
 */
export function textosDoCartao(combo: string | null, descricao: string): { combo: string | null; descricao: string } {
  const d = descricao.trim();
  if (!combo || !d) return { combo, descricao: d };
  const itens = combo.split("+").map((x) => norm(x)).filter(Boolean);
  const nd = norm(d);
  if (!itens.length || !itens.every((i) => nd.includes(i))) return { combo, descricao: d };
  // Tira os nomes dos serviços e conectivos: sobrou texto de verdade?
  let resto = ` ${nd} `;
  for (const i of itens) resto = resto.replace(` ${i} `, " ");
  const sobra = resto.replace(/\b(e|com|mais|combo|de|da|do|\d+)\b/g, " ").trim();
  return sobra.length < 12 ? { combo, descricao: "" } : { combo: null, descricao: d };
}

export interface SecaoVitrine {
  id: "promocoes" | "procedimentos" | "cursos" | "conheca" | "duvidas";
  rotulo: string;
}

/** Atalhos da barra do topo, na ordem real da página e só das seções que existem. */
export function secoesDaVitrine(v: {
  campanhas?: unknown[];
  servicos: unknown[];
  cursos: unknown[];
  cursosKit?: unknown[];
  landing?: { historia: string; faq: unknown[]; depoimento?: string };
}): SecaoVitrine[] {
  return [
    v.campanhas?.length ? { id: "promocoes", rotulo: "Promoções" } : null,
    { id: "procedimentos", rotulo: "Procedimentos" },
    v.cursos.length || v.cursosKit?.length ? { id: "cursos", rotulo: "Cursos" } : null,
    v.landing?.historia || v.landing?.depoimento ? { id: "conheca", rotulo: "Sobre" } : null,
    v.landing?.faq.length ? { id: "duvidas", rotulo: "Dúvidas" } : null,
  ].filter((s): s is SecaoVitrine => s !== null);
}

/**
 * Frase de destaque em trechos: *asteriscos* marcam o itálico ("Realce sua *beleza natural*").
 * Sem asteriscos, as 2 últimas palavras ficam em itálico (frases de 3+ palavras).
 */
export function trechosDaFrase(frase: string): { texto: string; italico: boolean }[] {
  const f = frase.trim();
  if (!f) return [];
  if (/\*[^*]+\*/.test(f)) {
    return f
      .split(/(\*[^*]+\*)/)
      .filter(Boolean)
      .map((t) => (t.startsWith("*") && t.endsWith("*") ? { texto: t.slice(1, -1), italico: true } : { texto: t.replace(/\*/g, ""), italico: false }));
  }
  const p = f.split(/\s+/);
  if (p.length < 3) return [{ texto: f, italico: false }];
  return [
    { texto: `${p.slice(0, -2).join(" ")} `, italico: false },
    { texto: p.slice(-2).join(" "), italico: true },
  ];
}

const CATEGORIAS: { nome: string; chaves: RegExp }[] = [
  { nome: "Cílios", chaves: /\b(cilio|cilios|lash|volume|fox|extens|rimel|lifting)/ },
  { nome: "Sobrancelhas", chaves: /\b(sobrancelha|brow|design|henna|micro|lamination)/ },
  { nome: "Pele", chaves: /\b(pele|facial|limpeza|peeling|drenagem|massagem)/ },
  { nome: "Unhas", chaves: /\b(unha|manicure|pedicure|gel|alongamento)/ },
];

/** Categoria do procedimento pelo nome (para as pílulas de filtro); "Outros" se não reconhecer. */
export function categoriaDoServico(nome: string): string {
  const n = norm(nome);
  // "Lash lifting" é cílios mesmo tendo "lifting"; "Brow lamination" é sobrancelha.
  return CATEGORIAS.find((c) => c.chaves.test(n))?.nome ?? "Outros";
}

/** Categorias presentes (na ordem fixa), só quando há 2 ou mais — senão o filtro não aparece. */
export function categoriasDaVitrine(servicos: readonly { nome: string }[]): string[] {
  const tem = new Set(servicos.map((s) => categoriaDoServico(s.nome)));
  const ordem = [...CATEGORIAS.map((c) => c.nome), "Outros"].filter((c) => tem.has(c));
  return ordem.length >= 2 ? ordem : [];
}

/** Cursos do Kit da marca que ainda não estão no Catálogo (para aparecerem na seção de Cursos). */
export function cursosSoDoKit(kit: readonly string[], catalogo: readonly { nome: string }[]): string[] {
  const nomes = catalogo.map((c) => norm(c.nome));
  return kit.filter((k) => {
    const n = norm(k);
    return n && !nomes.some((c) => c === n || c.includes(n) || n.includes(c));
  });
}

/**
 * Foto do bloco final "Conheça sua Lash": a escolhida no painel; senão um retrato das Fotos do
 * estúdio; senão a primeira foto real. NUNCA repete a foto do topo (null = sem foto, só texto).
 */
export function fotoDoSobre(o: { escolhida: string; hero: string; galeria: readonly { url: string; retrato: boolean }[] }): string | null {
  const outra = (u: string) => Boolean(u) && u !== o.hero;
  if (outra(o.escolhida)) return o.escolhida;
  return o.galeria.find((g) => g.retrato && outra(g.url))?.url ?? o.galeria.find((g) => outra(g.url))?.url ?? null;
}

/** Foto recortada (sem fundo)? Pelas Fotos do estúdio marcadas ou pelo PNG transparente. */
export const ehRecortada = (url: string | null | undefined, recortadas: readonly string[] = []) => Boolean(url) && (recortadas.includes(url!) || /\.png(\?|$)/i.test(url!));
