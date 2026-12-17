// Renderizador UNIVERSAL do Kit Editorial (motor Takumi): as 5 arquiteturas em feed 4:5 e story
// 9:16, a partir da EspecEditorial montada pelo motor de design (lib/design/engine applyDesign) e
// da identidade da marca. Fotos REAIS tratadas pelo sharp (EXIF + revelação sutil, sem retoque).
// Story: nada de texto nos 210 px do topo nem nos 300 px da base (interface do Instagram).

import { render } from "takumi-js";
import { contrastRatio } from "@/lib/design/color";
import { beneficiosEmGrade, COMPOSICAO_PADRAO, DIVISAO_FOTO, janelaDaFoto, MAX_BENEFICIOS, TAMANHO_KIT, type ComposicaoRetrato, type EspecEditorial } from "@/lib/design/kit";
import type { BrandPalette } from "@/lib/design/styles";
import type { PreparedLogo } from "@/lib/render/assets";
import { rgba, tintaDa, type Tinta } from "@/lib/render/editorial/atmosferas";
import { abs, botao, brilhos, caixa, comDestaque, fio, img, kicker, logo, moldura, pilula, texto, type No } from "@/lib/render/editorial/componentes";
import { FONTE, rendererEditorial } from "@/lib/render/editorial/fontes";
import { alturaParaFotoInteira, fotoParaFundo, prepararFotoReal } from "@/lib/render/editorial/foto";
import { brilho, iconeCalendario, iconeCheck, iconeWhatsapp, ramo } from "@/lib/render/editorial/vetores";

export interface Marca {
  paleta: BrandPalette;
  logo: PreparedLogo | null;
  /** Mono clara (fundos escuros e sobre foto). */
  logoClara?: PreparedLogo | null;
  /** Mono escura (fundos claros em que a original some). */
  logoEscura?: PreparedLogo | null;
  nome: string;
  handle: string | null;
}

// ---------------------------------------------------------------------------
// Tipografia que cabe (estimativa conservadora por largura média de glifo)
// ---------------------------------------------------------------------------

/** Tamanho em que o texto cabe em `linhas` na largura (fator = largura média do glifo em em). */
function cabeEm(textoBruto: string, largura: number, linhas: number, max: number, min: number, fator: number): number {
  const t = textoBruto.replace(/\*/g, "");
  const caixaAlta = t === t.toLocaleUpperCase("pt-BR") && /\p{L}/u.test(t);
  const f = fator * (caixaAlta ? 1.22 : 1);
  const maiorPalavra = Math.max(...t.split(/\s+/).map((w) => w.length), 1);
  const porLinha = Math.max(Math.ceil(t.length / linhas), maiorPalavra);
  return Math.round(Math.max(min, Math.min(max, largura / (porLinha * f))));
}
const SERIFA_EM = 0.68;
const CURSIVA_EM = 0.42;

/** Cursiva "pousando" sobre a manchete em serifa (z-index), tamanhos ajustados ao texto. */
function titulo(t: Tinta, e: EspecEditorial, largura: number, o: { maxSerifa: number; maxCursiva: number; linhas?: number; centro?: boolean }): No {
  const serifaTam = cabeEm(e.serifa, largura, o.linhas ?? 2, o.maxSerifa, 44, SERIFA_EM);
  const cursivaTam = e.cursiva ? cabeEm(e.cursiva, largura, 1, Math.min(o.maxCursiva, serifaTam * 1.35), 46, CURSIVA_EM) : 0;
  const centro = Boolean(o.centro);
  return caixa(
    { flexDirection: "column", width: largura, alignItems: centro ? "center" : "flex-start" },
    e.cursiva && texto(
      { fontFamily: FONTE.cursiva, fontSize: cursivaTam, lineHeight: 1, color: t.enfase, marginBottom: -cursivaTam * 0.2, position: "relative", zIndex: 2, textAlign: centro ? "center" : "left" },
      e.cursiva,
    ),
    texto(
      { fontFamily: FONTE.serifa, fontWeight: 700, fontSize: serifaTam, lineHeight: 1.04, letterSpacing: serifaTam * 0.01, color: t.titulo, textAlign: centro ? "center" : "left", width: largura, position: "relative", zIndex: 1 },
      ...comDestaque(e.serifa, t.enfase),
    ),
  );
}

const corpo = (t: Tinta, frase: string, tam: number, largura: number, centro = false) =>
  frase ? texto({ fontFamily: FONTE.sans, fontWeight: 500, fontSize: tam, lineHeight: 1.4, color: t.texto, width: largura, textAlign: centro ? "center" : "left" }, frase) : null;

/** Logo legível onde fica: a original se contrastar (≥ 4.5:1), senão a mono clara/escura. */
function logoSobre(t: Tinta, m: Marca, altura: number, max: number, sobreFoto = false): No {
  if (sobreFoto) return logo(t, m.logoClara ?? m.logo, m.nome, altura, max);
  const original = m.logo && contrastRatio(m.logo.cor, t.fundo) >= 4.5 ? m.logo : null;
  return logo(t, original ?? (t.escuro ? m.logoClara : m.logoEscura) ?? m.logo, m.nome, altura, max);
}
const handle = (t: Tinta, m: Marca, tam: number) => (m.handle ? texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: tam, letterSpacing: tam * 0.12, color: t.texto }, m.handle) : null);
const fundoDa = (t: Tinta, W: number, H: number, ...filhos: (No | null | false | undefined | "")[]) =>
  caixa({ position: "relative", width: W, height: H, backgroundColor: t.fundo, overflow: "hidden" }, ...filhos);
const fusao = (para: "base" | "esquerda") =>
  para === "base" ? "linear-gradient(to bottom, #000 64%, rgba(0,0,0,0) 100%)" : "linear-gradient(to left, #000 62%, rgba(0,0,0,0) 100%)";
const veuNoTopo = (t: Tinta, W: number, altura: number) =>
  caixa({ position: "absolute", left: 0, top: 0, width: W, height: altura, backgroundImage: `linear-gradient(to bottom, ${rgba(t.fundo, 0.8)}, ${rgba(t.fundo, 0)})`, zIndex: 3 });


// ---------------------------------------------------------------------------
// Arquiteturas
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Retrato: rosto COMPLETO em destaque + faixa editorial dedicada (nada sobre o rosto)
// ---------------------------------------------------------------------------

/** Linhas estimadas de um texto na largura (mesma estimativa conservadora de cabeEm). */
function linhasDe(frase: string, tam: number, largura: number, fator = 0.52): number {
  const n = frase.replace(/\*/g, "").length;
  return Math.max(1, Math.ceil((n * tam * fator) / Math.max(1, largura)));
}

/** Manchete medida: tamanho e altura reais (1 linha se couber com folga; senão 2). */
function tituloMedido(e: EspecEditorial, largura: number, max: number, min: number): { tam: number; cursivaTam: number; altura: number; linhas: number } {
  const umaLinha = cabeEm(e.serifa, largura, 1, max, min, SERIFA_EM);
  // Medida da linha com a largura média REAL da serifa em caixa baixa (~0,56 em); o tamanho segue o conservador.
  const cabeUma = e.serifa.replace(/\*/g, "").length * umaLinha * 0.56 <= largura;
  const linhas = cabeUma ? 1 : 2;
  const tam = cabeUma ? umaLinha : cabeEm(e.serifa, largura, 2, max, min, SERIFA_EM);
  const cursivaTam = e.cursiva ? cabeEm(e.cursiva, largura, 1, Math.min(max * 1.15, tam * 1.35), Math.round(min * 0.9), CURSIVA_EM) : 0;
  return { tam, cursivaTam, linhas, altura: Math.round(linhas * tam * 1.04 + cursivaTam * 0.82) };
}

function tituloRetrato(t: Tinta, e: EspecEditorial, largura: number, m: { tam: number; cursivaTam: number }, centro = false): No {
  return caixa(
    { flexDirection: "column", width: largura, alignItems: centro ? "center" : "flex-start" },
    e.cursiva && texto(
      { fontFamily: FONTE.cursiva, fontSize: m.cursivaTam, lineHeight: 1, color: t.enfase, marginBottom: -m.cursivaTam * 0.18, position: "relative", zIndex: 2, textAlign: centro ? "center" : "left" },
      e.cursiva,
    ),
    texto(
      { fontFamily: FONTE.serifa, fontWeight: 700, fontSize: m.tam, lineHeight: 1.04, letterSpacing: m.tam * 0.01, color: t.titulo, textAlign: centro ? "center" : "left", width: largura, position: "relative", zIndex: 1 },
      ...comDestaque(e.serifa, t.enfase),
    ),
  );
}

/** Benefícios em 2 colunas (✓ ou número), com a palavra de destaque na cor de ênfase. Altura estimada junto. */
function gradeDeBeneficios(t: Tinta, itens: string[], largura: number, tam: number, numerada: boolean): { no: No; altura: number } {
  const gapX = Math.round(tam * 1.4);
  const gapY = Math.round(tam * 0.7);
  const colW = Math.floor((largura - gapX) / 2);
  const marcaW = numerada ? Math.round(tam * 2.1) : Math.round(tam * 1.5);
  const linhas = (i: string) => Math.min(2, linhasDe(i, tam, colW - marcaW));
  const pares: string[][] = [];
  for (let i = 0; i < itens.length; i += 2) pares.push(itens.slice(i, i + 2));
  const alturas = pares.map((p) => Math.round(Math.max(...p.map(linhas)) * tam * 1.28));
  const item = (frase: string, i: number) =>
    caixa(
      { width: colW, alignItems: "flex-start", gap: Math.round(tam * 0.45) },
      numerada
        ? texto({ width: marcaW - Math.round(tam * 0.45), flexShrink: 0, fontFamily: FONTE.serifa, fontWeight: 700, fontSize: Math.round(tam * 1.18), lineHeight: 1.05, color: t.enfase }, String(i + 1).padStart(2, "0"))
        : caixa({ width: marcaW - Math.round(tam * 0.45), flexShrink: 0, paddingTop: Math.round(tam * 0.12) }, img(iconeCheck(t.acento, Math.round(tam * 1.05)), Math.round(tam * 1.05), Math.round(tam * 1.05))),
      texto({ width: colW - marcaW, fontFamily: FONTE.sans, fontWeight: 500, fontSize: tam, lineHeight: 1.28, color: t.titulo }, ...comDestaque(frase, t.enfase, 700)),
    );
  const no = caixa(
    { flexDirection: "column", width: largura, gap: gapY },
    ...pares.map((p, r) => caixa({ width: largura, gap: gapX, alignItems: "flex-start" }, ...p.map((frase, c) => item(frase, r * 2 + c)))),
  );
  return { no, altura: alturas.reduce((a, b) => a + b, 0) + gapY * Math.max(0, pares.length - 1) };
}

type Talvez = No | null | false | undefined | "";

/** Um pedaço da arte já montado, com a altura estimada (para distribuir a foto no resto). */
interface Bloco {
  no: No;
  altura: number;
}

/** Medidas-base de feed × story; `escala` encolhe o texto quando ele não deixa a foto respirar. */
function medidas(story: boolean, escala: number) {
  const s = (feed: number, st: number) => Math.round((story ? st : feed) * escala);
  return {
    kicker: s(19, 26), brilho: s(18, 24), tituloMax: s(70, 104), tituloMin: s(42, 58), item: s(26, 34), sub: s(23, 32),
    gap: s(16, 24), vao: s(26, 40), logo: s(66, 100), handle: s(17, 23), cta: s(18, 25), oferta: s(104, 140), urg: s(21, 26),
  };
}
type Medidas = ReturnType<typeof medidas>;

/** Benefícios em lista vertical de 1 coluna (✓ ou número fino, com fios divisórios na Revista): 3, 4 ou 5 sem órfão. */
function listaDeBeneficios(t: Tinta, itens: string[], largura: number, tam: number, o: { numerada: boolean; fios: boolean }): Bloco {
  const marcaW = o.numerada ? Math.round(tam * 2.3) : Math.round(tam * 1.6);
  const padY = o.fios ? Math.round(tam * 0.46) : Math.round(tam * 0.26);
  const textoW = largura - marcaW;
  const filhos: Talvez[] = [];
  itens.forEach((frase, i) => {
    if (o.fios && i > 0) filhos.push(caixa({ width: largura, height: 1, backgroundColor: rgba(t.titulo, t.escuro ? 0.24 : 0.16) }));
    filhos.push(caixa(
      { width: largura, alignItems: "flex-start", paddingTop: padY, paddingBottom: padY },
      o.numerada
        ? texto({ width: marcaW, flexShrink: 0, fontFamily: FONTE.sans, fontWeight: 600, fontSize: Math.round(tam * 0.78), letterSpacing: tam * 0.1, lineHeight: 1.64, color: t.enfase }, String(i + 1).padStart(2, "0"))
        : caixa({ width: marcaW, flexShrink: 0, paddingTop: Math.round(tam * 0.12) }, img(iconeCheck(t.acento, Math.round(tam * 1.05)), Math.round(tam * 1.05), Math.round(tam * 1.05))),
      texto({ width: textoW, fontFamily: FONTE.sans, fontWeight: 500, fontSize: tam, lineHeight: 1.28, color: t.titulo }, ...comDestaque(frase, t.enfase, 700)),
    ));
  });
  const altura = itens.reduce((a, i) => a + Math.round(Math.min(2, linhasDe(i, tam, textoW)) * tam * 1.28) + 2 * padY, 0) + (o.fios ? itens.length - 1 : 0);
  return { no: caixa({ flexDirection: "column", width: largura }, ...filhos), altura };
}

/**
 * 3 benefícios em 3 COLUNAS na largura editorial toda (✓ ou número em cima, texto embaixo, fio fino
 * entre as colunas): nada de lista miúda à esquerda com a metade direita vazia. O corpo encolhe só
 * até caber em 3 linhas por coluna.
 */
function colunasDeBeneficios(t: Tinta, itens: string[], largura: number, tamBase: number, numerada: boolean): Bloco {
  const gap = Math.round(tamBase * 1.1);
  const colW = Math.floor((largura - gap * (itens.length - 1)) / itens.length);
  let tam = tamBase;
  while (tam > 18 && itens.some((i) => linhasDe(i, tam, colW - 4) > 3)) tam--;
  const marcaH = numerada ? Math.round(tam * 1.3) : Math.round(tam * 1.15);
  const marcaGap = Math.round(tam * 0.5);
  const linhas = Math.max(...itens.map((i) => Math.min(3, linhasDe(i, tam, colW - 4))));
  const altura = marcaH + marcaGap + Math.round(linhas * tam * 1.3);
  const fio = () => caixa({ width: 1, height: altura, flexShrink: 0, backgroundColor: rgba(t.titulo, t.escuro ? 0.24 : 0.16) });
  const coluna = (frase: string, i: number) =>
    caixa(
      { flexDirection: "column", width: colW, gap: marcaGap, alignItems: "flex-start" },
      numerada
        ? texto({ fontFamily: FONTE.serifa, fontWeight: 700, fontSize: marcaH, lineHeight: 1, color: t.enfase }, String(i + 1).padStart(2, "0"))
        : img(iconeCheck(t.acento, marcaH), marcaH, marcaH),
      texto({ width: colW, fontFamily: FONTE.sans, fontWeight: 500, fontSize: tam, lineHeight: 1.3, color: t.titulo }, ...comDestaque(frase, t.enfase, 700)),
    );
  const filhos: No[] = [];
  itens.forEach((frase, i) => {
    if (i > 0) filhos.push(fio());
    filhos.push(coluna(frase, i));
  });
  // O fio ocupa 1 px dentro do vão: metade do vão de cada lado.
  return { no: caixa({ width: largura, alignItems: "flex-start", gap: Math.round((gap - 1) / 2) }, ...filhos), altura };
}

/** Benefícios em pílulas, aos pares e centradas (a última linha ímpar fica centrada, equilibrada). */
function pilulasEmPares(t: Tinta, itens: string[], largura: number, tamBase: number): Bloco {
  const gapX = Math.round(tamBase * 0.6);
  const larguraDe = (f: string, tam: number) => f.replace(/\*/g, "").length * tam * 0.58 + tam * 1.9 + 4;
  const pares: string[][] = [];
  for (let i = 0; i < itens.length; i += 2) pares.push(itens.slice(i, i + 2));
  let tam = tamBase;
  while (tam > 16 && pares.some((p) => p.reduce((s, f) => s + larguraDe(f, tam), 0) + gapX * (p.length - 1) > largura)) tam--;
  const gapY = Math.round(tam * 0.55);
  const alturaPilula = Math.round(tam * 1.15 + 2 * Math.round(tam * 0.55) + 3);
  return {
    no: caixa(
      { flexDirection: "column", width: largura, alignItems: "center", gap: gapY },
      ...pares.map((p) => caixa({ width: largura, justifyContent: "center", gap: gapX }, ...p.map((f) => pilula(t, f, { tam })))),
    ),
    altura: pares.length * alturaPilula + gapY * Math.max(0, pares.length - 1),
  };
}

/** Benefícios que a composição desenha: os mesmos em todas (trocar de estilo não some com nenhum). */
function itensDaComposicao(e: EspecEditorial): string[] {
  const lista = e.arquitetura === "lista_editorial";
  const fonte = !lista && e.pilulas.length === e.itens.length ? e.pilulas : e.itens;
  if (e.arquitetura === "promocao_oferta") return fonte.slice(0, 2);
  if (e.arquitetura === "impacto_lembrete" || e.arquitetura === "agenda_vitrine") return [];
  return fonte.slice(0, MAX_BENEFICIOS);
}

type EstiloBeneficios = "grade" | "numerada" | "pilulas";

/**
 * Bloco de texto da composição: kicker, manchete, subtítulo (sem benefícios), oferta e benefícios.
 * `so` separa a manchete (topo do Degradê Invertido) do conteúdo (base). Grade só com número PAR de
 * benefícios; ímpar vira lista vertical.
 */
function blocoEditorial(e: EspecEditorial, t: Tinta, largura: number, md: Medidas, o: { centro: boolean; beneficios: EstiloBeneficios; so?: "manchete" | "conteudo"; semKicker?: boolean }): Bloco {
  const arq = e.arquitetura;
  const itens = itensDaComposicao(e);
  const numerada = arq === "lista_editorial" || o.beneficios === "numerada";
  let benef: Bloco | null = null;
  if (itens.length >= 2) {
    // Largura editorial toda: 4 → grade 2×2 (também na Revista, numerada); 3 → 3 colunas; 5 → lista.
    if (o.beneficios === "pilulas") benef = pilulasEmPares(t, itens, largura, Math.round(md.item * 0.86));
    else if (beneficiosEmGrade(itens.length)) benef = gradeDeBeneficios(t, itens, largura, md.item, numerada);
    else if (itens.length === 3) benef = colunasDeBeneficios(t, itens, largura, md.item, numerada);
    else benef = listaDeBeneficios(t, itens, largura, md.item, { numerada, fios: o.beneficios === "numerada" });
  }
  const manchete = o.so !== "conteudo";
  const conteudo = o.so !== "manchete";
  const tit = tituloMedido(e, largura, md.tituloMax, md.tituloMin);
  const subW = o.centro ? Math.round(largura * 0.86) : largura;
  const comSub = manchete && Boolean(e.subtitulo) && !benef && arq !== "promocao_oferta";
  const seloLongo = Boolean(e.selo && e.selo.length > 7);
  const ofertaTam = seloLongo ? Math.round(md.oferta * 0.62) : md.oferta;
  const oferta = conteudo && arq === "promocao_oferta" ? blocoDaOferta(t, e.selo, ofertaTam) : null;
  const urg = oferta && e.urgencia ? pilula(t, e.urgencia, { tam: md.urg, icone: iconeCalendario(t.acento, md.urg + 2) }) : null;
  const brilhoNo = () => img(brilho(t.acento, md.brilho), md.brilho, md.brilho);
  const partes: [Talvez, number][] = [
    [manchete && !o.semKicker && e.kicker && caixa({ alignItems: "center", gap: 14 }, brilhoNo(), kicker(t, e.kicker, md.kicker), o.centro && brilhoNo()), Math.round(md.kicker * 1.3)],
    [manchete && tituloRetrato(t, e, largura, tit, o.centro), tit.altura],
    [comSub && corpo(t, e.subtitulo, md.sub, subW, o.centro), Math.round(Math.min(2, linhasDe(e.subtitulo, md.sub, subW)) * md.sub * 1.4)],
    [oferta && caixa({ alignItems: "flex-end", gap: 24 }, oferta, urg), Math.max(Math.round(ofertaTam * 0.95), urg ? Math.round(md.urg * 2.4) : 0)],
    [conteudo && benef && caixa({ flexDirection: "column", width: largura, alignItems: o.centro ? "center" : "flex-start", paddingTop: Math.round(md.gap * 0.4) }, benef.no), (benef?.altura ?? 0) + Math.round(md.gap * 0.4)],
  ];
  const visiveis = partes.filter(([no]) => Boolean(no));
  return {
    no: caixa({ flexDirection: "column", width: largura, alignItems: o.centro ? "center" : "flex-start", gap: md.gap }, ...visiveis.map(([no]) => no)),
    altura: visiveis.reduce((a, [, h]) => a + h, 0) + md.gap * Math.max(0, visiveis.length - 1),
  };
}

/** Rodapé: logo + @ e o botão (lado a lado; centrado com um fio entre eles no Degradê Invertido). */
function rodapeRetrato(e: EspecEditorial, t: Tinta, m: Marca, largura: number, md: Medidas, centro = false): Bloco {
  const marca = caixa({ flexDirection: "column", gap: 8, alignItems: centro ? "center" : "flex-start" }, logoSobre(t, m, md.logo, Math.round(md.logo * 3.2)), handle(t, m, md.handle));
  const cta = e.cta ? botao(t, e.cta, { tam: md.cta, solido: true, icone: e.arquitetura === "impacto_lembrete" ? iconeCalendario(t.fundo, Math.round(md.cta * 1.2)) : undefined }) : null;
  const altura = Math.max(md.logo + (m.handle ? Math.round(md.handle * 1.6) : 0), cta ? Math.round(md.cta * 2.7) : 0);
  const no = centro
    ? caixa({ width: largura, alignItems: "center", justifyContent: "center", gap: Math.round(md.logo * 0.42) },
      marca, cta && caixa({ width: 1.5, height: Math.round(md.logo * 0.8), backgroundColor: rgba(t.titulo, 0.22) }), cta)
    : caixa({ width: largura, alignItems: "flex-end", justifyContent: "space-between" }, marca, cta);
  return { no, altura };
}

/** Área do texto: no story, fora dos 220 px do topo e dos 300 px da base (interface do Instagram). */
const zonaDeTexto = (story: boolean, H: number) => ({ topo: story ? 220 : 56, base: story ? H - 300 : H - 52 });

/** Escalas do texto tentadas para a foto caber (o story aceita um texto um pouco mais compacto). */
const ESCALAS = [0.92, 0.85, 0.78, 0.72];
const ESCALAS_STORY = [0.92, 0.85, 0.78, 0.72, 0.67, 0.63];

/** Monta na escala 1 e encolhe o texto (até 0,72; story até 0,63) enquanto a foto não tiver a altura mínima. */
function comEscala<T extends { fotoH: number }>(montar: (escala: number) => T, minFoto: number, escalas: readonly number[] = ESCALAS): T {
  let r = montar(1);
  for (const s of escalas) {
    if (r.fotoH >= minFoto) break;
    r = montar(s);
  }
  return r;
}

/**
 * Fusão longa e suave na base (sem corte seco): opaca até `inicio`% e dissolvendo em curva (ease-out)
 * até sumir na cor da arte — sem a "faixa cinza" de um degradê linear curto.
 */
const fusaoLonga = (inicio: number, topo = 0) => {
  const em = (f: number) => (inicio + (100 - inicio) * f).toFixed(1);
  // `topo` > 0: a foto (inteira, mais baixa que a janela) também nasce do fundo no alto, sem borda seca.
  const alto = topo > 0 ? `rgba(0,0,0,0) 0%, rgba(0,0,0,0.55) ${(topo * 0.45).toFixed(1)}%, #000 ${topo}%` : "#000 0%";
  return `linear-gradient(to bottom, ${alto}, #000 ${inicio}%, rgba(0,0,0,0.86) ${em(0.22)}%, rgba(0,0,0,0.58) ${em(0.46)}%, rgba(0,0,0,0.28) ${em(0.68)}%, rgba(0,0,0,0.08) ${em(0.88)}%, rgba(0,0,0,0) 100%)`;
};

/** Fração da altura da arte reservada à foto nas composições em degradê (pedido ou padrão do formato). */
const divisaoDa = (e: EspecEditorial) =>
  Math.min(DIVISAO_FOTO.max, Math.max(DIVISAO_FOTO.min, e.foto.divisao ?? (e.formato === "story" ? DIVISAO_FOTO.story : DIVISAO_FOTO.feed)));

/** Altura mínima da foto numa composição: o padrão dela deslocado pela divisão pedida ("mais foto"). */
const minFotoDa = (e: EspecEditorial, H: number, padrao: number) =>
  Math.round(H * Math.max(0.3, padrao + divisaoDa(e) - (e.formato === "story" ? DIVISAO_FOTO.story : DIVISAO_FOTO.feed)));

/** Onde a foto começa a dissolver (% da janela): desce junto com a divisão pedida ("desce o degradê"). */
const inicioDaFusao = (e: EspecEditorial, padrao: number) => {
  const base = e.formato === "story" ? DIVISAO_FOTO.story : DIVISAO_FOTO.feed;
  return Math.round(Math.min(80, Math.max(50, padrao + (divisaoDa(e) - base) * 120)));
};

/**
 * 1 · DEGRADÊ IMERSIVO (padrão): foto de ponta a ponta no alto, rosto no terço de cima da janela e
 * nítido; abaixo do queixo a foto dissolve num degradê longo na cor da arte, e todo o texto (manchete,
 * benefícios em grade 2×2 ou lista, rodapé) fica na zona inferior já fundida.
 */
async function degradeImersivo(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  const story = e.formato === "story";
  const M = story ? 72 : 60;
  const L = W - 2 * M;
  const z = zonaDeTexto(story, H);
  // O texto começa só onde a foto já se dissolveu (cauda < 5%): nada de kicker sobre a roupa/ombro.
  const sobre = story ? 36 : 28;
  // A FOTO é a protagonista: ela tem garantida a divisão (story ~52% da altura; "mais foto"/"desce o
  // degradê" aumenta) e o texto encolhe um pouco para caber embaixo — os 4–5 benefícios seguem legíveis.
  const p = comEscala((s) => {
    const md = medidas(story, s);
    const bloco = blocoEditorial(e, t, L, md, { centro: false, beneficios: "grade" });
    const rod = rodapeRetrato(e, t, m, L, md);
    const textoH = bloco.altura + md.vao + rod.altura;
    return { md, bloco, rod, fotoH: z.base - textoH + sobre };
  }, Math.round(H * divisaoDa(e)) + sobre, story ? ESCALAS_STORY : ESCALAS);
  // Foto paisagem (ou "mostra as duas sobrancelhas"): inteira na largura, encostada no texto.
  const inteiraH = await alturaParaFotoInteira(e.foto, W);
  const fh = inteiraH && inteiraH < p.fotoH ? inteiraH : p.fotoH;
  const topo = p.fotoH - fh;
  const f = await prepararFotoReal(e.foto.url, W, fh, e.foto.foco, t.fundo, fh === inteiraH ? 1 : e.foto.zoom, e.foto.enquadramento, { x: 0.5, y: 0.36 });
  return fundoDa(t, W, H,
    img(f.src, W, fh, { position: "absolute", left: 0, top: topo, maskImage: fusaoLonga(inicioDaFusao(e, 60), topo > 0 ? 14 : 0) }),
    caixa(
      { position: "absolute", left: M, bottom: H - z.base, width: L, flexDirection: "column", zIndex: 4 },
      p.bloco.no, caixa({ height: p.md.vao, flexShrink: 0 }), p.rod.no,
    ),
  );
}

/**
 * 2 · REVISTA: foto ampla (90% da largura) com topo em arco e fio de galeria, manchete alinhada à
 * esquerda e os benefícios numa lista vertical de 1 coluna, numeração fina (01, 02…) e fios finos.
 */
async function revistaLista(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  const story = e.formato === "story";
  const M = story ? 72 : 60;
  const L = W - 2 * M;
  const fw = Math.round(W * 0.9);
  const fx = Math.round((W - fw) / 2);
  const z = zonaDeTexto(story, H);
  // A foto pode começar sob a faixa da interface do story (texto não).
  const fotoY = story ? 132 : 64;
  const p = comEscala((s) => {
    const md = medidas(story, s);
    const bloco = blocoEditorial(e, t, L, md, { centro: false, beneficios: "numerada" });
    const rod = rodapeRetrato(e, t, m, L, md);
    const gapFoto = Math.round(md.gap * 2.2);
    const textoH = bloco.altura + md.vao + rod.altura;
    return { md, bloco, rod, fotoH: z.base - textoH - gapFoto - fotoY };
  }, minFotoDa(e, H, 0.36), story ? ESCALAS_STORY : ESCALAS);
  // Foto paisagem (close das duas sobrancelhas) ou "mostra a foto inteira": 100% da largura, sem cortar
  // as pontas — janela na proporção da foto, centrada no espaço da foto, e cantos discretos (o arco
  // alto cortaria justamente as pontas das sobrancelhas).
  const inteiraH = await alturaParaFotoInteira(e.foto, fw);
  const inteira = Boolean(inteiraH && inteiraH < p.fotoH);
  const fh = inteira && inteiraH ? inteiraH : p.fotoH;
  const fy = fotoY + Math.round((p.fotoH - fh) / 2);
  const f = await prepararFotoReal(e.foto.url, fw, fh, e.foto.foco, t.fundo, inteira ? 1 : e.foto.zoom, e.foto.enquadramento, { x: 0.5, y: 0.42 });
  const arco = inteira ? 28 : Math.round(Math.min(fw / 2, fh * 0.62));
  const folga = 12;
  return fundoDa(t, W, H,
    // Fio de galeria em volta da foto (moldura fina deslocada, cara de revista).
    caixa({
      position: "absolute", left: fx - folga, top: fy - folga, width: fw + 2 * folga, height: fh + 2 * folga,
      borderRadius: inteira ? `${arco + folga}px` : `${arco + folga}px ${arco + folga}px 26px 26px`, border: `1.5px solid ${rgba(t.acento, 0.55)}`,
    }),
    caixa(
      {
        position: "absolute", left: fx, top: fy, width: fw, height: fh, overflow: "hidden", borderRadius: inteira ? `${arco}px` : `${arco}px ${arco}px 18px 18px`,
        boxShadow: `0 30px 70px -30px ${rgba("#000000", t.escuro ? 0.6 : 0.3)}`,
      },
      img(f.src, fw, fh),
    ),
    caixa(
      { position: "absolute", left: M, bottom: H - z.base, width: L, flexDirection: "column", zIndex: 4 },
      p.bloco.no, caixa({ height: p.md.vao, flexShrink: 0 }), p.rod.no,
    ),
  );
}

/**
 * 3 · DEGRADÊ INVERTIDO: kicker e manchete centrados no alto, fundindo na foto de ponta a ponta no
 * meio (degradê suave em cima e embaixo, rosto na faixa nítida do centro); benefícios em pílulas
 * centradas e a marca ancorada na base.
 */
async function degradeInvertido(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  const story = e.formato === "story";
  const M = story ? 72 : 60;
  const L = W - 2 * M;
  const z = zonaDeTexto(story, H);
  const p = comEscala((s) => {
    const md = medidas(story, s);
    const cab = blocoEditorial(e, t, L, md, { centro: true, beneficios: "pilulas", so: "manchete" });
    const conteudo = blocoEditorial(e, t, L, md, { centro: true, beneficios: "pilulas", so: "conteudo" });
    const rod = rodapeRetrato(e, t, m, L, md, true);
    const temConteudo = conteudo.altura > Math.round(md.gap * 0.4) + 1;
    const baseH = (temConteudo ? conteudo.altura + md.vao : 0) + rod.altura;
    const fotoY = z.topo + cab.altura + Math.round(md.gap * 0.5);
    return { md, cab, conteudo, temConteudo, rod, fotoY, fotoH: z.base - baseH - Math.round(md.gap * 0.5) - fotoY };
  }, minFotoDa(e, H, 0.4), story ? ESCALAS_STORY : ESCALAS);
  // Foto paisagem / "mostra a foto inteira": 100% da largura, centrada na faixa da foto.
  const inteiraH = await alturaParaFotoInteira(e.foto, W);
  const fh = inteiraH && inteiraH < p.fotoH ? inteiraH : p.fotoH;
  const f = await prepararFotoReal(e.foto.url, W, fh, e.foto.foco, t.fundo, fh === inteiraH ? 1 : e.foto.zoom, e.foto.enquadramento, { x: 0.5, y: 0.52 });
  return fundoDa(t, W, H,
    img(f.src, W, fh, {
      position: "absolute", left: 0, top: p.fotoY + Math.round((p.fotoH - fh) / 2),
      // Fusão em curva nas duas bordas (a de cima termina antes da testa; a de baixo começa abaixo do queixo).
      maskImage: "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.1) 4%, rgba(0,0,0,0.34) 9%, rgba(0,0,0,0.68) 14%, rgba(0,0,0,0.92) 19%, #000 23%, " +
        "#000 76%, rgba(0,0,0,0.86) 81%, rgba(0,0,0,0.56) 87%, rgba(0,0,0,0.24) 93%, rgba(0,0,0,0.06) 97%, rgba(0,0,0,0) 100%)",
    }),
    caixa({ position: "absolute", left: M, top: z.topo, width: L, flexDirection: "column", alignItems: "center", zIndex: 4 }, p.cab.no),
    caixa(
      { position: "absolute", left: M, bottom: H - z.base, width: L, flexDirection: "column", alignItems: "center", zIndex: 4 },
      p.temConteudo && p.conteudo.no, p.temConteudo && caixa({ height: p.md.vao, flexShrink: 0 }), p.rod.no,
    ),
  );
}

/**
 * 4 · HERO COM CARTÃO: foto grande de ponta a ponta no alto (rosto livre) e um cartão editorial de
 * cantos suaves ancorado na base, por cima só da parte de baixo da foto, com manchete, benefícios e marca.
 */
async function heroCartao(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  const story = e.formato === "story";
  const cx = story ? 48 : 40;
  const cw = W - 2 * cx;
  const P = story ? 52 : 40;
  const L = cw - 2 * P;
  const z = zonaDeTexto(story, H);
  // Texto do cartão até a base útil; o fundo do cartão pode descer um pouco além dela.
  const cartaoFim = story ? z.base + P - 8 : H - cx;
  const sobre = story ? 200 : 150;
  const p = comEscala((s) => {
    const md = medidas(story, s);
    const bloco = blocoEditorial(e, t, L, md, { centro: false, beneficios: "grade" });
    const rod = rodapeRetrato(e, t, m, L, md);
    const cartaoH = 2 * P + bloco.altura + md.vao + rod.altura;
    return { md, bloco, rod, fotoH: cartaoFim - cartaoH + sobre };
  }, minFotoDa(e, H, 0.5), story ? ESCALAS_STORY : ESCALAS);
  // Foto paisagem / "mostra a foto inteira": 100% da largura, terminando logo acima do cartão.
  const inteiraH = await alturaParaFotoInteira(e.foto, W);
  const livre = p.fotoH - sobre + 24;
  const inteira = Boolean(inteiraH && inteiraH < livre);
  const fh = inteira && inteiraH ? inteiraH : p.fotoH;
  const topo = inteira ? Math.max(0, livre - fh) : 0;
  const f = await prepararFotoReal(e.foto.url, W, fh, e.foto.foco, t.fundo, inteira ? 1 : e.foto.zoom, e.foto.enquadramento, { x: 0.5, y: 0.38 });
  return fundoDa(t, W, H,
    img(f.src, W, fh, { position: "absolute", left: 0, top: topo, maskImage: fusaoLonga(inteira ? 86 : inicioDaFusao(e, 78), topo > 0 ? 14 : 0) }),
    caixa(
      {
        position: "absolute", left: cx, bottom: H - cartaoFim, width: cw, flexDirection: "column", padding: P, zIndex: 4,
        backgroundColor: t.fundo, borderRadius: 32, border: `1.5px solid ${t.borda}`,
        boxShadow: `0 -18px 60px -24px ${rgba("#000000", t.escuro ? 0.7 : 0.32)}`,
      },
      p.bloco.no, caixa({ height: p.md.vao, flexShrink: 0 }), p.rod.no,
    ),
  );
}

const COMPOSICOES: Record<ComposicaoRetrato, (e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number) => Promise<No>> = {
  degrade_imersivo: degradeImersivo,
  revista_lista: revistaLista,
  degrade_invertido: degradeInvertido,
  hero_cartao: heroCartao,
};

/**
 * Arte em RETRATO (foto de rosto: a da cliente ou a do catálogo analisada como rosto): uma das 4
 * COMPOSIÇÕES (lib/design/kit COMPOSICOES_RETRATO). Em todas a foto ocupa 88–100% da largura e nenhum
 * texto, pílula ou véu toca o rosto. Story: nada de texto nos 220 px do topo nem nos 300 px da base.
 */
async function retrato(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  return COMPOSICOES[e.composicao ?? COMPOSICAO_PADRAO](e, t, m, W, H);
}

async function educativo(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  // Benefícios numa faixa editorial abaixo da foto: nunca mais pílulas/balões sobre o olho ou o rosto.
  return retrato(e, t, m, W, H);
}

async function impacto(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  if (e.foto.retrato) return retrato(e, t, m, W, H);
  const story = e.formato === "story";
  const fh = janelaDaFoto(e).h;
  const f = await prepararFotoReal(e.foto.url, W, fh, e.foto.foco, t.fundo, e.foto.zoom, e.foto.enquadramento);
  const tarjaY = story ? 1010 : 660;
  const tarjaH = story ? 104 : 88;
  return fundoDa(t, W, H,
    img(f.src, W, fh, { position: "absolute", left: 0, top: 0, maskImage: fusao("base") }),
    veuNoTopo(t, W, story ? 480 : 300),
    caixa({ position: "absolute", left: 0, top: story ? 230 : 56, width: W, justifyContent: "center", zIndex: 5 }, logoSobre(t, m, story ? 110 : 92, 300, true)),
    e.kicker && caixa(
      { position: "absolute", left: 0, top: tarjaY, width: W, height: tarjaH, flexDirection: "column", alignItems: "center", justifyContent: "center", backgroundColor: rgba(t.fundo, 0.5), backdropFilter: "blur(18px)", zIndex: 4 },
      caixa({ position: "absolute", left: 0, top: 0 }, fio(t.acento, W, 1.5)),
      caixa({ alignItems: "center", gap: 26 }, brilhos(t.acento, story ? 26 : 22), kicker(t, e.kicker, story ? 24 : 21, t.titulo), brilhos(t.acento, story ? 26 : 22)),
      caixa({ position: "absolute", left: 0, bottom: 0 }, fio(t.acento, W, 1.5)),
    ),
    caixa(
      { position: "absolute", left: 72, top: tarjaY + tarjaH + (story ? 46 : 34), width: W - 144, flexDirection: "column", alignItems: "center", zIndex: 6 },
      titulo(t, e, W - 144, { maxSerifa: story ? 132 : 112, maxCursiva: story ? 150 : 120, centro: true }),
      caixa({ height: story ? 24 : 18 }),
      corpo(t, e.subtitulo, story ? 31 : 26, W * 0.76, true),
      caixa({ height: story ? 38 : 28 }),
      e.cta && botao(t, e.cta, { tam: story ? 23 : 20, solido: true, icone: iconeCalendario(t.fundo, 30) }),
      caixa({ height: story ? 20 : 14 }),
      handle(t, m, story ? 21 : 18),
    ),
  );
}

async function agenda(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  const story = e.formato === "story";
  const lado = story ? 330 : 240;
  const arcoW = story ? 400 : 290;
  const arcoH = story ? 540 : 380;
  const trio = e.trio.length >= 3 ? e.trio : [e.foto, e.foto, e.foto];
  const [desfocada, fotoA, fotoB, fotoC] = await Promise.all([
    fotoParaFundo(trio[1].url, W, H),
    prepararFotoReal(trio[0].url, lado, lado, trio[0].foco, t.fundo),
    prepararFotoReal(trio[1].url, arcoW, arcoH, trio[1].foco, t.fundo),
    prepararFotoReal(trio[2].url, lado, lado, trio[2].foco, t.fundo),
  ]);
  const topoTitulo = story ? 400 : 196;
  const topoTrio = story ? 790 : 560;
  const sobre = story ? 46 : 40;
  const xTrio = (W - (lado * 2 + arcoW - 2 * sobre)) / 2;
  const topoBloco = story ? 1400 : 1018;
  return fundoDa(t, W, H,
    // Fundo: a foto do estúdio desfocada (camada de fundo, nunca a foto principal) sob o véu da atmosfera.
    img(desfocada, W * 1.2, H * 1.2, { position: "absolute", left: -W * 0.1, top: -H * 0.1, objectFit: "cover", filter: "blur(36px) saturate(1.05)" }),
    caixa({ position: "absolute", left: 0, top: 0, width: W, height: H, backgroundColor: rgba(t.fundo, t.escuro ? 0.74 : 0.8) }),
    abs(W - 260, story ? 250 : 40, img(ramo(t.acento, 220, 90), 220, 90), { opacity: 0.9 }),
    abs(40, story ? 1290 : 940, img(ramo(t.acento, 200, 82), 200, 82), { transform: "scaleX(-1)", opacity: 0.8 }),
    caixa({ position: "absolute", left: 0, top: story ? 236 : 60, width: W, justifyContent: "center" }, logoSobre(t, m, story ? 104 : 88, 280)),
    caixa(
      { position: "absolute", left: 72, top: topoTitulo, width: W - 144, flexDirection: "column", alignItems: "center" },
      titulo(t, e, W - 144, { maxSerifa: story ? 150 : 124, maxCursiva: story ? 170 : 140, linhas: 1, centro: true }),
      caixa({ height: story ? 26 : 18 }),
      e.kicker && caixa({ alignItems: "center", gap: 16 }, img(brilho(t.acento, 20), 20, 20), kicker(t, e.kicker, story ? 25 : 21), img(brilho(t.acento, 20), 20, 20)),
    ),
    abs(xTrio, topoTrio + (arcoH - lado) * 0.62, moldura(fotoA.src, lado, lado, t, "circulo", 7), { zIndex: 2 }),
    abs(xTrio + lado - sobre, topoTrio, moldura(fotoB.src, arcoW, arcoH, t, "arco", 8), { zIndex: 3 }),
    abs(xTrio + lado + arcoW - 2 * sobre, topoTrio + (arcoH - lado) * 0.62, moldura(fotoC.src, lado, lado, t, "circulo", 7), { zIndex: 2 }),
    caixa(
      {
        position: "absolute", left: 96, top: topoBloco, width: W - 192, flexDirection: "column", alignItems: "center", gap: story ? 20 : 16,
        padding: story ? "34px 40px" : "26px 36px", borderRadius: 36, backgroundColor: t.vidro, backdropFilter: "blur(20px)", border: `1.5px solid ${t.borda}`,
        boxShadow: `0 24px 60px -24px ${rgba("#000000", t.escuro ? 0.6 : 0.25)}`, zIndex: 4,
      },
      e.diferenciais.length > 0 && caixa({ gap: story ? 26 : 20, alignItems: "center" },
        ...e.diferenciais.slice(0, 3).map((d) => caixa({ alignItems: "center", gap: 8 }, img(iconeCheck(t.acento, 24), 24, 24), texto({ fontFamily: FONTE.sans, fontWeight: 500, fontSize: story ? 23 : 19, color: t.texto, whiteSpace: "nowrap" }, d))),
      ),
      e.subtitulo && !e.diferenciais.length && corpo(t, e.subtitulo, story ? 26 : 22, W - 280, true),
      e.cta && botao(t, e.cta, { tam: story ? 23 : 20, solido: true, icone: iconeWhatsapp(t.fundo, 30) }),
      handle(t, m, story ? 21 : 18),
    ),
  );
}

/** "20% OFF" → número gigante + "OFF"; "R$ 35" → "POR" + valor; outro → o texto. */
function blocoDaOferta(t: Tinta, selo: string | null, tam: number): No | null {
  if (!selo) return null;
  const pct = /^(\d{1,3}\s?%)\s*(OFF)?$/i.exec(selo.trim());
  const preco = /^R\$\s?(.+)$/i.exec(selo.trim());
  const [antes, grande, depois] = pct ? ["", pct[1].replace(/\s/g, ""), "OFF"] : preco ? ["POR", `R$ ${preco[1]}`, ""] : ["", selo, ""];
  return caixa(
    { alignItems: "flex-end", gap: Math.round(tam * 0.08) },
    antes && texto({ fontFamily: FONTE.sans, fontWeight: 700, fontSize: Math.round(tam * 0.18), letterSpacing: tam * 0.05, color: t.texto, marginBottom: tam * 0.2 }, antes),
    texto({ fontFamily: FONTE.serifa, fontWeight: 700, fontSize: tam, lineHeight: 0.9, color: t.enfase, letterSpacing: -tam * 0.01 }, grande),
    depois && texto({ fontFamily: FONTE.sans, fontWeight: 700, fontSize: Math.round(tam * 0.22), letterSpacing: tam * 0.06, color: t.titulo, marginBottom: tam * 0.12 }, depois),
  );
}

async function promocao(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  // Foto de rosto (a da cliente): rosto inteiro no cartão e a oferta na faixa editorial.
  if (e.foto.retrato) return retrato(e, t, m, W, H);
  const story = e.formato === "story";
  if (!story) {
    // Feed: foto real numa coluna larga à direita (fundindo para a esquerda); oferta e texto à esquerda.
    const fw = janelaDaFoto(e).w;
    const f = await prepararFotoReal(e.foto.url, fw, H, e.foto.foco, t.fundo, e.foto.zoom, e.foto.enquadramento);
    const col = 540;
    return fundoDa(t, W, H,
      img(f.src, fw, H, { position: "absolute", left: W - fw, top: 0, maskImage: fusao("esquerda") }),
      caixa(
        { position: "absolute", left: 72, top: 72, width: col, height: H - 144, flexDirection: "column", justifyContent: "space-between", zIndex: 5 },
        caixa({ flexDirection: "column", alignItems: "flex-start", gap: 26 },
          logoSobre(t, m, 92, 260),
          e.kicker && caixa({ alignItems: "center", gap: 12 }, img(brilho(t.acento, 20), 20, 20), kicker(t, e.kicker, 20)),
          titulo(t, e, col, { maxSerifa: 96, maxCursiva: 110, linhas: 3 }),
        ),
        caixa({ flexDirection: "column", alignItems: "flex-start", gap: 26 },
          blocoDaOferta(t, e.selo, e.selo && e.selo.length > 7 ? 120 : 190),
          e.urgencia && pilula(t, e.urgencia, { tam: 24, icone: iconeCalendario(t.acento, 26) }),
          e.cta && botao(t, e.cta, { tam: 21, solido: true }),
          handle(t, m, 19),
        ),
      ),
    );
  }
  const fh = janelaDaFoto(e).h;
  const f = await prepararFotoReal(e.foto.url, W, fh, e.foto.foco, t.fundo, e.foto.zoom, e.foto.enquadramento);
  return fundoDa(t, W, H,
    img(f.src, W, fh, { position: "absolute", left: 0, top: 0, maskImage: fusao("base") }),
    veuNoTopo(t, W, 460),
    caixa({ position: "absolute", left: 0, top: 230, width: W, justifyContent: "center", zIndex: 5 }, logoSobre(t, m, 104, 290, true)),
    caixa(
      { position: "absolute", left: 72, top: 860, width: W - 144, flexDirection: "column", alignItems: "center", gap: 24, zIndex: 6 },
      e.kicker && caixa({ alignItems: "center", gap: 14 }, img(brilho(t.acento, 22), 22, 22), kicker(t, e.kicker, 23), img(brilho(t.acento, 22), 22, 22)),
      titulo(t, e, W - 144, { maxSerifa: 112, maxCursiva: 130, centro: true }),
      blocoDaOferta(t, e.selo, e.selo && e.selo.length > 7 ? 130 : 210),
      e.urgencia && pilula(t, e.urgencia, { tam: 26, icone: iconeCalendario(t.acento, 28) }),
      e.cta && botao(t, e.cta, { tam: 23, solido: true }),
      handle(t, m, 21),
    ),
  );
}

async function listaEditorial(e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number): Promise<No> {
  // Tópicos numerados na faixa editorial, com a foto inteira no cartão (nunca uma fatia do rosto).
  return retrato(e, t, m, W, H);
}

const ARQ: Record<EspecEditorial["arquitetura"], (e: EspecEditorial, t: Tinta, m: Marca, W: number, H: number) => Promise<No>> = {
  educativo_callout: educativo,
  impacto_lembrete: impacto,
  agenda_vitrine: agenda,
  promocao_oferta: promocao,
  lista_editorial: listaEditorial,
};

/** Monta a árvore da arte da especificação (sem desenhar). */
export async function montarArte(e: EspecEditorial, m: Marca): Promise<No> {
  const { W, H } = TAMANHO_KIT[e.formato];
  return ARQ[e.arquitetura](e, tintaDa(e.atmosfera, m.paleta), m, W, H);
}

/** Desenha a arte (PNG) pelo Takumi. */
export async function desenharArte(e: EspecEditorial, m: Marca): Promise<Buffer> {
  const { W, H } = TAMANHO_KIT[e.formato];
  const arvore = await montarArte(e, m);
  return Buffer.from(await render(arvore, { renderer: await rendererEditorial(), width: W, height: H, format: "png" }));
}
