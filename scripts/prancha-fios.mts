// Prancha visual dos fios do Simulador Lash (sem navegador): usa o MESMO gerador de
// lib/simulador/geometria.ts num olho desenhado em pele e rasteriza com sharp.
// Uso: npx tsx scripts/prancha-fios.mts  →  qa-output/simulador-fios-nagaraku.png (grade em olho
// desenhado) e qa-output/simulador-olho-real.png (4 técnicas sobre os olhos ABERTOS do retrato real
// do repositório, para validar encaixe e curvatura 3D de verdade).
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { desenhoMiniatura, OLHO_MINIATURA } from "../lib/simulador/miniatura";
import { contornoFio, faixaRaiz, gerarFios, larguraOlho, type LinhaOlho, type Pt } from "../lib/simulador/geometria";
import { CORES, CURVATURAS, ORDEM_CURVATURAS, ORDEM_TECNICAS, TECNICAS, type Escolha, type TecnicaId } from "../lib/simulador/presets";

const CW = 440;
const CH = 300;

function olho(x0: number, y0: number, larg: number): LinhaOlho {
  return Array.from({ length: 9 }, (_, i) => {
    const s = i / 8;
    return { x: x0 + larg * s, y: y0 - Math.sin(Math.PI * Math.pow(s, 0.85)) * larg * 0.23 + s * larg * 0.03 };
  });
}

const path = (pts: { x: number; y: number }[]) => `M${pts.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join("L")}Z`;

function celula(e: Escolha, titulo: string, sub: string, ox: number, oy: number): string {
  const larg = 280;
  const linha = olho(ox + 80, oy + 196, larg);
  const [r, g, b] = CORES[e.cor].rgb;
  const tec = TECNICAS[e.tecnica];
  const w = larguraOlho(linha);
  const fios = gerarFios(linha, e, 3);
  const cor = `rgb(${r},${g},${b})`;
  const i0 = linha[0];
  const i1 = linha[8];
  const baixo = `M${i0.x} ${i0.y} Q ${(i0.x + i1.x) / 2} ${i0.y + larg * 0.26} ${i1.x} ${i1.y}`;
  const cima = `M${linha.map((p) => `${p.x} ${p.y}`).join("L")}`;
  return `
  <g>
    <rect x="${ox}" y="${oy}" width="${CW}" height="${CH}" fill="#d9a88a"/>
    <clipPath id="c${ox}_${oy}"><path d="${cima} ${baixo.replace("M", "L")}"/></clipPath>
    <path d="${cima} ${baixo.replace("M", "L")}" fill="#f4eee9"/>
    <g clip-path="url(#c${ox}_${oy})"><circle cx="${(i0.x + i1.x) / 2 + 6}" cy="${i0.y + 14}" r="${larg * 0.15}" fill="#5a3a26"/>
    <circle cx="${(i0.x + i1.x) / 2 + 6}" cy="${i0.y + 14}" r="${larg * 0.065}" fill="#140c08"/></g>
    <path d="${baixo}" fill="none" stroke="#8a5a44" stroke-width="2"/>
    <path d="${path(faixaRaiz(linha, w * (0.018 + 0.016 * tec.raiz)))}" fill="${cor}" fill-opacity="${0.1 + 0.16 * tec.raiz}"/>
    <path d="${path(faixaRaiz(linha, w * (0.004 + 0.008 * tec.raiz)))}" fill="${cor}" fill-opacity="${0.24 + 0.5 * tec.raiz}"/>
    <path d="${fios.map((f) => path(contornoFio(f))).join("")}" fill="${cor}" fill-opacity="0.86"/>
    <text x="${ox + 16}" y="${oy + 30}" font-family="Arial" font-size="20" font-weight="700" fill="#1b1214">${titulo}</text>
    <text x="${ox + 16}" y="${oy + 52}" font-family="Arial" font-size="14" fill="#3b2a26">${sub} · ${fios.length} fios</text>
  </g>`;
}

const base: Escolha = { tecnica: "3d", mapping: "natural", curvatura: "C", cor: "preto" };
const blocos: string[] = [];
let y = 70;
const secao = (t: string) => {
  blocos.push(`<text x="20" y="${y + 34}" font-family="Arial" font-size="24" font-weight="700" fill="#f3d9e4">${t}</text>`);
  y += 52;
};

secao("Destaque: Brasileiro Y · Egípcio 3D · Egípcio 4D · Fox Eyes (Natural, curvatura C, preto)");
(["y", "3d", "4d", "fox"] as TecnicaId[]).forEach((id, i) => blocos.push(celula({ ...base, tecnica: id }, TECNICAS[id].nome, TECNICAS[id].resumo, 20 + i * (CW + 12), y)));
y += CH + 16;

secao("Todas as técnicas (Natural, curvatura C, preto)");
ORDEM_TECNICAS.forEach((id, i) => {
  const col = i % 4;
  if (i && col === 0) y += CH + 12;
  blocos.push(celula({ ...base, tecnica: id }, TECNICAS[id].nome, TECNICAS[id].resumo, 20 + col * (CW + 12), y));
});
y += CH + 16;

secao("Curvaturas C · D · M · L (Cílios 3D, Natural, preto)");
ORDEM_CURVATURAS.forEach((id, i) => blocos.push(celula({ ...base, curvatura: id }, `Curvatura ${id}`, CURVATURAS[id].resumo, 20 + i * (CW + 12), y)));
y += CH + 16;

secao("Cor marrom (4D) e Fox com curvatura L");
blocos.push(celula({ ...base, tecnica: "4d", cor: "marrom" }, "4D marrom", "Natural · C", 20, y));
blocos.push(celula({ ...base, tecnica: "fox", curvatura: "L" }, "Fox Eyes + L", "Gatinho natural", 20 + CW + 12, y));
blocos.push(celula({ ...base, tecnica: "russo", curvatura: "D" }, "Volume Russo + D", "Natural", 20 + 2 * (CW + 12), y));
blocos.push(celula({ ...base, tecnica: "y", mapping: "boneca", curvatura: "D" }, "Cílios Y + Boneca + D", "", 20 + 3 * (CW + 12), y));
y += CH + 20;

secao("Miniaturas dos botões de técnica (mesmo desenho do celular, ampliado 3×)");
ORDEM_TECNICAS.forEach((id, i) => {
  const { faixa, fios } = desenhoMiniatura({ ...base, tecnica: id });
  const ox = 20 + (i % 5) * 360;
  const oy = y + Math.floor(i / 5) * 250;
  const olhoMini = `M${OLHO_MINIATURA.map((p) => `${p.x} ${p.y}`).join("L")}`;
  blocos.push(`<rect x="${ox}" y="${oy}" width="340" height="232" rx="24" fill="#f6ede8"/>
    <g transform="translate(${ox + 20} ${oy + 12}) scale(3)" color="#1b1214">
      <path d="M14 50 Q 50 66 86 50" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="1.2"/>
      <path d="${olhoMini}" fill="none" stroke="currentColor" stroke-opacity="0.55" stroke-width="1.4"/>
      <circle cx="50" cy="47" r="7.5" fill="currentColor" fill-opacity="0.18"/>
      <path d="${faixa}" fill="currentColor" fill-opacity="0.55"/><path d="${fios}" fill="currentColor"/>
    </g>
    <text x="${ox + 20}" y="${oy + 218}" font-family="Arial" font-size="20" font-weight="700" fill="#1b1214">${TECNICAS[id].nome}</text>`);
});
y += 2 * 250 + 10;

// Desempenho: geração de fios por olho (o canvas só preenche os polígonos).
const linhaT = olho(0, 200, 280);
const tempos = ORDEM_TECNICAS.map((id) => {
  const ini = performance.now();
  let n = 0;
  for (let k = 0; k < 50; k++) n = gerarFios(linhaT, { ...base, tecnica: id, curvatura: "D" }, k).length;
  return `${TECNICAS[id].nome}: ${n} fios, ${((performance.now() - ini) / 50).toFixed(2)} ms`;
});
console.log(tempos.join("\n"));

const largura = Math.max(20 + 4 * (CW + 12) + 8, 20 + 5 * 360);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${y}">
  <rect width="100%" height="100%" fill="#161214"/>
  <text x="20" y="44" font-family="Arial" font-size="30" font-weight="700" fill="#ffffff">Simulador Lash · calibração Nagaraku 0.07 PBT</text>
  ${blocos.join("")}
</svg>`;
mkdirSync("qa-output", { recursive: true });
await sharp(Buffer.from(svg)).png().toFile("qa-output/simulador-fios-nagaraku.png");
console.log("ok: qa-output/simulador-fios-nagaraku.png");

// ── Prancha 2: olho real aberto ──────────────────────────────────────────────────────────────
// Recorte dos dois olhos do retrato (832×1248) ampliado 5×; linhas da raiz marcadas à mão na
// margem da pálpebra superior (canto interno → externo), em pixels do retrato original.
const FOTO = "public/images/studio/emily-retrato.jpeg";
const REC = { left: 290, top: 276, width: 200, height: 84 };
const K = 5;
function arcoEntre(interno: Pt, externo: Pt, h: number): LinhaOlho {
  const dx = externo.x - interno.x;
  const dy = externo.y - interno.y;
  const n = Math.hypot(dx, dy);
  let up = { x: dy / n, y: -dx / n };
  if (up.y > 0) up = { x: -up.x, y: -up.y };
  return Array.from({ length: 9 }, (_, i) => {
    const s = i / 8;
    const a = h * Math.sin(Math.PI * Math.pow(s, 0.85));
    return { x: ((interno.x + dx * s + up.x * a) - REC.left) * K, y: ((interno.y + dy * s + up.y * a) - REC.top) * K };
  });
}
const OLHOS_REAIS: LinhaOlho[] = [
  arcoEntre({ x: 364.5, y: 329.5 }, { x: 311.5, y: 334 }, 12.5),
  arcoEntre({ x: 412.5, y: 320 }, { x: 459, y: 305.5 }, 10),
];
const RW = REC.width * K;
const RH = REC.height * K;
const fotoAmpliada = await sharp(FOTO).extract(REC).resize(RW, RH, { kernel: "lanczos3" }).modulate({ brightness: 1.08 }).png().toBuffer();
const fotoB64 = `data:image/png;base64,${fotoAmpliada.toString("base64")}`;

function camadaCilios(e: Escolha, ox: number, oy: number): string {
  const [r, g, b] = CORES[e.cor].rgb;
  const cor = `rgb(${r},${g},${b})`;
  const tec = TECNICAS[e.tecnica];
  return OLHOS_REAIS.map((l, i) => {
    const linha = l.map((p) => ({ x: p.x + ox, y: p.y + oy }));
    const w = larguraOlho(linha);
    const fios = gerarFios(linha, e, i + 1);
    return `<path d="${path(faixaRaiz(linha, w * (0.018 + 0.016 * tec.raiz)))}" fill="${cor}" fill-opacity="${0.1 + 0.16 * tec.raiz}"/>
      <path d="${path(faixaRaiz(linha, w * (0.004 + 0.008 * tec.raiz)))}" fill="${cor}" fill-opacity="${0.24 + 0.5 * tec.raiz}"/>
      <path d="${fios.map((f) => path(contornoFio(f))).join("")}" fill="${cor}" fill-opacity="0.86"/>`;
  }).join("");
}

const casos: { titulo: string; e: Escolha | null }[] = [
  { titulo: "Sem extensão (foto original)", e: null },
  { titulo: "Brasileiro Y · Natural · C", e: { ...base, tecnica: "y" } },
  { titulo: "Egípcio 3D · Natural · C", e: { ...base, tecnica: "3d" } },
  { titulo: "Cílios 4D · Natural · D", e: { ...base, tecnica: "4d", curvatura: "D" } },
  { titulo: "Fox Eyes · Gatinho · L", e: { ...base, tecnica: "fox", mapping: "gatinho", curvatura: "L" } },
  { titulo: "Egípcio 3D · Natural · M", e: { ...base, tecnica: "3d", curvatura: "M" } },
];
const G = 16;
const celulasReais = casos.map(({ titulo, e }, i) => {
  const ox = G + (i % 2) * (RW + G);
  const oy = 70 + Math.floor(i / 2) * (RH + 54 + G);
  return `<text x="${ox}" y="${oy + 30}" font-family="Arial" font-size="24" font-weight="700" fill="#f3d9e4">${titulo}</text>
    <image href="${fotoB64}" x="${ox}" y="${oy + 44}" width="${RW}" height="${RH}"/>
    ${e ? camadaCilios(e, ox, oy + 44) : ""}`;
});
const larguraReal = G * 3 + RW * 2;
const alturaReal = 70 + Math.ceil(casos.length / 2) * (RH + 54 + G);
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${larguraReal}" height="${alturaReal}">
  <rect width="100%" height="100%" fill="#161214"/>
  <text x="${G}" y="44" font-family="Arial" font-size="30" font-weight="700" fill="#ffffff">Simulador Lash · olho real aberto (projeção 3D)</text>
  ${celulasReais.join("")}
</svg>`)).png().toFile("qa-output/simulador-olho-real.png");
console.log("ok: qa-output/simulador-olho-real.png");
