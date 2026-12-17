// Valida o motor de design (lib/design) e a composição das artes (lib/render/layouts) sem
// chamar APIs nem gastar créditos. Uso: node --no-warnings scripts/test-design.mjs
//  1) toda paleta de nicho tem contraste ≥ 4.5:1 (texto e destaque sobre o fundo)
//  2) regras de texto: título ≤ 6 palavras em caixa alta, subtítulo nunca repete o título,
//     datas/valores inventados barrados, paleta da marca respeitada
//  3) formatos feed 1:1 e story 9:16: tamanhos e caixa da foto de todos os estilos/composições
//  4) identidade da marca na arte: logo, foto, título, botão e assinatura pelo nome sem logo
//  5) banco de fotos por nicho e legenda do Instagram
import "./_ts-alias.mjs";

const { applyDesign, NICHE_PALETTES, COPY_RULES, detectFormat, FORMAT_SIZE, LAYOUT_STYLES } = await import("../lib/design/engine.ts");
const { buildInstagramCaption } = await import("../lib/design/caption.ts");
const { contrastRatio, MIN_CONTRAST } = await import("../lib/design/color.ts");
const { COMPOSICOES } = await import("../lib/design/styles.ts");
const { buildArtTree, photoBoxFor } = await import("../lib/render/layouts.ts");

let falhas = 0;
const check = (ok, msg) => {
  if (!ok) falhas++;
  console.log(`  ${ok ? "✔" : "✘"} ${msg}`);
};

/** Textos e imagens de uma árvore de elementos da arte. */
function ler(el, out = { textos: [], imgs: [] }) {
  if (el == null || el === false) return out;
  if (typeof el === "string" || typeof el === "number") {
    out.textos.push(String(el));
    return out;
  }
  if (Array.isArray(el)) {
    for (const c of el) ler(c, out);
    return out;
  }
  if (el.type === "img" && el.props?.src) out.imgs.push(el.props.src);
  if (el.props?.children != null) ler(el.props.children, out);
  return out;
}
const FOTO = "data:image/png;base64,FOTO";
const LOGO = { src: "data:image/png;base64,LOGO", aspect: 2.4, cor: "#8E4A5C", png: Buffer.alloc(0) };

console.log("1) Paletas por nicho");
for (const [nicho, p] of Object.entries(NICHE_PALETTES)) {
  const c = [contrastRatio(p.texto, p.fundo), contrastRatio(p.destaque, p.fundo)];
  check(c.every((x) => x >= MIN_CONTRAST), `${nicho.padEnd(24)} texto ${c[0].toFixed(1)}:1  destaque/CTA ${c[1].toFixed(1)}:1`);
}

console.log("\n2) Regras de texto");
const MARCA_VINHO = { fundo: "#2A1418", titulo: "#F3E6E1", destaque: "#C9A66B", texto: "#E8D5CF" };
const casos = [
  { nome: "título longo é cortado", in: { nicho: "estética", categoria_imagem: "estetica_facial", texto_destaque: "Promoção imperdível de limpeza de pele profunda com hidratação", subtitulo: "Agende ainda esta semana", acao_promocional: "x" } },
  { nome: "subtítulo igual ao título vira frase do nicho", in: { nicho: "lash designer", texto_destaque: "Extensão de cílios", subtitulo: "Extensão de cílios!", acao_promocional: "x" } },
  { nome: "subtítulo quase igual ao título vira frase do nicho", in: { nicho: "estética", categoria_imagem: "estetica_facial", texto_destaque: "Segunda limpeza de pele pela metade", subtitulo: "Segunda limpeza de pele pela metade", acao_promocional: "x" } },
  { nome: "ordinal vira extenso", in: { nicho: "nail designer", categoria_imagem: "unhas_manicure", texto_destaque: "2ª esmaltação em gel pela metade", subtitulo: "Só nesta sexta-feira", acao_promocional: "x" } },
  { nome: "data inventada no subtítulo é barrada", in: { nicho: "barbearia", categoria_imagem: "barbearia", texto_destaque: "Segundo corte pela metade do preço", subtitulo: "Estilo garantido hoje", acao_promocional: "x", mensagem_original: "o segundo corte sai pela metade, só nesta sexta-feira" } },
  { nome: "data dita pelo cliente é mantida", in: { nicho: "barbearia", categoria_imagem: "barbearia", texto_destaque: "Segundo corte pela metade do preço", subtitulo: "Só nesta sexta-feira", acao_promocional: "x", mensagem_original: "o segundo corte sai pela metade, só nesta sexta-feira" } },
  { nome: "paleta da marca (painel) é usada", brand: { paleta: MARCA_VINHO }, in: { nicho: "barbearia", categoria_imagem: "barbearia", texto_destaque: "Corte e barba", subtitulo: "Estilo para o fim de semana", acao_promocional: "x" } },
];
for (const c of casos) {
  const s = applyDesign(c.in, c.brand);
  console.log(`\n  [${c.nome}]\n    título="${s.titulo}"  subtítulo="${s.subtitulo}"  cta="${s.cta}"  categoria=${s.categoria}  paleta(${s.paleta.origem})  estilo=${s.layoutStyle}`);
  for (const a of s.ajustes) console.log(`    ajuste: ${a}`);
  const palavras = s.titulo.split(" ").length;
  check(palavras <= COPY_RULES.tituloMaxPalavras && s.titulo.length <= COPY_RULES.tituloMaxCaracteres, `título com ${palavras} palavras / ${s.titulo.length} caracteres`);
  check(s.titulo === s.titulo.toLocaleUpperCase("pt-BR"), "título em caixa alta");
  check(!/[ªº]/.test(s.titulo), "título sem ordinais");
  check(s.subtitulo.toLowerCase() !== s.titulo.toLowerCase(), "subtítulo diferente do título");
  check(s.subtitulo.split(" ").length <= COPY_RULES.subtituloMaxPalavras, "subtítulo curto");
  for (const [el, cor] of [["título", s.paleta.titulo], ["texto", s.paleta.texto], ["destaque", s.paleta.destaque]]) {
    check(contrastRatio(cor, s.paleta.fundo) >= MIN_CONTRAST, `${el} ${cor} sobre ${s.paleta.fundo} = ${contrastRatio(cor, s.paleta.fundo).toFixed(1)}:1`);
  }
  check(LAYOUT_STYLES.includes(s.layoutStyle) && s.composicao >= 0 && s.composicao < COMPOSICOES[s.layoutStyle].length, `estilo e composição válidos (${s.layoutStyle} #${s.composicao})`);
}
const comMarca = applyDesign(casos[6].in, { paleta: MARCA_VINHO });
check(comMarca.paleta.origem === "marca" && comMarca.paleta.fundo === MARCA_VINHO.fundo, "paleta do painel vira a paleta da arte");
check(applyDesign(casos[6].in, { paleta: { fundo: "vinho", titulo: "#FFF" } }).paleta.origem === "nicho", "paleta da marca inválida cai na paleta do nicho");
check(applyDesign(casos[4].in).subtitulo !== "Aproveite essa delícia hoje", "subtítulo com 'hoje' inventado foi trocado");
check(applyDesign(casos[5].in).subtitulo === "Só nesta sexta-feira", "subtítulo com data dita pelo cliente foi mantido");
check(applyDesign(casos[1].in).categoria === "beleza_cilios_maquiagem", "'lash designer' mapeia para beleza_cilios_maquiagem");

const semPreco = applyDesign({ nicho: "estética", categoria_imagem: "estetica_facial", texto_destaque: "Design de sobrancelha com henna", subtitulo: "Beleza acessível", acao_promocional: "design de sobrancelha com henna por 35 reais" });
check(semPreco.badge === "R$ 35" || semPreco.subtitulo.includes("R$ 35"), `preço dito pela cliente aparece na arte (selo "${semPreco.badge}", subtítulo "${semPreco.subtitulo}")`);
check(applyDesign({ ...casos[0].in, selo: "50% OFF" }).badge === null, "selo com valor que a cliente não disse é descartado");
const comPreco = applyDesign({ nicho: "cílios", categoria_imagem: "beleza_cilios_maquiagem", texto_destaque: "20% OFF em cílios", subtitulo: "Só neste sábado", acao_promocional: "20% de desconto em cílios só neste sábado" });
check(comPreco.subtitulo === "Só neste sábado", "com o valor no título, o subtítulo é mantido");

console.log("\n3) Formato (feed 1:1 × story 9:16)");
for (const [msg, esperado] of [
  ["faz um post da promoção de cílios", "feed"],
  ["quero um story da promoção de cílios", "story"],
  ["manda nos stories por favor", "story"],
  ["arte vertical pro meu salão", "story"],
  ["formato 9:16", "story"],
  ["promoção de história em quadrinhos", "feed"],
]) check(detectFormat(msg) === esperado, `"${msg}" → ${detectFormat(msg)}`);
check(FORMAT_SIZE.feed.width === 1080 && FORMAT_SIZE.feed.height === 1080 && FORMAT_SIZE.story.height === 1920, "feed 1080x1080 e story 1080x1920");
for (const formato of ["feed", "story"]) {
  for (const estilo of LAYOUT_STYLES) {
    COMPOSICOES[estilo].forEach((nomeComp, comp) => {
      const s = applyDesign({ ...casos[0].in, formato, layoutStyle: estilo, composicao: comp });
      const box = photoBoxFor(s);
      const area = (box.w * box.h) / (s.width * s.height);
      check(
        s.width === FORMAT_SIZE[formato].width && s.height === FORMAT_SIZE[formato].height && box.w > 0 && box.h > 0 && box.w <= s.width && box.h <= s.height && area >= 0.25,
        `${formato.padEnd(5)} ${estilo}/${nomeComp}: foto ${box.w}x${box.h} dentro da arte (${Math.round(area * 100)}% da área)`,
      );
    });
  }
}

console.log("\n4) Identidade da marca na arte");
const marca = { logoUrl: "https://exemplo.com/logo.png", instaName: "emilymatos.beauty", nomeMarca: "Emily Matos Studio" };
for (const estilo of LAYOUT_STYLES) {
  COMPOSICOES[estilo].forEach((nomeComp, comp) => {
    const nome = `${estilo}/${nomeComp}`.padEnd(28);
    const s = applyDesign({ ...casos[0].in, layoutStyle: estilo, composicao: comp }, marca);
    const com = ler(buildArtTree(s, { photo: FOTO, logo: LOGO }));
    const titulo = com.textos.join(" ").replace(/\s+/g, " ");
    check(
      com.imgs.includes(LOGO.src) && com.imgs.includes(FOTO) && s.titulo.split(" ").every((p) => titulo.includes(p)) && com.textos.includes(s.cta),
      `${nome} logo, foto real, título e botão presentes`,
    );
    const semSpec = applyDesign({ ...casos[0].in, layoutStyle: estilo, composicao: comp }, { ...marca, logoUrl: null });
    const sem = ler(buildArtTree(semSpec, { photo: FOTO, logo: null }));
    check(!sem.imgs.includes(LOGO.src) && sem.textos.includes("Emily Matos Studio"), `${nome} sem logo: assina com o nome da marca`);
  });
}
const spec = applyDesign(casos[0].in, marca);
check(spec.logoUrl === marca.logoUrl && spec.handle === "@emilymatos.beauty", "spec leva o logo e o @ normalizado");
check(applyDesign(casos[0].in, { instaName: "@@emily" }).handle === "@emily", "@ repetido é normalizado");

console.log("\n4b) Banco de fotos por nicho");
const { NICHE_PHOTO_POOLS, pickNichePhoto } = await import("../lib/images/niche-photos.ts");
for (const [nicho, pool] of Object.entries(NICHE_PHOTO_POOLS)) {
  const seq = Array.from({ length: pool.length }, (_, i) => pickNichePhoto(nicho, 1000 + i));
  const ok = pool.length >= 4 && new Set(pool).size === pool.length && new Set(seq).size === pool.length &&
    seq.every((u, i) => i === 0 || u !== seq[i - 1]);
  check(ok, `${nicho.padEnd(24)} ${pool.length} fotos, rotação sem repetição`);
}
check(applyDesign({ ...casos[0].in, fotoSeed: 7 }).fotoUrl !== applyDesign({ ...casos[0].in, fotoSeed: 8 }).fotoUrl, "posts seguidos (seed n e n+1) usam fotos diferentes");
const propria = applyDesign({ ...casos[0].in, fotoUrl: "https://exemplo.com/cliente.jpg" });
check(propria.fotoPropria && propria.fotoUrl === "https://exemplo.com/cliente.jpg", "foto da cliente substitui o banco de fotos");

console.log("\n5) Legenda do Instagram");
const legenda = buildInstagramCaption(spec, {
  legenda: "Seu olhar merece destaque.\n\n\n\nAgende já sua limpeza de pele. #spam",
  hashtags: ["#Limpeza de Pele", "lashdesigner", "beleza", "beleza", "x"],
});
console.log(legenda.split("\n").map((l) => "    | " + l).join("\n"));
check(legenda.split("\n")[0].includes("Promoção imperdível de limpeza"), "começa pelo título em caixa de frase");
check(!/\n{3,}/.test(legenda), "sem linhas em branco duplicadas");
check(legenda.includes("@emilymatos.beauty"), "assinatura com o @ da marca");
check(legenda.includes("#limpezadepele") && !legenda.includes("#beleza #beleza") && !legenda.includes("#x "), "hashtags limpas e sem repetição");
check(!legenda.includes("#spam"), "hashtags soltas no corpo removidas");

console.log("\n▸ subtítulo sem expressão de tempo pela metade e botão sem frase cortada");
{
  const { removerDatasForaDaOferta, terminaSolto } = await import("../lib/design/copy.ts");
  const pedido = "faz um post de extensão de cílios com 20% off";
  for (const [texto, esperado] of [
    ["Transforme seu olhar hoje mesmo", "Transforme seu olhar"],
    ["Agende ainda hoje seu horário", "Agende seu horário"],
    ["Realce seu olhar agora mesmo", "Realce seu olhar"],
    ["Seu olhar renovado só hoje", "Seu olhar renovado"],
    ["Garanta o seu hoje", "Garanta"], // 1 palavra: o motor cai para a frase do nicho (verificado abaixo)
  ]) {
    const r = removerDatasForaDaOferta(texto, pedido);
    check(r === esperado && !/\bmesm[oa]\b/i.test(r) && (!r || !terminaSolto(r)), `"${texto}" → "${r}"`);
  }
  check(removerDatasForaDaOferta("Promoção só neste sábado", "promoção de cílios só neste sábado") === "Promoção só neste sábado", "condição real da oferta (\"só neste sábado\") continua na arte");
  const base = {
    nicho: "lash designer", categoria_imagem: "beleza_cilios_maquiagem", texto_destaque: "Extensão de cílios",
    acao_promocional: "20% off", selo: "20% OFF", mensagem_original: pedido, formato: "feed", fotoSeed: 0,
  };
  const s1 = applyDesign({ ...base, subtitulo: "Transforme seu olhar hoje mesmo", cta: "Reserve o seu horário", variacao: 3 });
  check(s1.subtitulo.toLowerCase() === "transforme seu olhar" && !terminaSolto(s1.cta) && s1.cta.length <= 18, `arte: subtítulo "${s1.subtitulo}" e botão "${s1.cta}" inteiros`);
  const s2 = applyDesign({ ...base, subtitulo: "Garanta o seu hoje" });
  check(!/hoje|\bseu$/i.test(s2.subtitulo) && s2.subtitulo.split(" ").length >= 2 && !terminaSolto(s2.subtitulo), `subtítulo sem fecho cai para a frase do nicho ("${s2.subtitulo}")`);
}

console.log("\n▸ retratos em caixas panorâmicas, selo/botão escondidos e tamanho do texto");
{
  const sharp = (await import("sharp")).default;
  const { tratarFoto } = await import("../lib/render/photo.ts");
  const { focoFor } = await import("../lib/render/layouts.ts");
  const { detectFormat } = await import("../lib/design/layouts.ts");
  check(["stores", "stori", "istory", "estories", "status"].every((t) => detectFormat(`faz um ${t}`) === "story"), "formato: typos de story reconhecidos");
  // Retrato vertical com um "rosto" claro no terço de cima, recortado numa faixa panorâmica.
  const W0 = 600, H0 = 1200, rostoY = 330;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W0}" height="${H0}"><rect width="100%" height="100%" fill="#2b2b2b"/>` +
    `<ellipse cx="300" cy="${rostoY}" rx="110" ry="140" fill="#e8b89a"/><circle cx="260" cy="${rostoY - 20}" r="14" fill="#1a1a1a"/><circle cx="340" cy="${rostoY - 20}" r="14" fill="#1a1a1a"/></svg>`;
  const retrato = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  const centroDoRosto = async (jpeg, h) => {
    const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let soma = 0, n = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      if (data[i] > 180 && data[i + 1] > 140 && data[i + 2] > 110) { soma += y; n++; }
    }
    return n ? soma / n / h : -1;
  };
  for (const [estilo, comp] of [["tipografico", 0], ["tipografico", 1], ["magazine", 0], ["editorial", 0]]) {
    const spec = applyDesign({ ...casos[0].in, layoutStyle: estilo, composicao: comp, formato: "feed" }, marca);
    const box = photoBoxFor(spec);
    const foco = focoFor(spec);
    const { jpeg } = await tratarFoto(retrato, box.w, box.h, null, foco);
    const y = await centroDoRosto(jpeg, box.h);
    check(typeof foco === "number" && y > 0.12 && y < 0.62 && Math.abs(y - foco) < 0.2,
      `${estilo} c${comp} (${box.w}×${box.h}): rosto a ${(y * 100).toFixed(0)}% da altura (alvo ${(foco * 100).toFixed(0)}%) — dentro da janela, sem cortar (foto sintética)`);
  }
  // Selo e botão escondidos não aparecem na arte; texto maior/menor muda o tamanho do título.
  const assets = { photo: FOTO, logo: LOGO };
  for (const estilo of LAYOUT_STYLES) {
    const normal = applyDesign({ ...casos[0].in, acao_promocional: "20% de desconto", mensagem_original: "limpeza de pele com 20% de desconto", layoutStyle: estilo, selo: "20% OFF" }, marca);
    const spec = applyDesign({ ...casos[0].in, acao_promocional: "20% de desconto", mensagem_original: "limpeza de pele com 20% de desconto", layoutStyle: estilo, selo: "20% OFF", ocultar: ["selo", "botao"] }, marca);
    const antes = ler(buildArtTree(normal, assets)).textos;
    const depois = ler(buildArtTree(spec, assets)).textos;
    check(antes.includes(normal.cta) && antes.some((t) => /20%/.test(t)) && !depois.includes(normal.cta) && !depois.some((t) => /20%/.test(t)),
      `${estilo}: selo e botão (${normal.cta}) somem quando escondidos`);
  }
  const tamanho = (escala) => {
    const tree = buildArtTree(applyDesign({ ...casos[0].in, layoutStyle: "editorial", escalaTexto: escala }, marca), assets);
    let max = 0;
    const walk = (el) => { if (!el || typeof el !== "object") return; if (Array.isArray(el)) return el.forEach(walk); const fs = el.props?.style?.fontSize; if (typeof fs === "number") max = Math.max(max, fs); walk(el.props?.children); };
    walk(tree);
    return max;
  };
  check(tamanho(1.2) > tamanho(1) && tamanho(0.8) < tamanho(1), `tamanho do texto: ${tamanho(0.8)} < ${tamanho(1)} < ${tamanho(1.2)} px`);
}

// Campanhas sazonais: paleta da data em todos os estilos, contraste legível e a data na arte.
{
  const saz = await import("../lib/design/seasonal.ts");
  const { tituloLegivel } = await import("../lib/design/color.ts");
  const { fundoAtrasDoTexto } = await import("../lib/design/engine.ts");
  const msgNatal = "campanha de promoção para o Natal de limpeza de pele";
  let fracos = 0;
  for (const id of saz.DATAS_COMEMORATIVAS_IDS) {
    for (const modo of ["tema", "equilibrio"]) {
      const spec = applyDesign({ ...casos[0].in, sazonal: { id, modo }, layoutStyle: "minimal" }, { ...marca, paleta: { fundo: "#373F47", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" } });
      const p = spec.paleta;
      if (contrastRatio(p.texto, p.fundo) < MIN_CONTRAST || contrastRatio(p.destaque, p.fundo) < 3 || contrastRatio(tituloLegivel(p.titulo, p.fundo), p.fundo) < 3) fracos++;
    }
  }
  check(!fracos, "13 datas × (tema, equilíbrio com a marca): texto ≥ 4.5:1, título e destaque legíveis");
  const natal = saz.DATAS_COMEMORATIVAS.natal.paleta;
  let semData = 0, semPaleta = 0;
  for (const estilo of LAYOUT_STYLES) {
    const spec = applyDesign({ ...casos[0].in, texto_destaque: "Limpeza de pele", subtitulo: "Pele leve e renovada", mensagem_original: msgNatal, diaDePostar: "Natal", layoutStyle: estilo, sazonal: { id: "natal", modo: "tema" } }, marca);
    if (!/natal/i.test(`${spec.titulo} ${spec.subtitulo}`)) semData++;
    if (spec.paleta.fundo !== natal.fundo || contrastRatio(spec.paleta.titulo, fundoAtrasDoTexto(spec)) < 3) semPaleta++;
    buildArtTree(spec, { photo: "https://exemplo.com/f.jpg", logo: "https://exemplo.com/logo.png" });
  }
  check(!semData && !semPaleta, `campanha de Natal em ${LAYOUT_STYLES.length} estilos: "Natal" na arte (mesmo vindo como "dia de postar") e paleta natalina legível`);
}


// Direção de arte: cor por nome editorial, "harmoniza o tom", subtítulo sem cardápio, campo do Bloco.
{
  const ec = await import("../lib/design/editorial-colors.ts");
  const { subtituloEhLista } = await import("../lib/design/copy.ts");
  const { hexToHsl } = await import("../lib/design/color.ts");
  const { fundoAtrasDoTexto } = await import("../lib/design/engine.ts");
  const rubi = ec.corEditorialCitada("coloca o fundo vermelho");
  check(rubi && rubi.fundo !== "#FF0000" && hexToHsl(rubi.fundo)[1] <= 0.65 && hexToHsl(rubi.fundo)[2] <= 0.32 &&
    contrastRatio(rubi.titulo, rubi.fundo) >= 7 && contrastRatio(rubi.texto, rubi.fundo) >= MIN_CONTRAST,
    `"fundo vermelho" → ${rubi?.nome} ${rubi?.fundo} com título ${rubi?.titulo} (nunca #FF0000, texto claro legível)`);
  let fracas = 0;
  for (const nome of ["vermelho", "verde", "azul", "rosa", "roxo", "amarelo", "laranja", "marrom", "preto", "branco", "cinza", "nude"]) {
    const c = ec.corEditorialCitada(`fundo ${nome}`);
    if (!c || ["titulo", "texto", "destaque"].some((k) => contrastRatio(c[k], c.fundo) < (k === "destaque" ? 3 : MIN_CONTRAST)) || hexToHsl(c.fundo)[1] > 0.7) fracas++;
  }
  check(!fracas, "tabela editorial: 12 cores por nome com fundo de estúdio e título/texto/destaque legíveis");
  // Motor: fundo vermelho do GPT (#FF0000) suavizado + textos da tabela → leitura clara, nunca preto sobre neon.
  const neon = ec.suavizarCorPedida("#FF0000", "fundo");
  const specRubi = applyDesign({ ...casos[0].in, layoutStyle: "minimal", corFundo: rubi.fundo, corTitulo: rubi.titulo, corTexto: rubi.texto, corDestaque: rubi.destaque }, marca);
  check(neon !== "#FF0000" && hexToHsl(neon)[2] <= 0.32 && specRubi.paleta.fundo === rubi.fundo &&
    contrastRatio(specRubi.paleta.titulo, fundoAtrasDoTexto(specRubi)) >= 4.5 && contrastRatio(specRubi.paleta.titulo, "#000000") > 10,
    `#FF0000 do GPT → ${neon}; arte rubi com título ${specRubi.paleta.titulo} claro (nada de texto preto sobre vermelho neon)`);
  const harm = ec.harmonizarCor("#FF0000");
  const [hh, sh, lh] = hexToHsl(harm);
  check((hh >= 340 || hh <= 15) && sh >= 0.3 && lh <= 0.32 && harm !== "#E0E0E0" && contrastRatio(ec.harmonizarCor("#7A1E2E"), "#7A1E2E") < 1.2 &&
    ec.pedidoHarmonizar("armoniza melhor o tom do vermelho") && ec.pedidoHarmonizar("harmoniza a cor") && !ec.pedidoHarmonizar("muda a cor"),
    `"armoniza melhor o tom do vermelho": #FF0000 → ${harm} (matiz vermelha/bordô, nunca cinza #E0E0E0)`);
  check(subtituloEhLista("EXTENSÃO DE CÍLIOS • DESIGN DE SOBRANCELHAS • BROW LAMINATION • LASH LIFTING") &&
    subtituloEhLista("Extensão de cílios • Design de sobrancelhas") && !subtituloEhLista("Extensão de cílios + Design de sobrancelhas") &&
    !subtituloEhLista("Rápido, natural e elegante"), "lista de serviços com • é reconhecida (o combo com + e frases com vírgula não)");
  const specTodos = applyDesign({
    ...casos[0].in, texto_destaque: "Promoção do Dia dos Namorados", subtitulo: "EXTENSÃO DE CÍLIOS • DESIGN DE SOBRANCELHAS • BROW LAMINATION • LASH LIFTING",
    servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination", "Lash lifting"], selo: "20% OFF", acao_promocional: "20% em todos os procedimentos",
    mensagem_original: "promoção do dia dos namorados com 20% em todos os procedimentos", layoutStyle: "luxury",
  }, marca);
  check(!/[•·]/.test(specTodos.subtitulo.replace(/^dia dos namorados · /i, "")) && specTodos.subtitulo.length <= 48 && !/brow lamination|lash lifting/i.test(specTodos.subtitulo),
    `"todos os procedimentos": subtítulo curto "${specTodos.subtitulo}" (sem despejar os 4 serviços com •)`);
  const combo = applyDesign({ ...casos[0].in, texto_destaque: "Promoção especial", subtitulo: "Agende já", servicos: ["Extensão de cílios", "Design de sobrancelhas"], mensagem_original: "promoção de extensão de cílios e design de sobrancelhas", layoutStyle: "minimal" }, marca);
  check(/cílios/i.test(combo.subtitulo) && /sobrancelhas/i.test(combo.subtitulo), `combo de 2 serviços continua na arte ("${combo.subtitulo}")`);
  // Bloco no Natal: campo champanhe claro, não mostarda; equilíbrio no grafite sem dourado berrante.
  const blocoNatal = applyDesign({ ...casos[0].in, layoutStyle: "bloco", sazonal: { id: "natal", modo: "tema" } }, marca);
  const { mixColors } = await import("../lib/design/color.ts");
  const campo = mixColors(mixColors(blocoNatal.paleta.destaque, "#F6EFE6", 0.38), blocoNatal.paleta.fundo, 0.08);
  check(hexToHsl(campo)[2] >= 0.6 && hexToHsl(campo)[1] <= 0.55, `Bloco do Natal: campo ${campo} champanhe claro (nada de mostarda sobre verde/chumbo)`);
}

console.log("\n▸ fotos do estúdio: PNG transparente preservado, giro de 90° e faixa do Manchete sem cortar a boca");
{
  const sharp = (await import("sharp")).default;
  const arq = await import("../lib/render/studio-photo-file.ts");
  const { tratarFoto, olharNaFaixa } = await import("../lib/render/photo.ts");
  const { focoFor } = await import("../lib/render/layouts.ts");
  // PNG recortado (pessoa no meio, fundo transparente) 900×1200.
  const recorte = await sharp({ create: { width: 900, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><ellipse cx="450" cy="380" rx="170" ry="210" fill="#e0ac8a"/><rect x="230" y="600" width="440" height="600" rx="120" fill="#3a2f3a"/></svg>`) }])
    .png().toBuffer();
  const t1 = await arq.processarFotoEstudio(recorte);
  const m1 = await sharp(t1.buf).metadata();
  const st1 = await sharp(t1.buf).stats();
  check(t1.semFundo && m1.format === "png" && m1.hasAlpha && !st1.isOpaque && t1.buf.length <= arq.FOTO_ARQUIVO_MAX_BYTES,
    `PNG com transparência real: continua PNG com alfa (semFundo, ${(t1.buf.length / 1024).toFixed(0)} KB, sem flatten)`);
  // PNG "falso" (canal alfa todo opaco) e JPEG: viram JPEG comum.
  const opaco = await sharp({ create: { width: 900, height: 1200, channels: 4, background: { r: 200, g: 180, b: 170, alpha: 1 } } }).png().toBuffer();
  const t2 = await arq.processarFotoEstudio(opaco);
  check(!t2.semFundo && (await sharp(t2.buf).metadata()).format === "jpeg", "PNG com alfa todo opaco: JPEG comum (semFundo só com transparência de verdade)");
  // Girar 90°: troca os lados e mantém o formato (PNG continua transparente).
  const g1 = await arq.girarArquivoDaFoto(t1.buf, 90);
  const gm = await sharp(g1.buf).metadata();
  const g2 = await arq.girarArquivoDaFoto(t2.buf, 90);
  check(gm.width === m1.height && gm.height === m1.width && g1.semFundo && gm.hasAlpha && (await sharp(g2.buf).metadata()).width === t2.height,
    `girar 90°: ${m1.width}×${m1.height} → ${gm.width}×${gm.height}, PNG continua sem fundo; JPEG também gira`);
  let pequena = false;
  await arq.processarFotoEstudio(await sharp({ create: { width: 400, height: 500, channels: 3, background: "#ccc" } }).jpeg().toBuffer()).catch((e) => (pequena = e instanceof arq.FotoArquivoError));
  check(pequena, "foto pequena demais (400×500) recusada com mensagem clara");

  // Retrato de MEIO CORPO numa faixa larga do Tipográfico Manchete: blusa saturada e mãos abaixo
  // do rosto puxavam o foco para o tronco — a faixa cortava o rosto na boca.
  const svgMeio = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1250"><rect width="100%" height="100%" fill="#d9cfc4"/>` +
    `<ellipse cx="500" cy="300" rx="150" ry="190" fill="#e0ac8a"/><ellipse cx="445" cy="270" rx="26" ry="12" fill="#2a1a14"/><ellipse cx="555" cy="270" rx="26" ry="12" fill="#2a1a14"/>` +
    `<ellipse cx="500" cy="395" rx="50" ry="16" fill="#a8323e"/><rect x="180" y="500" width="640" height="750" rx="120" fill="#d41a4a"/>` +
    `<rect x="300" y="560" width="400" height="110" fill="#f2f2f2"/><circle cx="380" cy="615" r="40" fill="#111"/><circle cx="620" cy="615" r="40" fill="#ffe600"/></svg>`;
  const meio = await sharp(Buffer.from(svgMeio)).jpeg().toBuffer();
  const specM = applyDesign({ ...casos[0].in, layoutStyle: "tipografico", composicao: 0, formato: "feed" }, marca);
  const boxM = photoBoxFor(specM);
  const sh = Math.round(1250 * (boxM.w / 1000));
  const { info } = await sharp(meio).resize(boxM.w, boxM.h, { fit: "cover", position: sharp.strategy.attention }).toBuffer({ resolveWithObject: true });
  const olhar = await olharNaFaixa(meio, boxM.w, boxM.h, boxM.w, sh, info.attentionY);
  const { jpeg } = await tratarFoto(meio, boxM.w, boxM.h, null, focoFor(specM));
  // Linhas com "boca" (vermelho escuro dos lábios) e "pele" na faixa final.
  const { data, info: im } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let boca = 0, olhos = 0, queixoLivre = false;
  for (let y = 0; y < im.height; y++) {
    let linhaPele = 0;
    for (let x = 0; x < im.width; x++) {
      const i = (y * im.width + x) * 3, r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 140 && r < 190 && g < 70 && b < 80 && Math.abs(x - im.width / 2) < 80) boca++;
      if (r < 60 && g < 40 && b < 40 && Math.abs(x - im.width / 2) < 120) olhos++;
      if (r > 200 && g > 150 && g < 190 && b > 120 && b < 160) linhaPele++;
    }
    if (y === im.height - 1) queixoLivre = linhaPele === 0;
  }
  check(olhar < sh * 0.3 && boca > 200 && olhos > 200,
    `Manchete (${boxM.w}×${boxM.h}) com retrato de meio corpo: foco ${(info.attentionY / sh * 100).toFixed(0)}% → olhos a ${(olhar / sh * 100).toFixed(0)}% da foto; olhos e boca inteiros na faixa`);
  check(queixoLivre, "faixa termina abaixo do queixo (a última linha não tem pele: nunca corta o rosto na boca)");
}

console.log("\n▸ Campanha Pro (8º estilo): blocos só com o que a cliente disse, rodízio intacto, feed e story");
{
  const { citadoPelaCliente, separarDestaque } = await import("../lib/design/engine.ts");
  const { ESTILOS_DO_RODIZIO, pickLayoutStyle, nextLayoutStyle, LAYOUT_STYLE_INFO } = await import("../lib/design/styles.ts");
  const { paletaDaCampanha } = await import("../lib/render/layouts.ts");
  // Desde 29/11 (5366e26) há um 9º estilo, "lista" (Editorial List), usado só quando há tópicos — também fora do rodízio.
  check(LAYOUT_STYLES.length === 9 && LAYOUT_STYLES.includes("campanha") && LAYOUT_STYLES.includes("lista") && LAYOUT_STYLE_INFO.campanha.nome === "Campanha Pro" &&
    ESTILOS_DO_RODIZIO.length === 7 && !ESTILOS_DO_RODIZIO.includes("campanha") && !ESTILOS_DO_RODIZIO.includes("lista"),
    "estilos \"Campanha Pro\" e \"lista\" registrados; o rodízio do dia a dia continua com os 7 editoriais");
  const sorteados = new Set(Array.from({ length: 60 }, (_, i) => pickLayoutStyle("auto", i)));
  check(!sorteados.has("campanha") && sorteados.size === 7 && nextLayoutStyle("campanha", 3) !== "campanha", "post comum nunca sorteia o Campanha Pro (60 sementes → 7 estilos)");

  const msg = "Black Friday das formações: Formação VIP com 50% de desconto e Turma com 30% de desconto, VIP ou turma, datas combinadas comigo, só para esta semana";
  const base = { ...casos[0].in, texto_destaque: "Black Friday", subtitulo: "Formações com desconto", selo: "50% OFF", acao_promocional: "50% na formação VIP e 30% na turma", mensagem_original: msg, layoutStyle: "campanha" };
  const completo = { ...base, titulo_script: "das Formações", ofertas: [{ nome: "Formação VIP", destaque: "50% de desconto" }, { nome: "Turma", destaque: "30% de desconto" }], modalidade: "VIP ou Turma", detalhe_agenda: "Datas combinadas comigo", urgencia: "Só para esta semana" };
  const spec = applyDesign(completo, marca);
  const k = spec.campanha;
  check(k && k.tituloScript === "das Formações" && k.ofertas.length === 2 && k.ofertas[0].numero === "50%" && k.ofertas[0].complemento === "DE DESCONTO" && k.modalidade && k.agenda && k.urgencia,
    `campos estruturados conferidos: script "${k?.tituloScript}", ${k?.ofertas.map((o) => `${o.nome} ${o.numero}`).join(" + ")}, ${k?.modalidade} · ${k?.agenda} · ${k?.urgencia}`);
  const inventado = applyDesign({ ...base, ofertas: [{ nome: "Formação VIP", destaque: "70% de desconto" }, { nome: "Mentoria", destaque: "R$ 99" }], urgencia: "Só até amanhã", modalidade: "Online", detalhe_agenda: "Turma dia 10" }, marca);
  check(inventado.campanha.ofertas.length === 1 && inventado.campanha.ofertas[0].numero === "50%" && !inventado.campanha.urgencia && !inventado.campanha.modalidade && !inventado.campanha.agenda &&
    inventado.ajustes.some((a) => /fora da mensagem/.test(a)),
    "número, prazo, modalidade ou agenda que a cliente NÃO disse não entram na arte (o selo dito vira o card)");
  check(citadoPelaCliente("Só para esta semana", msg) && !citadoPelaCliente("Só até amanhã", msg) && citadoPelaCliente("50% de desconto", msg) && !citadoPelaCliente("60% de desconto", msg),
    "conferência contra a mensagem: palavras próprias e todos os números");
  check(JSON.stringify(separarDestaque("50% de desconto")) === JSON.stringify({ numero: "50%", complemento: "DE DESCONTO" }) &&
    separarDestaque("POR R$ 297").numero === "R$ 297" && separarDestaque("20% OFF").complemento === "OFF",
    "destaque numérico gigante: \"50% | DE DESCONTO\", \"R$ 297 | POR\", \"20% | OFF\"");
  const cp = paletaDaCampanha(spec);
  check(contrastRatio(cp.texto, cp.fundo) >= 4.5 && contrastRatio(cp.titulo, cp.fundo) >= 4.5 && contrastRatio(cp.destaque, cp.fundo) >= 4.5 && contrastRatio(cp.numero, cp.fundo) >= 4.5,
    `paleta do pôster: fundo escuro ${cp.fundo}, contraste ≥ 4.5:1 em texto, título, destaque e número`);

  // Renderização (árvore): completo × simples, feed × story, foto recortada × comum.
  const textos = (s) => ler(buildArtTree(s, { photo: FOTO, logo: LOGO })).textos.join(" | ");
  const simplesIn = { ...casos[0].in, texto_destaque: "Lançamento", subtitulo: "Curso de lash lifting", selo: "40% OFF", acao_promocional: "curso de lash lifting com 40% de desconto", mensagem_original: "lançamento do curso de lash lifting com 40% de desconto", layoutStyle: "campanha" };
  const recorteMarca = { ...marca, fotosEstudio: [{ id: "r", url: "https://st.ex/r.png", tags: ["Profissional / Retrato"], semFundo: true, criadaEm: "x" }, { id: "c", url: "https://st.ex/c.jpg", tags: ["Extensão de cílios"], criadaEm: "x" }] };
  for (const formato of ["feed", "story"]) {
    for (const [nome, b] of [["recortada", recorteMarca], ["comum", marca]]) {
      const sc = applyDesign({ ...completo, formato }, b);
      const ss = applyDesign({ ...simplesIn, formato }, b);
      const tc = textos(sc), ts = textos(ss);
      check(/BLACK FRIDAY/.test(tc) && /das Formações/.test(tc) && /50%/.test(tc) && /30%/.test(tc) && /VIP OU TURMA/.test(tc) && /Datas combinadas/.test(tc) && /SÓ PARA ESTA SEMANA/.test(tc) && tc.includes(sc.cta) &&
        /LANÇAMENTO/.test(ts) && /40%/.test(ts) && !/VIP|Datas|SEMANA/.test(ts) && sc.fotoSemFundo === (nome === "recortada") && photoBoxFor(sc).w > 0,
        `${formato} com foto ${nome}: 2 ofertas + blocos no completo; 1 oferta sem blocos inventados no simples`);
    }
  }
  const comRetrato = applyDesign({ ...simplesIn, formato: "feed", fotoSeed: 1 }, recorteMarca);
  const editorialMesmo = applyDesign({ ...simplesIn, layoutStyle: "editorial", formato: "feed", fotoSeed: 1 }, recorteMarca);
  check(comRetrato.fotoUrl.endsWith("/r.png") && comRetrato.fotoSemFundo && !editorialMesmo.campanha && editorialMesmo.fotoSemFundo === false,
    "Campanha Pro prioriza o retrato recortado (Profissional / Retrato, semFundo); os outros estilos seguem o tema");
  const semSelo = applyDesign({ ...completo, ocultar: ["selo"] }, marca);
  check(semSelo.campanha.ofertas.length === 0 && semSelo.campanha.urgencia, "\"tira o selo\" no Campanha Pro esconde os cards de oferta (os outros blocos ficam)");
}

{
  const { scriptDaMensagem, citadoPelaCliente: citado } = await import("../lib/design/engine.ts");
  check(scriptDaMensagem("Black Friday", "Black Friday das formações: VIP 50%") === "das Formações" && scriptDaMensagem("Black Friday", "black friday de extensão de cílios com 30%") === null &&
    !citado("das Formas", "Black Friday das formações") && !citado("das Forma1es", "Black Friday das formações"),
    "script com as palavras da cliente (\"das Formações\"); \"das Formas\"/texto corrompido do GPT barrado");
}

{
  const { repararTexto } = await import("../lib/ai/openai.ts");
  const msgR = "Black Friday das formações: Formação VIP com 50% de desconto";
  check(repararTexto("Black Friday das Forma\u00111es", msgR) === "Black Friday das Formações" && repararTexto("texto normal", msgR) === "texto normal",
    "token corrompido do GPT (\"Forma\u0011es\") volta à palavra da cliente (\"Formações\")");
  const dup = applyDesign({ ...casos[0].in, texto_destaque: "Black Friday das Formações", titulo_script: "das Formações", selo: "50% OFF", mensagem_original: msgR, layoutStyle: "campanha" }, marca);
  const tx = ler(buildArtTree(dup, { photo: FOTO, logo: LOGO })).textos;
  check(tx.includes("BLACK FRIDAY") && tx.includes("das Formações") && !tx.some((t) => /DAS FORMAÇÕES/.test(t)),
    "título que já traz o complemento: pôster com \"BLACK FRIDAY\" + script \"das Formações\" (sem repetir)");
}

{
  const { mancheteDaData } = await import("../lib/design/engine.ts");
  const m1 = mancheteDaData("BLACK FRIDAY CURSO DE EXTENSÃO DE CÍLIOS", "Black Friday");
  const m2 = mancheteDaData("BLACK FRIDAY: TURMA VIP", "Black Friday");
  check(m1?.titulo === "BLACK FRIDAY" && m1.script === "Extensão de Cílios" && m2?.script === "Turma VIP" && mancheteDaData("BLACK FRIDAY", "Black Friday") === null && mancheteDaData("ADVANCED BROW", "Black Friday") === null,
    `Black Friday de curso no Campanha Pro: manchete "BLACK FRIDAY" + script curto ("${m1?.script}", "${m2?.script}")`);
  const pBF = applyDesign({ ...casos[0].in, texto_destaque: "Black Friday Curso de Extensão de Cílios", layoutStyle: "campanha", sazonal: { id: "black_friday", modo: "tema" }, mensagem_original: "black friday do curso de extensão de cílios com 30% de desconto", selo: "30% OFF" }, marca);
  const txBF = ler(buildArtTree(pBF, { photo: FOTO, logo: LOGO })).textos;
  check(txBF.includes("BLACK FRIDAY") && txBF.includes("Extensão de Cílios") && !txBF.some((t) => /BLACK FRIDAY CURSO/.test(t)), "pôster: \"BLACK FRIDAY\" em display + \"Extensão de Cílios\" em script (sem manchete comprida)");
}

console.log("▸ Campanha Pro: nome do curso maior de verdade, bônus inteiro em até 2 linhas, blocos legíveis no feed");
{
  /** fontSize do primeiro elemento com a família pedida (e o texto dele). */
  const fonteDe = (el, familia, texto) => {
    if (!el || typeof el !== "object") return null;
    if (Array.isArray(el)) { for (const x of el) { const r = fonteDe(x, familia, texto); if (r) return r; } return null; }
    const st = el.props?.style ?? {};
    const filhos = el.props?.children;
    const txt = typeof filhos === "string" ? filhos : null;
    if (st.fontFamily === familia && (!texto || txt === texto)) return { size: st.fontSize, texto: txt, style: st };
    return fonteDe(filhos, familia, texto);
  };
  const msgBF = "Black Friday do curso Advanced Brow com 50% de desconto, turma VIP, dia 12/12, certificado, apostila, todo material incluso";
  const inBF = { ...casos[0].in, texto_destaque: "Black Friday Advanced Brow", selo: "50% OFF", mensagem_original: msgBF, layoutStyle: "campanha", sazonal: { id: "black_friday", modo: "tema" },
    servicos: ["Advanced Brow"], modalidade: "Turma VIP", detalhe_agenda: "Dia 12/12", bonus: "Certificado, apostila, todo material incluso" };
  for (const formato of ["feed", "story"]) {
    const arv = (extra) => buildArtTree(applyDesign({ ...inBF, formato, ...extra }, marca), { photo: FOTO, logo: LOGO });
    const n = fonteDe(arv({}), "GreatVibes")?.size;
    const g = fonteDe(arv({ escalaScript: 1.5 }), "GreatVibes")?.size;
    const t = fonteDe(arv({ escalaTexto: 1.2 }), "GreatVibes")?.size;
    const manchete = (extra) => fonteDe(arv(extra), "Anton", "BLACK FRIDAY")?.size;
    check(n && g > n * 1.2 && t > n && manchete({ escalaScript: 1.5 }) === manchete({}),
      `${formato}: "aumenta o nome do curso" cresce o script renderizado (${n}px → ${g}px; aumenta o texto → ${t}px) sem mexer na manchete (${manchete({})}px)`);
    const tx = ler(arv({})).textos;
    check(tx.includes("CERTIFICADO, APOSTILA, TODO MATERIAL INCLUSO"), `${formato}: bônus inteiro na faixa (sem cortar "INCLUSO")`);
  }
  const feed = buildArtTree(applyDesign({ ...inBF, formato: "feed" }, marca), { photo: FOTO, logo: LOGO });
  const bonusEl = fonteDe(feed, "Montserrat", "CERTIFICADO, APOSTILA, TODO MATERIAL INCLUSO");
  const modal = fonteDe(feed, "Montserrat", "TURMA VIP");
  check(bonusEl?.size >= 15 && modal?.size >= 16, `feed: bônus (${bonusEl?.size}px) e modalidade (${modal?.size}px) com presença tipográfica`);
}

console.log("▸ Campanha Pro: 3 composições (Palco Lateral, Manchete Topo, Palco Invertido) em feed e story");
{
  const { recorteDaCampanha } = await import("../lib/render/layouts.ts");
  check(JSON.stringify(COMPOSICOES.campanha) === JSON.stringify(["Palco Lateral", "Manchete Topo", "Palco Invertido"]), `composições do Campanha Pro: ${COMPOSICOES.campanha.join(" · ")}`);
  const msgC = "Black Friday das formações: Formação VIP com 50% de desconto e Turma com 30% de desconto, VIP ou turma, datas combinadas comigo, só para esta semana, certificado, apostila, todo material incluso";
  const duas = { ...casos[0].in, texto_destaque: "Black Friday", titulo_script: "das Formações", selo: "50% OFF", mensagem_original: msgC, layoutStyle: "campanha",
    ofertas: [{ nome: "Formação VIP", destaque: "50% de desconto" }, { nome: "Turma", destaque: "30% de desconto" }], modalidade: "VIP ou Turma", detalhe_agenda: "Datas combinadas comigo", urgencia: "Só para esta semana", bonus: "Certificado, apostila, todo material incluso" };
  const uma = { ...casos[0].in, texto_destaque: "Lançamento", subtitulo: "Curso de lash lifting", selo: "40% OFF", mensagem_original: "lançamento do curso de lash lifting com 40% de desconto", layoutStyle: "campanha" };
  const recorte = { ...marca, fotosEstudio: [{ id: "r", url: "https://exemplo.com/r.png", tags: ["Profissional / Retrato"], semFundo: true, criadaEm: "2026-11-23T00:00:00Z" }] };
  let ok = 0, total = 0;
  const caixas = new Set();
  for (const composicao of [0, 1, 2]) for (const formato of ["feed", "story"]) for (const [nomeM, m] of [["recorte", recorte], ["foto", marca]]) for (const [nomeIn, inp] of [["2 ofertas", duas], ["1 oferta", uma]]) {
    total++;
    const s = applyDesign({ ...inp, formato, composicao }, m);
    const tx = ler(buildArtTree(s, { photo: FOTO, logo: LOGO })).textos;
    const box = photoBoxFor(s);
    caixas.add(`${formato}:${box.w}x${box.h}`);
    const cards = inp === duas ? tx.includes("50%") && tx.includes("30%") && tx.includes("CERTIFICADO, APOSTILA, TODO MATERIAL INCLUSO") : tx.includes("40%");
    const certo = s.composicao === composicao && s.fotoSemFundo === (nomeM === "recorte") && cards && tx.some((t) => /BLACK FRIDAY|LANÇAMENTO/.test(t));
    if (certo) ok++;
    else console.log(`      ✘ c${composicao} ${formato} ${nomeM} ${nomeIn}: ${JSON.stringify(tx).slice(0, 200)}`);
  }
  check(ok === total, `as 3 composições renderizam em feed e story, com foto recortada e comum, 1 e 2 ofertas (${ok}/${total})`);
  check(caixas.size >= 4, `janela da foto muda com a composição (${[...caixas].join(", ")})`);
  const r = (composicao, formato) => recorteDaCampanha({ ...FORMAT_SIZE[formato], composicao });
  check(r(0, "feed").alinhar === "direita" && r(2, "feed").alinhar === "esquerda" && r(2, "story").alinhar === "esquerda" && r(1, "story").alinhar === "direita" && r(0, "story").alturaMax === 0.8,
    "recorte com brilho alinhado ao palco: direita (Palco Lateral, Manchete Topo) e esquerda (Palco Invertido)");
  // Palco Invertido: a vitrine à direita (título alinhado à direita) e a leitura do card continua "50% DE DESCONTO".
  const inv = buildArtTree(applyDesign({ ...duas, formato: "feed", composicao: 2 }, recorte), { photo: FOTO, logo: LOGO });
  const acha = (el, pred) => { if (!el || typeof el !== "object") return null; if (Array.isArray(el)) { for (const x of el) { const r2 = acha(x, pred); if (r2) return r2; } return null; } if (pred(el)) return el; return acha(el.props?.children, pred); };
  const tit = acha(inv, (el) => el.props?.style?.fontFamily === "Anton" && el.props?.children === "BLACK FRIDAY");
  const linha50 = acha(inv, (el) => Array.isArray(el.props?.children) && el.props.children.some((x) => x?.props?.children === "50%"));
  const ordem = linha50 ? linha50.props.children.filter(Boolean).map((x) => x.props.children) : [];
  check(tit?.props.style.textAlign === "right" && ordem[0] === "50%" && /DESCONTO/.test(ordem[1] ?? ""), `Palco Invertido: manchete à direita e card lendo "${ordem.join(" ")}"`);
}

console.log(falhas ? `\n✘ ${falhas} falha(s)` : "\n✔ motor de design OK");
process.exit(falhas ? 1 : 0);
