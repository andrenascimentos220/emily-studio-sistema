// Validação visual das artes com Playwright (rigor estético automatizado).
//
// Para cada layout × formato (feed 1:1, story 9:16):
//   1. renderiza a arte REAL (satori + sharp, o mesmo código do WhatsApp) → <id>.png
//   2. reconstrói a mesma árvore de elementos em HTML e abre no Chromium (Playwright)
//      para medir as caixas da logo, da foto e de cada bloco de texto
//   3. aplica as regras de qualidade abaixo e grava <id>-overlay.png com as caixas
//      desenhadas, report.json e index.html (folha de contato para revisão)
//
// Regras (falha = código de saída 1):
//   logo-presente       a logo da marca (imagem) aparece na arte
//   logo-tamanho        logo com largura ≥ 14% da arte e altura ≥ 36 px — legível, em evidência
//   logo-margem         logo inteira dentro da área segura (margem ≥ 3% da largura)
//   logo-sem-texto      nenhum texto encosta na logo (folga mínima de 12 px)
//   logo-contraste      cor da logo × fundo ao redor ≥ 3:1 (WCAG 1.4.11; senão a logo some)
//   texto-sobreposto    blocos de texto distintos não se sobrepõem
//   texto-margem        todo texto dentro da área segura
//   texto-cortado       nenhum texto ultrapassa o próprio contêiner
//   cta-uma-linha       o texto do botão cabe numa linha só (nunca "AGENDE SEU / HORÁRIO")
//   foto-destaque       a foto real ocupa ≥ 25% da arte (aviso abaixo de 32%)
//   foto-livre          textos cobrem no máximo 35% da área da foto
//
// Uso:
//   node --no-warnings scripts/visual-qa.mjs [--layout editorial] [--out qa-output] [--ui]
//   --ui  também audita as telas no servidor em execução (BASE_URL, padrão http://localhost:3000),
//         em desktop e celular: login e vitrine públicos + todas as páginas do painel (com uma
//         conta temporária). Reprova HTTP ≥ 400, rolagem horizontal, contraste WCAG abaixo de
//         4,5:1 (3:1 em letras grandes), valores em € e erros de JavaScript.
import "./_ts-alias.mjs";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const OUT = resolve(flag("--out") ?? "qa-output");
const ONLY = flag("--layout");
const WITH_UI = args.includes("--ui");
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
mkdirSync(OUT, { recursive: true });

const { applyDesign, LAYOUT_STYLES } = await import("../lib/design/engine.ts");
const { DATAS_COMEMORATIVAS_IDS, campanhaPersonalizada } = await import("../lib/design/seasonal.ts");
const { corEditorialCitada } = await import("../lib/design/editorial-colors.ts");
const RUBI = corEditorialCitada("fundo vermelho");
const { LOGO_QA } = await import("./_logo-qa.mjs");
const { renderArt, prepareArtAssets } = await import("../lib/render/art.ts");
const { loadFonts } = await import("../lib/render/assets.ts");
const { buildArtTree, LOGO_MIN_CONTRAST } = await import("../lib/render/layouts.ts");
const { contrastRatio } = await import("../lib/design/color.ts");
const { PALETTE_PRESETS, COMPOSICOES, LOGO_SCALE } = await import("../lib/design/styles.ts");

// Marca de referência: Emily Matos Studio (logo real no Storage).
const brand = {
  paleta: PALETTE_PRESETS.find((p) => p.id === "rose-veludo").paleta,
  logoUrl: LOGO_QA,
  instaName: "emilymatos.beauty",
  nomeMarca: "Emily Matos Studio",
};
// Paleta oficial (#E0E0E0 #F7ACCF #D49FAF #A16585 #373F47) com as variações de fundo.
const oficial = PALETTE_PRESETS.find((p) => p.id === "emily-oficial");
const brandOficial = { ...brand, paleta: oficial.paleta, variantesPaleta: oficial.variantes };
// Texto longo de propósito: o pior caso é o que revela sobreposições.
const input = {
  nicho: "lash designer",
  categoria_imagem: "beleza_cilios_maquiagem",
  texto_destaque: "Extensão de cílios e sobrancelhas",
  subtitulo: "Somente neste sábado",
  acao_promocional: "20% de desconto em extensão de cílios e design de sobrancelhas neste sábado",
  servicos: ["extensão de cílios", "design de sobrancelhas"],
  selo: "20% OFF",
  mensagem_original: "quero divulgar extensão de cílios e sobrancelhas com 20% de desconto neste sábado",
  fotoSeed: 1,
};

// Campanha Pro: campos estruturados ditos pela cliente e um retrato recortado (fixture Pexels).
const CAMPANHA_COMPLETA = {
  texto_destaque: "Black Friday", subtitulo: "Formações com desconto", selo: "50% OFF", servicos: ["Formação em extensão de cílios"],
  acao_promocional: "50% na formação VIP e 30% na turma, só esta semana",
  mensagem_original: "Black Friday das formações: Formação VIP com 50% de desconto e Turma com 30% de desconto, VIP ou turma, datas combinadas comigo, só para esta semana",
  titulo_script: "das Formações", ofertas: [{ nome: "Formação VIP", destaque: "50% de desconto" }, { nome: "Turma", destaque: "30% de desconto" }],
  modalidade: "VIP ou Turma", detalhe_agenda: "Datas combinadas comigo", urgencia: "Só para esta semana",
};
// Vitrine completa (briefing respondido): + bônus e local/horário.
const CAMPANHA_VITRINE = {
  ...CAMPANHA_COMPLETA,
  mensagem_original: `${CAMPANHA_COMPLETA.mensagem_original}, certificado, apostila, todo material incluso, horário das 09h às 18h no Centro`,
  bonus: "Certificado, apostila, todo material incluso", local_horario: "09h às 18h · Centro",
};
const CAMPANHA_SIMPLES = {
  texto_destaque: "Lançamento", subtitulo: "Curso de lash lifting", selo: "40% OFF", servicos: ["Curso de lash lifting"],
  acao_promocional: "curso de lash lifting com 40% de desconto", mensagem_original: "lançamento do curso de lash lifting com 40% de desconto",
};
const RECORTE_URL = `data:image/png;base64,${readFileSync(new URL("./fixtures/recorte-pexels-3993290.png", import.meta.url)).toString("base64")}`;
const MARCA_RECORTE = { ...brand, fotosEstudio: [{ id: "qa-recorte", url: RECORTE_URL, tags: ["Profissional / Retrato"], semFundo: true, criadaEm: "2026-11-23T00:00:00Z" }] };

// ---------------------------------------------------------------------------
// Árvore satori → HTML (mesmo flexbox; o navegador mede as caixas)
// ---------------------------------------------------------------------------
const UNITLESS = new Set(["fontWeight", "opacity", "flex", "flexGrow", "flexShrink", "zIndex", "lineHeight", "aspectRatio"]);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function css(style = {}) {
  return Object.entries(style)
    .map(([k, v]) => {
      const prop = k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      const val = typeof v === "number" && !UNITLESS.has(k) ? `${v}px` : v;
      return `${prop}:${val}`;
    })
    .join(";");
}
function toHtml(node, roles) {
  if (node == null || node === false) return "";
  if (typeof node === "string") return `<span data-qa="text">${esc(node)}</span>`;
  const { type, props } = node;
  if (type === "img") {
    const role = roles.logos.includes(props.src) ? "logo" : props.src === roles.photo ? "photo" : "image";
    return `<img data-qa="${role}" src="${props.src}" width="${props.width}" height="${props.height}" style="${esc(css(props.style))}">`;
  }
  const kids = [].concat(props.children ?? []).map((c) => toHtml(c, roles)).join("");
  return `<${type} style="${esc(css(props.style))}">${kids}</${type}>`;
}
async function fontFaces() {
  const fonts = await loadFonts();
  return fonts
    .map((f) => {
      const b64 = Buffer.from(f.data).toString("base64");
      return `@font-face{font-family:"${f.name}";font-weight:${f.weight};font-style:${f.style};src:url(data:font/woff;base64,${b64}) format("woff")}`;
    })
    .join("\n");
}

// ---------------------------------------------------------------------------
// Medição e regras
// ---------------------------------------------------------------------------
const area = (r) => Math.max(0, r.w) * Math.max(0, r.h);
const inter = (a, b) => {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w), btm = Math.min(a.y + a.h, b.y + b.h);
  return r > x && btm > y ? { x, y, w: r - x, h: btm - y } : null;
};
const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

function evaluate(m, W, H, cta) {
  const fails = [];
  const warn = [];
  const safe = W * 0.03;
  const inSafe = (r) => r.x >= safe - 1 && r.y >= safe - 1 && r.x + r.w <= W - safe + 1 && r.y + r.h <= H - safe + 1;

  const logo = m.logo;
  if (!logo) fails.push("logo-presente: a logo não aparece (caiu no nome em texto ou falhou o download)");
  else {
    if (logo.w < W * 0.14 || logo.h < 36) fails.push(`logo-tamanho: ${Math.round(logo.w)}×${Math.round(logo.h)}px é pequena demais para ${W}px`);
    if (!inSafe(logo)) fails.push("logo-margem: a logo sai da área segura");
    if (m.logoContraste !== null && m.logoContraste < LOGO_MIN_CONTRAST) {
      fails.push(`logo-contraste: ${m.logoContraste.toFixed(2)}:1 com o fundo (mínimo ${LOGO_MIN_CONTRAST}:1) — a logo some`);
    }
    for (const t of m.texts) {
      if (inter(grow(logo, 12), t)) fails.push(`logo-sem-texto: o texto "${t.text.slice(0, 30)}" encosta na logo`);
    }
    // Respiro da foto/moldura: a logo fica inteira sobre a foto (foto de fundo) ou a ≥ 16 px da
    // parte visível dela (medido em measure) — nunca cruzando nem encostando na borda.
    if (m.logoTocaFoto) fails.push("logo-respiro: a logo encosta ou cruza a borda da foto/moldura (< 16 px)");
  }
  for (let i = 0; i < m.texts.length; i++) {
    const a = m.texts[i];
    if (!inSafe(a)) fails.push(`texto-margem: "${a.text.slice(0, 30)}" fora da área segura`);
    // Story: nada de texto nos 210 px do topo nem nos 300 px da base (interface do Instagram).
    if (H > W && (a.y < 210 - 2 || a.y + a.h > H - 300 + 2)) fails.push(`story-zona-ui: "${a.text.slice(0, 30)}" entra na faixa da interface do Instagram`);
    if (a.overflow) fails.push(`texto-cortado: "${a.text.slice(0, 30)}" ultrapassa o contêiner`);
    for (let j = i + 1; j < m.texts.length; j++) {
      const b = m.texts[j];
      const o = inter(grow(a, -2), grow(b, -2));
      if (o && area(o) > 4) fails.push(`texto-sobreposto: "${a.text.slice(0, 20)}" × "${b.text.slice(0, 20)}"`);
    }
  }
  for (const t of m.texts) {
    if (cta && t.text === cta && t.h > t.fontSize * 1.7) fails.push(`cta-uma-linha: o botão "${cta}" quebrou em ${Math.round(t.h / t.fontSize)} linhas`);
  }
  const photo = m.photo;
  if (!photo) fails.push("foto-destaque: a foto real não aparece");
  else {
    const vis = inter(photo, { x: 0, y: 0, w: W, h: H });
    const share = vis ? area(vis) / (W * H) : 0;
    if (share < 0.25) fails.push(`foto-destaque: a foto ocupa só ${(share * 100).toFixed(0)}% da arte`);
    else if (share < 0.32) warn.push(`foto ocupa ${(share * 100).toFixed(0)}% da arte — aceitável, mas poderia ganhar destaque`);
    const covered = m.texts.reduce((s, t) => s + area(inter(t, vis ?? photo) ?? { w: 0, h: 0 }), 0);
    const cov = vis ? covered / area(vis) : 1;
    if (cov > 0.35) fails.push(`foto-livre: textos cobrem ${(cov * 100).toFixed(0)}% da foto`);
    else if (cov > 0.2) warn.push(`textos cobrem ${(cov * 100).toFixed(0)}% da foto`);
  }
  return { fails: [...new Set(fails)], warn };
}

/** Cor média do fundo logo ao redor da caixa da logo (faixas de 14 px acima e abaixo, na arte real). */
async function ringColor(png, r, W, H) {
  const strips = [];
  for (const top of [r.y - 18, r.y + r.h + 4]) {
    const t = Math.round(Math.max(0, Math.min(H - 14, top)));
    const left = Math.round(Math.max(0, r.x));
    const width = Math.round(Math.min(W - left, r.w));
    if (width > 4) strips.push(await sharp(png).extract({ left, top: t, width, height: 14 }).removeAlpha().raw().toBuffer());
  }
  let s = [0, 0, 0], n = 0;
  for (const b of strips) for (let i = 0; i < b.length; i += 3) { s[0] += b[i]; s[1] += b[i + 1]; s[2] += b[i + 2]; n++; }
  return "#" + s.map((v) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function measure(page) {
  return page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    const one = (role) => {
      const el = document.querySelector(`[data-qa="${role}"]`);
      return el ? box(el) : null;
    };
    const texts = [...document.querySelectorAll('[data-qa="text"]')]
      .filter((el) => el.textContent.trim())
      .map((el) => {
        // Corte real: largura maior que o contêiner, ou texto fora de um ancestral que recorta.
        // (Altura não conta: títulos com line-height < 1 "vazam" verticalmente sem cortar nada.)
        const p = el.parentElement;
        const r = el.getBoundingClientRect();
        let overflow = p.scrollWidth > p.clientWidth + 2;
        for (let a = p; a && a !== document.body; a = a.parentElement) {
          if (getComputedStyle(a).overflow === "visible") continue;
          const ar = a.getBoundingClientRect();
          if (r.left < ar.left - 1 || r.right > ar.right + 1 || r.top < ar.top - 1 || r.bottom > ar.bottom + 1) overflow = true;
        }
        return { ...box(el), text: el.textContent.trim(), overflow, fontSize: parseFloat(getComputedStyle(p).fontSize) };
      });
    // Respiro logo × foto VISÍVEL: amostra um anel de 4–16 px em volta da logo. Toca a foto se um
    // ponto cai na própria foto ou na moldura dela (contêiner justo que a envolve, ex. arco do
    // Luxury). Um cartão por cima da foto (Magazine) ou a logo inteira sobre a foto não contam.
    const logoEl = document.querySelector('[data-qa="logo"]');
    const fotoEl = document.querySelector('[data-qa="photo"]');
    let logoTocaFoto = false;
    if (logoEl && fotoEl) {
      const l = logoEl.getBoundingClientRect();
      const fr = fotoEl.getBoundingClientRect();
      const dentro = l.left >= fr.left && l.top >= fr.top && l.right <= fr.right && l.bottom <= fr.bottom;
      const molduraDaFoto = (el) => {
        if (el === fotoEl) return true;
        if (!el || !el.contains(fotoEl)) return false;
        const r = el.getBoundingClientRect();
        return r.left >= fr.left - 40 && r.top >= fr.top - 40 && r.right <= fr.right + 40 && r.bottom <= fr.bottom + 40;
      };
      for (const d of dentro ? [] : [4, 10, 16]) {
        const pts = [];
        for (let i = 0; i <= 8; i++) {
          const x = l.left + (l.width * i) / 8, y = l.top + (l.height * i) / 8;
          pts.push([x, l.top - d], [x, l.bottom + d], [l.left - d, y], [l.right + d, y]);
        }
        if (pts.some(([x, y]) => molduraDaFoto(document.elementFromPoint(x, y)))) { logoTocaFoto = true; break; }
      }
    }
    return { logo: one("logo"), photo: one("photo"), texts, logoTocaFoto };
  });
}

async function overlay(page, m) {
  await page.evaluate((m) => {
    const draw = (r, color, label) => {
      if (!r) return;
      const d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;border:3px solid ${color};z-index:9999;font:600 18px sans-serif;color:${color};display:block`;
      d.textContent = label;
      document.body.appendChild(d);
    };
    draw(m.photo, "#00D1FF", "FOTO");
    draw(m.logo, "#39FF14", "LOGO");
    m.texts.forEach((t) => draw(t, "#FF3B8D", ""));
  }, m);
}

// ---------------------------------------------------------------------------
// Execução
// ---------------------------------------------------------------------------
const faces = await fontFaces();
const browser = await chromium.launch();
const results = [];
try {
  // 4 layouts × feed/story na paleta da marca + 4 em feed com fundo claro (off-white), o caso
  // (mais as composições alternativas de cada estilo, logo abaixo)
  // em que uma logo clara pode sumir.
  const CASOS = [
    ...LAYOUT_STYLES.flatMap((l) => ["feed", "story"].map((formato) => ({ layoutStyle: l, formato, corFundo: undefined, sufixo: "" }))),
    ...LAYOUT_STYLES.map((l) => ({ layoutStyle: l, formato: "feed", corFundo: "#FAF7F2", sufixo: "-claro" })),
    // Composições alternativas de cada estilo (feed e story), uma delas também no fundo claro.
    ...LAYOUT_STYLES.flatMap((l) =>
      COMPOSICOES[l].slice(1).flatMap((_, i) => [
        ...["feed", "story"].map((formato) => ({ layoutStyle: l, formato, corFundo: undefined, composicao: i + 1, sufixo: `-c${i + 1}` })),
        { layoutStyle: l, formato: "feed", corFundo: "#FAF7F2", composicao: i + 1, cta: "AGENDE SEU HORÁRIO", sufixo: `-c${i + 1}-claro` },
      ]),
    ),
    // Variações da paleta oficial: cada uma num estilo diferente, em feed e story.
    ...oficial.variantes.flatMap((v, i) =>
      ["feed", "story"].map((formato) => ({ layoutStyle: LAYOUT_STYLES[i % LAYOUT_STYLES.length], formato, variantePaleta: i, sufixo: `-oficial-${v.id}` })),
    ),
    // Estilos além dos 4 primeiros também com a paleta oficial (cada um numa variação), nas duas composições.
    ...LAYOUT_STYLES.slice(oficial.variantes.length).flatMap((l, i) => {
      const v = oficial.variantes[i % oficial.variantes.length];
      return COMPOSICOES[l].flatMap((_, comp) =>
        ["feed", "story"].map((formato) => ({ layoutStyle: l, formato, variantePaleta: i % oficial.variantes.length, composicao: comp, sufixo: `-oficial-${v.id}${comp ? `-c${comp}` : ""}` })),
      );
    }),
    // Controles enxutos: selo e botão escondidos + texto maior (1.25) e menor (0.8), feed e story.
    ...["luxury", "tipografico", "editorial", "bloco"].flatMap((l, i) =>
      ["feed", "story"].map((formato) => ({ layoutStyle: l, formato, ocultar: ["selo", "botao"], escalaTexto: i % 2 ? 0.8 : 1.25, sufixo: `-sem-selo-botao-${i % 2 ? "menor" : "maior"}` })),
    ),
    ...["magazine", "atelier", "minimal"].map((l) => ({ layoutStyle: l, formato: "feed", escalaTexto: 1.25, sufixo: "-texto-maior" })),
    // Logo no tamanho máximo do painel (3.0×): todos os estilos e composições, feed e story.
    ...LAYOUT_STYLES.flatMap((l) =>
      COMPOSICOES[l].flatMap((_, comp) =>
        ["feed", "story"].map((formato) => ({ layoutStyle: l, formato, composicao: comp, logoScale: LOGO_SCALE.max, sufixo: `-logo3${comp ? `-c${comp}` : ""}` })),
      ),
    ),
    // Campanhas sazonais: Natal com a paleta da data em todos os estilos (feed) e em story; o
    // equilíbrio tema + marca (opção 2) sobre a paleta oficial; e cada outra data num estilo.
    ...LAYOUT_STYLES.map((l) => ({ layoutStyle: l, formato: "feed", sazonal: { id: "natal", modo: "tema" }, sufixo: "-natal" })),
    ...["editorial", "tipografico"].map((l) => ({ layoutStyle: l, formato: "story", sazonal: { id: "natal", modo: "tema" }, sufixo: "-natal" })),
    ...["atelier", "minimal"].map((l, i) => ({ layoutStyle: l, formato: "feed", variantePaleta: i, sazonal: { id: "natal", modo: "equilibrio" }, sufixo: "-natal-equilibrio" })),
    ...DATAS_COMEMORATIVAS_IDS.filter((id) => id !== "natal").map((id, i) => ({
      layoutStyle: LAYOUT_STYLES[(i + 1) % LAYOUT_STYLES.length], formato: "feed", sazonal: { id, modo: "tema" }, sufixo: `-sazonal-${id}`,
    })),
    // Dia dos Namorados nos estilos de fundo liso (a paleta da data sem trocar o estilo).
    ...["luxury", "minimal", "bloco"].map((l) => ({ layoutStyle: l, formato: "feed", sazonal: { id: "namorados", modo: "tema" }, sufixo: "-namorados" })),
    // "Coloca o fundo vermelho": rubi editorial com textos creme/champanhe (nunca #FF0000).
    ...["luxury", "minimal", "bloco", "magazine", "editorial", "tipografico"].map((l) => ({
      layoutStyle: l, formato: "feed", corFundo: RUBI.fundo, corTitulo: RUBI.titulo, corTexto: RUBI.texto, corDestaque: RUBI.destaque, sufixo: "-vermelho-editorial",
    })),
    // Campanha Pro: pôster de Black Friday das formações (2 ofertas + modalidade, agenda e urgência)
    // e lançamento simples (1 oferta, sem blocos), com foto RECORTADA (PNG sem fundo, brilho de
    // contorno) e com foto comum (fusão nas bordas), em feed e story.
    // As 3 composições (Palco Lateral, Manchete Topo, Palco Invertido) com recorte e foto comum, 1 e 2 ofertas.
    ...[0, 1, 2].flatMap((composicao) => [["recorte", true], ["foto", false]].flatMap(([tipo, recorte]) =>
      ["feed", "story"].flatMap((formato) => [
        { layoutStyle: "campanha", formato, composicao, extra: CAMPANHA_COMPLETA, marca: recorte ? MARCA_RECORTE : undefined, sufixo: `-pro-c${composicao}-2ofertas-${tipo}` },
        { layoutStyle: "campanha", formato, composicao, extra: CAMPANHA_SIMPLES, marca: recorte ? MARCA_RECORTE : undefined, sufixo: `-pro-c${composicao}-1oferta-${tipo}` },
      ]))),
    // Campanha Pro de Black Friday (Ônix & Ouro) com a cor do título escolhida pela cliente e
    // manchete "BLACK FRIDAY" + script, com foto recortada, em feed e story.
    ...[0, 1, 2].flatMap((composicao) => ["feed", "story"].map((formato) => ({
      layoutStyle: "campanha", formato, composicao, sazonal: { id: "black_friday", modo: "tema" }, corTitulo: "#F7ACCF",
      extra: { ...CAMPANHA_VITRINE, texto_destaque: "Black Friday Curso de Extensão de Cílios", titulo_script: "" }, marca: MARCA_RECORTE, sufixo: `-pro-c${composicao}-onix-cortitulo`,
    }))),
    // Vitrine completa (bônus longo em 2 linhas) com foto comum (fusão nas bordas) e com o nome do curso maior, feed e story.
    ...[0, 1, 2].flatMap((composicao) => ["feed", "story"].map((formato) => ({ layoutStyle: "campanha", formato, composicao, extra: { ...CAMPANHA_VITRINE, escalaScript: 1.5 }, sufixo: `-pro-c${composicao}-vitrine-foto` }))),
    // Tema livre (fora dos presets): paleta de partida validada, em 3 estilos.
    ...[["Halloween", "editorial"], ["Primavera", "atelier"], ["Setembro Amarelo", "tipografico"]].map(([nome, l]) => ({
      layoutStyle: l, formato: "feed", sazonal: campanhaPersonalizada(nome), sufixo: `-livre-${nome.toLowerCase().replace(/\s+/g, "-")}`,
    })),
  ];
  for (const { layoutStyle, formato, corFundo, corTitulo, corTexto, corDestaque, sufixo, composicao, cta, variantePaleta, logoScale, ocultar, escalaTexto, sazonal, extra, marca } of CASOS) {
    if (ONLY && ONLY !== layoutStyle) continue;
    {
      const id = `${layoutStyle}-${formato}${sufixo}`;
      const spec = applyDesign({ ...input, layoutStyle, formato, corFundo, corTitulo, corTexto, corDestaque, composicao, cta, variantePaleta, ...(logoScale ? { logoScale } : {}), ...(ocultar ? { ocultar } : {}), ...(escalaTexto ? { escalaTexto } : {}), ...(sazonal ? { sazonal } : {}), ...(extra ?? {}) }, marca ?? (variantePaleta === undefined ? brand : brandOficial));
      const W = spec.width, H = spec.height;

      const real = await renderArt(spec, { format: "png" });
      writeFileSync(join(OUT, `${id}.png`), real);

      const assets = await prepareArtAssets(spec);
      const { photo, logo, logoMono } = assets;
      const tree = buildArtTree(spec, assets);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>${faces}
        *{box-sizing:border-box;margin:0;padding:0;min-width:0;min-height:0}
        html,body{width:${W}px;height:${H}px;overflow:hidden;background:#000}
        div{position:relative}
        span{display:inline}
      </style></head><body>${toHtml(tree, { logos: [logo?.src, logoMono?.src].filter(Boolean), photo })}</body></html>`;

      const page = await browser.newPage({ viewport: { width: W, height: H } });
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const m = await measure(page);
      const usada = m.logo ? await page.evaluate(() => document.querySelector('[data-qa="logo"]').getAttribute("src")) : null;
      m.logoContraste = m.logo ? contrastRatio(usada === logoMono?.src ? logoMono.cor : logo.cor, await ringColor(real, m.logo, W, H)) : null;
      m.logoMono = usada === logoMono?.src;

      // Fidelidade: quanto o HTML medido difere da arte real (se for alto, a medição é aproximada).
      const shot = await page.screenshot({ type: "png" });
      const [a, b] = await Promise.all([
        sharp(real).resize(270).removeAlpha().raw().toBuffer(),
        sharp(shot).resize(270).removeAlpha().raw().toBuffer(),
      ]);
      let diff = 0;
      for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i]);
      const fidelity = 1 - diff / (a.length * 255);

      await overlay(page, m);
      await page.screenshot({ path: join(OUT, `${id}-overlay.png`), type: "png" });
      await page.close();

      const { fails, warn } = evaluate(m, W, H, spec.cta);
      if (fidelity < 0.9) warn.push(`fidelidade HTML×arte ${(fidelity * 100).toFixed(1)}% — medições aproximadas`);
      results.push({ id, ok: fails.length === 0, fidelity: +fidelity.toFixed(3), fails, warn, logo: m.logo, logoContraste: m.logoContraste, logoMono: m.logoMono, photo: m.photo, texts: m.texts.length });
      console.log(`${fails.length ? "✗" : "✓"} ${id.padEnd(22)} fidelidade ${(fidelity * 100).toFixed(1)}%  logo ${m.logoContraste?.toFixed(1) ?? "—"}:1${m.logoMono ? " (mono)" : ""}${fails.map((f) => `\n    ✗ ${f}`).join("")}${warn.map((w) => `\n    ! ${w}`).join("")}`);
    }
  }

  if (WITH_UI) {
    // Páginas públicas (sem login) e privadas (com uma conta TEMPORÁRIA de administradora,
    // criada e removida aqui — não usa a conta da Emily).
    const publicas = [
      ["login", "/login"],
      ["vitrine", "/studio"],
      // Landing com textos de EXEMPLO em "Me conheça"/FAQ (só em dev; nada gravado na marca real).
      ["vitrine-landing-qa", "/studio/previa-qa"],
    ];
    const privadas = [
      ["resumo", "/dashboard"],
      ["agenda", "/dashboard/agenda"],
      ["clientes", "/dashboard/clientes"],
      ["catalogo", "/dashboard/catalogo"],
      ["vitrine-config", "/dashboard/vitrine"],
      ["financeiro", "/dashboard/financeiro"],
      ["pessoal", "/dashboard/pessoal"],
      ["settings", "/dashboard/settings"],
      ["settings-perfil", "/dashboard/settings#perfil"],
      ["preview-editorial", "/api/preview?layout=editorial&nome=Emily%20Matos%20Studio"],
      // Depois de outra página: a navegação para #fotos é completa (abre direto na aba).
      ["settings-fotos", "/dashboard/settings#fotos"],
    ];
    const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]));
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const { data: marca } = await sb.from("brand_settings").select("id").order("updated_at", { ascending: false }).limit(1).single();
    const conta = { email: `qa-visual-${Date.now()}@example.com`, senha: `Qa!${Math.random().toString(36).slice(2)}A9` };
    const { data: criado, error: erroConta } = await sb.auth.admin.createUser({ email: conta.email, password: conta.senha, email_confirm: true, app_metadata: { role: "studio_admin", brand_id: marca.id } });
    if (erroConta) throw erroConta;

    /** Contraste WCAG de cada texto visível contra o fundo efetivo (sobe nos ancestrais). */
    const auditarContraste = (page) =>
      page.evaluate(() => {
        // Converte QUALQUER cor CSS (rgb, oklch do Tailwind 4, color-mix…) para [r, g, b, a]
        // pintando 1 pixel num canvas e lendo o resultado em sRGB.
        const ctx2d = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const memo = new Map();
        const rgb = (cor) => {
          if (!cor || cor === "transparent") return [0, 0, 0, 0];
          if (memo.has(cor)) return memo.get(cor);
          ctx2d.clearRect(0, 0, 1, 1);
          ctx2d.fillStyle = "#000";
          ctx2d.fillStyle = cor;
          ctx2d.fillRect(0, 0, 1, 1);
          const [r, g, b, al] = ctx2d.getImageData(0, 0, 1, 1).data;
          const v = [r, g, b, al / 255];
          memo.set(cor, v);
          return v;
        };
        const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
        const mix = (top, base) => { const a = top[3] ?? 1; return [0, 1, 2].map((i) => top[i] * a + base[i] * (1 - a)); };
        const fundo = (el) => {
          const pilha = [];
          for (let n = el; n; n = n.parentElement) {
            const c = rgb(getComputedStyle(n).backgroundColor);
            if (c.length && (c[3] ?? 1) > 0) pilha.push(c);
            if ((c[3] ?? 1) >= 0.99 && c.length) break;
          }
          let base = [27, 31, 37]; // #1B1F25 (fundo do tema, já sobre a foto com camada ≥ 80%)
          for (const c of pilha.reverse()) base = mix(c, base);
          return base;
        };
        const ruins = [];
        for (const el of document.querySelectorAll("body *")) {
          if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (st.visibility === "hidden" || st.display === "none" || r.width < 2 || r.height < 2 || el.closest("[aria-hidden=true], .sr-only, nextjs-portal")) continue;
          if (el.closest("button:disabled, [disabled], [aria-disabled=true]")) continue;
          if (parseFloat(st.opacity) < 1 || el.closest("[class*='opacity-']")) continue; // itens de propósito esmaecidos (cancelado, oculto)
          const cor = rgb(st.color);
          const bg = fundo(el);
          const fg = mix(cor, bg);
          const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
          const cr = (a + 0.05) / (b + 0.05);
          const grande = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && parseInt(st.fontWeight) >= 700);
          if (cr < (grande ? 3 : 4.5)) ruins.push(`"${el.textContent.trim().slice(0, 28)}" ${cr.toFixed(1)}:1`);
        }
        return ruins;
      });

    const auditar = async (page, name, vp, path) => {
      const errosJs = [];
      const avisos = [];
      page.on("pageerror", (e) => errosJs.push(e.message));
      try {
        const res = await page.goto(BASE_URL + path, { waitUntil: "networkidle", timeout: 60000 });
        // Rola a página inteira (como uma pessoa faria): fotos "lazy" carregam e as entradas
        // suaves ao rolar (Revelar) aparecem antes da captura de página inteira.
        if (!path.startsWith("/api/")) {
          await page.evaluate(async () => {
            for (let y = 0; y < document.documentElement.scrollHeight; y += 450) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 40));
            }
            window.scrollTo(0, 0);
          });
          await page.waitForLoadState("networkidle").catch(() => {});
          await page.waitForTimeout(800);
        } else await page.waitForTimeout(300);
        const fails = [];
        const ehPagina = !path.startsWith("/api/");
        // Troca só de hash na mesma página (ex.: /dashboard/settings → #perfil): não há nova resposta HTTP.
        const soHash = !res && path.includes("#") && page.url().startsWith(BASE_URL + path.split("#")[0]);
        if ((!res && !soHash) || (res && res.status() >= 400)) fails.push(`HTTP ${res?.status()}`);
        if (ehPagina) {
          if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fails.push("rolagem horizontal na página");
          // Ícones (lucide são quadrados): achatado/esticado = espremido pelo flex.
          const icones = await page.evaluate(() =>
            [...document.querySelectorAll("svg.lucide")]
              .map((el) => el.getBoundingClientRect())
              .filter((r) => r.width > 4 && r.height > 4 && Math.abs(r.width / r.height - 1) > 0.12)
              .map((r) => `${Math.round(r.width)}×${Math.round(r.height)}`),
          );
          // Vitrine pública: falha. Painel: só aviso (layout do painel mantido como estava, a pedido).
          if (icones.length) (path.startsWith("/dashboard") ? avisos : fails).push(`ícone achatado: ${icones.slice(0, 4).join(", ")}`);
          // Texto cortado dentro de botões/links (sem "truncate" de propósito).
          const cortados = await page.evaluate(() =>
            [...document.querySelectorAll("button, a")]
              .filter((el) => el.offsetParent && !el.closest(".truncate, [class*=line-clamp]") && !el.querySelector(".truncate") && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== "visible")
              .map((el) => (el.textContent || "").trim().slice(0, 30)),
          );
          if (cortados.length) fails.push(`texto cortado em botão/link: ${cortados.slice(0, 4).join(" | ")}`);
          const txt = await page.locator("body").innerText();
          if (/€|\bEUR\b/.test(txt)) fails.push("valor em € na tela (deve ser R$)");
          const ruins = await auditarContraste(page);
          if (ruins.length) fails.push(`contraste baixo em ${ruins.length} texto(s): ${ruins.slice(0, 4).join("; ")}`);
          if (errosJs.length) fails.push(`erro de JavaScript: ${errosJs[0]}`);
        }
        await page.screenshot({ path: join(OUT, `ui-${name}-${vp}.png`), fullPage: true });
        results.push({ id: `ui-${name}-${vp}`, ok: fails.length === 0, fails, warn: avisos, url: page.url() });
        console.log(`${fails.length ? "✗" : "✓"} ui-${name}-${vp}  ${page.url().replace(BASE_URL, "")}${fails.map((f) => `\n    ✗ ${f}`).join("")}${avisos.map((w) => `\n    ! ${w}`).join("")}`);
      } catch (e) {
        results.push({ id: `ui-${name}-${vp}`, ok: false, fails: [String(e.message ?? e)], warn: [] });
        console.log(`✗ ui-${name}-${vp}  ${e.message ?? e}`);
      }
    };

    /**
     * Enquadrador de fotos do Catálogo: (1) foto nova abre o enquadrador (arrastar, zoom, girar) e
     * "Aplicar" gera um JPEG 1200×900 — o envio é INTERCEPTADO aqui (nada vai para o Storage nem
     * para o banco) e o formulário é fechado sem salvar; (2) item que já tem foto: "Ajustar
     * enquadramento" abre a foto salva e é cancelado. Captura o modal aberto em desktop e celular.
     */
    /**
     * Modal de agendamento da vitrine: abre o 1º "Agendar", escolhe o 1º dia e confere que o botão
     * "Continuar" fica visível sem rolar (fixo na base), sem rolagem horizontal e sem ícone achatado.
     * Fecha sem reservar nada.
     */
    const modalAgendamento = async (page, vp) => {
      const id = `ui-vitrine-agendar-${vp}`;
      const fails = [];
      try {
        await page.goto(`${BASE_URL}/studio`, { waitUntil: "networkidle", timeout: 60000 });
        const botao = page.getByRole("button", { name: /^Agendar / }).first();
        await botao.scrollIntoViewIfNeeded();
        await botao.click();
        const dialog = page.locator("dialog[open]");
        await dialog.waitFor({ timeout: 15000 });
        await dialog.getByRole("option").first().click();
        await page.waitForTimeout(1500);
        const continuar = dialog.getByRole("button", { name: /^Continuar/ });
        const caixa = await continuar.boundingBox();
        const altura = page.viewportSize()?.height ?? 0;
        if (!caixa || caixa.y + caixa.height > altura + 1) fails.push(`"Continuar" fora da tela (${caixa ? Math.round(caixa.y + caixa.height) : "?"} > ${altura})`);
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fails.push("rolagem horizontal com o modal aberto");
        const icones = await dialog.evaluate((d) =>
          [...d.querySelectorAll("svg.lucide")].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 4 && Math.abs(r.width / r.height - 1) > 0.12).length,
        );
        if (icones) fails.push(`${icones} ícone(s) achatado(s) no modal`);
        await page.screenshot({ path: join(OUT, `${id}.png`) });
        await page.keyboard.press("Escape");
      } catch (e) {
        fails.push(String(e.message ?? e));
      }
      results.push({ id, ok: fails.length === 0, fails, warn: [] });
      console.log(`${fails.length ? "✗" : "✓"} ${id}  modal de agendamento: dia, horários e "Continuar" sempre visível${fails.map((f) => `\n    ✗ ${f}`).join("")}`);
    };

    const enquadradorE2E = async (page, vp) => {
      const id = `ui-catalogo-enquadrador-${vp}`;
      const fails = [];
      const fixture = join(OUT, "qa-enquadrar.jpg");
      try {
        await sharp({ create: { width: 900, height: 1400, channels: 3, background: "#d9a5b3" } })
          .composite([{ input: Buffer.from('<svg width="900" height="1400"><rect y="300" width="900" height="200" fill="#3a2a30"/><circle cx="450" cy="900" r="220" fill="#f6efe9"/></svg>'), top: 0, left: 0 }])
          .jpeg()
          .toFile(fixture);
        let enviado = null;
        await page.route("**/api/studio/upload", async (route) => {
          enviado = route.request().postDataBuffer();
          await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ url: "/images/studio/emily-retrato.jpeg?qa-enquadrado=1" }) });
        });
        await page.goto(`${BASE_URL}/dashboard/catalogo`, { waitUntil: "networkidle", timeout: 60000 });
        await page.getByRole("button", { name: /^Novo / }).first().click();
        await page.locator("dialog[open] input[type=file]").first().setInputFiles(fixture);
        const area = page.locator("[data-testid=enquadrador]");
        await area.waitFor({ timeout: 15000 });
        await page.waitForTimeout(500);
        const caixa = await area.boundingBox();
        const prop = caixa ? caixa.width / caixa.height : 0;
        if (Math.abs(prop - 4 / 3) > 0.02) fails.push(`moldura fora da proporção da vitrine: ${prop.toFixed(3)} (esperado 4:3)`);
        // Arrasta para um canto extremo + zoom: as bordas continuam com foto (sem vazio).
        if (caixa) {
          await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
          await page.mouse.down();
          await page.mouse.move(caixa.x + caixa.width * 2, caixa.y + caixa.height * 2, { steps: 6 });
          await page.mouse.up();
        }
        await page.getByRole("button", { name: "Aumentar zoom" }).click();
        await page.getByRole("button", { name: "Girar 90°" }).click();
        await page.waitForTimeout(250);
        const cantos = await area.locator("canvas").evaluate((c) => {
          const ctx = c.getContext("2d");
          const pts = [[1, 1], [c.width - 2, 1], [1, c.height - 2], [c.width - 2, c.height - 2]];
          return pts.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data));
        });
        if (cantos.some((p) => p[3] < 255)) fails.push(`borda vazia no canvas: ${JSON.stringify(cantos)}`);
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fails.push("rolagem horizontal com o enquadrador aberto");
        await page.screenshot({ path: join(OUT, `${id}.png`) });
        await page.getByTestId("aplicar-enquadramento").click();
        await page.locator("text=Foto ajustada").waitFor({ timeout: 15000 });
        if (!enviado) fails.push("o JPEG enquadrado não foi enviado pelo upload de sempre");
        else {
          const ini = enviado.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
          const meta = await sharp(enviado.subarray(ini)).metadata().catch(() => null);
          if (meta?.format !== "jpeg" || meta.width !== 1200 || meta.height !== 900) fails.push(`JPEG exportado ${meta?.format} ${meta?.width}×${meta?.height} (esperado jpeg 1200×900)`);
        }
        // Fecha o formulário SEM salvar (nenhum item novo).
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        // (2) Item que já tem foto: "Ajustar enquadramento" abre a foto salva (CORS ok) e cancela.
        const editar = page.getByRole("button", { name: /^Editar / });
        let abriu = false;
        for (let i = 0; i < Math.min(await editar.count(), 12) && !abriu; i++) {
          await editar.nth(i).click();
          const ajustar = page.getByRole("button", { name: "Ajustar enquadramento" });
          if (await ajustar.isVisible().catch(() => false)) {
            await ajustar.click();
            await area.waitFor({ timeout: 15000 });
            await page.waitForFunction(() => {
              const c = document.querySelector("[data-testid=enquadrador] canvas");
              return c && c.width > 10 && c.getContext("2d").getImageData(c.width / 2, c.height / 2, 1, 1).data[3] === 255;
            }, null, { timeout: 20000 });
            await page.screenshot({ path: join(OUT, `${id}-ajuste.png`) });
            await page.getByRole("button", { name: "Cancelar" }).last().click();
            abriu = true;
          }
          await page.keyboard.press("Escape");
          await page.waitForTimeout(200);
        }
        if (!abriu) fails.push("nenhum item com foto abriu o \"Ajustar enquadramento\"");
      } catch (e) {
        fails.push(String(e.message ?? e));
      } finally {
        await page.unroute("**/api/studio/upload").catch(() => {});
        rmSync(fixture, { force: true });
      }
      results.push({ id, ok: fails.length === 0, fails, warn: [] });
      console.log(`${fails.length ? "✗" : "✓"} ${id}  foto nova → enquadrar (arrastar, zoom, girar) → JPEG 1200×900; ajustar foto salva${fails.map((f) => `\n    ✗ ${f}`).join("")}`);
    };

    /**
     * Aba "Fotos do estúdio" de ponta a ponta: envia uma foto de teste (deitada pelo EXIF), marca
     * uma etiqueta, audita a grade preenchida (rolagem, contraste) e remove pela própria tela,
     * conferindo que o arquivo saiu do Storage. Só mexe na foto que ela mesma criou.
     */
    const fotosEstudioE2E = async (page, vp) => {
      const id = `ui-settings-fotos-e2e-${vp}`;
      const fails = [];
      const api = `${BASE_URL}/api/brand/fotos-estudio`;
      const lista = async () => (await (await page.request.get(api)).json()).fotos ?? [];
      const criadas = [];
      try {
        const antes = await lista();
        if (antes.length >= 20) {
          results.push({ id, ok: true, fails: [], warn: ["catálogo cheio: upload não testado"] });
          return;
        }
        await page.goto(`${BASE_URL}/dashboard/settings#fotos`, { waitUntil: "networkidle", timeout: 60000 });
        await page.locator("[data-testid=contador-fotos]").waitFor({ timeout: 15000 });
        // 1500×1200 com orientação EXIF 6 (celular deitado): depois do .rotate() fica 1200×1500.
        const teste = await sharp({ create: { width: 1500, height: 1200, channels: 3, background: "#C9A89A" } })
          .composite([{ input: Buffer.from(`<svg width="1500" height="1200"><circle cx="750" cy="600" r="300" fill="#6E4B52"/></svg>`) }])
          .jpeg({ quality: 92 }).withMetadata({ orientation: 6 }).toBuffer();
        await page.setInputFiles("[data-testid=fotos-estudio-input]", { name: `qa-${vp}.jpg`, mimeType: "image/jpeg", buffer: teste });
        await page.locator("[data-testid=contador-fotos]", { hasText: `${antes.length + 1} / 20 fotos` }).waitFor({ timeout: 60000 });
        const nova = (await lista()).find((f) => !antes.some((a) => a.id === f.id));
        if (!nova) throw new Error("a foto enviada não apareceu no catálogo");
        criadas.push(nova.id);
        const bin = Buffer.from(await (await fetch(nova.url)).arrayBuffer());
        const meta = await sharp(bin).metadata();
        if (meta.format !== "jpeg" || meta.width !== 1200 || meta.height !== 1500) fails.push(`tratamento: ${meta.format} ${meta.width}×${meta.height} (esperado jpeg 1200×1500, EXIF respeitado)`);
        if (bin.length > 5 * 1024 * 1024) fails.push(`arquivo de ${(bin.length / 1024 / 1024).toFixed(1)} MB (limite 5 MB)`);

        const item = page.locator("[data-testid=grade-fotos] li").filter({ has: page.locator(`img[src="${nova.url}"]`) });
        await item.getByRole("button", { name: "Cursos / Formação" }).click();
        await page.waitForResponse((r) => r.url().startsWith(api) && r.request().method() === "PATCH", { timeout: 30000 });
        if (!(await lista()).find((f) => f.id === nova.id)?.tags.includes("Cursos / Formação")) fails.push("etiqueta não foi salva");

        // Girar 90° pela tela: o arquivo no Storage fica 1500×1200 e a URL ganha ?v= (cache-busting).
        await item.getByRole("button", { name: "Girar 90°" }).click();
        await page.waitForResponse((r) => r.url().startsWith(api) && r.request().method() === "PATCH", { timeout: 60000 });
        const girada = (await lista()).find((f) => f.id === nova.id);
        const metaG = girada ? await sharp(Buffer.from(await (await fetch(girada.url)).arrayBuffer())).metadata() : null;
        if (!girada || !/\?v=/.test(girada.url) || metaG?.width !== 1500 || metaG?.height !== 1200) {
          fails.push(`girar 90°: ${metaG ? `${metaG.width}×${metaG.height}` : "sem arquivo"} ${girada?.url ?? ""} (esperado 1500×1200 com ?v=)`);
        }
        await page.locator(`[data-testid=grade-fotos] img[src="${girada?.url}"]`).waitFor({ timeout: 15000 });
        const itemG = page.locator("[data-testid=grade-fotos] li").filter({ has: page.locator(`img[src="${girada?.url}"]`) });

        // PNG com fundo transparente: fica PNG (semFundo), com selo "Sem fundo" e prévia quadriculada.
        const png = await sharp({ create: { width: 900, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
          .composite([{ input: Buffer.from(`<svg width="900" height="1200"><ellipse cx="450" cy="380" rx="170" ry="210" fill="#e0ac8a"/><rect x="230" y="600" width="440" height="600" rx="120" fill="#3a2f3a"/></svg>`) }])
          .png().toBuffer();
        await page.setInputFiles("[data-testid=fotos-estudio-input]", { name: `qa-recorte-${vp}.png`, mimeType: "image/png", buffer: png });
        await page.locator("[data-testid=contador-fotos]", { hasText: `${antes.length + 2} / 20 fotos` }).waitFor({ timeout: 60000 });
        const pngFoto = (await lista()).find((f) => !antes.some((a) => a.id === f.id) && f.id !== nova.id);
        if (pngFoto) criadas.push(pngFoto.id);
        const metaP = pngFoto ? await sharp(Buffer.from(await (await fetch(pngFoto.url)).arrayBuffer())).metadata() : null;
        if (!pngFoto?.semFundo || metaP?.format !== "png" || !metaP?.hasAlpha) fails.push(`PNG transparente: semFundo=${pngFoto?.semFundo} ${metaP?.format} alfa=${metaP?.hasAlpha}`);
        const itemP = page.locator("[data-testid=grade-fotos] li").filter({ has: page.locator(`img[src="${pngFoto?.url}"]`) });
        if (!(await itemP.locator("[data-testid=selo-sem-fundo]").isVisible())) fails.push("selo \"Sem fundo\" não aparece na foto recortada");
        if (await itemP.locator("[data-testid=recortar-fundo]").count()) fails.push("\"Recortar fundo\" aparece numa foto já recortada");
        if (!(await itemG.locator("[data-testid=recortar-fundo]").isVisible())) fails.push("botão \"Recortar fundo\" não aparece na foto comum");
        await page.waitForTimeout(300);
        if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fails.push("rolagem horizontal com a grade preenchida");
        const ruins = await auditarContraste(page);
        if (ruins.length) fails.push(`contraste baixo em ${ruins.length} texto(s): ${ruins.slice(0, 4).join("; ")}`);
        await page.screenshot({ path: join(OUT, `${id}.png`), fullPage: true });

        for (const [loc, foto] of [[itemG, girada ?? nova], [itemP, pngFoto]]) {
          if (!foto) continue;
          const total = (await lista()).length;
          await loc.getByRole("button", { name: "Excluir" }).click();
          await loc.getByRole("button", { name: "Remover" }).click();
          await page.locator("[data-testid=contador-fotos]", { hasText: `${total - 1} / 20 fotos` }).waitFor({ timeout: 30000 });
          if ((await lista()).some((f) => f.id === foto.id)) fails.push("a foto continuou no catálogo depois de remover");
          else criadas.splice(criadas.indexOf(foto.id), 1);
          const depois = await fetch(`${foto.url.split("?")[0]}?t=${Date.now()}`);
          if (depois.ok) fails.push("o arquivo continuou no Storage depois de remover");
        }
      } catch (e) {
        fails.push(String(e.message ?? e));
      } finally {
        // Limpeza: nada criado pelo teste fica para trás, mesmo se algo falhou no meio.
        for (const fid of criadas) await page.request.delete(`${api}?id=${encodeURIComponent(fid)}`).catch(() => {});
      }
      results.push({ id, ok: fails.length === 0, fails, warn: [] });
      console.log(`${fails.length ? "✗" : "✓"} ${id}  envio (EXIF + 1600 px + JPEG), etiqueta, girar 90°, PNG sem fundo e remoção com limpeza${fails.map((f) => `\n    ✗ ${f}`).join("")}`);
    };

    try {
      // Desktop + celular (iPhone e Android compacto) + tablet em pé. Os fluxos de ponta a ponta
      // (enquadrador e fotos do estúdio) rodam no desktop e no iPhone; nos outros, só a auditoria.
      for (const [vp, size] of [
        ["desktop", { width: 1440, height: 900 }],
        ["mobile", { width: 390, height: 844 }],
        ["android", { width: 360, height: 800 }],
        ["tablet", { width: 768, height: 1024 }],
      ]) {
        const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, locale: "pt-BR" });
        const page = await ctx.newPage();
        for (const [name, path] of publicas) await auditar(page, name, vp, path);
        await modalAgendamento(page, vp);
        await page.goto(`${BASE_URL}/login`);
        await page.fill("#email", conta.email);
        await page.fill("#senha", conta.senha);
        await page.click("button[type=submit]");
        await page.waitForURL(/\/dashboard/, { timeout: 60000 });
        for (const [name, path] of privadas) await auditar(page, name, vp, path);
        if (vp === "desktop" || vp === "mobile") {
          await enquadradorE2E(page, vp);
          await fotosEstudioE2E(page, vp);
        }
        await ctx.close();
      }
    } finally {
      await sb.auth.admin.deleteUser(criado.user.id);
    }
  }
} finally {
  await browser.close();
}

writeFileSync(join(OUT, "report.json"), JSON.stringify(results, null, 2));
const cards = results
  .map((r) => {
    const imgs = r.id.startsWith("ui-")
      ? `<img src="${r.id}.png">`
      : `<img src="${r.id}.png"><img src="${r.id}-overlay.png">`;
    const notes = [...r.fails.map((f) => `<li class=f>${esc(f)}</li>`), ...r.warn.map((w) => `<li class=w>${esc(w)}</li>`)].join("");
    return `<section><h2 class=${r.ok ? "ok" : "bad"}>${r.ok ? "✓" : "✗"} ${r.id}</h2><div class=row>${imgs}</div><ul>${notes}</ul></section>`;
  })
  .join("");
writeFileSync(
  join(OUT, "index.html"),
  `<!doctype html><meta charset="utf-8"><title>QA visual</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}
  .row{display:flex;gap:12px;flex-wrap:wrap}.row img{width:360px;height:auto;border-radius:8px}h2{font-size:16px}.ok{color:#5BE37D}.bad{color:#FF6B6B}
  .f{color:#FF6B6B}.w{color:#F5C04A}section{margin-bottom:32px}</style><h1>QA visual — ${new Date().toLocaleString("pt-BR")}</h1>${cards}`,
);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} aprovadas · relatório: ${join(OUT, "index.html")}`);
process.exit(failed.length ? 1 : 0);
