// Estilos de layout das artes e paletas premium predefinidas (compartilhado entre o
// servidor, o renderizador e o painel).

export const LAYOUT_STYLES = ["editorial", "luxury", "magazine", "minimal", "atelier", "tipografico", "bloco", "campanha", "lista"] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];

/**
 * Estilos do rodízio automático do dia a dia (os 7 editoriais). O Campanha Pro fica de fora:
 * entra só em campanha de impacto (Black Friday, lançamento de formação com desconto forte, 2
 * ofertas na arte), a pedido ("estilo campanha", "pôster promocional") ou fixado no painel.
 */
export const ESTILOS_DO_RODIZIO: readonly LayoutStyle[] = LAYOUT_STYLES.filter((s) => s !== "campanha" && s !== "lista");

/** Estilos editoriais criados depois da análise de perfil de muitas marcas (não constam na sugestão dela). */
export const ESTILOS_EDITORIAIS: readonly LayoutStyle[] = ["atelier", "tipografico", "bloco"];

/**
 * Rodízio automático quando a cliente NÃO restringiu estilos no painel: a sugestão da análise do
 * perfil (se houver) MAIS os estilos editoriais novos — uma sugestão antiga não pode prender o
 * rodízio nos estilos que existiam quando o perfil foi analisado. Sem sugestão = null (todos).
 */
export function rodizioSugerido(sugestaoDoPerfil: readonly string[] | null | undefined): LayoutStyle[] | null {
  const base = (sugestaoDoPerfil ?? []).filter(isLayoutStyle);
  if (!base.length) return null;
  return ESTILOS_DO_RODIZIO.filter((l) => base.includes(l) || ESTILOS_EDITORIAIS.includes(l));
}

export const LAYOUT_STYLE_INFO: Record<LayoutStyle, { nome: string; descricao: string }> = {
  editorial: {
    nome: "Editorial Full-Bleed",
    descricao: "Foto ocupando a arte, degradê suave, selo de oferta e tipografia elegante.",
  },
  luxury: {
    nome: "Luxury Frame",
    descricao: "Moldura metálica fina, logo em destaque no topo e foto em arco editorial.",
  },
  magazine: {
    nome: "Magazine Split",
    descricao: "Foto ampla no topo e card inferior com selo, título e logo.",
  },
  minimal: {
    nome: "Minimalist Clean",
    descricao: "Fundo na cor da marca, foto com sombra suave e detalhes sutis de luxo.",
  },
  atelier: {
    nome: "Atelier Off-White",
    descricao: "Papel claro com muito respiro, foto em passe-partout e grade tipográfica de revista.",
  },
  tipografico: {
    nome: "Tipográfico Manchete",
    descricao: "Título grande como manchete de capa e a foto em faixa panorâmica.",
  },
  bloco: {
    nome: "Bloco de Cor",
    descricao: "Campos de cor da paleta oficial com a foto atravessando a divisão.",
  },
  campanha: {
    nome: "Campanha Pro",
    descricao: "Pôster de alto impacto: fundo escuro com brilho, profissional em destaque e cards de oferta com o número gigante.",
  },
  lista: {
    nome: "Editorial List",
    descricao: "Foto real em destaque, título curto e 3 a 5 tópicos numerados com respiro — para posts educativos (benefícios, dicas, cuidados).",
  },
};

/**
 * Composições de cada estilo: a mesma identidade com outra disposição (lado da foto, onde fica o
 * bloco de texto, forma da janela da foto). A 0 é a clássica (a do painel); as outras dão
 * variedade entre posts, sem cara de molde repetido.
 */
export const COMPOSICOES: Record<LayoutStyle, readonly string[]> = {
  editorial: ["Texto na base", "Coluna lateral", "Capa centralizada"],
  luxury: ["Arco clássico", "Arco espelhado", "Janela redonda"],
  magazine: ["Foto no topo", "Foto na base"],
  minimal: ["Foto central", "Lado a lado"],
  atelier: ["Galeria", "Retrato com respiro"],
  tipografico: ["Manchete", "Manchete invertida"],
  bloco: ["Campo no alto", "Invertido"],
  campanha: ["Palco Lateral", "Manchete Topo", "Palco Invertido"],
  lista: ["Foto à esquerda", "Foto à direita"],
};

export function clampComposicao(estilo: LayoutStyle, n: unknown): number {
  const total = COMPOSICOES[estilo].length;
  return typeof n === "number" && Number.isInteger(n) ? ((n % total) + total) % total : 0;
}

export function isLayoutStyle(value: unknown): value is LayoutStyle {
  return typeof value === "string" && (LAYOUT_STYLES as readonly string[]).includes(value);
}

/** Próximo estilo, diferente do atual (usado quando o cliente pede outra cara para a arte). */
export function nextLayoutStyle(atual: LayoutStyle, seed = 0): LayoutStyle {
  const outros = ESTILOS_DO_RODIZIO.filter((s) => s !== atual);
  return outros[Math.abs(Math.trunc(seed)) % outros.length];
}

/**
 * Estilo de uma arte nova: o padrão da marca ou rotação automática pela semente — entre os
 * estilos do rodízio (painel ou perfil analisado), quando houver, senão entre todos.
 */
export function pickLayoutStyle(
  padrao: LayoutStyle | "auto" | undefined,
  seed: number,
  preferidos: readonly LayoutStyle[] = [],
): LayoutStyle {
  if (padrao && padrao !== "auto") return padrao;
  const opcoes = preferidos.filter(isLayoutStyle);
  const lista = opcoes.length ? opcoes : ESTILOS_DO_RODIZIO;
  return lista[Math.abs(Math.trunc(seed)) % lista.length];
}

/** Tamanho do logo: 1.8 é o padrão (bem visível); o cliente pode pedir até 3.0. */
export const LOGO_SCALE = { padrao: 1.8, min: 1.0, max: 3.0, aumentado: 2.4 } as const;

export function clampLogoScale(value: unknown, fallback: number = LOGO_SCALE.padrao): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(LOGO_SCALE.max, Math.max(LOGO_SCALE.min, n)) * 10) / 10;
}

/**
 * Enquadramento da foto dentro da área reservada pelo layout.
 *  zoom  1 = preenche a área (padrão); < 1 afasta (mostra mais da foto); > 1 aproxima.
 *  x, y  DESLOCAMENTO da janela de recorte a partir da posição automática (centrada no rosto/
 *        assunto), em fração da sobra da foto: null/0 = automática; y > 0 desce a janela na foto
 *        original = o rosto SOBE na arte ("sobe o rosto"); y < 0 = o rosto DESCE na arte. Em CSS
 *        seria aumentar/diminuir o Y% do object-position. x > 0 mostra mais o lado direito.
 */
export interface PhotoFraming {
  zoom: number;
  x: number | null;
  y: number | null;
  /** Rotação da foto em graus (90 = sentido horário); ausente = como veio. */
  rotacao?: 90 | 180 | 270;
  /** Brilho da foto (1 = original; 0.7 a 1.3); ausente = original. */
  brilho?: number;
  /** Contraste da foto (1 = tratamento padrão; 0.85 a 1.2); ausente = padrão. */
  contraste?: number;
  /** Saturação da foto (1 = padrão; 0 = preto e branco; até 1.25); ausente = padrão. */
  saturacao?: number;
}

export const FRAMING = { zoomMin: 0.7, zoomMax: 1.6, passo: 0.15, brilhoMin: 0.7, brilhoMax: 1.3, brilhoPasso: 0.15, contrasteMin: 0.85, contrasteMax: 1.2, contrastePasso: 0.1, saturacaoMax: 1.25, saturacaoPasso: 0.15, posicaoPasso: 0.15 } as const;
/**
 * Posição (px) do recorte numa sobra: parte da posição automática (`auto`, centrada no foco) e anda
 * `p` × sobra (passos de 15% por pedido), sempre dentro da foto. Mesma regra em todos os motores.
 */
export function posicaoNoRecorte(sobra: number, p: number | null, auto: number): number {
  if (sobra <= 0) return 0;
  const base = Math.min(Math.max(auto, 0), sobra);
  return Math.round(Math.min(Math.max(base + (p ?? 0) * sobra, 0), sobra));
}

export const DEFAULT_FRAMING: PhotoFraming = { zoom: 1, x: null, y: null };

const clampUnit = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(-1, Math.min(1, Math.round(v * 100) / 100)) : null;

export function clampFraming(f?: Partial<PhotoFraming> | null): PhotoFraming {
  const z = typeof f?.zoom === "number" && Number.isFinite(f.zoom) ? f.zoom : 1;
  const out: PhotoFraming = {
    zoom: Math.round(Math.min(FRAMING.zoomMax, Math.max(FRAMING.zoomMin, z)) * 100) / 100,
    x: clampUnit(f?.x),
    y: clampUnit(f?.y),
  };
  // Rotação e brilho só entram quando diferentes do original (a arte padrão fica idêntica).
  const r = typeof f?.rotacao === "number" ? (((Math.round(f.rotacao / 90) * 90) % 360) + 360) % 360 : 0;
  if (r === 90 || r === 180 || r === 270) out.rotacao = r;
  if (typeof f?.brilho === "number" && Number.isFinite(f.brilho)) {
    const b = Math.round(Math.min(FRAMING.brilhoMax, Math.max(FRAMING.brilhoMin, f.brilho)) * 100) / 100;
    if (b !== 1) out.brilho = b;
  }
  if (typeof f?.contraste === "number" && Number.isFinite(f.contraste)) {
    const c = Math.round(Math.min(FRAMING.contrasteMax, Math.max(FRAMING.contrasteMin, f.contraste)) * 100) / 100;
    if (c !== 1) out.contraste = c;
  }
  if (typeof f?.saturacao === "number" && Number.isFinite(f.saturacao)) {
    const v = Math.round(Math.min(FRAMING.saturacaoMax, Math.max(0, f.saturacao)) * 100) / 100;
    if (v !== 1) out.saturacao = v;
  }
  return out;
}

export function isDefaultFraming(f: PhotoFraming): boolean {
  return f.zoom === 1 && f.x === null && f.y === null;
}

/** Paleta por função: fundo, título (cor principal), destaque (selo/botão) e texto secundário. */
export interface BrandPalette {
  fundo: string;
  titulo: string;
  destaque: string;
  texto: string;
}

export const PALETTE_ROLES: { key: keyof BrandPalette; nome: string; ajuda: string }[] = [
  { key: "fundo", nome: "Fundo", ajuda: "Cor de fundo da arte e do card" },
  { key: "titulo", nome: "Título", ajuda: "Cor principal do título" },
  { key: "destaque", nome: "Destaque", ajuda: "Selo da oferta, botão e molduras" },
  { key: "texto", nome: "Texto secundário", ajuda: "Subtítulo, @ e detalhes" },
];

/** Variação de fundo de uma paleta da marca (mesmas cores oficiais, outro clima). */
export interface PaletaVariante {
  id: string;
  nome: string;
  tom: "escuro" | "claro" | "rosado";
  paleta: BrandPalette;
}

export interface PalettePreset {
  id: string;
  nome: string;
  paleta: BrandPalette;
  /**
   * Variações de fundo da mesma identidade (a 1ª é a própria paleta). Os posts do bot alternam
   * entre elas para não ficarem presos a um visual; o painel mostra a principal.
   */
  variantes?: PaletaVariante[];
}

/** Cores oficiais da Emily Matos Studio (manual da marca). */
export const CORES_OFICIAIS_EMILY = {
  nevoa: "#E0E0E0",
  rosaOrquidea: "#F7ACCF",
  roseAntigo: "#D49FAF",
  malva: "#A16585",
  grafite: "#373F47",
} as const;

// Variações com as cores oficiais. Onde a cor oficial não tem contraste 4.5:1 com o fundo (malva
// sobre claro), entra o mesmo tom aprofundado — nunca outra cor.
const EMILY_VARIANTES: PaletaVariante[] = [
  { id: "grafite", nome: "Grafite & Rosa", tom: "escuro", paleta: { fundo: "#373F47", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" } },
  { id: "nevoa", nome: "Névoa & Malva", tom: "claro", paleta: { fundo: "#F4F2F3", titulo: "#373F47", destaque: "#8E5374", texto: "#4A525B" } },
  { id: "blush", nome: "Rosa Blush", tom: "rosado", paleta: { fundo: "#F6DCE6", titulo: "#373F47", destaque: "#874C6C", texto: "#4A3F47" } },
  { id: "malva", nome: "Malva Noturno", tom: "escuro", paleta: { fundo: "#3B2633", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" } },
];

/** Paletas de alto padrão (todas com contraste ≥ 4.5:1 entre texto/título/destaque e o fundo). */
export const PALETTE_PRESETS: PalettePreset[] = [
  { id: "emily-oficial", nome: "Emily Matos · Oficial", paleta: EMILY_VARIANTES[0].paleta, variantes: EMILY_VARIANTES },
  { id: "rose-veludo", nome: "Rosé Gold & Veludo", paleta: { fundo: "#1E1416", titulo: "#E8C4B8", destaque: "#C98F86", texto: "#F3E6E1" } },
  { id: "nude-champagne", nome: "Nude Champagne", paleta: { fundo: "#F4ECE4", titulo: "#5A3E36", destaque: "#8C5A4A", texto: "#6E5A52" } },
  { id: "minimal-clean", nome: "Minimalista Clean", paleta: { fundo: "#FAFAF8", titulo: "#1F1F1F", destaque: "#1F1F1F", texto: "#555555" } },
  { id: "noir-gold", nome: "Noir & Gold", paleta: { fundo: "#111111", titulo: "#E5C88F", destaque: "#D4AF37", texto: "#EDE6D6" } },
  { id: "salvia", nome: "Verde Sálvia", paleta: { fundo: "#EEF1EA", titulo: "#2F4A3A", destaque: "#3F6B54", texto: "#4F5D52" } },
  { id: "bordo", nome: "Bordô Elegante", paleta: { fundo: "#2A1218", titulo: "#F1D6CF", destaque: "#D7A49A", texto: "#EBDDD8" } },
  { id: "azul-clinico", nome: "Azul Clínico", paleta: { fundo: "#F0F5F8", titulo: "#173F55", destaque: "#1C5D73", texto: "#3B5563" } },
  { id: "terracota", nome: "Terracota Boho", paleta: { fundo: "#F3E7DC", titulo: "#6B3424", destaque: "#9A4A32", texto: "#6A4A3C" } },
];
