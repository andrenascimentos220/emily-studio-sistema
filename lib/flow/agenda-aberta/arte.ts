// Arte de AGENDA ABERTA no Kit Editorial (motor Takumi): Story 9:16 por padrão, Feed 4:5 sob pedido.
// Composição de revista, um eixo central: logo → kicker → "Agenda" (cursiva) + "Aberta" (serifa) →
// período → grade de dias e horários REAIS → CTA para o link da bio. Paleta da marca pelas
// atmosferas (editorial-claro / luxo-escuro); foto real opcional no topo, fundida ao fundo, sem
// texto sobre ela. Story: nada de texto nos 210 px do topo nem nos 300 px da base.

import { render } from "takumi-js";
import { TAMANHO_KIT } from "@/lib/design/kit";
import type { BrandPalette } from "@/lib/design/styles";
import { horaCurta, periodoDaGrade, rotuloDoDia, type DiaDaGrade } from "@/lib/flow/agenda-aberta/grade";
import type { FormatoAgendaAberta } from "@/lib/flow/agenda-aberta/pedido";
import { prepareLogo, tintLogo, type PreparedLogo } from "@/lib/render/assets";
import { rgba, tintaDa, type Tinta } from "@/lib/render/editorial/atmosferas";
import { botao, caixa, fio, img, logo, texto, type No } from "@/lib/render/editorial/componentes";
import { FONTE, rendererEditorial } from "@/lib/render/editorial/fontes";
import { prepararFotoReal } from "@/lib/render/editorial/foto";
import { brilho } from "@/lib/render/editorial/vetores";
import { contrastRatio } from "@/lib/design/color";

export interface MarcaDaArte {
  paleta: BrandPalette;
  logoUrl: string | null;
  nome: string;
  handle: string | null;
}

export interface OpcoesDaArte {
  formato: FormatoAgendaAberta;
  tom: "claro" | "escuro";
  fotoUrl?: string | null;
  kicker?: string;
  cta?: string;
}

interface Logos {
  original: PreparedLogo | null;
  clara: PreparedLogo | null;
  escura: PreparedLogo | null;
}

async function logosDa(m: MarcaDaArte): Promise<Logos> {
  if (!m.logoUrl) return { original: null, clara: null, escura: null };
  const original = await prepareLogo(m.logoUrl).catch(() => null);
  if (!original) return { original: null, clara: null, escura: null };
  const [clara, escura] = await Promise.all([
    tintLogo(original, tintaDa("luxo-escuro", m.paleta).titulo),
    tintLogo(original, tintaDa("editorial-claro", m.paleta).titulo),
  ]);
  return { original, clara, escura };
}

/** Logo que lê no lugar: a original com contraste ≥ 4.5:1, senão a mono clara/escura. */
function logoPara(t: Tinta, l: Logos, sobreFoto: boolean): PreparedLogo | null {
  if (sobreFoto) return l.clara ?? l.original;
  if (l.original && contrastRatio(l.original.cor, t.fundo) >= 4.5) return l.original;
  return (t.escuro ? l.clara : l.escura) ?? l.original;
}

/** Largura média de glifo (em) do Montserrat 600 com algarismos — estimativa conservadora. */
const EM_SANS = 0.5;

interface Medidas {
  W: number;
  H: number;
  margem: number;
  /** Faixa vertical permitida para texto. */
  topo: number;
  base: number;
}

function medidas(formato: FormatoAgendaAberta): Medidas {
  const { W, H } = TAMANHO_KIT[formato];
  return formato === "story" ? { W, H, margem: 104, topo: 220, base: H - 300 } : { W, H, margem: 88, topo: 64, base: H - 64 };
}

/** Grade de 1 dia: horários em pílulas de contorno fino (2 ou 3 colunas). */
function gradeUmDia(t: Tinta, d: DiaDaGrade, largura: number, s: number): { no: No; altura: number } {
  const cols = d.horarios.length <= 4 ? 2 : 3;
  const gap = Math.round(24 * s);
  const w = Math.floor((largura - gap * (cols - 1)) / cols);
  const h = Math.round(96 * s);
  const linhas = Math.ceil(d.horarios.length / cols);
  const tam = Math.round((cols === 2 ? 44 : 40) * s);
  const no = caixa(
    { flexWrap: "wrap", width: largura, gap, justifyContent: "center" },
    ...d.horarios.map((hr) =>
      caixa(
        { width: w, height: h, alignItems: "center", justifyContent: "center", borderRadius: 999, border: `2px solid ${rgba(t.acento, 0.55)}`, backgroundColor: t.escuro ? rgba("#FFFFFF", 0.04) : rgba("#FFFFFF", 0.5) },
        texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: tam, letterSpacing: tam * 0.02, color: t.titulo, whiteSpace: "nowrap" }, horaCurta(hr)),
      ),
    ),
  );
  return { no, altura: linhas * h + (linhas - 1) * gap };
}

/** Grade de vários dias: uma linha por dia (nome + data à esquerda, horários à direita), fios finos. */
function gradeVariosDias(t: Tinta, dias: DiaDaGrade[], largura: number, s: number): { no: No; altura: number } {
  const colDia = Math.round(210 * s);
  const larguraHoras = largura - colDia - Math.round(24 * s);
  const linhaH = Math.round(118 * s);
  // Um tamanho para todas as linhas: o da linha mais longa que cabe numa só linha.
  const maisLonga = Math.max(...dias.map((d) => d.horarios.map(horaCurta).join(" · ").length), 1);
  const tamHora = Math.round(Math.min(42 * s, larguraHoras / (maisLonga * EM_SANS)));
  const linhas = dias.map((d, i) => {
    const r = rotuloDoDia(d.dia);
    return caixa(
      { width: largura, height: linhaH, alignItems: "center", borderTop: i === 0 ? "0px solid transparent" : `1.5px solid ${rgba(t.acento, 0.32)}` },
      caixa(
        { width: colDia, flexDirection: "column", justifyContent: "center" },
        texto({ fontFamily: FONTE.serifa, fontWeight: 700, fontSize: Math.round(44 * s), lineHeight: 1.05, color: t.titulo }, r.nome),
        texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: Math.round(21 * s), letterSpacing: 21 * s * 0.18, color: t.enfase, marginTop: Math.round(6 * s) }, r.data),
      ),
      caixa(
        { width: larguraHoras, marginLeft: Math.round(24 * s), alignItems: "center", flexWrap: "nowrap" },
        ...d.horarios.flatMap((hr, j) => [
          j > 0 ? texto({ fontFamily: FONTE.sans, fontWeight: 500, fontSize: tamHora, color: t.enfase, padding: `0 ${Math.round(tamHora * 0.35)}px` }, "·") : null,
          texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: tamHora, color: t.titulo, whiteSpace: "nowrap" }, horaCurta(hr)),
        ]),
      ),
    );
  });
  return { no: caixa({ flexDirection: "column", width: largura }, ...linhas), altura: dias.length * linhaH };
}

/** Árvore da arte (sem desenhar). Escala tudo para caber na faixa de texto do formato. */
export async function montarAgendaAberta(dias: DiaDaGrade[], marca: MarcaDaArte, o: OpcoesDaArte): Promise<No> {
  const md = medidas(o.formato);
  const { W, H, margem } = md;
  const story = o.formato === "story";
  const t = tintaDa(o.tom === "escuro" ? "luxo-escuro" : "editorial-claro", marca.paleta);
  const largura = W - margem * 2;
  const logos = await logosDa(marca);

  // Foto real no topo, fundida ao fundo (sem texto em cima dela).
  const fotoH = o.fotoUrl ? (story ? 660 : 470) : 0;
  const foto = o.fotoUrl ? await prepararFotoReal(o.fotoUrl, W, fotoH, { x: 0.5, y: 0.42 }, t.fundo).catch(() => null) : null;
  const comFoto = Boolean(foto);

  const logoH = story ? 104 : 84;
  const logoTopo = story ? 236 : md.topo;
  const inicio = comFoto ? fotoH - (story ? 30 : 20) : logoTopo + logoH + (story ? 84 : 56);
  const fim = md.base;

  const kickerTxt = (o.kicker ?? "Horários disponíveis").toUpperCase();
  const cta = o.cta ?? "Agende pelo link da bio";
  const periodo = periodoDaGrade(dias);

  // Escala que faz caber: cabeçalho + grade + CTA dentro de [inicio, fim].
  const montar = (s: number) => {
    const kTam = Math.round((story ? 24 : 21) * s);
    const cTam = Math.round((story ? 150 : 122) * s);
    const sTam = Math.round((story ? 132 : 108) * s);
    const pTam = Math.round((story ? 30 : 26) * s);
    const grade = dias.length === 1 ? gradeUmDia(t, dias[0], largura, s) : gradeVariosDias(t, dias, largura, s);
    const ctaTam = Math.round((story ? 24 : 21) * s);
    const alturaTitulo = cTam * 0.96 + sTam * 1.04;
    const gap = Math.round((story ? 48 : 36) * s);
    const alturaCta = ctaTam * 2.7 + (marca.handle ? Math.round(18 * s) + ctaTam * 1.3 : 0);
    const total = kTam * 1.3 + Math.round(22 * s) + alturaTitulo + Math.round(18 * s) + pTam * 1.35 + gap + grade.altura + gap + alturaCta;
    return { s, kTam, cTam, sTam, pTam, grade, ctaTam, gap, total };
  };
  let m = montar(1);
  for (const s of [0.94, 0.88, 0.82, 0.76, 0.7, 0.64]) {
    if (m.total <= fim - inicio) break;
    m = montar(s);
  }
  // Sobra de espaço vira respiro acima e abaixo da grade (nunca encosta).
  const sobra = Math.max(0, fim - inicio - m.total);
  const respiro = Math.min(sobra / 3, story ? 90 : 60);

  const logoEscolhida = logoPara(t, logos, comFoto);
  return caixa(
    { position: "relative", width: W, height: H, backgroundColor: t.fundo, overflow: "hidden" },
    foto && img(foto.src, W, fotoH, { position: "absolute", left: 0, top: 0, objectFit: "cover" }),
    // Fusão da foto no fundo: degradê da cor do fundo (o texto começa onde a foto já sumiu).
    foto && caixa({ position: "absolute", left: 0, top: Math.round(fotoH * 0.42), width: W, height: Math.round(fotoH * 0.46), backgroundImage: `linear-gradient(to bottom, ${rgba(t.fundo, 0)}, ${rgba(t.fundo, 1)})` }),
    foto && caixa({ position: "absolute", left: 0, top: Math.round(fotoH * 0.88) - 1, width: W, height: Math.round(fotoH * 0.12) + 4, backgroundColor: t.fundo }),
    // Véu sutil só atrás da logo sobre a foto (leitura da logo clara).
    foto && caixa({ position: "absolute", left: 0, top: 0, width: W, height: logoTopo + logoH + 140, backgroundImage: `linear-gradient(to bottom, ${rgba("#000000", 0.42)}, ${rgba("#000000", 0)})` }),
    caixa({ position: "absolute", left: 0, top: logoTopo, width: W, justifyContent: "center" }, logo(t, logoEscolhida, marca.nome, logoH, story ? 320 : 280)),
    caixa(
      { position: "absolute", left: margem, top: inicio + respiro, width: largura, flexDirection: "column", alignItems: "center" },
      // Kicker entre fios finos com brilhos vetoriais.
      caixa(
        { alignItems: "center", gap: Math.round(16 * m.s) },
        fio(t.acento, Math.round(64 * m.s)),
        img(brilho(t.enfase, Math.round(16 * m.s)), Math.round(16 * m.s), Math.round(16 * m.s)),
        texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: m.kTam, letterSpacing: m.kTam * 0.3, color: t.enfase, whiteSpace: "nowrap" }, kickerTxt),
        img(brilho(t.enfase, Math.round(16 * m.s)), Math.round(16 * m.s), Math.round(16 * m.s)),
        fio(t.acento, Math.round(64 * m.s)),
      ),
      caixa({ height: Math.round(22 * m.s) }),
      texto({ fontFamily: FONTE.cursiva, fontSize: m.cTam, lineHeight: 1, color: t.enfase, marginBottom: -m.cTam * 0.04, position: "relative", zIndex: 2, textAlign: "center" }, "Agenda"),
      texto({ fontFamily: FONTE.serifa, fontWeight: 700, fontSize: m.sTam, lineHeight: 1.04, letterSpacing: m.sTam * 0.01, color: t.titulo, textAlign: "center", position: "relative", zIndex: 1 }, "Aberta"),
      caixa({ height: Math.round(18 * m.s) }),
      texto({ fontFamily: FONTE.sans, fontWeight: 500, fontSize: m.pTam, lineHeight: 1.35, color: t.texto, textAlign: "center" }, periodo),
      caixa({ height: m.gap + respiro }),
      m.grade.no,
      caixa({ height: m.gap + respiro }),
      botao(t, cta, { tam: m.ctaTam, solido: true }),
      marca.handle && texto({ fontFamily: FONTE.sans, fontWeight: 600, fontSize: m.ctaTam, letterSpacing: m.ctaTam * 0.12, color: t.texto, marginTop: Math.round(18 * m.s) }, marca.handle),
    ),
  );
}

/** Desenha a arte (PNG) pelo Takumi. */
export async function desenharAgendaAberta(dias: DiaDaGrade[], marca: MarcaDaArte, o: OpcoesDaArte): Promise<Buffer> {
  const { W, H } = TAMANHO_KIT[o.formato];
  const arvore = await montarAgendaAberta(dias, marca, o);
  return Buffer.from(await render(arvore, { renderer: await rendererEditorial(), width: W, height: H, format: "png" }));
}
