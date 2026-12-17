// Testes do bot sem servidor (rápidos; sem custo, exceto com --gpt):
//  1) registro de ações: schema estrito, prompt e validação do JSON do GPT
//  2) cada ação aplicada de forma determinística (cores, estilo, logo, foto, textos, legenda)
//  3) motor de design: cores de texto/destaque com contraste, botão, rotação e brilho da foto
//  4) legendas: variação, clichês, dados da marca e telefone (73) 99999-0123
//  5) saudações e mensagens (arte sem legenda antes da aprovação)
//  6) lote de mensagens em sequência (um pedido só, lotes em fila)
//  7) correção de texto, foto da cliente protegida, composições e tratamento de foto (sharp)
//  8) imagem de referência de estilo (nunca colada na arte) e variações da paleta oficial
//  11) Memória de Aprovações (registro, perfil aprendido, uso na 1ª arte/legenda, Storage e limpeza)
//  10) legenda fiel (dia de postar, 1ª pessoa, hashtags), cor relativa, véu do Editorial, foto deitada
//  12) campanhas sazonais, foto sem legenda + "usa essa foto", rosa no Editorial, foto deitada nas opções, foto da outra opção, close panorâmico
//  13) presets novos (Pais, São João, Cliente, Aniversário) e tema livre com paleta gerada
//  9) os 5 nichos do produto, briefing criativo e referências de estilo do painel (DNA da marca)
//  --gpt: interpretador real (intenções e ações a partir de frases livres) e legenda final
// Uso: node --no-warnings scripts/test-bot-texto.mjs [--gpt]
import "./_ts-alias.mjs";
const { isGreeting, looksLikeTextCorrection, refersToOwnPhoto, asksForStockPhoto, asksForReference, asksForReferenceColors, genericBackgroundTone, mentionsLayout } = await import("../lib/flow/commands.ts");
const { ACOES, schemaDasAcoes, acoesParaPrompt, validarAcoes, aplicarAcoes, NAO_SUPORTADO } = await import("../lib/flow/actions/index.ts");
const { buildInstagramCaption, clichesNaLegenda, semelhancaLegendas, proximaAbordagem, ABORDAGENS, formatPhoneBR } = await import("../lib/design/caption.ts");
const { MSG, setMessageRandom } = await import("../lib/flow/messages.ts");
const { applyDesign, visualSignature } = await import("../lib/design/engine.ts");
const { contrastRatio } = await import("../lib/design/color.ts");
const { clampFraming, isDefaultFraming, COMPOSICOES, LAYOUT_STYLES, PALETTE_PRESETS, CORES_OFICIAIS_EMILY } = await import("../lib/design/styles.ts");
const { planoDaReferencia, DISPOSICOES_REFERENCIA, DISPOSICAO_PARA_LAYOUT } = await import("../lib/design/reference.ts");
const { createBatcher } = await import("../lib/flow/batcher.ts");

let falhas = 0;
const check = (c, m) => { if (!c) falhas++; console.log(`  ${c ? "✔" : "✘"} ${m}`); };

// ---------------------------------------------------------------------------
console.log("▸ registro de ações");
const schema = schemaDasAcoes();
check(schema.anyOf.length === ACOES.length && schema.anyOf.every((s) => s.additionalProperties === false && s.required.length === Object.keys(s.properties).length), `schema estrito para as ${ACOES.length} ações (todos os campos obrigatórios)`);
const prompt = acoesParaPrompt();
check(ACOES.every((a) => prompt.includes(`- ${a.tipo}(`)), "toda ação aparece no prompt do interpretador");
check(NAO_SUPORTADO.length >= 5, `limites do renderizador declarados (${NAO_SUPORTADO.length} itens)`);
const validas = validarAcoes([
  { tipo: "logo", tamanho: "maior" },
  { tipo: "logo", tamanho: "gigante" },
  { tipo: "inventada", x: 1 },
  { tipo: "cor_fundo" },
  "lixo",
]);
check(validas.length === 1 && validas[0].tipo === "logo", "JSON fora do formato é descartado (enum inválido, ação inexistente, campo faltando)");

// ---------------------------------------------------------------------------
console.log("▸ ações aplicadas por código");
const dados = {
  nicho: "estética", acao_promocional: "extensão de cílios por R$ 120", texto_destaque: "Extensão de cílios",
  subtitulo: "Fio a fio, acabamento natural", servicos: ["extensão de cílios"], selo: "R$ 120",
  categoria_imagem: "beleza_cilios_maquiagem", hashtags: ["cilios"], legenda: "x",
};
const base = { postId: "p", telefone: "5500000000000", mensagens: ["extensão de cílios por 120 reais"], dados, formato: "feed", fotoUrl: "https://ex.com/f.jpg", fotoPropria: true, fotoSeed: 3, legenda: "", imageUrl: "u", versao: 2, mensagensProcessadas: [], atualizadoEm: "", layoutStyle: "editorial", logoScale: 1.8 };
const aplicar = (acoes, atual = base) => {
  const draft = { ...atual, dados: { ...atual.dados }, instrucoesLegenda: [...(atual.instrucoesLegenda ?? [])] };
  const r = aplicarAcoes(validarAcoes(acoes), { draft, atual, marca: { logoScale: 1.8 } });
  return { draft, r };
};
let t = aplicar([{ tipo: "cor_fundo", cor: "#141414" }, { tipo: "cor_texto", alvo: "titulo", cor: "#C9A45C" }, { tipo: "logo", tamanho: "maior" }]);
check(t.draft.corFundo === "#141414" && t.draft.corTitulo === "#C9A45C" && t.draft.corTexto === undefined && t.draft.logoScale === 2.4, `várias ações num pedido: fundo, cor do título e logo (${t.r.aplicadas.join(" · ")})`);
t = aplicar([{ tipo: "cor_fundo", cor: "roxo" }]);
check(t.draft.corFundo === undefined && t.r.avisos.length === 1, "cor inválida não é aplicada e vira aviso");
t = aplicar([{ tipo: "estilo", estilo: "outro" }]);
check(t.draft.layoutStyle !== "editorial", `estilo "outro" troca o layout (editorial → ${t.draft.layoutStyle})`);
t = aplicar([{ tipo: "zoom_foto", direcao: "afastar" }]);
check(t.draft.enquadramento.zoom === 0.85, "afastar = zoom − 0,15");
const girada = aplicar([{ tipo: "girar_foto", sentido: "horario" }]).draft;
const girada2 = aplicar([{ tipo: "girar_foto", sentido: "horario" }], girada).draft;
check(girada.enquadramento.rotacao === 90 && girada2.enquadramento.rotacao === 180, "girar soma 90° a cada pedido (90 → 180)");
const clara = aplicar([{ tipo: "brilho_foto", direcao: "mais_claro" }]).draft;
check(clara.enquadramento.brilho === 1.15, "foto mais clara = brilho 1,15");
t = aplicar([{ tipo: "trocar_foto", origem: "outra_do_banco" }], girada);
check(t.draft.fotoPropria === false && t.draft.fotoSeed === 4 && !t.draft.enquadramento.rotacao, "trocar a foto zera rotação/brilho da foto anterior");
// Schema estrito (Structured Outputs): o GPT manda TODOS os campos, inclusive "itens"; o validador
// descarta ação incompleta — por isso o teste manda o objeto como o GPT manda.
t = aplicar([{ tipo: "texto_arte", titulo: "Olhar de diva", subtitulo: "", itens: "" }, { tipo: "oferta", descricao: "", selo: "R$ 99" }, { tipo: "botao", texto: "Reserve já" }]);
check(t.draft.dados.texto_destaque === "Olhar de diva" && t.draft.dados.subtitulo === dados.subtitulo && t.draft.dados.selo === "R$ 99" && t.draft.cta === "Reserve já", "título, selo e botão (subtítulo vazio = mantido)");
t = aplicar([{ tipo: "botao", texto: "Clique aqui e agende o seu horário" }]);
check(t.draft.cta === "CLIQUE AQUI" && !t.r.avisos.length, `botão longo demais é reduzido a uma chamada completa (${t.draft.cta}), sem estourar o layout`);
t = aplicar([{ tipo: "botao", texto: "Reserve o seu horário agora mesmo" }]);
check(!t.draft.cta && t.r.avisos.length === 1, "botão longo que só cortaria em \"o seu\" vira aviso");
t = aplicar([{ tipo: "legenda", modo: "tom", instrucao: "mais divertida" }]);
check(t.draft.instrucoesLegenda.length === 1 && t.r.grupos.has("legenda") && !t.r.grupos.has("visual"), "pedido de legenda fica anotado e não mexe na arte");
t = aplicar([{ tipo: "logo", tamanho: "menor" }], { ...base, logoScale: 1 });
check(t.r.avisos.length === 1 && !t.r.aplicadas.length, "logo já no mínimo: avisa em vez de fingir que mudou");

// ---------------------------------------------------------------------------
console.log("▸ motor de design");
const marca = { nomeMarca: "Emily Matos Studio", instaName: "emilymatos.beauty", cidade: "Teixeira de Freitas · BA", telefone: "73999990123" };
const specBase = applyDesign({ ...dados }, marca);
const specCores = applyDesign({ ...dados, layoutStyle: "minimal", corFundo: "#FAF7F2", corTitulo: "#F6E7E3", corTexto: "#C9A45C" }, marca);
check(contrastRatio(specCores.paleta.titulo, specCores.paleta.fundo) >= 3.2 && contrastRatio(specCores.paleta.texto, specCores.paleta.fundo) >= 4.5, `cor clara em fundo claro ajustada: título (texto grande) ≥ 3.2:1, textos ≥ 4.5:1 (${specCores.paleta.titulo} / ${specCores.paleta.texto})`);
const specGirada = applyDesign({ ...dados, enquadramento: { zoom: 1, rotacao: 90, brilho: 1.15 } }, marca);
check(visualSignature(specGirada) !== visualSignature(specBase), "rotação e brilho mudam a assinatura (nova versão real)");
check(JSON.stringify(clampFraming({ zoom: 1, rotacao: 360, brilho: 1 })) === JSON.stringify({ zoom: 1, x: null, y: null }) && isDefaultFraming(clampFraming({})), "sem rotação/brilho o enquadramento padrão é idêntico ao de antes");
check(clampFraming({ rotacao: -90 }).rotacao === 270 && clampFraming({ brilho: 9 }).brilho === 1.3, "rotação normalizada e brilho limitado");

// ---------------------------------------------------------------------------
console.log("▸ legendas");
check(formatPhoneBR("5573999990123") === "(73) 99999-0123" && formatPhoneBR("73999990123") === "(73) 99999-0123" && formatPhoneBR("7332910000") === "(73) 3291-0000", "telefone formatado (73) 99999-0123");
const corpos = [
  "Sabe aquela vontade de acordar pronta?\n\nA extensão fio a fio deixa o olhar marcado o dia todo.",
  "Seu olhar, só que mais.\n\nExtensão de cílios com acabamento natural por R$ 120.",
  "Três motivos para fazer a extensão:\n• acorda pronta\n• olhar marcante\n• acabamento leve",
  "Cuidado em cada fio.\n\nAplicação delicada, sem pesar.\n\nMe chama no WhatsApp para garantir seu horário!",
  "Foto do casamento chegando?\n\nCílios prontos para todas as fotos.",
  "Olhar descansado sem rímel.\n\nExtensão por R$ 120.",
];
const legendas = corpos.map((legenda) => buildInstagramCaption(specBase, { legenda, hashtags: ["cilios", "lashdesigner"] }));
check(legendas.every((l) => l.includes("(73) 99999-0123") && !l.includes("73999990123")), "toda legenda traz o WhatsApp formatado");
check(legendas.every((l) => l.includes("Teixeira de Freitas") && (l.includes("@emilymatos.beauty") || l.includes("Emily Matos"))), "marca, @ e cidade sempre presentes");
const bloco = (l) => l.split("\n\n").slice(-2, -1)[0];
check(new Set(legendas.map(bloco)).size >= 3, `chamada e contatos variam (${new Set(legendas.map(bloco)).size} combinações em ${legendas.length})`);
check(clichesNaLegenda("Aproveite nossa promoção! É a sua chance de realçar ainda mais sua beleza e autoestima.").length >= 3 && clichesNaLegenda(corpos.join(" ")).length === 0, "clichês detectados; legendas de exemplo limpas");
check(semelhancaLegendas(corpos[0], corpos[0]) === 1 && semelhancaLegendas(corpos[0], corpos[2]) < 0.6, "medida de semelhança");
const seq = [];
let ab = null;
for (let i = 0; i < 20; i++) { ab = proximaAbordagem(ab); seq.push(ab); }
check(seq.every((a, i) => i === 0 || a !== seq[i - 1]) && new Set(seq).size >= 4, `abordagem nunca repete em seguida (${new Set(seq).size}/${ABORDAGENS.length})`);

// ---------------------------------------------------------------------------
console.log("▸ saudações e mensagens");
for (const s of ["Fala chat", "Oi", "oi Emily", "Salve", "Bom dia, tudo bem?", "E aí"]) check(isGreeting(s), `"${s}" é saudação`);
for (const s of ["fala sobre o preço da extensão", "oi, quero um post de cílios por 120"]) check(!isGreeting(s), `"${s}" não é só saudação`);
const variadas = (fn) => { const s = new Set(); for (let i = 0; i < 12; i++) { setMessageRandom(() => i / 12); s.add(fn()); } setMessageRandom(Math.random); return s.size; };
check(variadas(() => MSG.recebido("Ana")) >= 3 && variadas(() => MSG.ajustandoAgora("Ana")) >= 3 && variadas(() => MSG.legendaFinalIntro("Ana")) >= 3, "mensagens operacionais variam");
const textosArte = [MSG.artePronta("feed"), MSG.versaoAjustada(3, "story", "fundo #141414", "Minimal"), MSG.pedidoAprovacaoArte(false, 3)].join(" ");
check(!/legenda (vem|abaixo|atualizada)/i.test(textosArte), "durante a edição da arte nenhuma mensagem promete legenda junto");
check(MSG.naoSuportado(["trocar a fonte"], true).includes("trocar a fonte") && MSG.naoSuportado(["mover o selo"], false).includes("Posso mudar"), "aviso transparente do que não é suportado (com o que é possível)");
check(!("audioRecebido" in MSG) && !/\b(Oi|Olá)\b/.test(MSG.saudacao("Ana", null, false, true)), "sem aviso de áudio separado nem saudação duplicada em conversa recente");
check([MSG.recebido("Ana"), MSG.ajustandoAgora("Ana"), MSG.usandoFoto("Ana"), MSG.naoEntendiAjuste()].every((m) => m.length <= 110 && !/^(Oi|Olá)/.test(m)), "confirmações curtas e sem \"Oi\" (só saem se o trabalho demorar)");

// ---------------------------------------------------------------------------
console.log("▸ lote de mensagens em sequência");
{
  const chamadas = [];
  let simultaneos = 0;
  let maxSimultaneos = 0;
  const b = createBatcher(async (chave, itens) => {
    simultaneos++;
    maxSimultaneos = Math.max(maxSimultaneos, simultaneos);
    chamadas.push(itens.join("+"));
    await new Promise((r) => setTimeout(r, 120));
    simultaneos--;
  }, { janelaMs: 80, maxEsperaMs: 400 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const p1 = b.adicionar("tel", "muda a cor");
  await sleep(30);
  const p2 = b.adicionar("tel", "e aumenta a logo");
  await sleep(30);
  const p3 = b.adicionar("tel", "e faz em story");
  const pOutro = b.adicionar("outro", "oi");
  await sleep(110); // o 1º lote já está processando
  const p4 = b.adicionar("tel", "aprovado");
  await Promise.all([p1, p2, p3, p4, pOutro]);
  check(chamadas[0] === "muda a cor+e aumenta a logo+e faz em story", `3 mensagens seguidas → 1 pedido ("${chamadas[0]}")`);
  check(chamadas.includes("aprovado") && chamadas.indexOf("aprovado") > 0, "mensagem durante o processamento vira o próximo lote");
  check(chamadas.includes("oi"), "clientes diferentes não se misturam");
  const porTel = [];
  const b2 = createBatcher(async (_c, itens) => { porTel.push(`ini:${itens[0]}`); await sleep(60); porTel.push(`fim:${itens[0]}`); }, { janelaMs: 10, maxEsperaMs: 50 });
  const q1 = b2.adicionar("t", "a");
  await sleep(25);
  const q2 = b2.adicionar("t", "b");
  await Promise.all([q1, q2]);
  check(porTel.join(",") === "ini:a,fim:a,ini:b,fim:b", "lotes do mesmo cliente nunca rodam em paralelo");
  const lonely = [];
  const b3 = createBatcher(async (_c, itens) => { lonely.push(itens.length); }, { janelaMs: 50, maxEsperaMs: 120 });
  const ps = [];
  for (let i = 0; i < 8; i++) { ps.push(b3.adicionar("t", i)); await sleep(30); }
  await Promise.all(ps);
  check(lonely.length >= 2 && lonely.reduce((a, n) => a + n, 0) === 8, `teto de espera: mensagens sem pausa não seguram a resposta para sempre (${lonely.join("+")})`);
}

// ---------------------------------------------------------------------------
console.log("▸ correção de texto e foto da cliente");
{
  const T = "Extensão de cílios", S = "Fio a fio, acabamento natural";
  for (const m of ["na verdade é extensão de cílios fio a fio", "o certo é lash lifting", "faltou a palavra volume russo", "corrige o título", "extensão de cílios volume brasileiro", "não é cílios, é sobrancelha"]) {
    check(looksLikeTextCorrection(m, T, S), `"${m}" parece correção/complemento do texto da arte`);
  }
  for (const m of ["deixa o fundo preto", "obrigada!", "gira a foto", "aumenta a logo"]) check(!looksLikeTextCorrection(m, T, S), `"${m}" não é correção de texto`);
  for (const m of ["usa a minha foto", "coloca a foto que te mandei", "volta pra minha foto"]) check(refersToOwnPhoto(m), `"${m}" se refere à foto da cliente`);
  check(!refersToOwnPhoto("tira a minha foto") && !refersToOwnPhoto("troca a foto"), "\"tira a minha foto\" / \"troca a foto\" não pedem a foto dela");
  for (const m of ["usa uma foto do banco", "tira a minha foto", "quero uma foto profissional"]) check(asksForStockPhoto(m), `"${m}" pede foto do banco`);
  for (const m of ["troca a foto", "outra foto", "a foto tá escura"]) check(!asksForStockPhoto(m), `"${m}" não é pedido explícito de foto do banco`);
}

// ---------------------------------------------------------------------------
console.log("▸ composições e acabamento da foto");
{
  let r = aplicar([{ tipo: "composicao", composicao: "outra" }]);
  check(r.draft.composicao === 1 && /composição/.test(r.r.aplicadas.join()), `"muda a disposição" → próxima composição (${r.r.aplicadas.join()})`);
  r = aplicar([{ tipo: "composicao", composicao: "outra" }], { ...base, composicao: COMPOSICOES.editorial.length - 1 });
  check(r.draft.composicao === 0, "composição volta à primeira depois da última");
  r = aplicar([{ tipo: "acabamento_foto", contraste: "mais", cor: "mais_viva" }]);
  check(r.draft.enquadramento.contraste === 1.1 && r.draft.enquadramento.saturacao === 1.15, "acabamento: mais contraste e cores mais vivas, em passos pequenos");
  r = aplicar([{ tipo: "acabamento_foto", contraste: "manter", cor: "preto_e_branco" }]);
  check(r.draft.enquadramento.saturacao === 0, "acabamento: preto e branco");
  let e = clampFraming({ contraste: 9, saturacao: 9 });
  check(e.contraste === 1.2 && e.saturacao === 1.25, "contraste e cor nunca passam do limite natural");
  check(isDefaultFraming(clampFraming({})) && clampFraming({ contraste: 1, saturacao: 1 }).contraste === undefined, "sem pedido, o enquadramento continua o padrão");
  const specs = LAYOUT_STYLES.flatMap((l) => COMPOSICOES[l].map((_, c) => applyDesign({ ...dados, layoutStyle: l, composicao: c })));
  check(new Set(specs.map(visualSignature)).size === specs.length, `${specs.length} combinações de estilo × composição, todas diferentes`);
  check(applyDesign({ ...dados, layoutStyle: "magazine", composicao: 7 }).composicao === 7 % COMPOSICOES.magazine.length, "composição fora da faixa é normalizada");
  const { NICHE_CTA, NICHE_CTA_VARIANTES, nicheCta } = await import("../lib/design/copy.ts");
  const todasCtas = Object.values(NICHE_CTA_VARIANTES).flat();
  check(todasCtas.every((t) => t.length <= 18), `${todasCtas.length} variações de botão, todas com ≤ 18 caracteres`);
  const { terminaSolto } = await import("../lib/design/copy.ts");
  const { ctaText } = await import("../lib/design/engine.ts");
  check(todasCtas.every((t) => !terminaSolto(t)) && Object.values(NICHE_CTA).every((t) => !terminaSolto(t)),
    `nenhum botão curado termina em artigo/preposição/pronome (${todasCtas.filter(terminaSolto).join(", ") || "ok"})`);
  for (const [pedido, esperado] of [["Reserve o seu horário", null], ["RESERVE O SEU", null], ["Garanta a sua", null], ["Agende seu horário com desconto", "AGENDE SEU HORÁRIO"],
    ["Garanta sua vaga para o natal", "GARANTA SUA VAGA"], ["Peça já", "PEÇA JÁ"], ["Agende agora", "AGENDE AGORA"]]) {
    check(ctaText(pedido) === esperado, `botão "${pedido}" → ${esperado ?? "recusado (usa o curado do nicho)"} (${ctaText(pedido)})`);
  }
  const ctaLongo = applyDesign({ ...dados, variacao: 3, cta: "Reserve o seu horário" }).cta;
  check(todasCtas.includes(ctaLongo) && !terminaSolto(ctaLongo), `CTA longo do GPT cortado no meio vira o botão curado inteiro (${ctaLongo})`);
  const longo = aplicar([{ tipo: "botao", texto: "reserve o seu horário agora" }]);
  const curto = aplicar([{ tipo: "botao", texto: "agende seu horário com a Emily" }]);
  check(longo.draft.cta === base.cta && longo.r.avisos.length && curto.draft.cta === "AGENDE SEU HORÁRIO",
    `botão longo da cliente: reduzido quando fica completo (${curto.draft.cta}), senão avisa em vez de virar "RESERVE O SEU"`);
  check(Object.entries(NICHE_CTA_VARIANTES).every(([k, v]) => v[0] === NICHE_CTA[k]), "a 1ª variação de cada nicho é a clássica");
  check(applyDesign(dados).cta === NICHE_CTA.beleza_cilios_maquiagem, "sem semente (painel) o botão é o clássico");
  const ctasPosts = new Set(Array.from({ length: 12 }, (_, i) => applyDesign({ ...dados, variacao: i * 7919 }).cta));
  check(ctasPosts.size >= 3, `posts diferentes variam o botão (${[...ctasPosts].join(" · ")})`);
  check(applyDesign({ ...dados, variacao: 5 }).cta === applyDesign({ ...dados, variacao: 5, corFundo: "#141414" }).cta, "o mesmo post mantém o botão entre ajustes");
  check(applyDesign({ ...dados, variacao: 5, cta: "chama no direct" }).cta === "CHAMA NO DIRECT" && nicheCta("generico", 3) === nicheCta("estetica_facial", 3), "botão pedido pela cliente vence a variação (nicho antigo cai em estética)");

  const { revelacao, tratarFoto } = await import("../lib/render/photo.ts");
  const escura = revelacao({ luz: 60, contraste: 30, saturacao: 0.1, ampliacao: 1 }, clampFraming({}));
  const clara = revelacao({ luz: 150, contraste: 80, saturacao: 0.3, ampliacao: 1 }, clampFraming({}));
  const estourada = revelacao({ luz: 235, contraste: 40, saturacao: 0.2, ampliacao: 1 }, clampFraming({}));
  check(escura.brilho > clara.brilho && escura.brilho <= 1.14 && escura.contraste > 1 && escura.contraste <= 1.1, `foto escura e lavada: sobe luz e contraste, com limite (${JSON.stringify(escura)})`);
  check(clara.brilho === 1.03 && clara.contraste === 1, `foto clara de estúdio fica natural (${JSON.stringify(clara)})`);
  check(estourada.brilho < 1.03, "foto quase estourada desce um pouco a luz");
  check(revelacao({ luz: 120, contraste: 60, saturacao: 0.3, ampliacao: 1 }, clampFraming({ saturacao: 0 })).saturacao === 0, "preto e branco pedido é respeitado");

  // Foto sintética 600×400 (metade escura, metade clara) girada 90°: orientação, recorte e tamanho.
  const sharp = (await import("sharp")).default;
  const src = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#202020" } })
    .composite([{ input: await sharp({ create: { width: 300, height: 400, channels: 3, background: "#E0E0E0" } }).png().toBuffer(), left: 300, top: 0 }])
    .jpeg().toBuffer();
  const t0 = Date.now();
  const out = await tratarFoto(src, 300, 500, { zoom: 1, x: null, y: null, rotacao: 90 });
  const meta = await sharp(out.jpeg).metadata();
  check(meta.width === 300 && meta.height === 500 && meta.format === "jpeg", `foto tratada no tamanho exato da área (${meta.width}×${meta.height}, ${Date.now() - t0} ms)`);
  const { data } = await sharp(out.jpeg).resize(1, 2, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  check(data[0] < 110 && data[3] > 150, `rotação aplicada: depois de girar 90°, a metade escura fica em cima (${data[0]} / ${data[3]})`);
  const afastada = await tratarFoto(src, 400, 400, { zoom: 0.7, x: null, y: null });
  check((await sharp(afastada.jpeg).metadata()).width === 400, "afastar (zoom < 1) preenche a área com a própria foto desfocada");
}

// ---------------------------------------------------------------------------
console.log("▸ paleta oficial da marca e variações de fundo");
{
  const preset = PALETTE_PRESETS.find((p) => p.id === "emily-oficial");
  const oficiais = Object.values(CORES_OFICIAIS_EMILY);
  check(oficiais.join() === "#E0E0E0,#F7ACCF,#D49FAF,#A16585,#373F47", "cores oficiais registradas (#E0E0E0 #F7ACCF #D49FAF #A16585 #373F47)");
  const vs = preset?.variantes ?? [];
  check(["escuro", "claro", "rosado"].every((tom) => vs.some((v) => v.tom === tom)), `variações clara, escura e rosada (${vs.map((v) => v.nome).join(", ")})`);
  const usadas = new Set(vs.flatMap((v) => Object.values(v.paleta)));
  check(oficiais.filter((c) => usadas.has(c)).length >= 4, "as variações usam as cores oficiais (a malva aprofunda só onde falta contraste)");
  check(vs.every((v) => ["titulo", "destaque", "texto"].every((r) => contrastRatio(v.paleta[r], v.paleta.fundo) >= 4.5) && contrastRatio(v.paleta.fundo, v.paleta.destaque) >= 4.5),
    "todas as variações com contraste ≥ 4.5:1 (textos e texto do botão)");
  const brand = { paleta: preset.paleta, variantesPaleta: vs };
  const d0 = applyDesign({ ...dados }, brand);
  const d2 = applyDesign({ ...dados, variantePaleta: 2 }, brand);
  const d5 = applyDesign({ ...dados, variantePaleta: 5 }, brand);
  check(d0.paleta.fundo === "#373F47" && d0.variante?.id === "grafite", "sem variação = a principal (painel)");
  check(d2.paleta.fundo === vs[2].paleta.fundo && d2.tema === "claro" && visualSignature(d2) !== visualSignature(d0), `variação 2 = ${vs[2].nome} (${d2.paleta.fundo})`);
  check(d5.variante?.id === vs[1].id, "índice circular (5 → 1)");
  check(applyDesign({ ...dados, variantePaleta: 2 }, { paleta: preset.paleta }).paleta.fundo === "#373F47", "marca sem variações ignora o índice");

  const marca = { logoScale: 1.8, variantes: vs };
  const comMarca = (acoes, atual = base) => {
    const draft = { ...atual, dados: { ...atual.dados } };
    const r = aplicarAcoes(validarAcoes(acoes), { draft, atual, marca });
    return { draft, r };
  };
  let p = comMarca([{ tipo: "paleta_marca", variante: "claro" }], { ...base, corFundo: "#141414" });
  check(p.draft.variantePaleta === 1 && p.draft.corFundo === undefined && /Névoa/.test(p.r.aplicadas.join()), "paleta_marca claro → Névoa & Malva (e tira o fundo hex anterior)");
  p = comMarca([{ tipo: "paleta_marca", variante: "escuro" }], { ...base, variantePaleta: 0 });
  check(p.draft.variantePaleta === 3, "escuro de novo alterna grafite → malva");
  p = comMarca([{ tipo: "paleta_marca", variante: "rosado" }]);
  check(vs[p.draft.variantePaleta].tom === "rosado", "rosado → Rosa Blush");
  p = comMarca([{ tipo: "paleta_marca", variante: "outra" }], { ...base, variantePaleta: 3 });
  check(p.draft.variantePaleta === 0, "outra = a próxima (circular)");
  const tons = [["deixa o fundo rosinha, mais feminino", "rosado"], ["faz uma versão com fundo claro", "claro"], ["fundo escuro", "escuro"], ["fundo mais claro", null], ["fundo rosa #F6E7E3", null], ["fundo verde", null]];
  check(tons.every(([f, e]) => genericBackgroundTone(f) === e), `fundo genérico → variação; cor exata / "mais claro" seguem por cor_fundo (${tons.filter(([f, e]) => genericBackgroundTone(f) !== e).map(([f]) => f).join(" | ") || "ok"})`);
  p = aplicar([{ tipo: "paleta_marca", variante: "claro" }]);
  check(p.draft.variantePaleta === undefined && p.r.avisos.length === 1, "marca sem variações: vira aviso");
}

console.log("▸ imagem de referência de estilo");
{
  const sim = [
    "faz um post de natal nesse estilo", "pega as cores desse post", "quero nessa pegada", "usa como referência",
    "faz igual a essa imagem mas com a minha marca", "pegando o modelo e as cores, sem fundir as duas imagens",
    "não precisa colocar a arte dentro, é só pra pegar o formato", "segue esse modelo", "inspirada nessa arte",
  ];
  const nao = ["usa essa foto", "usa a minha foto", "faz no estilo luxury", "coloca essa foto no post", "usa a cor rosa", "mantém a mesma cor", "post de cílios por 120 com essa foto"];
  check(sim.every(asksForReference), `pedidos de referência reconhecidos (${sim.filter((s) => !asksForReference(s)).join(" | ") || "todos"})`);
  check(!nao.some(asksForReference), `foto para a arte não vira referência (${nao.filter(asksForReference).join(" | ") || "nenhum falso positivo"})`);
  check(asksForReferenceColors("pega as cores desse post") && !asksForReferenceColors("faz nesse estilo"), "pedido das cores da referência");
  check(mentionsLayout("muda a disposição") && mentionsLayout("foto do outro lado") && !mentionsLayout("aumenta a margem"), "mentionsLayout reconhece disposição/lado (regex sem caracteres de controle)");

  const vs = PALETTE_PRESETS.find((p) => p.id === "emily-oficial").variantes;
  const ref = (fundo, extra = {}) => ({ fundo, cores: ["#C2185B", fundo], luz: 0.8, proporcao: 1, visao: null, ...extra });
  let pl = planoDaReferencia(ref("#F8E1EA"), { variantes: vs, querCores: false });
  check(vs[pl.variantePaleta].tom === "rosado" && !pl.corFundo, `referência rosada → variação ${vs[pl.variantePaleta].nome} (identidade mantida)`);
  pl = planoDaReferencia(ref("#FAFAFA"), { variantes: vs, querCores: false });
  check(vs[pl.variantePaleta].tom === "claro", "referência branca → variação clara");
  pl = planoDaReferencia(ref("#2A1820"), { variantes: vs, querCores: false });
  check(vs[pl.variantePaleta].id === "malva", "referência vinho escuro → Malva Noturno");
  pl = planoDaReferencia(ref("#0E5C3A", { cores: ["#FF0000", "#0E5C3A"] }), { variantes: vs, querCores: true });
  check(pl.corFundo && pl.corDestaque && pl.corDestaque !== "#FF0000" && pl.variantePaleta === undefined, `"pega as cores" → fundo e destaque da referência, suavizados (${pl.corFundo} / ${pl.corDestaque})`);
  pl = planoDaReferencia(ref("#F8E1EA", { proporcao: 1.78, visao: { ocasiao: "Natal", clima: "aconchegante", disposicao: "texto_central", elementos: ["laços", "estrelas"] } }), { variantes: vs, querCores: false });
  check(pl.formato === "story" && pl.layoutStyle === "editorial" && pl.composicao === 2 && pl.contexto.includes("Natal") && pl.fora.length === 2,
    `referência 9:16 de Natal com título central → story, ${COMPOSICOES[pl.layoutStyle][pl.composicao]}, contexto "${pl.contexto}"`);
  check(planoDaReferencia(ref("#F8E1EA", { proporcao: 1.78 }), { variantes: vs, querCores: false, formatoPedido: true }).formato === undefined, "formato pedido pela cliente vence o da referência");
  check(DISPOSICOES_REFERENCIA.every((d) => COMPOSICOES[DISPOSICAO_PARA_LAYOUT[d].estilo][DISPOSICAO_PARA_LAYOUT[d].composicao]), "toda disposição da visão tem composição equivalente no motor");
  const m = MSG.referenciaUsada(pl.aproveitado, pl.fora);
  check(/só como referência/.test(m) && /sem colar/.test(m) && /laços/.test(m), `mensagem clara do que foi aproveitado: "${m}"`);
}

// ---------------------------------------------------------------------------
console.log("▸ fluxo: dia de postar fora da arte (lib/flow/context)");
{
  const { entradaDeDesign, diaDePostarDo, mensagemDaOferta } = await import("../lib/flow/context.ts");
  const dadosCilios = {
    nicho: "estética", acao_promocional: "promoção de extensão de cílios", texto_destaque: "Cílios perfeitos na segunda-feira",
    subtitulo: "Promoção de cílios na segunda", servicos: ["extensão de cílios"], selo: "", categoria_imagem: "beleza_cilios_maquiagem",
    hashtags: [], legenda: "", quando_postar: "",
  };
  const stPostar = { ...base, versao: 1, dados: dadosCilios, mensagens: ["faz um post de promoção de cílios pra segunda-feira"], corTitulo: undefined };
  check(diaDePostarDo(stPostar) === "segunda-feira", `dia de postar detectado no pedido mesmo sem quando_postar do GPT ("${diaDePostarDo(stPostar)}")`);
  check(!/segunda/i.test(mensagemDaOferta(stPostar.mensagens)), `mensagem da oferta sem o trecho de postagem ("${mensagemDaOferta(stPostar.mensagens)}")`);
  const specPostar = applyDesign(entradaDeDesign(stPostar, 1), marca);
  check(!/segunda/i.test(specPostar.titulo) && !/segunda/i.test(specPostar.subtitulo) && /c[ií]lios/i.test(specPostar.titulo),
    `"post … pra segunda-feira" → arte sem o dia (título "${specPostar.titulo}", subtítulo "${specPostar.subtitulo}")`);
  const viaGpt = { ...stPostar, dados: { ...dadosCilios, quando_postar: "amanhã", texto_destaque: "Cílios perfeitos amanhã", subtitulo: "Agende amanhã sua extensão" }, mensagens: ["quero postar amanhã a promoção de cílios"] };
  const specGpt = applyDesign(entradaDeDesign(viaGpt, 1), marca);
  check(diaDePostarDo(viaGpt) === "amanhã" && !/amanh/i.test(specGpt.titulo + " " + specGpt.subtitulo), `quando_postar do GPT ("amanhã") também sai da arte ("${specGpt.titulo}" / "${specGpt.subtitulo}")`);
  const oferta = { ...stPostar, dados: { ...dadosCilios, texto_destaque: "Extensão de cílios e sobrancelhas", subtitulo: "Somente neste sábado", acao_promocional: "20% off somente neste sábado", selo: "20% OFF" }, mensagens: ["promoção de extensão de cílios e sobrancelhas com 20% off somente neste sábado"] };
  const specOferta = applyDesign(entradaDeDesign(oferta, 1), marca);
  check(diaDePostarDo(oferta) === null && /s[áa]bado/i.test(specOferta.subtitulo), `condição da oferta ("somente neste sábado") continua na arte ("${specOferta.subtitulo}")`);
  const ambos = { ...oferta, mensagens: ["post pra segunda: promoção de cílios com 20% off somente neste sábado"], dados: { ...oferta.dados, subtitulo: "Na segunda, somente neste sábado" } };
  const specAmbos = applyDesign(entradaDeDesign(ambos, 1), marca);
  check(!/segunda/i.test(specAmbos.subtitulo) && /s[áa]bado/i.test(specAmbos.subtitulo), `dia de postar e data da oferta juntos: só a oferta fica ("${specAmbos.subtitulo}")`);
  check(entradaDeDesign({ ...base, mensagens: ["extensão de cílios por 120 reais"] }, 1).diaDePostar === null, "pedido sem dia de postar → diaDePostar null");
}

// ---------------------------------------------------------------------------
console.log("▸ estilos editoriais novos (atelier, tipográfico, bloco de cor)");
{
  const { logoBackgroundFor, monoLogoColor, photoBoxFor } = await import("../lib/render/layouts.ts");
  const { pickLayoutStyle } = await import("../lib/design/styles.ts");
  const novos = ["atelier", "tipografico", "bloco"];
  check(novos.every((e) => LAYOUT_STYLES.includes(e) && COMPOSICOES[e].length >= 2), "3 estilos novos registrados, cada um com ≥ 2 composições");
  check(novos.every((e) => aplicar([{ tipo: "estilo", estilo: e }]).draft.layoutStyle === e) && schemaDasAcoes().anyOf.some((s) => s.properties.estilo?.enum?.includes("bloco")),
    "pedido de estilo pela conversa aceita os novos (ação + schema do GPT)");
  check(pickLayoutStyle("auto", 5, ["atelier", "bloco"]) !== undefined && [0, 1, 2, 3].every((n) => ["atelier", "bloco"].includes(pickLayoutStyle("auto", n, ["atelier", "bloco"]))),
    "rodízio do painel: modo automático alterna só entre os estilos marcados");
  const vsOf = PALETTE_PRESETS.find((p) => p.id === "emily-oficial");
  const marcaOf = { ...marca, paleta: vsOf.paleta, variantesPaleta: vsOf.variantes };
  for (const formato of ["feed", "story"]) {
    for (const estilo of novos) {
      for (let comp = 0; comp < COMPOSICOES[estilo].length; comp++) {
        const sp = applyDesign({ ...dados, layoutStyle: estilo, composicao: comp, formato }, marcaOf);
        const box = photoBoxFor(sp);
        const share = (box.w * box.h) / (sp.width * sp.height);
        const sobre = logoBackgroundFor(sp);
        check(share >= 0.25 && contrastRatio(monoLogoColor(sp, sobre), sobre) >= 3,
          `${estilo} ${formato} #${comp}: foto ${(share * 100).toFixed(0)}% da arte, logo mono legível sobre ${sobre}`);
      }
    }
  }
  const at = applyDesign({ ...dados, layoutStyle: "atelier" }, marcaOf);
  check(at.tema === "escuro" && contrastRatio(logoBackgroundFor(at), "#FFFFFF") < 1.2, `Atelier com a paleta Grafite & Rosa vira papel claro (${logoBackgroundFor(at)})`);
}

// ---------------------------------------------------------------------------
console.log("▸ pedido misto: parte possível aplicada + mover elemento avisado");
{
  const { pedidoDeMoverElemento } = await import("../lib/flow/commands.ts");
  const { comMoverElementoAvisado } = await import("../lib/ai/interpret.ts");
  check(pedidoDeMoverElemento("coloca o selo no canto esquerdo e deixa o fundo vinho") === "mover o selo de lugar", "\"selo no canto esquerdo\" → mover o selo (não suportado)");
  check(pedidoDeMoverElemento("sobe a logo um pouco") === "mover a logo de lugar" && pedidoDeMoverElemento("passa o botão pra direita") === "mover o botão de lugar", "mover logo / botão reconhecido");
  check(pedidoDeMoverElemento("aumenta a logo") === null && pedidoDeMoverElemento("move a foto pra esquerda") === null && pedidoDeMoverElemento("deixa o fundo vinho") === null && pedidoDeMoverElemento("muda o texto do selo para 30% off") === null,
    "tamanho da logo, posição da FOTO, cor e texto do selo não são mover elemento");
  const misto = comMoverElementoAvisado("coloca o selo no canto esquerdo e deixa o fundo vinho", {
    intencao: "editar", resposta: "", insatisfeito: false, naoSuportado: [],
    acoes: [{ tipo: "cor_fundo", cor: "#7A2E3A" }, { tipo: "posicao_foto", horizontal: "esquerda", vertical: "manter" }],
  });
  check(misto.intencao === "editar" && misto.acoes.length === 1 && misto.acoes[0].tipo === "cor_fundo" && misto.naoSuportado.includes("mover o selo de lugar"),
    `fundo vinho aplicado, posicao_foto (que moveria a FOTO) descartada e o selo avisado (${JSON.stringify(misto)})`);
  const msgAviso = MSG.naoSuportado(misto.naoSuportado, true);
  check(/selo/.test(msgAviso), `mensagem diz claramente o que não deu: "${msgAviso}"`);
  const disposicao = comMoverElementoAvisado("coloca a logo em cima", { intencao: "editar", resposta: "", insatisfeito: false, naoSuportado: [], acoes: [{ tipo: "estilo", estilo: "editorial" }] });
  check(disposicao.naoSuportado.length === 0 && disposicao.acoes.length === 1, "\"logo em cima\" resolvido por estilo/disposição não vira aviso");
}

// ---------------------------------------------------------------------------
console.log("▸ fluxo: respostas curtas de ajuste e cores da logo");
{
  const { alvoCitado, respostaCurtaDeAlvo, pedeCoresDaMarca, completarComAjusteAnterior, coresDaMarca, corDaMarcaPara, acaoCorDaMarca, acaoPintaAlvo, SEPARADOR_ALVO } = await import("../lib/flow/context.ts");
  check(respostaCurtaDeAlvo("A cor do texto") === "todos" && respostaCurtaDeAlvo("A cor do título") === "titulo" && respostaCurtaDeAlvo("só o subtítulo") === "textos" && respostaCurtaDeAlvo("no selo") === "destaque",
    "resposta curta aponta o elemento (texto → todos, título, subtítulo → textos, selo → destaque)");
  check(respostaCurtaDeAlvo("obrigada, ficou lindo demais, amei muito tudo isso aqui") === null && respostaCurtaDeAlvo("ok") === null, "conversa/agradecimento não é resposta de elemento");
  check(pedeCoresDaMarca("muda as cores usando as cores da logo") && pedeCoresDaMarca("título na cor da marca") && !pedeCoresDaMarca("aumenta a logo"), "pedido de cores da logo/marca reconhecido (aumentar a logo não é)");

  const agora = Date.parse("2026-11-21T12:00:00Z");
  const ant = { postId: "p", pedido: "muda as cores usando as cores da logo", em: "2026-11-21T11:55:00Z", pendente: false };
  const completo = completarComAjusteAnterior("A cor do texto", ant, "p", agora);
  check(completo === `muda as cores usando as cores da logo${SEPARADOR_ALVO}A cor do texto`, `"A cor do texto" depois do pedido de cores da logo → pedido completo ("${completo}")`);
  check(alvoCitado(completo.split(SEPARADOR_ALVO).pop()) === "todos" && pedeCoresDaMarca(completo), "pedido completo: cores da logo nos textos");
  check(completarComAjusteAnterior("A cor do título", { ...ant, pedido: "deixa mais bonito", pendente: true }, "p", agora)?.endsWith("A cor do título"), "pedido anterior em aberto (bot pediu detalhes) também é completado");
  check(completarComAjusteAnterior("A cor do título", { ...ant, pedido: "aumenta a logo", pendente: false }, "p", agora) === null, "ajuste já resolvido e sem cor não é completado");
  check(completarComAjusteAnterior("A cor do título", ant, "outro-post", agora) === null, "ajuste de outro post não é completado");
  check(completarComAjusteAnterior("A cor do título", { ...ant, em: "2026-11-21T10:00:00Z" }, "p", agora) === null, "ajuste antigo (mais de 20 min) não é completado");
  check(completarComAjusteAnterior("muda o fundo para preto e o título para dourado", ant, "p", agora) === null, "pedido novo e completo não é tratado como resposta curta");

  const vsEmily = PALETTE_PRESETS.find((p) => p.id === "emily-oficial");
  const cores = coresDaMarca({ paleta: vsEmily.paleta, variantesPaleta: vsEmily.variantes });
  check(cores.length >= 3 && cores.every((c) => /^#[0-9A-F]{6}$/.test(c.hex)) && new Set(cores.map((c) => c.hex)).size === cores.length, `cores oficiais da marca sem repetição (${cores.map((c) => c.hex).join(" ")})`);
  for (const fundo of [vsEmily.paleta.fundo, ...vsEmily.variantes.map((v) => v.paleta.fundo)]) {
    const t = corDaMarcaPara("titulo", fundo, cores);
    const x = corDaMarcaPara("textos", fundo, cores);
    check(t && x && t !== fundo.toUpperCase() && contrastRatio(t, fundo) >= 3 && contrastRatio(x, fundo) >= 3 && cores.some((c) => c.hex === t),
      `fundo ${fundo}: título ${t} (${contrastRatio(t, fundo).toFixed(1)}:1) e textos ${x} (${contrastRatio(x, fundo).toFixed(1)}:1) com cores da logo legíveis`);
  }
  check(corDaMarcaPara("titulo", "#141414", cores, [corDaMarcaPara("titulo", "#141414", cores)]) !== corDaMarcaPara("titulo", "#141414", cores), "título já na cor da logo → outra cor oficial (a arte muda de verdade)");
  const aTitulo = acaoCorDaMarca("titulo", "#141414", cores);
  const aTodos = acaoCorDaMarca("todos", "#141414", cores);
  const aSelo = acaoCorDaMarca("destaque", "#141414", cores);
  check(aTitulo.tipo === "cor_texto" && aTitulo.alvo === "titulo" && aTodos.alvo === "todos" && aSelo.tipo === "cor_destaque" && acaoCorDaMarca("fundo", "#141414", cores).tipo === "paleta_marca",
    "ação de cor certa por elemento (título, todos os textos, destaque, fundo → variação da paleta)");
  check(acaoPintaAlvo(aTitulo, "titulo") && !acaoPintaAlvo({ tipo: "cor_texto", alvo: "titulo", cor: "marca" }, "titulo") && acaoPintaAlvo(aTodos, "titulo"), "\"marca\" não conta como cor da logo (só volta ao padrão)");
  // Aplicada de ponta a ponta: a cor da logo chega à arte com contraste e não gera legenda antes da aprovação.
  const comCor = aplicar([aTitulo, aSelo], { ...base, etapa: "arte", corFundo: "#141414" });
  const specCor = applyDesign({ ...dados, corFundo: "#141414", corTitulo: comCor.draft.corTitulo, corDestaque: comCor.draft.corDestaque }, marca);
  check(comCor.draft.corTitulo === aTitulo.cor && contrastRatio(specCor.paleta.titulo, specCor.paleta.fundo) >= 3 && comCor.r.grupos.has("visual") && !comCor.r.grupos.has("legenda") && comCor.draft.legenda === "",
    `cor da logo aplicada no título (${specCor.paleta.titulo} sobre ${specCor.paleta.fundo}) sem mexer na legenda`);
  check(/logo|marca/.test(MSG.qualElementoCor(true)) && /título/.test(MSG.qualElementoCor(true)) && /título/.test(MSG.qualElementoCor(false)), "pedido de cor sem elemento → pergunta onde aplicar (e a resposta curta completa o pedido)");
}

// ---------------------------------------------------------------------------
console.log("▸ primeira arte em 2 opções de estilo");
{
  const { escolhaDeOpcao } = await import("../lib/flow/commands.ts");
  const { estiloAlternativo, temOpcaoAberta, comOpcaoEscolhida } = await import("../lib/flow/context.ts");
  const { brandProfileSchema, DEFAULT_BRAND_PROFILE } = await import("../lib/validations/brand-settings.ts");
  const esc = (t) => JSON.stringify(escolhaDeOpcao(t));
  for (const [t, opcao] of [["1", 1], ["2", 2], ["1️⃣", 1], ["a segunda", 2], ["quero a 2", 2], ["Fico com a primeira!", 1], ["opção 2", 2], ["prefiro a dois", 2], ["a 2 ficou linda", 2]]) {
    const r = escolhaDeOpcao(t);
    check(r?.opcao === opcao && r.resto === "", `"${t}" → escolhe a opção ${opcao} sem ajuste (${esc(t)})`);
  }
  const comAjuste = escolhaDeOpcao("a 2, mas com fundo claro");
  check(comAjuste?.opcao === 2 && /fundo claro/.test(comAjuste.resto), `"a 2, mas com fundo claro" → opção 2 + ajuste "${comAjuste?.resto}"`);
  for (const t of ["2 sessões de design por 100 reais", "um post de cílios pra sexta", "a primeira vez que faço promoção", "muda o título", "aprovado"]) {
    check(escolhaDeOpcao(t) === null, `"${t}" não é escolha de opção`);
  }
  // Estilo da opção 2: o seguinte no rodízio do painel; nada quando o estilo é fixo ou está desligado.
  check(estiloAlternativo("atelier", { layoutPadrao: "auto", layoutsPreferidos: ["atelier", "bloco", "editorial"] }) === "bloco", "opção 2 = o próximo estilo do rodízio do painel");
  check(estiloAlternativo("editorial", { layoutPadrao: "auto", layoutsPreferidos: ["atelier", "bloco", "editorial"] }) === "atelier", "rodízio dá a volta");
  const semRodizio = estiloAlternativo(LAYOUT_STYLES[0], { layoutPadrao: "auto", layoutsPreferidos: null });
  check(semRodizio && semRodizio !== LAYOUT_STYLES[0], `sem rodízio: outro estilo entre todos (${semRodizio})`);
  check(estiloAlternativo("atelier", { layoutPadrao: "atelier" }) === null && estiloAlternativo("atelier", { layoutPadrao: "auto", duasOpcoes: false }) === null &&
    estiloAlternativo("atelier", { layoutPadrao: "auto", layoutsPreferidos: ["atelier"] }) !== "atelier",
    "estilo fixo ou 2 opções desligadas → arte única; rodízio de 1 estilo não repete o mesmo");
  const st = {
    postId: "p", telefone: "5500000000000", mensagens: ["promo"], dados: {}, formato: "feed", fotoUrl: "f", fotoPropria: false, fotoSeed: 0, legenda: "",
    imageUrl: "u1", versao: 1, mensagensProcessadas: [], layoutStyle: "atelier", composicao: 0, etapa: "arte", atualizadoEm: "",
    alternativa: { layoutStyle: "bloco", composicao: 1, imageUrl: "u2", versao: 1 },
  };
  check(temOpcaoAberta(st) && !temOpcaoAberta({ ...st, versao: 2 }) && !temOpcaoAberta({ ...st, etapa: "legenda" }) && !temOpcaoAberta({ ...st, alternativa: undefined }),
    "opção 2 só vale na versão em que foi oferecida, antes da aprovação");
  const dois = comOpcaoEscolhida(st, 2);
  check(dois.layoutStyle === "bloco" && dois.composicao === 1 && dois.imageUrl === "u2" && !dois.alternativa && dois.versao === 1, "escolher a 2 → estilo, composição e imagem da opção 2 viram a arte");
  const um = comOpcaoEscolhida(st, 1);
  check(um.layoutStyle === "atelier" && um.imageUrl === "u1" && !um.alternativa, "escolher a 1 → mantém a arte e descarta a opção 2");
  check(/1 ou 2|\*1\*/.test(MSG.escolhaOpcoes(true)) && /opção 1/.test(MSG.escolhaOpcoes(true)) && MSG.opcaoArte(2, "Bloco de Cor") === "*Opção 2* · estilo Bloco de Cor",
    "mensagens explicam a escolha e para qual opção vai o ajuste");
  check(DEFAULT_BRAND_PROFILE.duasOpcoes === true && brandProfileSchema.shape.duasOpcoes.safeParse(false).success, "painel: 2 opções ligadas por padrão e configuráveis");
}

// ---------------------------------------------------------------------------
console.log("▸ edição real (vídeo): arte citada, foto da cliente, versões, rosa no branco e rodízio");
{
  const ctxMod = await import("../lib/flow/context.ts");
  const { registrarArteEnviada, arteCitada, apontaParaArte, visualDaArte, fotoPropriaConhecida, snapshotDaVersao, resumoComCoresReais, estiloAlternativo } = ctxMod;
  const { refersToOwnPhoto, asksForReference: pedeRef } = await import("../lib/flow/commands.ts");
  const { tituloLegivel } = await import("../lib/design/color.ts");
  const { rodizioSugerido, pickLayoutStyle, ESTILOS_EDITORIAIS } = await import("../lib/design/styles.ts");
  const fotoDela = "https://exemplo/fotos-clientes/5500000000000/selfie.jpg";
  const v1 = { versao: 1, layoutStyle: "luxury", composicao: 0, variantePaleta: 0, formato: "feed", fotoUrl: "https://banco/1.jpg", fotoPropria: false, dados: {}, imageUrl: "u1" };
  const v4 = { ...v1, versao: 4, corFundo: "#FFFFFF", corTitulo: "#F7ACCF", fotoUrl: fotoDela, fotoPropria: true, imageUrl: "u4" };
  let st = {
    postId: "p", telefone: "5500000000000", mensagens: ["promo"], dados: {}, formato: "feed", fotoUrl: "https://banco/2.jpg", fotoPropria: false, fotoSeed: 1, legenda: "",
    imageUrl: "u5", versao: 5, mensagensProcessadas: [], layoutStyle: "editorial", composicao: 1, etapa: "arte", atualizadoEm: "", historico: [v1, v4],
  };
  // (a) a cliente responde CITANDO a arte da opção 1 (Luxury) pedindo a foto dela naquele estilo
  st = registrarArteEnviada({ ...st, ...v1, versao: 1 }, "wamid.OPCAO1", 1);
  st = { ...st, ...{ layoutStyle: "editorial", composicao: 1, versao: 5, imageUrl: "u5", fotoUrl: "https://banco/2.jpg", fotoPropria: false } };
  const citada = arteCitada(st, "wamid.OPCAO1");
  const pedido = "Coloca a minha foto nesse estilo. Só troca pela minha foto";
  check(citada?.versao === 1 && citada.opcao === 1 && citada.snapshot.layoutStyle === "luxury", `wamid da imagem enviada → arte citada (v${citada?.versao}, opção ${citada?.opcao}, ${citada?.snapshot.layoutStyle})`);
  check(arteCitada(st, "wamid.OUTRO") === null && arteCitada(st, undefined) === null, "citação de outra mensagem (ou nenhuma) não aponta arte");
  check(pedeRef(pedido) && refersToOwnPhoto(pedido) && apontaParaArte(pedido),
    "\"coloca a MINHA foto nesse estilo\": fala da própria foto e aponta a arte — o fluxo de referência externa é pulado");
  const vis = visualDaArte(citada.snapshot);
  check(vis.layoutStyle === "luxury" && !("fotoUrl" in vis) && !("dados" in vis), "restaura só o visual da arte citada (estilo/paleta/cores), sem trocar foto nem textos");
  // (b) "usa a minha foto" sem ultimaFoto: a foto dela de uma versão anterior do post
  check(fotoPropriaConhecida(st, null) === fotoDela, "\"usa a minha foto\" reaproveita a foto dela do histórico do post (não pede de novo)");
  check(fotoPropriaConhecida(st, "https://exemplo/ultima.jpg") === "https://exemplo/ultima.jpg" && fotoPropriaConhecida({ fotoPropria: false, fotoUrl: "x", historico: [] }, null) === null,
    "a última foto enviada vem primeiro; sem foto nenhuma → null (aí sim pede)");
  // versões: "pega a versão 4"
  check(snapshotDaVersao(st, 4)?.corTitulo === "#F7ACCF" && snapshotDaVersao(st, 5)?.layoutStyle === "editorial" && snapshotDaVersao(st, 9) === null, "snapshot da versão pedida (histórico/atual); versão inexistente = null");
  check(ACOES.some((a) => a.tipo === "voltar_versao") && JSON.stringify(schemaDasAcoes()).includes("voltar_versao"), "ação voltar_versao registrada no schema do interpretador");
  // (c) rosa do primeiro pôster (#F7ACCF) no fundo branco: rosa legível, sem mentir o hex
  const rosa = tituloLegivel("#F7ACCF", "#FFFFFF");
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(rosa.slice(i, i + 2), 16));
  check(contrastRatio(rosa, "#FFFFFF") >= 3.2 && r > b && b > g && r - g > 60, `#F7ACCF no branco → ${rosa} (rosa legível ${contrastRatio(rosa, "#FFFFFF").toFixed(2)}:1, não malva/marrom)`);
  const specRosa = applyDesign({ ...dados, layoutStyle: "minimal", corFundo: "#FFFFFF", corTitulo: "#F7ACCF" }, marca);
  check(specRosa.paleta.titulo === rosa, `motor desenha o título em ${specRosa.paleta.titulo}`);
  const honesto = resumoComCoresReais("fundo #FFFFFF, título em #F7ACCF", [["#F7ACCF", specRosa.paleta.titulo], ["#FFFFFF", "#FFFFFF"]]);
  check(honesto.ajustou && !honesto.resumo.includes("#F7ACCF") && honesto.resumo.includes(rosa) && /legível/.test(MSG.corAjustadaLeitura),
    `mensagem informa a cor REAL ("${honesto.resumo}") e explica o ajuste de leitura`);
  // (d) rodízio sem escolha explícita: sugestão antiga do perfil + estilos novos
  const rod = rodizioSugerido(["luxury", "editorial", "minimal"]);
  check(ESTILOS_EDITORIAIS.every((e) => rod.includes(e)) && rod.includes("luxury") && rodizioSugerido(null) === null && rodizioSugerido([]) === null,
    `sugestão antiga do perfil não prende o rodízio: ${rod.join(", ")}`);
  const sorteados = new Set(Array.from({ length: 40 }, (_, i) => pickLayoutStyle("auto", i, rod)));
  check(ESTILOS_EDITORIAIS.every((e) => sorteados.has(e)), `posts novos passam pelos estilos novos (${[...sorteados].join(", ")})`);
  check(ESTILOS_EDITORIAIS.includes(estiloAlternativo("minimal", { layoutPadrao: "auto", layoutsPreferidos: rod })), "a opção 2 também pode sair num estilo novo");
  check(/revista|off-white/.test(MSG.comoAjustar) && /tipográfico/.test(MSG.comoAjustar) && /bloco de cor/.test(MSG.comoAjustar) && /volta pra anterior/.test(MSG.comoAjustar),
    "✏️ Ajustar mostra os estilos novos e como voltar versão");
}

// ---------------------------------------------------------------------------
console.log("▸ edição enxuta (vídeo 2): formato, texto da arte, mensagem = arte, cor exata, selo/botão, texto, versões");
{
  const cx = await import("../lib/flow/context.ts");
  const { detectFormat } = await import("../lib/design/layouts.ts");
  const { MAX_HISTORICO } = await import("../lib/flow/pipeline.ts").catch(() => ({ MAX_HISTORICO: null }));
  // 1. formato: typos de digitação/áudio; trocar no meio mantém foto, textos e cores
  for (const t of ["Cria um pôster para stores promoção 20", "faz no stori", "manda pro istory", "estories", "pro status", "vertical"]) check(detectFormat(t) === "story", `"${t}" → story`);
  check(detectFormat("post sobre a história do estúdio") === "feed" && detectFormat("post no feed") === "feed", "\"história\" e \"feed\" continuam feed");
  const comCor = { ...base, corTitulo: "#D49FAF", fotoUrl: "https://minha/foto.jpg", fotoPropria: true };
  const st = aplicar([{ tipo: "formato", formato: "story" }], comCor).draft;
  check(st.formato === "story" && st.fotoUrl === comCor.fotoUrl && st.corTitulo === "#D49FAF" && st.dados.texto_destaque === base.dados.texto_destaque, "feed → story mantém foto, textos e cores");
  // 2. texto da arte × legenda
  for (const t of ["Muda o texto, cola outra frase uma mais chamativa menos robótica", "Muda a legenda da arte", "Gera uma outra frase de promoção", "troca a frase da arte"]) {
    check(cx.pedeTextoDaArte(t) && !cx.falaDaLegendaDoPost(t), `"${t}" = texto DA ARTE (não a legenda do Instagram)`);
  }
  check(!cx.pedeTextoDaArte("deixa a legenda mais curta") && cx.falaDaLegendaDoPost("deixa a legenda mais curta"), "\"deixa a legenda mais curta\" continua sendo a legenda do post");
  // 3. mensagem = arte: subtítulo criativo não é trocado pelo nome do serviço; resumo usa o spec
  const dadosVol = { ...dados, texto_destaque: "Volume russo em promoção", subtitulo: "Realce seu olhar com volume", servicos: ["extensão de cílios"] };
  check(applyDesign(dadosVol, marca).subtitulo === "Realce seu olhar com volume", "subtítulo criativo de um serviço só fica (antes virava \"Extensão de cílios\")");
  check(applyDesign({ ...dadosVol, subtitulo: "Transforme seu olhar com volume incrível", textoEditado: true }, marca).subtitulo === "Transforme seu olhar com volume incrível", "texto editado pela cliente nunca é trocado pelo serviço");
  const combo = applyDesign({ ...dadosVol, servicos: ["extensão de cílios", "design de sobrancelhas"], texto_destaque: "Promoção especial" }, marca);
  check(/sobrancelhas/i.test(`${combo.titulo} ${combo.subtitulo}`), `combo de 2 serviços continua aparecendo na arte (${combo.subtitulo})`);
  const resumo = cx.resumoDoTextoReal('título "Volume russo com desconto especial" e subtítulo "Transforme seu olhar com volume incrível!"', { titulo: "VOLUME RUSSO COM DESCONTO ESPECIAL", subtitulo: "Transforme seu olhar com volume incrível" });
  check(resumo.includes('subtítulo "Transforme seu olhar com volume incrível"') && resumo.includes('título "Volume russo com desconto especial"') && !resumo.includes("!\""), `mensagem anuncia o texto desenhado: ${resumo}`);
  const editado = aplicar([{ tipo: "texto_arte", titulo: "", subtitulo: "Seu olhar com volume de verdade", itens: "" }]).draft;
  check(editado.textoEditado === true, "texto_arte marca o texto como editado pela cliente");
  // 4. "cor da fonte do texto" = todos; hex explícito respeitado com aviso curto
  check(cx.alvoCitado("A cor da fonte do texto coloca um rosa mais claro um #D49FAF") === "todos" && cx.alvoCitado("a cor do texto") === "todos" && cx.alvoCitado("a cor do subtítulo") === "textos", "\"cor da fonte do texto\" → título + textos; \"subtítulo\" → só textos");
  const pedidoHex = "A cor da fonte do texto coloca um rosa mais claro um #D49FAF";
  const exatas = cx.coresExatasApos([], [{ tipo: "cor_texto", alvo: "todos", cor: "#D49FAF" }], pedidoHex);
  check(cx.corEscolhidaExata(pedidoHex) && exatas.includes("titulo") && exatas.includes("texto"), "hex dito pela cliente = cor exata em título e textos");
  check(cx.coresExatasApos(["titulo"], [{ tipo: "cor_texto", alvo: "titulo", cor: "marca" }], "volta o título pra cor da marca").length === 0, "\"volta pra cor da marca\" tira a cor exata");
  const specExata = applyDesign({ ...dados, layoutStyle: "minimal", corFundo: "#FFFFFF", corTitulo: "#D49FAF", corTexto: "#D49FAF", coresExatas: exatas }, marca);
  check(specExata.paleta.titulo === "#D49FAF" && specExata.paleta.texto === "#D49FAF", `#D49FAF desenhado como ela pediu (antes virava #755760)`);
  const aviso = cx.avisoCorSuave(specExata);
  check(aviso && /exatamente a cor/.test(aviso) && aviso.length < 200, `aviso curto de leitura suave: "${aviso}"`);
  check(cx.pedidoCompletoDeCor("Muda a cor do fundo") && cx.completarComAjusteAnterior("Muda a cor do fundo", { postId: "p", pedido: pedidoHex, em: new Date().toISOString(), pendente: false }, "p") === null,
    "\"Muda a cor do fundo\" é pedido novo (não vira o #D49FAF do pedido anterior no fundo)");
  check(cx.completarComAjusteAnterior("A cor do título", { postId: "p", pedido: "usa as cores da logo", em: new Date().toISOString(), pendente: true }, "p") !== null, "resposta curta de verdade (\"A cor do título\") continua completando o pedido");
  // 6. selo/botão e tamanho do texto; histórico deslizante sem trava na v12
  const sem = aplicar([{ tipo: "mostrar_elemento", elemento: "selo", visivel: false }, { tipo: "mostrar_elemento", elemento: "botao", visivel: false }]).draft;
  const specSem = applyDesign({ ...dados, selo: "R$ 120", ocultar: sem.ocultar }, marca);
  check(specSem.badge === null && specSem.cta === "" && sem.ocultar.length === 2, "\"tira o selo\" e \"tira o botão\" escondem os dois");
  check(!aplicar([{ tipo: "mostrar_elemento", elemento: "selo", visivel: true }], sem).draft.ocultar.includes("selo"), "\"volta o selo\" mostra de novo");
  const maior = aplicar([{ tipo: "tamanho_texto", direcao: "maior", alvo: "texto" }]).draft;
  const maior2 = aplicar([{ tipo: "tamanho_texto", direcao: "maior", alvo: "texto" }], maior).draft;
  const menor = aplicar([{ tipo: "tamanho_texto", direcao: "menor", alvo: "texto" }]).draft;
  check(maior.escalaTexto === 1.1 && maior2.escalaTexto === 1.2 && menor.escalaTexto === 0.9 && applyDesign({ ...dados, escalaTexto: 9 }, marca).escalaTexto === 1.25, "aumenta/diminui o texto em passos de 10% (limite 0.8–1.25)");
  check(ACOES.some((a) => a.tipo === "mostrar_elemento") && ACOES.some((a) => a.tipo === "tamanho_texto"), "ações enxutas no schema do interpretador");
  if (MAX_HISTORICO !== null) check(MAX_HISTORICO === 15, "histórico deslizante de 15 versões (sem trava na v12)");
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
console.log("▸ os 5 nichos do produto (beleza, estética e barbearia)");
{
  const { NICHE_CATEGORIES, NICHO_FALLBACK, NICHE_PHOTO_POOLS, isNicheCategory, categoryFromNiche } = await import("../lib/images/niche-photos.ts");
  const { NICHE_INFO } = await import("../lib/brand/niches.ts");
  const { NICHE_TAGLINES, NICHE_CTA: CTA_N, NICHE_CTA_VARIANTES: VAR_N, NICHE_FRASES_APOIO, CTAS_PADRAO, terminaSolto: solto } = await import("../lib/design/copy.ts");
  const { NICHE_PALETTES, resolveCategory } = await import("../lib/design/palettes.ts");
  const { MAX_CTA: MAXC, ctaText: cta } = await import("../lib/design/engine.ts");
  const { brandProfileSchema, DEFAULT_BRAND_PROFILE } = await import("../lib/validations/brand-settings.ts");
  const cinco = ["estetica_facial", "beleza_cilios_maquiagem", "unhas_manicure", "cabeleireiro_salao", "barbearia"];
  check(NICHE_CATEGORIES.length === 5 && cinco.every((c) => NICHE_CATEGORIES.includes(c)), `catálogo focado: ${NICHE_CATEGORIES.map((c) => NICHE_INFO[c].nome).join(", ")}`);
  check(NICHE_INFO.beleza_cilios_maquiagem.nome === "Cílios e Sobrancelhas" && NICHE_INFO.unhas_manicure.nome === "Unhas / Nail Designer" && NICHE_INFO.cabeleireiro_salao.nome === "Salão de Beleza",
    "nomes do painel: Estética · Cílios e Sobrancelhas · Unhas / Nail Designer · Salão de Beleza · Barbearia");
  const mapas = { NICHE_INFO, NICHE_TAGLINES, NICHE_CTA: CTA_N, NICHE_CTA_VARIANTES: VAR_N, NICHE_FRASES_APOIO, NICHE_PALETTES, NICHE_PHOTO_POOLS };
  check(Object.values(mapas).every((m) => Object.keys(m).length === 5 && cinco.every((c) => m[c])), "fotos, frases, paletas e CTAs cobrem exatamente os 5 nichos");
  check(cinco.every((c) => NICHE_PHOTO_POOLS[c].length >= 4), `banco de fotos com ≥ 4 fotos por nicho (${cinco.map((c) => NICHE_PHOTO_POOLS[c].length).join("/")})`);
  const sv = NICHE_INFO.beleza_cilios_maquiagem.servicos.join(" ");
  check(/henna/i.test(sv) && /brow lamination/i.test(sv) && /lash lifting/i.test(sv), "Cílios e Sobrancelhas sugere lash lifting, henna e brow lamination");
  const todasCtasN = [...Object.values(VAR_N).flat(), ...CTAS_PADRAO];
  check(todasCtasN.every((c) => c.length <= MAXC && !solto(c) && cta(c) === c), `CTAs curados e do painel ≤ ${MAXC} caracteres e completos (${todasCtasN.length})`);
  check(Object.values(NICHE_FRASES_APOIO).flat().every((f) => f.split(/\s+/).length <= 8 && f.length <= 48 && !/\b(hoje|amanhã|semana|sábado|imperdível)\b/i.test(f)), "frases de apoio curtas, sem data nem clichê");
  const mapa = {
    "lash designer": "beleza_cilios_maquiagem", "henna e brow lamination": "beleza_cilios_maquiagem", "design de sobrancelhas": "beleza_cilios_maquiagem",
    "nail designer": "unhas_manicure", "barbearia do zé": "barbearia", "salão de beleza": "cabeleireiro_salao",
    "estética corporal": "estetica_facial", "limpeza de pele": "estetica_facial",
  };
  const erradas = Object.entries(mapa).filter(([t, c]) => categoryFromNiche(t) !== c);
  check(!erradas.length, `nicho em texto livre → categoria certa ${erradas.length ? JSON.stringify(erradas) : ""}`);
  // Registros antigos (pizzaria, moda…) no banco não quebram nada.
  check(!isNicheCategory("pizzaria") && !isNicheCategory("toString") && categoryFromNiche("pizzaria") === NICHO_FALLBACK && resolveCategory("moda_roupas", "loja de roupas") === NICHO_FALLBACK,
    `nicho antigo cai no fallback seguro (${NICHO_FALLBACK})`);
  let antigo = null;
  try { antigo = applyDesign({ ...dados, nicho: "pizzaria", categoria_imagem: "pizzaria", texto_destaque: "Segunda pizza pela metade" }); } catch (e) { antigo = e; }
  check(antigo && !(antigo instanceof Error) && antigo.categoria === NICHO_FALLBACK && antigo.cta && antigo.subtitulo, "post antigo com categoria fora do catálogo ainda renderiza");
  check(!brandProfileSchema.safeParse({ ...DEFAULT_BRAND_PROFILE, nomeMarca: "Studio", instaName: "studio", nicho: "pizzaria", nichoCategoria: "pizzaria" }).success, "painel não aceita salvar um nicho fora dos 5");
}

console.log("▸ briefing criativo e referências de estilo do painel (DNA da marca)");
{
  const dna = await import("../lib/design/brand-dna.ts");
  const { brandProfileSchema, DEFAULT_BRAND_PROFILE } = await import("../lib/validations/brand-settings.ts");
  const { estiloAlternativo: alt } = await import("../lib/flow/context.ts");
  const base = { ...DEFAULT_BRAND_PROFILE, nomeMarca: "Emily Matos Studio", instaName: "emilymatos.beauty", nicho: "lash designer", nichoCategoria: "beleza_cilios_maquiagem" };
  const ref = (estilo, clima, extra = {}) => ({
    url: "https://x.supabase.co/storage/v1/object/public/referencias-marca/r.jpg",
    analise: { clima, densidadeTexto: "pouco", estilo, composicao: 1, fundo: clima === "claro" ? "#F5EEF0" : "#2A2A30", cores: ["#F7ACCF"], resumo: "delicado e romântico", ...extra },
  });
  check(brandProfileSchema.safeParse({ ...base, tomVoz: "sofisticado", climaVisual: "claro", ctaPadrao: "AGENDE SEU HORÁRIO", preferenciasTexto: "evitar clichês", referencias: [ref("luxury", "claro")] }).success,
    "painel salva tom, clima, botão padrão, preferências e referência");
  check(!brandProfileSchema.safeParse({ ...base, referencias: [1, 2, 3, 4].map(() => ref("luxury", "claro")) }).success, "no máximo 3 referências");
  check(!brandProfileSchema.safeParse({ ...base, ctaPadrao: "CLIQUE AQUI AGORA MESMO" }).success && !brandProfileSchema.safeParse({ ...base, preferenciasTexto: "x".repeat(201) }).success,
    "botão fora da lista e preferência longa são recusados");
  check(dna.briefingParaPrompt({}) === "" && dna.briefingParaPrompt({ tomVoz: "auto" }) === "", "sem briefing = nenhum texto extra no prompt");
  const b = dna.briefingParaPrompt({ nichoCategoria: "beleza_cilios_maquiagem", tomVoz: "acolhedor", preferenciasTexto: "evitar a palavra imperdível", dna: dna.resumirReferencias([ref("luxury", "claro")]) });
  check(/Cílios e Sobrancelhas/.test(b) && /acolhedor/.test(b) && /imperdível/.test(b) && /POUCO texto/.test(b) && /delicado e romântico/.test(b) && /robóticas/.test(b),
    "briefing leva nicho, tom, preferências, densidade e clima das referências ao GPT");
  const r2 = dna.resumirReferencias([ref("luxury", "claro"), ref("atelier", "claro", { densidadeTexto: "medio" }), ref("luxury", "escuro")]);
  check(r2.estilos[0] === "luxury" && r2.estilos[1] === "atelier" && r2.clima === "claro" && r2.composicoes.luxury === 1, `referências → estilos ${r2.estilos.join(" > ")}, clima ${r2.clima}`);
  const r1 = dna.resumirReferencias([ref("tipografico", "escuro")]);
  check(r1.estilos.length === 2 && r1.estilos[1] === "bloco", "uma referência só: o estilo irmão garante a opção 2");
  check(dna.resumirReferencias([{ url: "https://x/y.jpg", analise: { estilo: "inventado" } }]) === null && dna.resumirReferencias([]) === null, "análise inválida/antiga é ignorada");
  check(dna.rodizioDaMarca(["minimal"], r2, null).join() === "minimal" && dna.rodizioDaMarca([], r2, ["editorial"]).join() === "luxury,atelier" && dna.rodizioDaMarca([], null, ["editorial"]).join() === "editorial",
    "rodízio: painel > referências > análise do perfil");
  check(alt("luxury", { layoutPadrao: "auto", layoutsPreferidos: r2.estilos }) === "atelier", "opção 2 usa o 2º estilo das referências");
  const vs = PALETTE_PRESETS.find((p) => p.id === "emily-oficial").variantes;
  const tom = (i) => (vs[i].tom === "escuro" ? "escuro" : "claro");
  const vc = dna.variantesIniciais(vs, "claro", undefined, null);
  const ve = dna.variantesIniciais(vs, "escuro", 0, null);
  check(tom(vc.opcao1) === "claro" && tom(vc.opcao2) === "claro" && vc.opcao1 !== vc.opcao2, `"Mais claro": opções 1 e 2 em fundos claros (${vs[vc.opcao1].nome} / ${vs[vc.opcao2].nome})`);
  check(tom(ve.opcao1) === "escuro" && tom(ve.opcao2) === "escuro" && ve.opcao1 !== ve.opcao2, `"Mais escuro": opções 1 e 2 em fundos escuros (${vs[ve.opcao1].nome} / ${vs[ve.opcao2].nome})`);
  const va = dna.variantesIniciais(vs, "alternar", undefined, r2);
  check(tom(va.opcao1) === "claro" && tom(va.opcao2) === "escuro", `"Alternar" + referências claras: opção 1 clara (${vs[va.opcao1].nome}), opção 2 escura (${vs[va.opcao2].nome})`);
  const seq = [undefined, 0, 1, 2].map((a) => dna.variantesIniciais(vs, "alternar", a, null));
  check(seq.every((v) => tom(v.opcao1) !== tom(v.opcao2)) && new Set(seq.map((v) => v.opcao1)).size === 4, "\"Alternar\" sem referências: cada post usa a variação seguinte e a opção 2 mostra o outro clima");
  check(dna.variantesIniciais(null, "claro", 2, r2).opcao1 === undefined, "paleta editada à mão (sem variações) não muda");
  const a1 = dna.analiseDaReferencia({ fundo: "#f4eef0", cores: ["#F7ACCF"], luz: 0.82 }, null);
  const a2 = dna.analiseDaReferencia({ fundo: "#22252A", cores: [], luz: 0.2 }, { estilo: "magazine", composicao: 7, densidadeTexto: "muito", resumo: "escuro e marcante" });
  check(a1.clima === "claro" && a1.estilo === "atelier" && a1.fundo === "#F4EEF0" && a2.clima === "escuro" && a2.estilo === "magazine" && a2.composicao === 1,
    "análise da referência: clima pela luz, estilo pela visão (sem visão = pelo clima), composição limitada ao estilo");
  check(/Magazine Split · fundo escuro · bastante texto/.test(dna.descreverAnalise(a2)), `resumo da análise no painel ("${dna.descreverAnalise(a2)}")`);
  // Botão padrão do painel: vale na primeira arte, mas o pedido da cliente vence.
  check(applyDesign({ ...dados, variacao: 3 }, { ctaPadrao: "RESERVE SUA VAGA" }).cta === "RESERVE SUA VAGA" && applyDesign({ ...dados, cta: "chama no direct" }, { ctaPadrao: "RESERVE SUA VAGA" }).cta === "CHAMA NO DIRECT",
    "botão padrão do painel na 1ª arte; pedido da cliente vence");
}

{
  console.log("▸ legenda fiel: dia de postar, voz em 1ª pessoa e hashtags do post");
  const cap = await import("../lib/design/caption.ts");
  const dnaV = await import("../lib/design/brand-dna.ts");
  const legDia = "Pele renovada e com viço.\n\nNa segunda-feira a agenda abre cedo. Te espero aqui no meu estúdio!";
  check(cap.diaDePostarNaLegenda(legDia, "segunda-feira", "20% off na limpeza de pele") === "segunda", "legenda que cita o dia de postar é barrada");
  check(cap.diaDePostarNaLegenda(legDia, "segunda-feira", "limpeza de pele 20% off só na segunda") === null, "dia que é condição da oferta continua valendo");
  check(cap.diaDePostarNaLegenda("Amanhã tem horário livre pra você.", "segunda-feira", "limpeza de pele") === "amanha", '"amanhã" também fica fora quando há dia de postar');
  const semDia = cap.semDiaDePostar(legDia, "segunda-feira", "20% off na limpeza de pele");
  check(!/segunda/i.test(semDia) && /Te espero aqui no meu estúdio/.test(semDia) && /Pele renovada/.test(semDia), `rede de segurança tira só a frase do dia ("${semDia.replace(/\n+/g, " / ")}")`);
  check(cap.diaDePostarNaLegenda(legDia, null, "") === null, "sem dia de postar, nada a barrar");

  const voz = dnaV.vozDaLegendaPrompt("primeira_singular", "Emily Matos Studio");
  check(/SINGULAR/.test(voz) && /No Emily Matos Studio, usamos/.test(voz) && /NUNCA/.test(voz), "voz padrão: 1ª pessoa do singular, proibido falar da marca em 3ª pessoa");
  check(/PLURAL/.test(dnaV.vozDaLegendaPrompt("primeira_plural", "X")) && /1ª pessoa/.test(dnaV.vozDaLegendaPrompt("automatico", "X")) && /SINGULAR/.test(dnaV.vozDaLegendaPrompt(undefined, null)),
    "nós / automático (sempre 1ª pessoa) / ausente = eu");
  check(cap.marcaEmTerceiraPessoa("No Emily Matos Studio, usamos técnicas modernas.", "Emily Matos Studio") && cap.marcaEmTerceiraPessoa("A Emily Matos cuida de cada detalhe.", "Emily Matos Studio"),
    "marca falada em 3ª pessoa é detectada");
  check(!cap.marcaEmTerceiraPessoa("Aqui no meu estúdio eu cuido de cada detalhe.", "Emily Matos Studio"), "1ª pessoa passa");
  check(cap.clichesNaLegenda("Dê o primeiro passo para a transformação que você merece!").length >= 2, "clichê robótico (primeiro passo / transformação que você merece) proibido");
  const legNos = buildInstagramCaption(specBase, { legenda: "Pele leve e luminosa.\n\nUm cuidado feito com calma.", hashtags: [] }, { pessoa: "primeira_plural" });
  check(!/\bme cham|\bme manda|eu te passo/i.test(legNos), "chamada final na voz de \"nós\" quando a pessoa é plural");

  const legLimpeza = buildInstagramCaption(
    { ...specBase, titulo: "LIMPEZA DE PELE" },
    { legenda: "Pele leve e respirando de novo.\n\nLimpeza de pele com extração cuidadosa.", hashtags: ["limpezadepele", "cursosdeestetica", "cursodeestetica", "microagulhamento", "peelingquimico", "peledelicada", "skincare"], texto_destaque: "Limpeza de pele", servicos: ["Limpeza de pele"] },
  );
  const tagsL = legLimpeza.split("\n\n").pop();
  check(!/curso/.test(tagsL), `post de atendimento sem hashtag de curso (${tagsL})`);
  check(/#limpezadepele/.test(tagsL) && !/#microagulhamento|#peelingquimico/.test(tagsL) && /#skincare/.test(tagsL), "hashtags só do serviço do post e do nicho (sem o catálogo inteiro)");
  const tagsC = buildInstagramCaption(specBase, { legenda: "Turma nova do curso de extensão de cílios.\n\nVagas limitadas.", hashtags: ["cursodecilios", "lashdesigner"], texto_destaque: "Curso de cílios" }).split("\n\n").pop();
  check(/#cursodecilios/.test(tagsC), "post de curso mantém a hashtag de curso");

  console.log("▸ cor relativa no último elemento e leitura real sobre o véu do Editorial");
  const ctxMod = await import("../lib/flow/context.ts");
  const paletaAtual = { titulo: "#D49FAF", texto: "#E0E0E0", destaque: "#F7ACCF" };
  const rel = ctxMod.ajusteRelativoDeCor("muda o tom do rosa para um tom mais claro", "titulo", paletaAtual);
  check(rel?.tipo === "cor_texto" && rel.alvo === "titulo" && contrastRatio(rel.cor, "#000000") > contrastRatio("#D49FAF", "#000000"),
    `"um tom mais claro" depois do título → clareia o TÍTULO (${JSON.stringify(rel)})`);
  const relD = ctxMod.ajusteRelativoDeCor("fecha um pouco o tom", "destaque", paletaAtual);
  check(relD?.tipo === "cor_destaque" && contrastRatio(relD.cor, "#FFFFFF") > contrastRatio("#F7ACCF", "#FFFFFF"), "\"fecha o tom\" depois do destaque → escurece o destaque");
  check(ctxMod.ajusteRelativoDeCor("muda o tom do rosa para um tom mais claro", undefined, paletaAtual) === null, "sem elemento pintado antes → fluxo normal (paleta)");
  check(ctxMod.ajusteRelativoDeCor("deixa o fundo mais claro", "titulo", paletaAtual) === null && ctxMod.ajusteRelativoDeCor("deixa a foto mais clara", "titulo", paletaAtual) === null,
    "citou o fundo ou a foto → não mexe no título");
  check(ctxMod.ultimoAlvoCorApos(undefined, [{ tipo: "cor_texto", alvo: "titulo", cor: "#F7ACCF" }]) === "titulo" &&
    ctxMod.ultimoAlvoCorApos("titulo", [{ tipo: "texto_arte", titulo: "x" }]) === "titulo" &&
    ctxMod.ultimoAlvoCorApos("titulo", [{ tipo: "paleta_marca", variante: "claro" }]) === undefined &&
    ctxMod.ultimoAlvoCorApos(undefined, [{ tipo: "cor_destaque", cor: "#A16585" }]) === "destaque",
    "último elemento pintado guardado (texto mantém; paleta zera)");
  const draftRel = { enquadramento: undefined };
  aplicarAcoes([rel], { draft: draftRel, atual: {}, marca: { logoScale: 1 } });
  check(draftRel.corTitulo === rel.cor && draftRel.variantePaleta === undefined, "ajuste relativo muda só a cor do título (a paleta do post fica)");

  const engMod = await import("../lib/design/engine.ts");
  const specEd = { layoutStyle: "editorial", composicao: 0, tema: "claro", paleta: { fundo: "#FAF7F2", titulo: "#F7ACCF", texto: "#F3F3F3", destaque: "#F7ACCF" }, coresExatas: ["titulo"] };
  check(engMod.fundoAtrasDoTexto(specEd) !== "#FAF7F2" && contrastRatio(engMod.fundoAtrasDoTexto(specEd), "#000000") < 2, "Editorial foto inteira: o fundo atrás do texto é o véu escuro");
  check(ctxMod.avisoCorSuave(specEd) === null, "rosa claro sobre o véu escuro do Editorial: sem falso aviso de leitura suave");
  check(Boolean(ctxMod.avisoCorSuave({ ...specEd, composicao: 1 })) && Boolean(ctxMod.avisoCorSuave({ ...specEd, layoutStyle: "minimal" })),
    "rosa claro sobre fundo claro de verdade (coluna lateral / minimal): aviso mantido");

  console.log("▸ foto deitada: girar sempre funciona e a arte oferece girar");
  const giros = {
    "gira a foto": "horario", "coloca a foto em pé": "horario", "vira 90 graus": "horario", "a foto tá deitada": "horario",
    "gira a foto pra esquerda": "anti_horario", "a foto ficou de cabeça pra baixo": "inverter", "endireita a selfie": "horario",
    "muda o texto": null, "vira story": null, "deixa a foto mais clara": null, "troca a foto": null,
  };
  const erradosG = Object.entries(giros).filter(([f, esp]) => ctxMod.pedidoDeGiro(f) !== esp);
  check(!erradosG.length, `pedido de girar detectado (${Object.keys(giros).length} frases)${erradosG.length ? ` — erros: ${erradosG.map(([f]) => `"${f}"=${ctxMod.pedidoDeGiro(f)}`).join(", ")}` : ""}`);
  const dGiro = { enquadramento: undefined };
  aplicarAcoes([{ tipo: "girar_foto", sentido: "horario" }, { tipo: "girar_foto", sentido: "horario" }], { draft: dGiro, atual: {}, marca: { logoScale: 1 } });
  check(dGiro.enquadramento?.rotacao === 180, "duas rotações de 90° somam 180°");
  const photoMod = await import("../lib/render/photo.ts");
  check(photoMod.pareceDeitada({ width: 1600, height: 1200 }) && !photoMod.pareceDeitada({ width: 1600, height: 1200, orientation: 6 }) && !photoMod.pareceDeitada({ width: 1080, height: 1350 }),
    "foto mais larga que alta (sem EXIF que a vire) parece deitada; em pé ou com EXIF não");
  check(/Girar a foto/.test(MSG.fotoDeitada), "mensagem oferece girar com 1 toque");
}

{
  console.log("▸ Memória de Aprovações (aprendizado contínuo do gosto da cliente)");
  const mem = await import("../lib/design/approval-memory.ts");
  const prefs = mem.preferenciasDosPedidos(["reescreve em primeira pessoa", "deixa a legenda mais curta", "coloca o fundo mais claro", "aumenta a logo"]);
  check(["primeira_pessoa", "legenda_curta", "fundo_claro", "logo_maior"].every((p) => prefs.includes(p)) && mem.preferenciasDosPedidos(["muda a cor do título"]).length === 0,
    `preferências explícitas reconhecidas nos pedidos (${prefs.join(", ")})`);
  const estadoAprovado = {
    postId: "p1", mensagens: ["post de limpeza de pele 20% off", "escreve em primeira pessoa"], instrucoesLegenda: [], pedidosLegenda: ["legenda mais curta"],
    variantePaleta: 1, corTitulo: "#f7accf", corFundo: undefined, formato: "feed",
    dados: { texto_destaque: "Limpeza de pele 20% OFF", subtitulo: "Pele leve e renovada", legenda: "Aqui no meu estúdio a limpeza é feita com calma." },
  };
  const ap = mem.aprovacaoDoPost(estadoAprovado, { layoutStyle: "atelier", composicao: 1, tema: "claro", titulo: "LIMPEZA", subtitulo: "x" }, new Date("2026-11-20T12:00:00Z"));
  check(ap.layoutStyle === "atelier" && ap.composicao === 1 && ap.clima === "claro" && ap.variantePaleta === 1 && ap.formato === "feed" &&
    ap.cores.titulo === "#F7ACCF" && !("fundo" in ap.cores) && ap.titulo === "Limpeza de pele 20% OFF" && ap.legenda.startsWith("Aqui no meu estúdio"),
    "aprovação guarda estilo, composição, clima, variação, cores mantidas, formato, título, subtítulo e legenda");
  check(ap.preferencias.includes("primeira_pessoa") && ap.preferencias.includes("legenda_curta") && !mem.aprovacaoDoPost({ ...estadoAprovado, mensagens: ["escreve em primeira pessoa"], pedidosLegenda: [] }, { layoutStyle: "atelier", composicao: 0, tema: "claro", titulo: "", subtitulo: "" }).preferencias.length,
    "preferências vêm dos ajustes ANTES de aprovar (o pedido original do post não conta)");

  let lista = [];
  for (let i = 0; i < 25; i++) lista = mem.registrarNaMemoria(lista, { ...ap, postId: `p${i}`, em: new Date(2026, 10, i + 1).toISOString() });
  check(lista.length === mem.MAX_APROVACOES && lista[0].postId === "p5" && lista.at(-1).postId === "p24", "janela deslizante das últimas 20 aprovações");
  const relista = mem.registrarNaMemoria(lista, { ...ap, postId: "p24", titulo: "Reaprovado" });
  check(relista.length === 20 && relista.at(-1).titulo === "Reaprovado" && relista.filter((a) => a.postId === "p24").length === 1, "o mesmo post aprovado de novo substitui o registro");
  check(mem.aprovacaoValida({ layoutStyle: "inexistente", clima: "claro" }) === null && mem.aprovacaoValida({ ...ap, cores: { titulo: "rosa" } }).cores.titulo === undefined, "registro inválido descartado na leitura");

  const base = (estilo, clima, extra = {}) => ({ ...ap, layoutStyle: estilo, clima, preferencias: [], cores: {}, ...extra });
  const aps = [
    base("editorial", "escuro", { legenda: "Legenda antiga demais para entrar nos exemplos." }),
    base("atelier", "claro", { composicao: 2, preferencias: ["legenda_curta"], cores: { titulo: "#F7ACCF" } }),
    base("atelier", "claro", { composicao: 2, preferencias: ["legenda_curta", "primeira_pessoa"], cores: { titulo: "#F7ACCF" } }),
    base("minimal", "claro", { legenda: "Aqui no meu estúdio cada fio é aplicado com calma e atenção.", titulo: "Cílios fio a fio" }),
  ];
  const m = mem.resumirMemoria(aps);
  check(m.total === 4 && m.estilos[0].estilo === "atelier" && m.estilos[0].n === 2 && m.composicoes.atelier === 2, `estilo e composição mais aprovados (${m.estilos.map((e) => `${e.estilo}:${e.n}`).join(", ")})`);
  check(m.clima === "claro" && mem.resumirMemoria([base("atelier", "claro"), base("bloco", "escuro")]).clima === null, "clima preferido só com maioria clara (≥ 60%)");
  check(m.preferencias.some((p) => p.tag === "legenda_curta" && p.n === 2) && m.preferencias.some((p) => p.tag === "primeira_pessoa") && m.coresRecorrentes.titulo === "#F7ACCF",
    "preferências recorrentes (2+), 1ª pessoa vale de primeira, cor que ela mantém");
  check(m.exemplosLegenda.length === 3 && m.exemplosLegenda[0].startsWith("Aqui no meu estúdio cada fio") && m.exemplosTexto[0].titulo === "Cílios fio a fio", "2–3 últimos textos/legendas aprovados como exemplos de voz (mais recente primeiro)");
  check(mem.resumirMemoria([]) === null && mem.resumirMemoria(null) === null, "sem aprovações = sem memória");
  check(!mem.aprovacaoConta("5500000000000") && mem.aprovacaoConta("5573999990123"), "aprovação do telefone de teste nunca entra na memória da marca");

  check(mem.estiloDaMemoria(m, null, null) === "atelier" && mem.estiloDaMemoria(m, ["minimal", "editorial"], null) === "minimal", "opção 1 = estilo mais aprovado dentro do rodízio da marca");
  check(mem.estiloDaMemoria(m, null, "atelier") === "editorial" || mem.estiloDaMemoria(m, null, "atelier") === "minimal", "não repete o estilo do post anterior se há outro aprovado");
  check(mem.estiloDaMemoria(mem.resumirMemoria([aps[1]]), null, null) === null, "memória curta (1 aprovação) ainda não decide a opção 1");
  const prompt = mem.memoriaParaPrompt(m);
  check(/pedido de agora sempre vence/.test(prompt) && /legendas curtas/.test(prompt) && /Cílios fio a fio/.test(prompt) && mem.memoriaParaPrompt(null) === "", "contexto da memória para o GPT (sem engessar: o pedido vence)");
  const linhas = mem.descreverMemoria(m);
  check(linhas.length >= 4 && /Atelier/.test(linhas[0]) && linhas.some((l) => /claros/.test(l)) && linhas.some((l) => /Legendas mais curtas/.test(l)), `resumo para o painel (${linhas.length} linhas)`);

  // Opção 1 × opção 2: a memória escolhe o clima da opção 1; a opção 2 mostra o outro clima (variedade).
  const dnaM = await import("../lib/design/brand-dna.ts");
  const vsM = PALETTE_PRESETS.find((p) => p.variantes?.length)?.variantes;
  if (vsM) {
    const dnaClaro = { estilos: [], composicoes: {}, clima: "claro", densidade: "medio", fundo: null, resumos: [] };
    const v = dnaM.variantesIniciais(vsM, "alternar", undefined, dnaClaro);
    const tomM = (i) => (vsM[i].tom === "escuro" ? "escuro" : "claro");
    check(tomM(v.opcao1) === "claro" && tomM(v.opcao2) === "escuro", "clima aprendido (claro) na opção 1; opção 2 segue variando (escuro)");
  }
}

{
  console.log("▸ campanhas sazonais, foto sem legenda + \"usa essa foto\", rosa no Editorial, foto deitada nas opções, foto da outra opção, close na faixa panorâmica");
  const saz = await import("../lib/design/seasonal.ts");
  const ctxS = await import("../lib/flow/context.ts");
  const memS = await import("../lib/design/approval-memory.ts");
  const { removerDatasForaDaOferta } = await import("../lib/design/copy.ts");
  const { janelaDaMensagem, JANELAS_LOTE } = await import("../lib/flow/batcher.ts");

  // (1) datas comemorativas: reconhecidas, nunca "dia de postar", paleta da data na arte
  check(saz.dataComemorativaCitada("campanha de promoção de Natal") === "natal" && saz.dataComemorativaCitada("promoção para o Natal") === "natal" &&
    saz.dataComemorativaCitada("post pro Dia das Mães") === "maes" && saz.dataComemorativaCitada("Black Friday de unhas") === "black_friday" &&
    saz.dataComemorativaCitada("Outubro Rosa") === "outubro_rosa" && saz.dataComemorativaCitada("cuidados no pré-natal") === null,
    "datas comemorativas reconhecidas (Natal, Dia das Mães, Black Friday, Outubro Rosa; \"pré-natal\" não é Natal)");
  const fracas = saz.DATAS_COMEMORATIVAS_IDS.filter((id) => {
    const p = saz.DATAS_COMEMORATIVAS[id].paleta;
    return ["titulo", "destaque", "texto"].some((k) => contrastRatio(p[k], p.fundo) < 4.5) || contrastRatio(p.fundo, p.destaque) < 4.5;
  });
  check(saz.DATAS_COMEMORATIVAS_IDS.length === 13 && !fracas.length, `13 paletas sazonais com contraste ≥ 4.5:1 (texto, título, destaque e botão)${fracas.length ? ` — fracas: ${fracas.join(", ")}` : ""}`);
  const stNatal = { dados: { quando_postar: "Natal" }, mensagens: ["faz uma campanha de promoção para o Natal de cílios fio a fio"] };
  check(ctxS.diaDePostarDo(stNatal) === null && ctxS.diaDePostarDo({ dados: { quando_postar: "segunda-feira" }, mensagens: ["x"] }) === "segunda-feira",
    "\"para o Natal\" não vira dia de postar (mesmo se o GPT puser em quando_postar); \"segunda-feira\" continua");
  check(/natal/i.test(removerDatasForaDaOferta("Natal com cílios perfeitos", "campanha para o Natal", "Natal")), "o motor nunca tira \"Natal\" do título como se fosse data solta");
  const specNatal = applyDesign({
    ...dados, layoutStyle: "minimal", texto_destaque: "Natal com cílios perfeitos", subtitulo: "Olhar pronto para as festas",
    mensagem_original: "faz uma campanha de promoção para o Natal de cílios fio a fio", diaDePostar: "Natal", sazonal: { id: "natal", modo: "tema" },
  }, marca);
  check(/NATAL/.test(specNatal.titulo) && specNatal.paleta.fundo === saz.DATAS_COMEMORATIVAS.natal.paleta.fundo && specNatal.variante === null,
    `campanha de Natal: "Natal" fica no título (${specNatal.titulo}) e a paleta é a natalina (${specNatal.paleta.fundo})`);
  const specSemData = applyDesign({ ...dados, layoutStyle: "minimal", texto_destaque: "Cílios fio a fio", subtitulo: "Olhar leve", mensagem_original: "promoção de Natal de cílios" }, marca);
  check(/natal/i.test(specSemData.subtitulo), `título sem a data: o subtítulo ganha a chamada da campanha ("${specSemData.subtitulo}")`);
  const brandEmily = { ...marca, paleta: { fundo: "#373F47", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" } };
  const specEq = applyDesign({ ...dados, layoutStyle: "minimal", sazonal: { id: "natal", modo: "equilibrio" } }, brandEmily);
  check(specEq.paleta.fundo === "#373F47" && specEq.paleta.titulo !== "#F7ACCF" && contrastRatio(specEq.paleta.titulo, specEq.paleta.fundo) >= 3.2,
    `opção 2 equilibra: fundo da marca (${specEq.paleta.fundo}) com o acento natalino (${specEq.paleta.titulo})`);

  // (2) edição: "tema natalino", "usa as cores de Natal" → "pode mudar tudo", "volta para as cores da marca"
  check(saz.pedidoSazonal("Tema natalino")?.id === "natal" && saz.pedidoSazonal("Usa as cores de Natal")?.id === "natal" && saz.soPedidoSazonal("Usa as cores de Natal"),
    "\"tema natalino\" / \"usa as cores de Natal\" = paleta natalina inteira (sem perguntar em qual parte)");
  check(saz.pedidoSazonal("Pode mudar tudo", ["Usa as cores de Natal"])?.id === "natal" && saz.pedidoSazonal("Pode mudar tudo", ["aumenta a logo"]) === null,
    "\"pode mudar tudo\" depois de falar das cores de Natal aplica o tema; sem esse contexto, não");
  check(saz.pedidoSazonal("volta para as cores da marca", [], { id: "natal", modo: "tema" })?.tipo === "voltar_marca" && saz.pedidoSazonal("volta para as cores da marca") === null &&
    saz.pedidoSazonal("muda a cor do título para rosa") === null,
    "\"volta para as cores da marca\" tira o tema; pedido de cor comum não vira tema");
  check(saz.pedidoSazonal("faz um post de natal de lash lifting nesse estilo, pegando o formato, sem fundir as duas imagens") === null,
    "\"faz um post de Natal nesse estilo\" (referência / post novo) não vira ajuste do tema da arte atual");
  const { draft: dSaz } = aplicar([], { ...base, sazonal: { id: "natal", modo: "tema" } });
  const altEscolhida = ctxS.comOpcaoEscolhida({ ...base, versao: 1, alternativa: { layoutStyle: "minimal", composicao: 1, imageUrl: "u2", variantePaleta: 3, sazonal: { id: "natal", modo: "equilibrio" }, versao: 1 } }, 2);
  check(dSaz.sazonal?.id === "natal" && ctxS.entradaDeDesign({ ...base, sazonal: { id: "natal", modo: "tema" } }, 0).sazonal?.id === "natal" &&
    altEscolhida.variantePaleta === 3 && altEscolhida.sazonal?.modo === "equilibrio",
    "tema vai para o motor; escolher a opção 2 mantém a variação e o equilíbrio dela nas próximas versões");

  // (3) Memória de Aprovações blindada: cores sazonais não viram gosto permanente
  const apNatal = memS.aprovacaoDoPost(
    { postId: "n1", mensagens: ["campanha de Natal", "usa as cores de Natal"], variantePaleta: 2, corTitulo: "#E6CC94", formato: "feed", dados: { texto_destaque: "Natal" }, sazonal: { id: "natal", modo: "tema" } },
    { layoutStyle: "editorial", composicao: 0, tema: "escuro", titulo: "NATAL", subtitulo: "" },
  );
  check(apNatal.sazonal === "natal" && !Object.keys(apNatal.cores).length && apNatal.variantePaleta === undefined && apNatal.layoutStyle === "editorial",
    "aprovação de campanha guarda estilo e texto, mas não as cores nem a variação da data");
  const baseAp = (extra) => ({ ...apNatal, sazonal: undefined, clima: "claro", cores: {}, ...extra });
  const mNatal = memS.resumirMemoria([
    { ...apNatal, cores: { titulo: "#E6CC94" } }, { ...apNatal, postId: "n2", cores: { titulo: "#E6CC94" } }, { ...apNatal, postId: "n3" },
    baseAp({ postId: "m1" }), baseAp({ postId: "m2" }),
  ]);
  check(mNatal.clima === "claro" && !mNatal.coresRecorrentes.titulo && memS.aprovacaoValida({ ...apNatal }).sazonal === "natal",
    `3 posts de Natal (escuros) + 2 da marca (claros): clima aprendido = ${mNatal.clima}, sem o dourado natalino nas cores recorrentes`);

  // (4) foto sem legenda + "Usa essa foto": mesmo lote; e a rede de segurança depois do lote
  check(janelaDaMensagem({ type: "image" }).janelaMs === JANELAS_LOTE.fotoSemLegenda && JANELAS_LOTE.fotoSemLegenda >= 5000 && JANELAS_LOTE.fotoSemLegenda <= 6000 &&
    janelaDaMensagem({ type: "image", image: { caption: "usa no post" } }).janelaMs === JANELAS_LOTE.texto && janelaDaMensagem({ type: "text" }).janelaMs === JANELAS_LOTE.texto,
    `foto sem legenda espera ${JANELAS_LOTE.fotoSemLegenda / 1000}s pelo texto/áudio; foto com legenda e texto seguem a janela curta`);
  const lotesFoto = [];
  const bF = createBatcher(async (_k, itens) => { lotesFoto.push(itens); }, { janelaMs: 40, maxEsperaMs: 100 });
  const pF = bF.adicionar("tel", "[foto]", 150, 300); // foto sem legenda: janela proporcionalmente maior
  await new Promise((r) => setTimeout(r, 90)); // a cliente digita "Usa essa foto" depois que a janela de texto já teria fechado
  const pT = bF.adicionar("tel", "Usa essa foto");
  await Promise.all([pF, pT]);
  check(lotesFoto.length === 1 && lotesFoto[0].join("+") === "[foto]+Usa essa foto", "foto + \"Usa essa foto\" digitado logo depois = um turno só");
  check(ctxS.pedidoDeUsarEssaFoto("Usa essa foto")?.resto === "" && ctxS.pedidoDeUsarEssaFoto("usa essa foto e muda o estilo")?.resto === "muda o estilo" &&
    ctxS.pedidoDeUsarEssaFoto("coloca essa foto, por favor")?.resto === "" && ctxS.pedidoDeUsarEssaFoto("usa a foto da opção 2") === null && ctxS.pedidoDeUsarEssaFoto("aumenta a logo") === null,
    "\"usa essa foto\" reconhecido; o resto do pedido (\"muda o estilo\") segue sozinho");
  const agora = Date.parse("2026-11-22T12:00:00Z");
  const stFoto = { fotoPropria: true, fotoUrl: "https://x/nova.jpg" };
  check(ctxS.fotoRecenteJaNaArte(stFoto, { url: "https://x/nova.jpg", em: "2026-11-22T11:59:10Z" }, agora) &&
    !ctxS.fotoRecenteJaNaArte(stFoto, { url: "https://x/nova.jpg", em: "2026-11-22T11:50:00Z" }, agora) &&
    !ctxS.fotoRecenteJaNaArte({ ...stFoto, fotoUrl: "https://x/velha.jpg" }, { url: "https://x/nova.jpg", em: "2026-11-22T11:59:10Z" }, agora),
    "rede de segurança: a foto recém-enviada (< 2 min) já está na arte → só confirma (nunca \"não entendi\")");
  check(/já está aplicada na versão 3/.test(MSG.fotoJaAplicada(3)) && !/não entendi/i.test(MSG.fotoJaAplicada(3)), `confirmação curta: "${MSG.fotoJaAplicada(3)}"`);

  // (5) rosa suave no Editorial Full-Bleed: medido contra o véu escuro, sem escurecer à toa
  const rosaSuave = "#F4B6C8";
  const edRosa = applyDesign({ ...dados, layoutStyle: "editorial", composicao: 0, corFundo: "#F6E3E8", corTitulo: rosaSuave }, marca);
  const minRosa = applyDesign({ ...dados, layoutStyle: "minimal", corFundo: "#F6E3E8", corTitulo: rosaSuave }, marca);
  check(edRosa.paleta.titulo === rosaSuave && minRosa.paleta.titulo !== rosaSuave,
    `Editorial (texto sobre o véu escuro): rosa suave fica ${edRosa.paleta.titulo}; no Minimal (fundo claro de verdade) fecha para ${minRosa.paleta.titulo}`);
  const corRealEd = ctxS.resumoComCoresReais("título em #F4B6C8", [[rosaSuave, edRosa.paleta.titulo]]);
  check(!corRealEd.ajustou, "sem o aviso \"Fechei um pouco o tom\" no Editorial Full-Bleed");

  // (6) foto deitada nas 2 opções: lembrete no texto (os 3 botões já estão ocupados)
  check(ctxS.fotoDeitadaPendente({ fotoPropria: true, fotoUrl: "f1" }, ["f1"]) && !ctxS.fotoDeitadaPendente({ fotoPropria: true, fotoUrl: "f1", enquadramento: { zoom: 1, rotacao: 90 } }, ["f1"]) &&
    !ctxS.fotoDeitadaPendente({ fotoPropria: false, fotoUrl: "f1" }, ["f1"]) && /a 1 e gira a foto/.test(MSG.fotoDeitadaOpcoes),
    "foto deitada (ainda não girada) nas 2 opções → lembrete \"diga a 1 e gira a foto\"");

  // (7) "usa a foto da opção 2 na opção 1": nunca sorteia foto do banco
  check(JSON.stringify(ctxS.pedidoFotoDaOutraOpcao("usa a imagem da opção 2 na opção 1")) === '{"de":2,"para":1}' &&
    JSON.stringify(ctxS.pedidoFotoDaOutraOpcao("coloca a foto da primeira na segunda")) === '{"de":1,"para":2}' &&
    ctxS.pedidoFotoDaOutraOpcao("usa essa foto") === null && ctxS.pedidoFotoDaOutraOpcao("muda a foto") === null,
    "pedido de foto da outra opção reconhecido (de → para)");
  const stOp = { ...base, fotoUrl: "https://x/dela.jpg", fotoPropria: true, fotoSeed: 4, versao: 1, enquadramento: { zoom: 1, x: null, y: null },
    alternativa: { layoutStyle: "tipografico", composicao: 0, imageUrl: "u2", enquadramento: { zoom: 1.15, x: null, y: -0.7 }, versao: 1 }, artesEnviadas: [] };
  const daDois = ctxS.fotoDaOpcao(stOp, 2);
  check(daDois.fotoUrl === "https://x/dela.jpg" && daDois.fotoPropria && daDois.enquadramento.zoom === 1.15,
    "foto da opção 2 = a mesma foto dela, com o recorte da opção 2 (para preservar, não trocar)");
  const enviadaBanco = ctxS.registrarArteEnviada({ ...stOp, fotoUrl: "https://banco/1.jpg", fotoPropria: false }, "wamid.op2", 2);
  check(ctxS.fotoDaOpcao(enviadaBanco, 2).fotoUrl === "https://banco/1.jpg", "foto diferente na outra opção: a URL exata daquela arte é copiada");

  // (8) close de olho na faixa panorâmica do Tipográfico: afastar e centralizar mudam de verdade
  const { escalaDoZoom, deslocamento, enquadrar } = await import("../lib/render/photo.ts");
  const cobrirP = Math.max(952 / 900, 394 / 1200);
  const escP = escalaDoZoom(900, 1200, 952, 394, 0.85);
  const escQ = escalaDoZoom(900, 1200, 1080, 1080, 0.85);
  check(escP / cobrirP < 0.7 && Math.abs(escQ / Math.max(1080 / 900, 1080 / 1200) - 0.85) < 1e-9 && escalaDoZoom(900, 1200, 952, 394, 0.7) <= Math.min(952 / 900, 394 / 1200) + 1e-9,
    `faixa panorâmica: "diminui o zoom" recua de verdade (${(100 * escP / cobrirP).toFixed(0)}% da escala; no quadrado continua 85%; no mínimo a foto cabe inteira)`);
  // Desde 10/12 a posição é RELATIVA à automática (centrada no assunto): −0,7 = auto − 70% da sobra.
  check(deslocamento(800, 0, 0.62, 1200, 394, 0.3) === Math.round(0.62 * 1200 - 0.5 * 394) && deslocamento(800, -0.7, 0.62, 1200, 394, 0.3) === Math.round(0.62 * 1200 - 0.3 * 394 - 0.7 * 800) &&
    deslocamento(800, null, 0.62, 1200, 394, 0.3) === Math.round(0.62 * 1200 - 0.3 * 394),
    "\"centraliza o olho\" centraliza o assunto (não o meio geométrico); topo/base percorrem a sobra inteira");
  const sharpT = (await import("sharp")).default;
  const olho = await sharpT({ create: { width: 900, height: 1200, channels: 3, background: "#C8A89A" } })
    .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><ellipse cx="450" cy="760" rx="170" ry="90" fill="#1A1210"/><circle cx="450" cy="760" r="55" fill="#5B3B2A"/></svg>'), left: 0, top: 0 }])
    .jpeg().toBuffer();
  const linhaEscura = async (img) => {
    const { data, info } = await sharpT(img).greyscale().raw().toBuffer({ resolveWithObject: true });
    let soma = 0, n = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[y * info.width + x] < 60) { soma += y; n++; }
    return n ? soma / n / info.height : null;
  };
  const centrado = await enquadrar(olho, 952, 394, clampFraming({ zoom: 1, x: 0, y: 0 }), 0.3);
  const yOlho = await linhaEscura(centrado.img);
  const afastado = await enquadrar(olho, 952, 394, clampFraming({ zoom: 0.85 }), 0.3);
  const yAfastado = await linhaEscura(afastado.img);
  check(yOlho !== null && Math.abs(yOlho - 0.5) < 0.12 && yAfastado !== null && yAfastado > 0.15 && yAfastado < 0.85,
    `close na faixa 952×394: olho centralizado (${(yOlho * 100).toFixed(0)}% da altura) e inteiro ao afastar (${(yAfastado * 100).toFixed(0)}%)`);
}

{
  console.log("▸ campanhas: presets novos (Dia dos Pais, São João, Dia do Cliente, Aniversário do Estúdio) e tema livre (Halloween, Primavera…)");
  const saz = await import("../lib/design/seasonal.ts");
  const ctxL = await import("../lib/flow/context.ts");
  const memL = await import("../lib/design/approval-memory.ts");
  const { removerDatasForaDaOferta } = await import("../lib/design/copy.ts");
  check(saz.dataComemorativaCitada("post pro Dia dos Pais") === "pais" && saz.dataComemorativaCitada("arraiá de São João") === "sao_joao" &&
    saz.dataComemorativaCitada("festa junina com escova") === "sao_joao" && saz.dataComemorativaCitada("promoção do Dia do Cliente") === "dia_cliente" &&
    saz.dataComemorativaCitada("aniversário do estúdio, 3 anos") === "aniversario_estudio" && saz.dataComemorativaCitada("cílios no aniversário da minha filha") === null,
    "presets novos reconhecidos (aniversário de outra pessoa não é o do estúdio)");
  const legivel = (p) => ["titulo", "destaque", "texto"].every((k) => contrastRatio(p[k], p.fundo) >= 4.5) && contrastRatio(p.fundo, p.destaque) >= 4.5;
  check(["pais", "sao_joao", "dia_cliente", "aniversario_estudio"].every((id) => legivel(saz.DATAS_COMEMORATIVAS[id].paleta)), "4 presets novos com contraste ≥ 4.5:1");

  // Tema fora dos presets: reconhecido, nomeado e com paleta validada
  check(saz.temaLivreCitado("promoção de Halloween de cílios") === "Halloween" && saz.temaLivreCitado("post da Primavera") === "Primavera" &&
    saz.temaLivreCitado("campanha Setembro Amarelo") === "Setembro Amarelo" && saz.temaLivreCitado("Novembro Azul na barbearia") === "Novembro Azul" &&
    saz.temaLivreCitado("Dia da Amiga nas unhas") === "Dia da Amiga" && saz.temaLivreCitado("dia do pagamento") === null &&
    saz.temaLivreCitado("post de cílios pra segunda") === null && saz.temaLivreCitado("campanha de Natal") === null,
    "temas livres reconhecidos (Halloween, Primavera, Setembro Amarelo, Novembro Azul, Dia da Amiga); \"dia do pagamento\" e presets não");
  const berrante = saz.validarPaletaTema({ fundo: "#FF6600", titulo: "#FFAA00", destaque: "#FF8800", texto: "#FFFFFF" }, "Halloween");
  const incompleta = saz.validarPaletaTema({ fundo: "#zz", titulo: "" }, "Primavera");
  check(legivel(berrante) && legivel(incompleta) && berrante.fundo !== "#FF6600" && incompleta.fundo === saz.paletaBaseDoTema("Primavera").fundo,
    `paleta gerada sempre validada: berrante suavizada e legível (${berrante.fundo}/${berrante.titulo}); hex inválido cai na paleta de partida do tema`);
  const boa = { fundo: "#1B1714", titulo: "#E3A867", destaque: "#D99A5B", texto: "#EDE3D6" };
  check(JSON.stringify(saz.validarPaletaTema(boa, "Halloween")) === JSON.stringify(boa), "paleta boa do GPT passa intacta");
  const camp = saz.campanhaDoPedido("faz um post de promoção de Halloween de design de sobrancelhas", { nome: "Halloween", ...boa });
  const campGpt = saz.campanhaDoPedido("post de cílios com 10% off", { nome: "Primavera", fundo: "#F3EEE6", titulo: "#4F6B4C", destaque: "#7A4458", texto: "#4A4A42" });
  check(camp?.id === "personalizada" && camp.tema.nome === "Halloween" && camp.tema.paleta.fundo === boa.fundo && campGpt === null &&
    saz.campanhaDoPedido("post do Dia dos Pais", { nome: "Dia dos Pais", ...boa })?.id === "pais" && saz.isSazonal(camp) && !saz.isSazonal({ id: "personalizada", modo: "tema" }),
    "campanha do pedido: tema livre do GPT só se a cliente falou dele; nome de preset vira o preset");

  // Mesma blindagem: tema livre nunca é "dia de postar" e aparece na arte
  check(ctxL.diaDePostarDo({ dados: { quando_postar: "Halloween" }, mensagens: ["post pro Halloween"] }) === null &&
    ctxL.diaDePostarDo({ dados: { quando_postar: "Festa das Flores", tema_comemorativo: { nome: "Festa das Flores" } }, mensagens: ["post pra Festa das Flores"] }) === null &&
    /halloween/i.test(removerDatasForaDaOferta("Halloween de sobrancelhas", "promoção pro Halloween", "Halloween")),
    "tema livre (\"pro Halloween\", ou o nome que o GPT deu ao tema) nunca vira dia de postar nem sai do título");
  const specH = applyDesign({ ...dados, layoutStyle: "minimal", texto_destaque: "Design de sobrancelhas", subtitulo: "Olhar marcante", mensagem_original: "promoção de Halloween de sobrancelhas", sazonal: camp }, marca);
  check(specH.paleta.fundo === boa.fundo && /halloween/i.test(specH.subtitulo), `arte com a paleta gerada (${specH.paleta.fundo}) e "Halloween" no subtítulo ("${specH.subtitulo}")`);
  const specEqH = applyDesign({ ...dados, layoutStyle: "minimal", sazonal: { ...camp, modo: "equilibrio" } }, { ...marca, paleta: { fundo: "#F2F2F2", titulo: "#A16585", destaque: "#A16585", texto: "#373F47" } });
  check(specEqH.paleta.fundo === "#F2F2F2" && contrastRatio(specEqH.paleta.titulo, "#F2F2F2") >= 3, "equilíbrio tema livre + marca na opção 2");

  // Edição e memória
  check(JSON.stringify(saz.pedidoSazonal("usa as cores de Halloween")) === '{"tipo":"aplicar","id":"personalizada","nome":"Halloween"}' &&
    saz.pedidoSazonal("pode mudar tudo", ["tema Primavera"])?.nome === "Primavera" && saz.soPedidoSazonal("usa as cores de Halloween") &&
    saz.pedidoSazonal("volta para as cores da marca", [], camp)?.tipo === "voltar_marca",
    "\"usa as cores de Halloween\" / \"pode mudar tudo\" aplicam o tema livre; \"volta para as cores da marca\" tira");
  const apH = memL.aprovacaoDoPost({ postId: "h1", mensagens: ["Halloween"], corTitulo: "#E3A867", variantePaleta: 1, formato: "feed", dados: {}, sazonal: camp },
    { layoutStyle: "editorial", composicao: 0, tema: "escuro", titulo: "X", subtitulo: "" });
  const mH = memL.resumirMemoria([apH, { ...apH, postId: "h2" }, { ...apH, postId: "h3" }, { ...apH, postId: "m1", sazonal: undefined, clima: "claro" }, { ...apH, postId: "m2", sazonal: undefined, clima: "claro" }]);
  check(apH.sazonal === "personalizada" && !Object.keys(apH.cores).length && memL.aprovacaoValida(apH).sazonal === "personalizada" && mH.clima === "claro",
    "Memória de Aprovações: tema livre não grava cores nem clima como gosto do estúdio");
  check(saz.climaDaCampanha(camp).includes("Halloween") && saz.infoDaCampanha(camp).chamada === "Especial de Halloween", "legenda recebe o clima do tema livre");
}


console.log("▸ direção de arte e edição: fundo por nome, harmonizar, subtítulo sem cardápio, paleta × tema, cores do Namorados, versão híbrida");
{
  const ctxA = await import("../lib/flow/context.ts");
  const ec = await import("../lib/design/editorial-colors.ts");
  const { hexToHsl } = await import("../lib/design/color.ts");
  const { NICHE_PHOTO_POOLS } = await import("../lib/images/niche-photos.ts");
  const sazA = await import("../lib/design/seasonal.ts");

  // Banco de fotos de cílios: sem as clínicas (luva preta, pad branco, sala estourada).
  const cilios = NICHE_PHOTO_POOLS.beleza_cilios_maquiagem.join(" ");
  check(![5128220, 5177994, 5128228, 8554941, 7755531].some((id) => cilios.includes(`/${id}/`)) && NICHE_PHOTO_POOLS.beleza_cilios_maquiagem.length >= 5,
    `banco de cílios curado: ${NICHE_PHOTO_POOLS.beleza_cilios_maquiagem.length} fotos editoriais, nenhuma clínica`);

  // "coloca o fundo vermelho": o GPT manda #FF0000 → rubi editorial + textos creme na arte.
  const { acoes: acRubi, corEditorial } = ctxA.coresEditoriaisNasAcoes([{ tipo: "cor_fundo", cor: "#FF0000" }], "coloca o fundo vermelho");
  const draftRubi = { ...dados, corFundo: undefined };
  aplicarAcoes(acRubi, { draft: draftRubi, atual: { ...dados }, marca: {} });
  ctxA.aplicarTextosDoFundo(draftRubi, corEditorial, acRubi);
  const specRubi = applyDesign({ ...draftRubi, layoutStyle: "luxury" }, {});
  check(draftRubi.corFundo === "#7A1E2E" && specRubi.paleta.fundo === "#7A1E2E" && contrastRatio(specRubi.paleta.titulo, specRubi.paleta.fundo) >= 7 &&
    contrastRatio(specRubi.paleta.texto, specRubi.paleta.fundo) >= 4.5 && contrastRatio(specRubi.paleta.titulo, "#000000") > 12,
    `"fundo vermelho" (GPT #FF0000) → ${draftRubi.corFundo} com título ${specRubi.paleta.titulo} (nunca #FF0000 nem texto preto sobre neon)`);
  const { acoes: acHex } = ctxA.coresEditoriaisNasAcoes([{ tipo: "cor_fundo", cor: "#FF0000" }], "fundo #FF0000 mesmo");
  const { acoes: acSuave } = ctxA.coresEditoriaisNasAcoes([{ tipo: "cor_fundo", cor: "#00FF00" }, { tipo: "cor_texto", alvo: "titulo", cor: "#FF00FF" }], "deixa mais chamativo");
  check(acHex[0].cor === "#FF0000" && hexToHsl(acSuave[0].cor)[2] <= 0.32 && hexToHsl(acSuave[1].cor)[1] <= 0.56,
    `hex digitado fica como ela escreveu; neon sugerido pelo GPT é suavizado (${acSuave[0].cor}, ${acSuave[1].cor})`);
  const { corEditorial: soTitulo } = ctxA.coresEditoriaisNasAcoes([{ tipo: "cor_fundo", cor: "#F5F5DC" }, { tipo: "cor_texto", alvo: "titulo", cor: "#FF0000" }], "título vermelho e fundo creme");
  check(soTitulo?.nome === "nude areia", `"título vermelho e fundo creme": o fundo usa a cor citada para o FUNDO (${soTitulo?.nome})`);

  // "armoniza melhor o tom do vermelho" sobre o vermelho berrante: mesma matiz, nunca #E0E0E0.
  const harm = ec.harmonizarCor("#E3262F");
  const [hH, sH, lH] = hexToHsl(harm);
  check(ec.pedidoHarmonizar("armoniza melhor o tom do vermelho") && (hH >= 340 || hH <= 15) && sH >= 0.3 && lH <= 0.32 && harm !== "#E0E0E0" &&
    contrastRatio(ec.textosParaFundo(harm).titulo, harm) >= 7,
    `"armoniza melhor o tom do vermelho": #E3262F → ${harm} (bordô, texto ${ec.textosParaFundo(harm).titulo})`);

  // Subtítulo "tripa" de todos os serviços → frase curta; a lista fica para a legenda.
  const specTripa = applyDesign({ ...dados, texto_destaque: "Promoção do Dia dos Namorados", subtitulo: "Extensão de cílios • Design de sobrancelhas • Brow lamination • Lash lifting",
    servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination", "Lash lifting"], acao_promocional: "15% em todos os procedimentos",
    mensagem_original: "faz uma promoção do dia dos namorados com 15% em todos os procedimentos", layoutStyle: "minimal" }, {});
  check((specTripa.subtitulo.match(/•/g) ?? []).length === 0 && specTripa.subtitulo.length <= 48,
    `subtítulo sem a lista de 4 serviços: "${specTripa.subtitulo}"`);

  // Bug 1: trocar a paleta num post de Natal tira o tema (a arte muda de verdade).
  const vsOf = PALETTE_PRESETS.find((p) => p.id === "emily-oficial");
  const natalSt = { ...dados, layoutStyle: "luxury", variantePaleta: 0, sazonal: { id: "natal", modo: "tema" } };
  const dPal = { ...natalSt };
  const rPal = aplicarAcoes([{ tipo: "paleta_marca", variante: "outra" }], { draft: dPal, atual: natalSt, marca: { variantes: vsOf.variantes } });
  const specPal = applyDesign(dPal, { paleta: vsOf.paleta, variantesPaleta: vsOf.variantes });
  check(dPal.sazonal === undefined && specPal.paleta.fundo === vsOf.variantes[1].paleta.fundo && rPal.porGrupo.visual?.some((r) => r.includes(vsOf.variantes[1].nome)),
    `"muda a cor" no post de Natal → ${vsOf.variantes[1].nome} desenhada de verdade (${specPal.paleta.fundo}), sem o verde-pinheiro`);
  const dFundo = { ...natalSt };
  aplicarAcoes([{ tipo: "cor_fundo", cor: "#141414" }], { draft: dFundo, atual: natalSt, marca: {} });
  check(dFundo.sazonal === undefined && applyDesign(dFundo, {}).paleta.fundo === "#141414", "fundo novo num post sazonal também sai do tema");

  // Bug 2: "coloca as cores do amor, relacionado ao dia dos namorados" mantém o Luxury.
  const pedNam = "coloca as cores do amor, relacionado ao dia dos namorados";
  const doGpt = [{ tipo: "estilo", estilo: "minimal" }, { tipo: "cor_fundo", cor: "#C2185B" }];
  const ficam = ctxA.acoesDoPedidoSazonal(doGpt, pedNam);
  check(sazA.pedidoSazonal(pedNam)?.id === "namorados" && !ctxA.pedeNovoPost(pedNam) && ficam.length === 0 &&
    ctxA.acoesDoPedidoSazonal([{ tipo: "estilo", estilo: "minimal" }], "usa as cores de Natal e muda o estilo pro minimal").length === 1 &&
    ctxA.pedeNovoPost("faz um post de natal de lash lifting nesse estilo"),
    "cores do Dia dos Namorados numa arte Luxury: só a paleta da data (estilo intacto, não vira post novo)");
  const dNam = { ...dados, layoutStyle: "luxury", composicao: 1 };
  aplicarAcoes(ficam, { draft: dNam, atual: dNam, marca: {} });
  dNam.sazonal = { id: "namorados", modo: "tema" };
  const specNam = applyDesign(dNam, {});
  check(specNam.layoutStyle === "luxury" && specNam.composicao === 1 && specNam.paleta.fundo === sazA.DATAS_COMEMORATIVAS.namorados.paleta.fundo,
    `arte segue Luxury (composição 1) com a paleta ${sazA.DATAS_COMEMORATIVAS.namorados.nomePaleta}`);

  // Bug 3: "usa essas mesmas cores só que na versão 2" = paleta ATUAL + layout da v2 (e o inverso).
  const v2 = { ...dados, versao: 2, layoutStyle: "magazine", composicao: 1, fotoUrl: "https://ex.com/v2.jpg", fotoPropria: false, variantePaleta: 0, corFundo: undefined, sazonal: undefined };
  const atual3 = { ...dados, versao: 3, layoutStyle: "minimal", composicao: 0, fotoUrl: "https://ex.com/v3.jpg", variantePaleta: 0, sazonal: { id: "natal", modo: "tema" }, corTitulo: "#E6CC94", historico: [v2] };
  const h1 = ctxA.visualDoHibrido(atual3, "usa essas mesmas cores só que na versão 2", [{ tipo: "voltar_versao", versao: 2 }]);
  const m1 = { ...atual3, ...h1.campos };
  check(h1.hibrido.traz === "layout" && !h1.acoes.length && m1.layoutStyle === "magazine" && m1.composicao === 1 && m1.fotoUrl === v2.fotoUrl &&
    m1.sazonal?.id === "natal" && m1.corTitulo === "#E6CC94",
    `"usa essas mesmas cores na versão 2": cores de Natal de agora no layout Magazine da v2 (não o inverso)`);
  const h2 = ctxA.visualDoHibrido(atual3, "usa as cores da versão 2 nessa aqui", []);
  const m2 = { ...atual3, ...h2.campos };
  check(h2.hibrido.traz === "paleta" && m2.layoutStyle === "minimal" && m2.fotoUrl === atual3.fotoUrl && m2.sazonal === undefined && m2.corTitulo === undefined,
    `"usa as cores da versão 2 nessa aqui": layout atual (Minimal) com a paleta da v2`);
  check(ctxA.pedidoHibridoDeVersao("essas cores com o estilo da versão 2")?.traz === "layout" && ctxA.pedidoHibridoDeVersao("volta pra versão 2") === null &&
    ctxA.visualDoHibrido(atual3, "usa essas cores na versão 9", []) === null,
    "\"essas cores com o estilo da v2\" = layout; \"volta pra versão 2\" segue restaurando a versão inteira; versão inexistente não inventa");
}

console.log("▸ enquadramento incremental da foto, limite da borda, rotação + centraliza e subtítulo editorial");
{
  const ctxP = await import("../lib/flow/context.ts");
  const { folgaDoRecorte, tamanhoOrientado, orientar, enquadrar } = await import("../lib/render/photo.ts");
  const { NICHE_PHOTO_POOLS: poolsP } = await import("../lib/images/niche-photos.ts");
  const { subtituloInformal } = await import("../lib/design/copy.ts");
  const sharpP = (await import("sharp")).default;

  // Frases curtas de enquadramento lidas sem o GPT (nunca "Não entendi").
  const frases = ["puxa mais para a direita", "Mais para direita", "A foto mais para direita"];
  const lidas = frases.map((f) => ctxP.pedidoDePosicaoFoto(f));
  check(lidas.every((p) => p?.horizontal === "direita" && p.vertical === "manter"),
    `"puxa mais para a direita" / "Mais para direita" / "A foto mais para direita" → posicao_foto direita (${JSON.stringify(lidas)})`);
  const pp = (f) => ctxP.pedidoDePosicaoFoto(f);
  check(pp("puxa um pouco pra esquerda")?.horizontal === "esquerda" && pp("sobe mais")?.vertical === "subir" && pp("desce mais")?.vertical === "descer" &&
    pp("centraliza o olho")?.horizontal === "centro" && pp("centraliza o rosto")?.vertical === "centro",
    "esquerda, sobe mais, desce mais e \"centraliza o olho/rosto\" lidos sem o GPT");
  check(pp("coloca o selo mais pra direita") === null && pp("a logo mais para direita") === null && pp("muda a cor do fundo") === null &&
    pp("sobe o preço") === null && pp("afasta a foto pra direita") === null && pp("faz um post de cílios com uma foto mais para a direita da modelo e texto dourado") === null,
    "selo/logo/texto/cor/zoom/post novo não viram enquadramento da foto");

  // Desde 10/12: passos de 15% a partir da posição automática (nunca salta para o canto).
  let st = { ...base, enquadramento: { zoom: 1, x: null, y: null } };
  const xs = [];
  for (const f of frases) {
    const { draft } = aplicar([{ tipo: "posicao_foto", ...pp(f) }], st);
    xs.push(draft.enquadramento.x);
    st = { ...st, enquadramento: draft.enquadramento };
  }
  check(xs.join(" → ") === "0.15 → 0.3 → 0.45", `"mais para direita" repetido avança em passos de 15%: ${xs.join(" → ")}`);
  const ys = [];
  let sv = { ...base, enquadramento: { zoom: 1, x: null, y: null } };
  for (let i = 0; i < 3; i++) {
    const { draft } = aplicar([{ tipo: "posicao_foto", ...pp("sobe mais") }], sv);
    ys.push(draft.enquadramento.y);
    sv = { ...sv, enquadramento: draft.enquadramento };
  }
  const { draft: dEsq } = aplicar([{ tipo: "posicao_foto", ...pp("puxa um pouco pra esquerda") }], st);
  // "sobe" = o rosto sobe na arte (Y +); voltar para o outro lado desfaz um passo (0.45 → 0.3).
  check(ys.join(" → ") === "0.15 → 0.3 → 0.45" && dEsq.enquadramento.x === 0.3,
    `"sobe mais" repetido sobe em passos de 15% (${ys.join(" → ")}); o lado oposto volta um passo (${dEsq.enquadramento.x})`);
  st = { ...st, enquadramento: { ...st.enquadramento, x: 1 } }; // já na borda direita

  // No limite físico: aviso claro de borda + "afasta a foto", sem "Não entendi".
  const { draft: dLim, r: rLim } = aplicar([{ tipo: "posicao_foto", horizontal: "direita", vertical: "manter" }], st);
  const ladosLim = ctxP.ladosNoLimite({ horizontal: "direita", vertical: "manter" }, clampFraming(st.enquadramento), clampFraming(dLim.enquadramento), { x: 300, y: 0 });
  const msgLim = MSG.fotoNoLimite(ladosLim);
  check(ladosLim.join() === "do lado direito" && !(rLim.porGrupo.visual ?? []).length && /limite do lado direito/.test(msgLim) && /afasta a foto/.test(msgLim) && !/entendi/i.test(msgLim),
    `já em +1 → "${msgLim}"`);
  // Sem sobra no eixo (retrato numa faixa larga: a largura toda já aparece).
  const semFolga = folgaDoRecorte(1000, 1500, 952, 394, 1);
  const ladosSem = ctxP.ladosNoLimite({ horizontal: "direita", vertical: "manter" }, { x: null, y: null }, { x: 0.6, y: null }, semFolga);
  check(semFolga.x === 0 && semFolga.y > 0 && ladosSem.join() === "do lado direito" &&
    ctxP.ladosNoLimite({ horizontal: "manter", vertical: "topo" }, { x: null, y: null }, { x: null, y: -0.6 }, semFolga).length === 0,
    `retrato numa faixa larga: sem sobra na horizontal (${JSON.stringify(semFolga)}) = limite; na vertical ainda anda`);
  const msgSem = MSG.fotoNoLimite(ladosSem, true);
  check(/de ponta a ponta na largura/.test(msgSem) && /para o lado direito/.test(msgSem) && /afasta a foto/.test(msgSem) && !/entendi/i.test(msgSem),
    `sem sobra no eixo: explica que a foto já aparece de ponta a ponta ("${msgSem}")`);
  check(MSG.fotoJaCentralizada.includes("centralizada") && !/entendi/i.test(MSG.fotoJaCentralizada), "\"centraliza o olho\" com a foto já centralizada: responde, sem \"Não entendi\"");
  check(tamanhoOrientado({ width: 1500, height: 1000 }, 90).w === 1000 && tamanhoOrientado({ width: 1500, height: 1000, orientation: 6 }, 90).w === 1500 &&
    folgaDoRecorte(1500, 1000, 600, 600, 1).x > 0 && folgaDoRecorte(1000, 1500, 600, 600, 1).x === 0,
    "a sobra é calculada na orientação final (EXIF + rotação pedida)");

  // Foto girada + "centraliza o olho": o assunto é procurado na foto JÁ girada.
  // Paisagem 1200×800 com o "olho" (disco saturado) em (900, 400); girada 90° ele fica em (400, 900).
  const disco = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#8A8580"/><circle cx="900" cy="400" r="70" fill="#C8463C"/></svg>');
  const paisagem = await sharpP(disco).jpeg().toBuffer();
  const fCentro = clampFraming({ zoom: 1, rotacao: 90, ...{ x: 0, y: 0 } });
  const { img: centrada } = await enquadrar(await orientar(paisagem, fCentro), 600, 300, fCentro);
  const { data: px, info: pi } = await sharpP(centrada).raw().toBuffer({ resolveWithObject: true });
  let sx = 0, sy = 0, n = 0;
  for (let i = 0; i < px.length; i += pi.channels) {
    if (px[i] > 160 && px[i + 1] < 110) { const p = i / pi.channels; sx += p % pi.width; sy += Math.floor(p / pi.width); n++; }
  }
  const cx = n ? sx / n : -1, cy = n ? sy / n : -1;
  check(n > 500 && Math.abs(cx - 300) < 40 && Math.abs(cy - 150) < 40,
    `foto girada 90° + "centraliza o olho": o olho fica no centro da janela (${Math.round(cx)}, ${Math.round(cy)} em 600×300)`);

  // Subtítulo de revista: sem "meninas", e "todos os procedimentos" quando ela pediu.
  const pedMen = "promoção de Natal todos os procedimentos com 10% de desconto";
  const specMen = applyDesign({ ...dados, texto_destaque: "Promoção de Natal", subtitulo: "Descontos especiais para todas as meninas", servicos: [],
    acao_promocional: "10% de desconto em todos os procedimentos", selo: "10% OFF", mensagem_original: pedMen, layoutStyle: "luxury" }, {});
  check(!/menina/i.test(specMen.subtitulo) && /todos os procedimentos/i.test(specMen.subtitulo) && specMen.subtitulo.length <= 48,
    `"para todas as meninas" sai; o subtítulo diz "${specMen.subtitulo}"`);
  const specNatal = applyDesign({ ...dados, texto_destaque: "10% OFF no seu olhar", subtitulo: "Descontos para a galera", servicos: [],
    acao_promocional: "10% em todos os procedimentos", selo: "10% OFF", mensagem_original: pedMen, layoutStyle: "minimal" }, {});
  check(!/galera/i.test(specNatal.subtitulo) && /natal/i.test(specNatal.subtitulo) && /procedimentos/i.test(specNatal.subtitulo) && specNatal.subtitulo.length <= 48,
    `título sem a data: data + "todos os procedimentos" curtos no subtítulo ("${specNatal.subtitulo}")`);
  const specMenina = applyDesign({ ...dados, subtitulo: "Cílios lindos para as meninas", mensagem_original: "extensão de cílios por 120 reais" }, {});
  check(!/menina/i.test(specMenina.subtitulo) && !subtituloInformal("Unhas lindas por mais tempo") && subtituloInformal("Mulherada, aproveita"),
    `post de um serviço: "para as meninas" vira frase editorial ("${specMenina.subtitulo}"); "unhas lindas" continua valendo`);

  // Banco de cílios sem foto de rímel (extensão não é máscara).
  check(!poolsP.beleza_cilios_maquiagem.join(" ").includes("/3762664/") && poolsP.beleza_cilios_maquiagem.length >= 5,
    `banco de cílios sem o aplicador de rímel (${poolsP.beleza_cilios_maquiagem.length} fotos)`);
}

console.log("▸ retoque dentro da foto, \"volta a imagem que tava\" e banco de cílios sem as fotos fracas");
{
  const ctxR = await import("../lib/flow/context.ts");
  const { NICHE_PHOTO_POOLS: poolsR } = await import("../lib/images/niche-photos.ts");
  const retoques = ["deixa os cílios mais cheios", "aumenta o volume dos cílios na foto", "tira a olheira dela", "muda a cor do olho para verde", "adiciona maquiagem nela", "deixa a sobrancelha mais cheia"];
  check(retoques.every((p) => ctxR.pedidoDeRetoqueNaFoto(p).length === 1),
    `retoque dentro da foto reconhecido (${retoques.map((p) => ctxR.pedidoDeRetoqueNaFoto(p)[0]).join(" · ")})`);
  const naoRetoque = ["troca a foto", "promoção de extensão de cílios por 120", "muda o título para cílios mais cheios", "mais para direita", "deixa o fundo rosa"];
  check(naoRetoque.every((p) => ctxR.pedidoDeRetoqueNaFoto(p).length === 0), "troca de foto, título com \"cílios mais cheios\", posição e cor não são retoque");
  const msgR = MSG.retoqueNaFoto(ctxR.pedidoDeRetoqueNaFoto("deixa os cílios mais cheios"));
  check(/não consigo/.test(msgR) && /troca a foto/.test(msgR) && /foto sua/.test(msgR) && /cílios mais cheios/.test(msgR),
    `aviso honesto e útil: "${msgR}"`);

  // (a) "deixa os cílios mais cheios" com o GPT pedindo trocar_foto + outro estilo: nada é sorteado.
  const fotoBanco = { fotoUrl: "", fotoPropria: false, fotoSeed: 41, enquadramento: { zoom: 1 } };
  const hist = { ...fotoBanco, historico: [] };
  const ra = ctxR.tratarPedidoDeFoto("deixa os cílios mais cheios", [{ tipo: "trocar_foto", origem: "outra_do_banco" }, { tipo: "estilo", estilo: "outro" }, { tipo: "legenda", modo: "reescrever", instrucao: "deixa os cílios mais cheios" }],
    ["deixar os cílios mais cheios na foto"], hist);
  check(ra.acoes.length === 0 && ra.retoque.length === 1 && ra.naoSuportado.length === 0 && ra.descartouTroca && !ra.fotoDeVolta,
    "(a) retoque: trocar_foto, \"outro estilo\" e a legenda-eco do GPT descartados, só o aviso (sem sortear foto)");
  const raTroca = ctxR.tratarPedidoDeFoto("não dá pra deixar os cílios mais cheios? então troca a foto", [{ tipo: "trocar_foto", origem: "outra_do_banco" }], [], hist);
  check(raTroca.acoes.some((a) => a.tipo === "trocar_foto") && raTroca.retoque.length === 1, "retoque + \"troca a foto\" explícito: a troca pedida vale, e o aviso vai junto");

  // (b) v1 (foto A, semente 40, recorte ajustado) → v2 sorteou a foto B (semente 41).
  const v1 = { versao: 1, fotoUrl: "", fotoPropria: false, fotoSeed: 40, enquadramento: { zoom: 1.15, x: 0.6 } };
  const v2 = { ...fotoBanco, historico: [v1] };
  check(["volta a imagem que tava", "volta pra foto anterior", "volta a imagem que tava porém coloca os cílios mais cheios", "deixa a foto como estava antes"].every(ctxR.pedidoVoltarFoto) &&
    !["volta pra minha foto", "troca a foto", "volta pra versão 1", "deixa os cílios mais cheios"].some(ctxR.pedidoVoltarFoto),
    "\"volta a imagem que tava\" / \"foto anterior\" reconhecidos (\"minha foto\" e \"versão 1\" seguem os fluxos deles)");
  const rb = ctxR.tratarPedidoDeFoto("Volta a imagem que tava porém coloca os cílios mais cheios",
    [{ tipo: "trocar_foto", origem: "outra_do_banco" }, { tipo: "desfazer" }], ["colocar os cílios mais cheios"], v2);
  check(rb.acoes.length === 0 && rb.fotoDeVolta?.fotoSeed === 40 && rb.fotoDeVolta.enquadramento?.x === 0.6 && rb.retoque.length === 1 && rb.naoSuportado.length === 0,
    `(b) "volta a imagem que tava porém coloca os cílios mais cheios": volta a foto da v1 (semente 40, recorte x=0.6) + aviso do retoque, sem trocar_foto`);
  const v3 = { fotoUrl: "https://ex.com/minha.jpg", fotoPropria: true, fotoSeed: 41, enquadramento: { zoom: 1 }, historico: [v1, { ...fotoBanco, versao: 2 }, { versao: 3, fotoUrl: "https://ex.com/minha.jpg", fotoPropria: true, fotoSeed: 41, enquadramento: { zoom: 1.3 } }] };
  check(ctxR.tratarPedidoDeFoto("volta pra foto anterior", [], [], v3).fotoDeVolta?.fotoSeed === 41 && ctxR.tratarPedidoDeFoto("volta pra foto anterior", [], [], v3).fotoDeVolta?.fotoPropria === false,
    "a foto anterior é a última DIFERENTE da atual (versões com a mesma foto e outro recorte são puladas)");
  const rSem = ctxR.tratarPedidoDeFoto("volta a imagem que tava", [], [], { ...fotoBanco, historico: [{ ...fotoBanco, versao: 1, enquadramento: { zoom: 1.2 } }] });
  check(!rSem.fotoDeVolta && rSem.semFotoAnterior && /mesma foto/.test(MSG.semFotoAnterior), "sem outra foto no histórico: avisa que é a mesma foto (nada é sorteado)");
  check(ctxR.tratarPedidoDeFoto("volta a imagem que tava", [{ tipo: "trocar_foto", origem: "banco" }], [], v2, true).acoes.length === 1,
    "foto enviada agora vence: o tratamento não mexe no pedido");

  // Banco de cílios: sem o close com olheiras (7588368) e sem o ângulo de baixo (7298692); olhar marcante primeiro.
  const ciliosR = poolsR.beleza_cilios_maquiagem;
  check(![7588368, 7298692].some((id) => ciliosR.join(" ").includes(`/${id}/`)) && ciliosR[0].includes("/3581556/") && ciliosR.length >= 5,
    `banco de cílios sem as 2 fotos fracas, abrindo com o olhar marcante (3581556) — ${ciliosR.length} fotos`);
}

console.log("▸ Fotos do estúdio: etiquetas, limite de 20, prioridade por serviço/curso, rodízio e fallback");
{
  const sp = await import("../lib/design/studio-photos.ts");
  const ctxE = await import("../lib/flow/context.ts");
  const { NICHE_PHOTO_POOLS: poolsE } = await import("../lib/images/niche-photos.ts");
  const servicosE = ["Extensão de cílios", "Design de sobrancelhas", "Lash lifting", "Brow lamination"];
  const et = sp.etiquetasDisponiveis(servicosE);
  check(et.length === 7 && et.includes(sp.TAG_CURSOS) && et.includes(sp.TAG_GERAL) && sp.etiquetasDisponiveis([]).includes("Extensão de cílios"),
    `etiquetas = serviços da marca + Cursos / Formação + Geral / Estúdio (${et.join(" · ")})`);
  const foto = (id, tags, extra = {}) => ({ id, url: `https://st.ex/fotos-estudio/b/${id}.jpg`, tags, criadaEm: "2026-11-23T00:00:00Z", ...extra });
  const muitas = Array.from({ length: 25 }, (_, i) => foto(`f${i}`, []));
  const cat = sp.normalizarCatalogo({ fotos: [...muitas, { id: "x", url: "javascript:alert(1)" }, foto("f1", ["dup"])] });
  check(cat.length === 20 && sp.vagasNoCatalogo(cat) === 0 && sp.vagasNoCatalogo(cat.slice(0, 7)) === 13,
    "limite de 20 fotos por marca (catálogo maior é cortado; URL inválida e id repetido saem)");
  const v = sp.fotoEstudioValida({ id: "a", url: "https://st.ex/a.jpg", categoria: "Lash lifting", nota: "  Resultado   de lash lifting da cliente Ana, luz natural do fim da tarde no estúdio  " });
  check(v.tags[0] === "Lash lifting" && v.nota.length === sp.NOTA_MAX && !/\s{2}/.test(v.nota), `categoria antiga vira etiqueta e a nota fica em até ${sp.NOTA_MAX} caracteres`);

  const A = foto("cilios-a", ["Extensão de cílios"]), B = foto("cilios-b", ["Extensão de cílios"]), C = foto("sobrancelha", ["Design de sobrancelhas"]);
  const D = foto("turma", [sp.TAG_CURSOS]), E = foto("recepcao", [sp.TAG_GERAL]), F = foto("lifting", ["Lash lifting"]), G = foto("sem-tag", []);
  const estudio = [A, B, C, D, E, F, G];
  const posC = { texto_destaque: "Extensão de cílios", acao_promocional: "extensão de cílios por R$ 120", servicos: ["extensão de cílios"], mensagem_original: "promoção de extensão de cílios por 120" };
  const seqC = [0, 1, 2, 3].map((s) => sp.escolherFotoEstudio(estudio, posC, s).id);
  check(seqC.every((id) => id === "cilios-a" || id === "cilios-b") && seqC.every((id, i) => i === 0 || id !== seqC[i - 1]),
    `post de extensão de cílios: só fotos de cílios, alternando post a post (${seqC.join(" → ")})`);
  const posCurso = { texto_destaque: "Curso de extensão de cílios", acao_promocional: "turma de formação em dezembro", servicos: ["extensão de cílios"], mensagem_original: "abre a turma do curso de formação em extensão de cílios" };
  check(sp.escolherFotoEstudio(estudio, posCurso, 5).id === "turma" && sp.camadasDoEstudio(estudio, posCurso).tipo === "curso",
    "post de curso / turma / formação: prioriza a foto marcada Cursos / Formação (mesmo citando cílios)");
  const posTodos = { texto_destaque: "Promoção de Natal", acao_promocional: "desconto em todos os procedimentos", servicos: servicosE, mensagem_original: "promoção de natal em todos os procedimentos" };
  const camTodos = sp.camadasDoEstudio(estudio, posTodos);
  check(camTodos.tipo === "geral" && camTodos.camadas.length === 1 && camTodos.camadas[0].length === 6 && !camTodos.camadas[0].includes(D),
    "post geral / \"todos os procedimentos\": usa todas as fotos de procedimentos e gerais (a da turma fica de fora)");
  const posLift = { texto_destaque: "Lash lifting", acao_promocional: "lash lifting com 15% off", servicos: ["lash lifting"] };
  check(sp.escolherFotoEstudio(estudio, posLift, 9).id === "lifting", "post de lash lifting: a foto de lash lifting (não a de extensão)");
  const posUnha = { texto_destaque: "Esmaltação em gel", acao_promocional: "esmaltação em gel por 60", servicos: ["esmaltação em gel"] };
  check(sp.camadasDoEstudio([A, D], posUnha).camadas.length === 0 && sp.escolherFotoEstudio([A, D], posUnha, 1) === null,
    "serviço sem foto compatível (nem geral): nenhuma foto do estúdio → banco do nicho");

  // Motor: estúdio → banco do nicho; a foto da cliente sempre vence.
  const dadosE = { ...dados, ...posC };
  const specE = applyDesign({ ...dadosE, fotoSeed: 2 }, { fotosEstudio: estudio });
  check(specE.fotoEstudio && !specE.fotoPropria && [A.url, B.url].includes(specE.fotoUrl), `motor: post de cílios usa a foto real do estúdio (${specE.fotoUrl.split("/").pop()})`);
  const specVazio = applyDesign({ ...dadosE, fotoSeed: 2 }, { fotosEstudio: [] });
  check(!specVazio.fotoEstudio && poolsE.beleza_cilios_maquiagem.includes(specVazio.fotoUrl), "sem fotos cadastradas: fallback para o banco curado (Pexels)");
  const specCliente = applyDesign({ ...dadosE, fotoSeed: 2, fotoUrl: "https://ex.com/cliente.jpg" }, { fotosEstudio: estudio });
  check(specCliente.fotoUrl === "https://ex.com/cliente.jpg" && specCliente.fotoPropria && !specCliente.fotoEstudio, "foto enviada pela cliente no WhatsApp sempre vence o estúdio");
  const specGen = applyDesign({ ...dadosE, fotoSeed: 2, fotoFonte: "generica" }, { fotosEstudio: estudio });
  check(!specGen.fotoEstudio && poolsE.beleza_cilios_maquiagem.includes(specGen.fotoUrl), "fotoFonte \"generica\" (estúdio já rodou): banco do nicho");

  // "Troca a foto": cicla as fotos reais compatíveis sem repetir, depois o banco do nicho.
  const st0 = { ...base, dados: dadosE, mensagens: [posC.mensagem_original], fotoUrl: "", fotoPropria: false, fotoSeed: 2, historico: [] };
  const vistas = [applyDesign(ctxE.entradaDeDesign(st0, 0), { fotosEstudio: estudio }).fotoUrl];
  let st = st0;
  const trilha = [];
  for (let i = 0; i < 4; i++) {
    const atualUrl = applyDesign(ctxE.entradaDeDesign(st, 0), { fotosEstudio: estudio }).fotoUrl;
    const draft = { ...st, dados: { ...st.dados }, instrucoesLegenda: [] };
    aplicarAcoes(validarAcoes([{ tipo: "trocar_foto", origem: "outra_do_banco" }]), { draft, atual: st, marca: {} });
    Object.assign(draft, ctxE.fotoDaTroca(st, estudio, atualUrl));
    draft.historico = [...(st.historico ?? []), { versao: i + 1, fotoUrl: st.fotoUrl, fotoPropria: st.fotoPropria, fotoSeed: st.fotoSeed, fotoFonte: st.fotoFonte, enquadramento: st.enquadramento }];
    st = draft;
    const spec = applyDesign(ctxE.entradaDeDesign(st, 0), { fotosEstudio: estudio });
    trilha.push(st.fotoFonte === "estudio" ? spec.fotoUrl.split("/").pop() : `banco:${spec.fotoUrl.match(/photos\/(\d+)/)?.[1]}`);
    vistas.push(spec.fotoUrl);
  }
  const estudioNaTrilha = vistas.filter((u) => u.includes("st.ex"));
  check(new Set(estudioNaTrilha).size === estudioNaTrilha.length && estudioNaTrilha.length === 4 && trilha[trilha.length - 1].startsWith("banco:") &&
    !estudioNaTrilha.some((u) => u.includes("turma") || u.includes("sobrancelha") || u.includes("lifting")),
    `"troca a foto": ${vistas[0].split("/").pop()} → ${trilha.join(" → ")} (fotos reais compatíveis sem repetir, depois o banco do nicho)`);
  const unica = ctxE.fotoDaTroca(st0, [A], A.url);
  check(unica.fotoFonte === "generica" && !unica.fotoUrl, "estúdio com uma só foto compatível: \"troca a foto\" vai para o banco do nicho (nunca a mesma foto)");
  const entradaEst = ctxE.entradaDeDesign({ ...st0, fotoUrl: B.url, fotoFonte: "estudio" }, 0);
  check(entradaEst.fotoUrl === B.url && applyDesign(entradaEst, { fotosEstudio: estudio }).fotoEstudio && !applyDesign(entradaEst, { fotosEstudio: estudio }).fotoPropria,
    "foto do estúdio escolhida fica fixa no post (opção 1 e 2 e novas versões), sem virar \"foto da cliente\"");
  const voltaE = ctxE.fotoAnteriorDoHistorico({ ...st0, fotoUrl: B.url, fotoFonte: "estudio", historico: [{ ...st0, versao: 1 }] });
  check(voltaE && voltaE.fotoUrl === "" && voltaE.fotoFonte === undefined && voltaE.fotoSeed === 2, "\"volta a imagem que tava\" depois de trocar para outra foto do estúdio: volta a anterior");
  const op = ctxE.fotoDaOpcao({ ...st0, fotoUrl: B.url, fotoFonte: "estudio", alternativa: { enquadramento: { zoom: 1 } } }, 2);
  check(op.fotoUrl === B.url && op.fotoFonte === "estudio", "foto da outra opção leva a foto do estúdio junto (fotoFonte)");
}

console.log("▸ avisos só do turno, selo ≠ foto, kit de Story, foto da pessoa no estúdio e upload com nova tentativa");
{
  const cmd = await import("../lib/flow/commands.ts");
  const itp = await import("../lib/ai/interpret.ts");
  const ctxS = await import("../lib/flow/context.ts");
  const kitMod = await import("../lib/flow/story-kit.ts");
  const sp = await import("../lib/design/studio-photos.ts");
  const retry = await import("../lib/storage/retry.ts");

  // 1) naoSuportado só do turno atual.
  const hist = [
    { de: "cliente", texto: "deixa os cílios mais cheios" },
    { de: "bot", texto: "📸 Retocar detalhes dentro da foto eu não consigo (deixar os cílios mais cheios): eu não edito a pessoa na imagem." },
  ];
  check(cmd.naoSuportadoDoTurno("Muda a foto", ["deixar os cílios mais cheios na foto"], hist).length === 0 &&
    cmd.naoSuportadoDoTurno("Muda o estilo", ["deixar os cílios mais cheios"], hist).length === 0,
    "naoSuportado do turno anterior (cílios mais cheios) não volta em \"Muda a foto\" / \"Muda o estilo\"");
  check(cmd.naoSuportadoDoTurno("deixa os cílios mais cheios de novo", ["deixar os cílios mais cheios"], hist).length === 1 &&
    cmd.naoSuportadoDoTurno("aumenta a margem", ["aumentar a margem"], hist).length === 1,
    "pedido repetido de propósito ou pedido novo não suportado continua avisado");

  // 2) selo/desconto nunca move a foto.
  const interpFoto = (acoes, naoSuportado = []) => ({ intencao: "editar", resposta: "", insatisfeito: false, naoSuportado, acoes });
  check(ctxS.pedidoDePosicaoFoto("coloca o 30% mais para cima") === null && ctxS.pedidoDePosicaoFoto("sobe o desconto") === null &&
    ctxS.pedidoDePosicaoFoto("mais para cima") !== null,
    "\"coloca o 30% mais para cima\" não é posição da foto (\"mais para cima\" sozinho continua sendo)");
  const mover = itp.comSeloTratado("coloca o 30% mais para cima", itp.comMoverElementoAvisado("coloca o 30% mais para cima", interpFoto([{ tipo: "posicao_foto", horizontal: "manter", vertical: "topo" }])));
  check(!mover.acoes.some((a) => a.tipo === "posicao_foto") && mover.naoSuportado.length === 1 && /tira o selo/.test(mover.naoSuportado[0]) && /disposi/.test(mover.naoSuportado[0]),
    `"coloca o 30% mais para cima": a foto fica; aviso oferece tirar o selo ou trocar a disposição (${mover.naoSuportado[0]?.slice(0, 48)}…)`);
  const remover = itp.comSeloTratado("remove o 30% off ou reposiciona ele", itp.comMoverElementoAvisado("remove o 30% off ou reposiciona ele", interpFoto([{ tipo: "posicao_foto", horizontal: "manter", vertical: "topo" }], ["reposicionar o selo"])));
  check(remover.acoes.length === 1 && remover.acoes[0].tipo === "mostrar_elemento" && remover.acoes[0].elemento === "selo" && remover.acoes[0].visivel === false && !remover.naoSuportado.length,
    "\"remove o 30% off ou reposiciona ele\": esconde o selo, sem mover a foto e sem aviso de falha");
  const st = aplicar(remover.acoes).draft;
  check((st.ocultar ?? []).includes("selo") && st.enquadramento?.y == null, "aplicado: selo oculto e enquadramento da foto intacto");
  check(cmd.pedidoDoSelo("coloca o selo de volta") === null && cmd.pedidoDoSelo("muda o texto do selo para 30% off") === null,
    "\"coloca o selo de volta\" / mudar o texto do selo não são remover nem mover");

  // 3) Story: kit rápido, sem textão de feed nem hashtags.
  const kitCurso = kitMod.kitDeStory({ texto_destaque: "Curso de extensão de cílios", acao_promocional: "turma de dezembro com vagas limitadas", servicos: ["extensão de cílios"] });
  const txtCurso = kitMod.textoDoKitDeStory(kitCurso);
  check(kitCurso.chamada === "Garanta sua vaga aqui 👇" && kitCurso.engajamento?.tipo === "caixinha" && !/#/.test(txtCurso) && txtCurso.split("\n").length <= 2 && txtCurso.length < 160,
    `story de curso: adesivo "${kitCurso.chamada}" + caixinha de perguntas (${txtCurso.length} caracteres, sem hashtag)`);
  const kitPromo = kitMod.kitDeStory({ texto_destaque: "Black Friday", acao_promocional: "30% off em todos os procedimentos", servicos: ["Extensão de cílios", "Design de sobrancelhas"], selo: "30% OFF" });
  check(kitPromo.engajamento?.tipo === "enquete" && kitPromo.engajamento.opcoes?.length === 2 && kitPromo.chamada.length <= 32,
    `story de promoção: "${kitPromo.chamada}" + enquete (${kitPromo.engajamento?.opcoes?.join(" / ")})`);
  const kitSimples = kitMod.kitDeStory({ texto_destaque: "Bom dia", acao_promocional: "" });
  check(kitSimples.engajamento === null && /WhatsApp|link/.test(kitSimples.chamada), "story sem serviço nem oferta: só a chamada (sem enquete forçada)");
  check(kitMod.kitDeStory({ acao_promocional: "promo" }, 1).chamada !== kitMod.kitDeStory({ acao_promocional: "promo" }, 0).chamada, "\"outra legenda\" no story: outra frase do kit");

  // 4) Fotos do estúdio: Profissional / Retrato + busca por nota.
  check(sp.etiquetasDisponiveis(["Extensão de cílios"]).includes(sp.TAG_RETRATO), "nova etiqueta \"Profissional / Retrato\" no painel");
  const foto = (id, tags, extra = {}) => ({ id, url: `https://st.ex/fotos-estudio/b/${id}.jpg`, tags, criadaEm: "2026-11-23T00:00:00Z", ...extra });
  const fotosP = [foto("cilios", ["Extensão de cílios"]), foto("emily-retrato", [sp.TAG_RETRATO]), foto("emily-aula", [sp.TAG_CURSOS], { nota: "Emily dando aula" }), foto("recorte", [sp.TAG_RETRATO], { semFundo: true })];
  const pEmily = sp.pedidoDeFotoDaPessoa("usa a foto da Emily", "Emily Matos Studio");
  const achadasEmily = sp.fotosDaPessoa(fotosP, pEmily).map((f) => f.id);
  check(pEmily?.dona && pEmily.termos.includes("emily") && achadasEmily[0] === "emily-aula" && achadasEmily.includes("emily-retrato") && !achadasEmily.includes("cilios"),
    `"usa a foto da Emily": nota com o nome primeiro, depois Profissional / Retrato (${achadasEmily.join(", ")})`);
  const pDona = sp.pedidoDeFotoDaPessoa("coloca foto da proprietária", "Emily Matos Studio");
  const pMinha = sp.pedidoDeFotoDaPessoa("usa uma foto minha", "Emily Matos Studio");
  check(pDona?.dona && pMinha?.dona && sp.fotosDaPessoa(fotosP, pDona, true)[0].id === "recorte",
    "\"foto da proprietária\" / \"uma foto minha\" → retratos (com preferência pela recortada quando pedida)");
  check(sp.pedidoDeFotoDaPessoa("troca a foto", "Emily Matos Studio") === null && sp.pedidoDeFotoDaPessoa("usa a foto do banco", "Emily Matos Studio") === null &&
    sp.fotosDaPessoa(fotosP, sp.pedidoDeFotoDaPessoa("usa a foto da Ana", "Emily Matos Studio")).length === 0,
    "\"troca a foto\" / \"foto do banco\" não são pedido de pessoa; \"foto da Ana\" sem nota com Ana → fallback");
  const novoComEmily = sp.escolherFotoEstudio(fotosP, { texto_destaque: "Lash lifting", servicos: ["lash lifting"], mensagem_original: "faz um post de lash lifting com a foto da Emily" }, 0, "Emily Matos Studio");
  check(novoComEmily?.id === "emily-aula", "post novo \"com a foto da Emily\": a foto dela vem antes do tema");
  check(sp.fotoEstudioValida({ id: "x", url: "https://st.ex/x.png", tags: [], semFundo: true }).semFundo === true &&
    sp.fotoEstudioValida({ id: "y", url: "https://st.ex/y.jpg", tags: [] }).semFundo === undefined,
    "catálogo guarda semFundo só nas fotos recortadas");

  // 5) Upload da arte com nova tentativa (a opção 2 sumia num HTTP 520 passageiro).
  let n = 0;
  const ok = await retry.comNovasTentativas(async () => {
    n++;
    if (n < 3) throw new Error("Supabase Storage (arte x/v1-opcao2.jpg): HTTP 520 error");
    return "url";
  }, { esperaMs: 1 });
  let m = 0;
  const regra = await retry.comNovasTentativas(async () => { m++; throw new Error("HTTP 413 payload too large"); }, { esperaMs: 1 }).catch(() => "falhou");
  check(ok === "url" && n === 3 && regra === "falhou" && m === 1, "upload: HTTP 520 tenta de novo e passa na 3ª; erro de regra (413) não repete");
}

console.log("▸ Campanha Pro: quando ativar (campanha de impacto) e quando manter o rodízio de sempre");
{
  const ctxC = await import("../lib/flow/context.ts");
  const p = (t, d = {}) => ctxC.pedidoDeCampanhaPro(t, d);
  check(p("faz no estilo campanha a promoção de cílios")?.explicito && p("quero um pôster promocional de lash lifting")?.explicito && p("faz com estilo Black Friday")?.explicito,
    "pedido explícito (\"estilo campanha\", \"pôster promocional\", \"estilo Black Friday\") ativa o Campanha Pro");
  check(p("black friday de extensão de cílios com 30%")?.motivo === "Black Friday" && p("promo especial", { tema_comemorativo: { nome: "Black Friday" } })?.motivo === "Black Friday",
    "Black Friday (no pedido ou no tema extraído) ativa");
  check(Boolean(p("lançamento do curso de lash lifting")) && Boolean(p("formação em extensão de cílios com 40% de desconto")) && Boolean(p("abri as inscrições da turma nova de brow lamination")),
    "lançamento de formação/curso ou formação com desconto forte (≥ 30%) ativa");
  check(Boolean(p("promo", { ofertas: [{ nome: "VIP", destaque: "50%" }, { nome: "Turma", destaque: "30%" }] })), "2 ofertas na mesma arte ativam");
  check(!p("promoção de extensão de cílios por 120 reais") && !p("design de sobrancelhas com 20% de desconto") && !p("curso de lash lifting com 10% de desconto") && !p("bom dia, faz um post sobre cuidados com os cílios"),
    "posts comuns do dia a dia (serviço com preço, 20% off, curso com desconto leve) seguem o rodízio dos 7 estilos");
  const alt = ctxC.estiloAlternativo("campanha", { layoutPadrao: "auto", layoutsPreferidos: [] });
  check(alt && alt !== "campanha" && ctxC.estiloAlternativo("editorial", {}) !== "campanha" && ctxC.estiloAlternativo("bloco", {}) !== "campanha",
    `opção 2 de um Campanha Pro sai num estilo do rodízio (${alt}); o rodízio nunca cai no Campanha Pro`);
}

console.log("▸ teste real no WhatsApp: etapa da legenda, assunto do post, voz de formação, avisos falsos, cores do Campanha Pro e Opção 2");
{
  const itpL = await import("../lib/ai/interpret.ts");
  const ctxL = await import("../lib/flow/context.ts");
  const cap = await import("../lib/design/caption.ts");
  const { paletaDaCampanha } = await import("../lib/render/layouts.ts");
  const { hexToHsl } = await import("../lib/design/color.ts");
  const correcao = "O advanced brow é sobre brow lamination que é sobrancelhas não cilios";
  check(!itpL.pedeMexerNaArte(correcao) && ctxL.pareceCorrecaoDeAssunto(correcao) && itpL.pedeMexerNaArte("muda a cor do título") && itpL.pedeMexerNaArte("troca a foto da arte"),
    "etapa da legenda: correção de assunto NÃO é pedido de arte (só legenda + contexto); \"muda a cor do título\" / \"troca a foto\" são");
  check(ctxL.tituloTrocaDeAssunto("Advanced Brow", ["extensão de cílios"], "Curso de extensão de cílios") &&
    !ctxL.tituloTrocaDeAssunto("Turma VIP: Extensão de Cílios", ["extensão de cílios"], "Curso de extensão de cílios") &&
    !ctxL.tituloTrocaDeAssunto("Black Friday", ["extensão de cílios"], "Curso de extensão de cílios"),
    "título trocado para outro procedimento (\"Advanced Brow\") sincroniza o assunto; \"Turma VIP: Extensão…\" e \"Black Friday\" não");
  check(ctxL.pedeTituloNovoSemDitar("Já troco o nome Curso de Extensão de Cílios para algo mais chamativo") && ctxL.pedeTituloNovoSemDitar("troca o título por algo mais chamativo") &&
    !ctxL.pedeTituloNovoSemDitar("troca o título para Turma VIP") && !ctxL.pedeTituloNovoSemDitar("coloca no título \"Advanced Brow\""),
    "\"troca o título por algo mais chamativo\" pede título NOVO; \"para Turma VIP\" / texto entre aspas é ditado");

  // Avisos alucinados (logs reais).
  const i = (acoes, naoSuportado) => itpL.semRestricaoFalsa({ intencao: "editar", resposta: "", insatisfeito: false, acoes, naoSuportado });
  check(i([{ tipo: "mostrar_elemento", elemento: "selo", visivel: true }, { tipo: "oferta", descricao: "50% de desconto", selo: "50% OFF" }], ["adicionar um card"]).naoSuportado.length === 0 &&
    i([{ tipo: "texto_arte", titulo: "Curso", subtitulo: "" }, { tipo: "cor_texto", alvo: "titulo", cor: "#F7ACCF" }], ["mudar a cor do título para outra que não está nas cores da marca"]).naoSuportado.length === 0 &&
    i([{ tipo: "texto_arte", titulo: "Advanced Brow", subtitulo: "" }], ["Não é possível mudar o título para algo que não está relacionado ao curso."]).naoSuportado.length === 0 &&
    i([{ tipo: "cor_fundo", cor: "#000000" }], ["aumentar a margem"]).naoSuportado.length === 1,
    "\"adiciona um card 50%\", trocar título e cor do título: sem falso \"não suportado\" (pedido realmente fora fica)");

  // Copy de formação e Black Friday no feminino.
  check(cap.generoBlackFriday("Neste Black Friday, no Black Friday e do Black Friday") === "Nesta Black Friday, na Black Friday e da Black Friday" &&
    cap.polirLegenda("NESTE BLACK FRIDAY por apenas R$ 99") === "NESTA BLACK FRIDAY por R$ 99",
    "\"Black Friday\" sempre no feminino (Nesta / na / da)");
  check(["Dê o próximo passo", "você sonha em se tornar lash", "seja uma verdadeira especialista", "transforme seu olhar"].every((f) => cap.clichesNaLegenda(f).length === 1),
    "clichês novos bloqueados: \"próximo passo\", \"sonha em se tornar\", \"verdadeira especialista\", \"transforme seu olhar\"");
  const cursoIn = { ...dados, texto_destaque: "Extensão de Cílios: Transforme seu Olhar", subtitulo: "Aproveite a promoção especial de Black Friday", acao_promocional: "Black Friday no curso de extensão de cílios com 50% de desconto", servicos: ["curso de extensão de cílios"], selo: "50% OFF", mensagem_original: "vamos fazer uma black friday, promoção, curso de extensão de cílios com 50% de desconto" };
  const specCurso = applyDesign(cursoIn, {});
  check(!/TRANSFORME/.test(specCurso.titulo) && /EXTENSÃO DE CÍLIOS/.test(specCurso.titulo) && !/aproveite/i.test(specCurso.subtitulo) && cap.ehPostDeCurso(cursoIn),
    `post de curso: título "${specCurso.titulo}" sem chamada de atendimento; subtítulo genérico trocado ("${specCurso.subtitulo}")`);
  const specNeste = applyDesign({ ...cursoIn, texto_destaque: "Neste Black Friday" }, {});
  check(/NESTA BLACK FRIDAY/.test(specNeste.titulo), `título da arte com "Black Friday" no feminino ("${specNeste.titulo}")`);

  // Card "50% DE DESCONTO" no Campanha Pro.
  const card = applyDesign({ ...cursoIn, layoutStyle: "campanha", acao_promocional: "Promoção Black Friday no curso de extensão de cílios. 50% de desconto" }, {});
  check(card.campanha.ofertas[0]?.numero === "50%" && card.campanha.ofertas[0]?.complemento === "DE DESCONTO", "card do Campanha Pro: \"50% DE DESCONTO\" quando ela disse \"50% de desconto\"");

  // corTitulo e Ônix & Ouro no Campanha Pro.
  const bf = applyDesign({ ...cursoIn, layoutStyle: "campanha", sazonal: { id: "black_friday", modo: "tema" } }, { paleta: { fundo: "#373F47", titulo: "#F7ACCF", destaque: "#D49FAF", texto: "#E0E0E0" } });
  const cpBF = paletaDaCampanha(bf);
  const matiz = (h) => hexToHsl(h)[0];
  check(Math.abs(matiz(cpBF.destaque) - matiz("#D4B483")) < 12 && contrastRatio(cpBF.destaque, cpBF.fundo) >= 4.5,
    `Black Friday (Ônix & Ouro) no Campanha Pro: destaque/glow no dourado da data (${cpBF.destaque}), não no rosa da marca`);
  const comCor = applyDesign({ ...cursoIn, layoutStyle: "campanha", corTitulo: "#F7ACCF" }, {});
  const cpCor = paletaDaCampanha(comCor);
  check(comCor.corTituloPedida === "#F7ACCF" && Math.abs(matiz(cpCor.titulo) - matiz("#F7ACCF")) < 12 && contrastRatio(cpCor.titulo, cpCor.fundo) >= 4.5 && cpCor.titulo !== paletaDaCampanha(applyDesign({ ...cursoIn, layoutStyle: "campanha" }, {})).titulo,
    `corTitulo pedida no Campanha Pro: título rosa (${cpCor.titulo}, ${contrastRatio(cpCor.titulo, cpCor.fundo).toFixed(1)}:1) em vez do branco`);

  // Opção 2 fora do Campanha Pro evita a foto recortada.
  const fotosO = [
    { id: "recorte", url: "https://st.ex/recorte.png", tags: [], semFundo: true, criadaEm: "x" },
    { id: "normal", url: "https://st.ex/normal.jpg", tags: [], criadaEm: "x" },
  ];
  const bloco = [0, 1, 2, 3].map((s) => applyDesign({ ...cursoIn, layoutStyle: "bloco", fotoSeed: s }, { fotosEstudio: fotosO }).fotoUrl);
  const camp = applyDesign({ ...cursoIn, layoutStyle: "campanha", fotoSeed: 0 }, { fotosEstudio: fotosO });
  check(bloco.every((u) => u.endsWith("/normal.jpg")) && camp.fotoUrl.endsWith("/recorte.png") && camp.fotoSemFundo,
    "Opção 2 (Bloco de Cor) usa a foto normal com fundo; o Campanha Pro fica com a recortada");
}

console.log("▸ briefing relâmpago do Campanha Pro, cursos reais e endereço do Kit da marca, vitrine completa");
{
  const ctxB = await import("../lib/flow/context.ts");
  const { brandProfileSchema: schemaB, DEFAULT_BRAND_PROFILE: defB } = await import("../lib/validations/brand-settings.ts");
  const cursos = ["Advanced Brow", "Formação em Extensão de Cílios"];
  const endereco = "Centro · Teixeira de Freitas";
  const curto = "Fala chat, vamos fazer uma black friday, promoção, curso de sobrancelha.";
  const b = ctxB.briefingRelampago(curto, { cursos, endereco });
  check(b && b.faltam.includes("curso") && b.cursos.includes("Advanced Brow") && ["oferta", "modalidade", "data", "urgencia", "bonus", "endereco"].every((k) => b.faltam.includes(k)),
    `pedido curto de Black Friday de curso aciona o briefing (pergunta: ${b?.faltam.join(", ")})`);
  const msgB = MSG.briefingRelampago(b, endereco);
  check(/Advanced Brow/.test(msgB) && /VIP ou turma/.test(msgB) && /Centro · Teixeira de Freitas/.test(msgB) && /⚡ Gerar direto/.test(msgB) && msgB.split("\n").length <= 12,
    "1 mensagem curta: sugere o curso cadastrado, pergunta só o que faltou e oferece \"⚡ Gerar direto\"");
  check(ctxB.briefingRelampago("Black Friday da formação VIP com 50% de desconto, só esta semana", { cursos }) === null &&
    ctxB.briefingRelampago("promoção de extensão de cílios por 120 reais", { cursos }) === null &&
    ctxB.briefingRelampago("bom dia, faz um post sobre cuidados com os cílios", { cursos }) === null,
    "pedido já completo (2+ detalhes) ou post comum do dia a dia: gera direto, sem briefing");
  check(ctxB.pulaBriefing("pode gerar assim") && ctxB.pulaBriefing("só isso") && ctxB.pulaBriefing("gera direto") && !ctxB.pulaBriefing("50% de desconto, turma VIP"),
    "\"pode gerar assim\" / \"só isso\" pulam o briefing; resposta com detalhes não");
  const resposta = "Advanced Brow, 50% de desconto, turma VIP, datas combinadas comigo, só esta semana, inclui apostila e certificado, coloca o endereço";
  const mesclado = ctxB.mesclarBriefing(curto, resposta, endereco);
  check(mesclado.startsWith("Fala chat, vamos fazer uma black friday") && mesclado.includes("Detalhes: Advanced Brow, 50%") && mesclado.includes(`Local: ${endereco}`) &&
    !ctxB.mesclarBriefing(curto, "50%, sem o endereço", endereco).includes("Local:"),
    "resposta do briefing mesclada ao pedido (endereço cadastrado só quando ela pede)");
  const spec = applyDesign({
    ...dados, texto_destaque: "Black Friday Advanced Brow", subtitulo: "Formação em brow lamination", selo: "50% OFF", servicos: ["Advanced Brow"],
    acao_promocional: "Black Friday do Advanced Brow com 50% de desconto", mensagem_original: mesclado, layoutStyle: "campanha", sazonal: { id: "black_friday", modo: "tema" },
    ofertas: [{ nome: "Turma VIP", destaque: "50% de desconto" }], modalidade: "Turma VIP", detalhe_agenda: "Datas combinadas comigo", urgencia: "Só esta semana",
    bonus: "Inclui apostila e certificado", local_horario: endereco,
  }, {});
  const k = spec.campanha;
  check(k.ofertas.length === 1 && k.modalidade && k.agenda && k.urgencia && k.bonus === "Inclui apostila e certificado" && k.local === endereco && k.titulo === "BLACK FRIDAY",
    `briefing respondido preenche os blocos (oferta, modalidade, agenda, urgência, bônus, local) — ${JSON.stringify({ b: k.bonus, l: k.local })}`);
  const inventado = applyDesign({ ...dados, layoutStyle: "campanha", selo: "", mensagem_original: curto, bonus: "Ganhe um kit de pinças", local_horario: "Shopping Center, loja 12" }, {});
  check(!inventado.campanha.bonus && !inventado.campanha.local, "bônus e local que a cliente NÃO disse não entram no pôster");
  check(schemaB.safeParse({ ...defB, nomeMarca: "Studio", instaName: "studio", nicho: "lash designer", cursos, endereco }).success &&
    defB.cursos.length === 0 && defB.endereco === "" && !schemaB.safeParse({ ...defB, nomeMarca: "Studio", instaName: "studio", nicho: "lash", cursos: Array.from({ length: 13 }, (_, i) => `Curso ${i}`) }).success,
    "Kit da marca: cursos e endereço opcionais (vazios por padrão, retrocompatíveis; no máximo 12 cursos)");
}

{
  const capR = await import("../lib/design/caption.ts");
  const { citadoPelaCliente: citR } = await import("../lib/design/engine.ts");
  check(capR.semFrasesComCliche("Gancho forte. Não perca essa chance!\n\nBenefício real aqui. Você merece.\n\nMe chama.") === "Gancho forte.\n\nBenefício real aqui.\n\nMe chama.",
    "rede final da legenda: a frase com clichê que o GPT insistiu sai (o resto fica)");
  check(citR("09h às 18h · Centro", "horário das 9h às 18h, coloca o endereço. Local: Centro"), "\"09h\" confere com \"9h\" dito pela cliente");
}

{
  const base8 = { ...dados, servicos: ["Advanced Brow"], acao_promocional: "Black Friday no curso Advanced Brow com 50% de desconto", mensagem_original: "black friday do curso advanced brow com 50% de desconto", selo: "50% OFF" };
  const s8 = applyDesign({ ...base8, texto_destaque: "Transforme seu olhar", subtitulo: "Aproveite a Black Friday para se especializar" }, {});
  check(s8.titulo === "ADVANCED BROW" && !/aproveite/i.test(s8.subtitulo), `curso: título que era só "Transforme seu olhar" volta ao nome do curso ("${s8.titulo}"); subtítulo "Aproveite…" trocado ("${s8.subtitulo}")`);
}

console.log("▸ Campanha Pro: 2 cursos (1 fora do painel), editar/tirar blocos, nome do curso maior, bônus inteiro");
{
  const ctxC = await import("../lib/flow/context.ts");
  const { MAX_BONUS } = await import("../lib/design/engine.ts");
  const pedidoReal = "Black Friday cursos de extensão de cílios + curso Advanced Brow com 50% de desconto, turma VIP, dia 12/12, até dia 01/10, certificado, apostila, todo material incluso";
  const dadosC = {
    ...dados, texto_destaque: "Black Friday Advanced Brow", subtitulo: "Formação com 50% de desconto", selo: "50% OFF",
    servicos: ["Extensão de cílios", "Advanced Brow"], acao_promocional: "Black Friday: 50% de desconto nos cursos de extensão de cílios e Advanced Brow até dia 01/10",
    ofertas: [{ nome: "Advanced Brow", destaque: "50% de desconto" }], modalidade: "Turma VIP", detalhe_agenda: "Dia 12/12", urgencia: "Até dia 01/10",
    bonus: "Certificado, apostila, todo material incluso", local_horario: "",
  };
  const stC = { ...base, dados: dadosC, mensagens: [pedidoReal], layoutStyle: "campanha", composicao: 0, fotoPropria: false, fotoUrl: "", sazonal: { id: "black_friday", modo: "tema" } };
  const specDe = (st) => applyDesign(ctxC.entradaDeDesign(st, 1), marca);
  const k0 = specDe(stC).campanha;
  check(k0.ofertas.length === 2 && k0.ofertas.map((o) => o.nome).join("|") === "EXTENSÃO DE CÍLIOS|ADVANCED BROW" && k0.ofertas.every((o) => o.numero === "50%" && o.complemento === "DE DESCONTO"),
    `mesma condição para 2 cursos (Extensão de cílios NÃO cadastrado + Advanced Brow) → 2 cards nomeados [${k0.ofertas.map((o) => `${o.nome} ${o.numero} ${o.complemento}`).join(" / ")}]`);
  check(k0.bonus === "Certificado, apostila, todo material incluso" && MAX_BONUS >= 56, `bônus inteiro, sem cortar "incluso" ("${k0.bonus}")`);
  const ed = (m) => ctxC.edicaoDaCampanha(m, k0);
  const so = (m, campo, valor = "") => { const r = ed(m); return r.length === 1 && r[0].campo === campo && r[0].valor === valor; };
  check(so("Tira o até dia 01/10", "urgencia") && so("Remova o dia de encerramento", "urgencia") && so("tira a data 12/12", "detalhe_agenda") && so("tira o VIP", "modalidade"),
    `"tira o até dia 01/10" / "remova o dia de encerramento" → urgencia ""; "tira a data 12/12" → agenda; "tira o VIP" → modalidade [${JSON.stringify(ed("Remova o dia de encerramento"))}]`);
  check(so("muda o bônus para Certificado incluso", "bonus", "Certificado incluso") && so("Muda o nome do curso para Lash Expert", "titulo_script", "Lash Expert"),
    "\"muda o bônus para …\" e \"muda o nome do curso para …\" trocam o bloco certo");
  check(!ed("tira o selo").length && !ed("muda a cor do título para rosa").length && !ed("aumenta o texto").length && !ed("tira o 50%").length,
    "selo, cor do título e tamanho do texto continuam nas ações próprias (nada de editar_campanha)");
  // Aplicado: o bloco some da arte; o subtítulo (que nem aparece no pôster) fica como estava.
  const apl = (acoes, st = stC) => {
    const draft = { ...st, dados: { ...st.dados } };
    aplicarAcoes(validarAcoes(acoes), { draft, atual: st, marca: {}, campanha: specDe(st).campanha });
    return draft;
  };
  const semPrazo = apl(ed("Tira o até dia 01/10"));
  const kSem = specDe({ ...semPrazo, mensagens: [...stC.mensagens, "Tira o até dia 01/10"] }).campanha;
  check(kSem.urgencia === null && semPrazo.dados.subtitulo === dadosC.subtitulo && kSem.agenda && kSem.modalidade && kSem.bonus && kSem.ofertas.length === 2,
    "\"Tira o até dia 01/10\" limpa SÓ a urgência do pôster (subtítulo intacto, os outros blocos ficam)");
  const semScript = apl([{ tipo: "editar_campanha", campo: "titulo_script", valor: "" }]);
  const kNoScript = specDe(semScript).campanha;
  check(kNoScript.tituloScript === null && !/advanced/i.test(semScript.dados.texto_destaque), `nome do curso tirado não volta pela manchete (título "${semScript.dados.texto_destaque}")`);
  const outroNome = apl([{ tipo: "editar_campanha", campo: "titulo_script", valor: "Lash Expert" }]);
  check(specDe({ ...outroNome, mensagens: [...stC.mensagens, "muda o nome do curso para Lash Expert"] }).campanha.tituloScript === "Lash Expert" && /lash expert/i.test(outroNome.dados.texto_destaque),
    "\"muda o nome do curso para Lash Expert\" troca o script (e o fim do título acompanha)");
  const bonusNovo = apl([{ tipo: "editar_campanha", campo: "bonus", valor: "Kit de pinças de presente" }]);
  check(specDe({ ...bonusNovo, mensagens: [...stC.mensagens, "muda o bônus para Kit de pinças de presente"] }).campanha.bonus === "Kit de pinças de presente", "bônus trocado a pedido entra como ela ditou");
  // "Aumenta o nome do curso": só o script cresce.
  check(ctxC.pedidoDeTamanhoDoScript("Aumenta o nome do curso", k0.tituloScript) === "maior" && ctxC.pedidoDeTamanhoDoScript("Aumenta o nome 'advanced Brow'", k0.tituloScript) === "maior" &&
    ctxC.pedidoDeTamanhoDoScript("diminui o nome do curso", k0.tituloScript) === "menor" && ctxC.pedidoDeTamanhoDoScript("aumenta o texto", k0.tituloScript) === null,
    `"aumenta o nome do curso" / "aumenta o nome 'advanced Brow'" → só o nome do curso (script "${k0.tituloScript}")`);
  const big = apl([{ tipo: "tamanho_texto", direcao: "maior", alvo: "nome_curso" }]);
  const big2 = apl([{ tipo: "tamanho_texto", direcao: "maior", alvo: "nome_curso" }], big);
  check(big.escalaScript === 1.25 && big2.escalaScript === 1.5 && !big.escalaTexto && specDe(big2).escalaScript === 1.5,
    `nome do curso maior em passos de 25% (1 → ${big.escalaScript} → ${big2.escalaScript}), título intacto`);
  // Subtítulo com "Vagas limitadas" que ela não disse sai.
  const vagas = applyDesign({ ...dadosC, subtitulo: "Vagas limitadas · Até dia 01/10", mensagem_original: "Black Friday do Advanced Brow com 50% de desconto até dia 01/10", layoutStyle: "editorial" }, marca);
  check(!/vagas/i.test(vagas.subtitulo), `subtítulo sem "Vagas limitadas" inventado ("${vagas.subtitulo}")`);
}

console.log("▸ Campanha Pro: Opção 1 e Opção 2 no mesmo pôster, em composições diferentes");
{
  const ctxO = await import("../lib/flow/context.ts");
  const brandAuto = { layoutPadrao: "auto", duasOpcoes: true };
  const o2 = (c) => ctxO.opcao2DaCampanha({ layoutStyle: "campanha", composicao: c }, brandAuto);
  check(o2(0)?.composicao === 1 && o2(1)?.composicao === 2 && o2(2)?.composicao === 0 && o2(undefined)?.composicao === 1 && o2(0)?.layoutStyle === "campanha",
    "opção 2 do Campanha Pro: o mesmo estilo na composição seguinte (Palco Lateral → Manchete Topo → Palco Invertido)");
  check(ctxO.opcao2DaCampanha({ layoutStyle: "campanha", composicao: 0 }, { ...brandAuto, duasOpcoes: false }) === null &&
    ctxO.opcao2DaCampanha({ layoutStyle: "campanha", composicao: 0 }, { layoutPadrao: "editorial" }) === null &&
    ctxO.opcao2DaCampanha({ layoutStyle: "campanha", composicao: 0 }, { layoutPadrao: "campanha" })?.composicao === 1 &&
    ctxO.opcao2DaCampanha({ layoutStyle: "bloco", composicao: 0 }, brandAuto) === null,
    "arte única com 2 opções desligadas ou estilo fixo no painel; post comum segue o rodízio de estilos");
  // As duas artes de verdade: opção 1 com a paleta da Black Friday (Ônix & Ouro), opção 2 com a da marca, composições distintas.
  const msgO = "Black Friday do Advanced Brow com 50% de desconto, turma VIP";
  const st1 = { ...base, layoutStyle: "campanha", composicao: 0, fotoPropria: false, fotoUrl: "", mensagens: [msgO], sazonal: { id: "black_friday", modo: "tema" },
    dados: { ...dados, texto_destaque: "Black Friday Advanced Brow", selo: "50% OFF", servicos: ["Advanced Brow"], acao_promocional: msgO, modalidade: "Turma VIP" } };
  const op = ctxO.opcao2DaCampanha(st1, brandAuto);
  const st2 = { ...st1, layoutStyle: op.layoutStyle, composicao: op.composicao, sazonal: undefined };
  const s1 = applyDesign(ctxO.entradaDeDesign(st1, 1), marca), s2 = applyDesign(ctxO.entradaDeDesign(st2, 1), marca);
  check(s1.layoutStyle === "campanha" && s2.layoutStyle === "campanha" && s1.composicao === 0 && s2.composicao === 1 && s1.paleta.fundo !== s2.paleta.fundo &&
    s2.campanha.titulo === "BLACK FRIDAY" && s2.campanha.ofertas.length === 1 && visualSignature(s1) !== visualSignature(s2),
    `campanha com 2 opções: Opção 1 (Palco Lateral, ${s1.paleta.fundo}) e Opção 2 (Manchete Topo, ${s2.paleta.fundo}) — ambas Campanha Pro, manchete "BLACK FRIDAY" nas duas`);
  const msgPro = MSG.campanhaPro(["Palco Lateral", "Manchete Topo"], true);
  check(/2 opções/.test(msgPro) && /Campanha Pro/.test(msgPro) && /Palco Lateral/.test(msgPro) && /Manchete Topo/.test(msgPro) && /outro estilo/.test(msgPro) && /editorial/.test(msgPro),
    "mensagem: as 2 opções vieram no Campanha Pro em disposições diferentes (e outro estilo é só pedir)");
  check(/opção 2 segue o seu estilo/.test(MSG.campanhaPro(null, true)) && !/opção/.test(MSG.campanhaPro(null, false).replace("Campanha Pro", "")), "arte única / opção 2 em outro estilo: mensagem de antes");
}

console.log("▸ Agenda no WhatsApp: aviso da vitrine com botões de 1 toque, link de confirmação e URL pública");
{
  const ag = await import("../lib/agenda/texto.ts");
  const { urlPublica } = await import("../lib/site-url.ts");
  const id = "3f2b6a1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
  const botoes = [ag.BOTOES_AGENDA.confirmar(id), ag.BOTOES_AGENDA.cancelar(id), ag.BOTOES_AGENDA.dia("2026-11-27")];
  check(botoes.every((b) => [...b.title].length <= 20 && b.id.length <= 256) && botoes.map((b) => b.title).join("|") === "✅ Confirmar|❌ Cancelar|📅 Agenda do dia",
    `3 botões dentro do limite da Meta (${botoes.map((b) => b.title).join(" · ")})`);
  check(JSON.stringify(ag.botaoDaAgenda(botoes[0].id)) === JSON.stringify({ acao: "confirmar", id }) && ag.botaoDaAgenda(botoes[1].id)?.acao === "cancelar" &&
    ag.botaoDaAgenda(botoes[2].id)?.dia === "2026-11-27" && ag.botaoDaAgenda("aprovar_arte") === null && ag.botaoDaAgenda("ag_confirmar:'; drop table") === null,
    "ids dos botões lidos com segurança (uuid / data; resto ignorado)");
  const d = { nome: "Lorena Prado", servico: "Brow Lamination", dia: "2026-11-27", hora: "14:00", preco: 150 };
  const padraoPainel = "Olá [NOME]! ✨ Confirmamos seu horário na Emily Matos hoje às [HORA]. Até logo!";
  const outroDia = ag.mensagemParaCliente(padraoPainel, d, "2026-11-24");
  const mesmoDia = ag.mensagemParaCliente(padraoPainel, d, "2026-11-27");
  check(outroDia === "Olá Lorena! ✨ Confirmamos seu horário na Emily Matos sexta-feira, 27/11 às 14:00. Até logo!" && /hoje às 14:00/.test(mesmoDia),
    `modelo do painel ("hoje às [HORA]") com a data certa em outro dia: "${outroDia}"`);
  check(ag.mensagemParaCliente("", d, "2026-11-24") === "Olá Lorena! ✨ Confirmamos seu horário de Brow Lamination sexta-feira, 27/11 às 14:00. Até logo!" &&
    ag.mensagemParaCliente("Oi [NOME], te espero [DATA] às [HORA] para [SERVICO] ([PRECO])", d, "2026-11-24").includes("sexta-feira, 27/11 às 14:00 para Brow Lamination (R$"),
    "sem modelo salvo: mensagem padrão elegante; tag [DATA] também funciona");
  const link = ag.linkParaCliente("(73) 99999-0000", outroDia);
  check(link?.startsWith("https://wa.me/5573999990000?text=") && decodeURIComponent(link.split("text=")[1]) === outroDia && ag.linkParaCliente("", outroDia) === null,
    "link wa.me clicável com a mensagem pronta (e null sem telefone)");
  const lista = ag.listaDoDia("2026-11-27", [
    { hora: "14:00", horaFim: "15:00", cliente: "Lorena Prado", servico: "Brow Lamination", status: "confirmado", valor: 150 },
    { hora: "09:00", horaFim: "10:30", cliente: "Ana Lima", servico: "Extensão de cílios", status: "agendado", valor: 180 },
    { hora: "11:00", cliente: "Carla", servico: "Design", status: "cancelado", valor: 60 },
  ], "2026-11-24");
  check(lista.indexOf("09:00") < lista.indexOf("14:00") && /Ana\* — Extensão de cílios \(⏳ a confirmar\)/.test(lista) && /2 atendimentos · total previsto R\$\s330,00/.test(lista) && /❌ cancelado/.test(lista),
    "agenda do dia em ordem, com status e total previsto (sem os cancelados)");
  check(/Dia livre/.test(ag.listaDoDia("2026-11-27", [], "2026-11-24")), "dia sem atendimentos: \"Dia livre\"");
  const resumo = ag.resumoNovoAgendamento({ cliente: "Lorena Prado", telefone: "(73) 99999-0000", whatsapp: "5573999990000", servico: "Brow Lamination", valor: 150, dia: "2026-11-27", hora: "14:00", horaFim: "15:00", painelUrl: "https://estudio.exemplo.com" });
  check(/Lorena Prado/.test(resumo) && /Brow Lamination — R\$\s150,00/.test(resumo) && /das 14:00 às 15:00/.test(resumo) && resumo.length <= 1024 && /https:\/\/estudio\.exemplo\.com\/dashboard\/agenda\?dia=2026-11-27/.test(resumo),
    "resumo limpo do novo agendamento (cliente, procedimento, data, horário, valor) cabe no corpo interativo");
  check(urlPublica("http://localhost:3000", { NEXT_PUBLIC_SITE_URL: "https://estudio.exemplo.com/" }) === "https://estudio.exemplo.com" &&
    urlPublica("http://localhost:3000", { NEXT_PUBLIC_APP_URL: "estudio.app" }) === "https://estudio.app" &&
    urlPublica("https://x.ngrok-free.dev", {}) === "https://x.ngrok-free.dev" &&
    urlPublica("http://localhost:3000", { NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }) === "http://localhost:3000" &&
    urlPublica("http://localhost:3000", {}) === "http://localhost:3000",
    "aviso usa a URL pública configurada (localhost só como último recurso, em desenvolvimento)");
}

if (process.argv.includes("--gpt")) {
  console.log("▸ GPT: interpretador com frases livres");
  const { readFileSync } = await import("node:fs");
  for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const i = l.indexOf("=");
    if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  const { interpretMessage } = await import("../lib/ai/interpret.ts");
  const { writeCaption } = await import("../lib/ai/openai.ts");
  const arte = { composicao: "Texto na base", titulo: "Extensão de cílios fio a fio", subtitulo: "Olhar marcante e natural", oferta: "extensão de cílios fio a fio por R$ 120", selo: "R$ 120", servicos: ["extensão de cílios"], botao: "padrão do nicho", formato: "feed", estilo: "editorial", fundo: "da marca", destaque: "da marca", corTitulo: "da marca", corTexto: "da marca", logo: 1.8, zoom: 1, rotacao: 0, brilho: 1, foto: "banco profissional" };
  const estado = (etapa, extra = {}) => ({ etapa, minutosAtras: 2, arte, podeDesfazer: true, legenda: etapa === "legenda" ? "Seu olhar pronto ao acordar.\n\nExtensão fio a fio por R$ 120, leve e natural.\n\nMe chama no WhatsApp e garanta seu horário." : "", pedidosDeLegenda: [], ...extra });
  const tipos = (r) => r.acoes.map((a) => a.tipo);
  const casos = [
    ["coloca um texto mais atraente que envolva os leitores", estado("arte"), (r) => r.intencao === "editar" && tipos(r).includes("texto_arte"), "texto sem dizer onde (etapa da arte) → muda o texto DA ARTE (legenda opcional)"],
    ["deixa o fundo preto, o título dourado e aumenta a logo", estado("arte"), (r) => ["cor_fundo", "cor_texto", "logo"].every((x) => tipos(r).includes(x)) && r.acoes.find((a) => a.tipo === "cor_texto")?.alvo === "titulo", "três ajustes numa frase"],
    ["a foto tá deitada, gira ela", estado("arte"), (r) => tipos(r).includes("girar_foto"), "girar foto"],
    ["a foto ficou meio escura", estado("arte"), (r) => r.acoes.some((a) => a.tipo === "brilho_foto" && a.direcao === "mais_claro"), "clarear foto"],
    ["desfaz, a anterior tava melhor", estado("arte"), (r) => tipos(r).includes("desfazer"), "desfazer"],
    ["aumenta a margem e troca a fonte pra uma cursiva", estado("arte"), (r) => r.naoSuportado.length >= 1 && !tipos(r).some((x) => x.startsWith("cor")) && (!tipos(r).includes("estilo") || !mentionsLayout("aumenta a margem e troca a fonte pra uma cursiva")), "fora do escopo → nao_suportado (estilo trocado é barrado pelo pipeline)"],
    ["coloca o selo no canto esquerdo e deixa o fundo vinho", estado("arte"), (r) => tipos(r).includes("cor_fundo") && r.naoSuportado.length >= 1, "parte possível aplicada + parte não suportada avisada"],
    ["deixa a legenda mais curta", estado("legenda"), (r) => r.acoes.some((a) => a.tipo === "legenda" && a.modo === "encurtar") && !tipos(r).includes("texto_arte"), "legenda mais curta (só legenda)"],
    ["perfeito, pode mandar a legenda", estado("arte"), (r) => r.intencao === "aprovar", "aprovação com frase livre"],
    ["obrigada, amei!", estado("legenda"), (r) => r.intencao === "conversa" || r.intencao === "aprovar", "agradecimento não vira ajuste"],
    ["quero um post de manicure por 35 reais", null, (r) => r.intencao === "novo_post", "pedido novo sem post"],
    ["não gostei", estado("arte"), (r) => r.intencao === "editar" && (r.insatisfeito || tipos(r).includes("estilo")), "reclamação vaga"],
    ["na verdade é extensão de cílios volume russo, não fio a fio", estado("arte"), (r) => r.intencao === "editar" && r.acoes.some((a) => a.tipo === "texto_arte" && /volume russo/i.test(String(a.titulo))), "correção do título falada"],
    ["usa a minha foto que eu te mandei", estado("arte"), (r) => tipos(r).includes("usar_foto_cliente") && !tipos(r).includes("trocar_foto"), "usar a foto da cliente"],
    ["a foto tá sem vida, deixa as cores mais vivas", estado("arte", { arte: { ...arte, foto: "enviada pelo cliente" } }), (r) => tipos(r).includes("acabamento_foto") && !tipos(r).includes("trocar_foto"), "acabamento da foto (sem trocar a foto dela)"],
    ["coloca a foto do outro lado, mesmo estilo", estado("arte", { arte: { ...arte, estilo: "luxury" } }), (r) => tipos(r).includes("composicao") && !tipos(r).includes("trocar_foto"), "outra composição"],
    ["deixa o fundo rosinha, mais feminino", estado("arte", { arte: { ...arte, paleta: "Grafite & Rosa" } }), (r) => r.acoes.some((a) => (a.tipo === "paleta_marca" && a.variante === "rosado") || a.tipo === "cor_fundo"), "fundo rosa (cor_fundo genérica vira a variação rosada no pipeline)"],
    ["faz uma versão com fundo claro", estado("arte", { arte: { ...arte, paleta: "Grafite & Rosa" } }), (r) => r.acoes.some((a) => (a.tipo === "paleta_marca" && a.variante === "claro") || a.tipo === "cor_fundo"), "fundo claro"],
    ["muda o botão para chama no whats", estado("arte"), (r) => r.acoes.some((a) => a.tipo === "botao" && /whats/i.test(String(a.texto))), "texto do botão"],
  ];
  const resultados = await Promise.all(casos.map(([msg, est]) => interpretMessage({ mensagem: msg, historico: [], estado: est, enviouFoto: false })));
  casos.forEach(([msg, , ok, desc], i) => {
    const r = resultados[i];
    check(ok(r), `"${msg}" → ${desc} [${r.intencao}: ${JSON.stringify(r.acoes)}${r.naoSuportado.length ? ` | não suportado: ${r.naoSuportado.join("; ")}` : ""}]`);
  });

  console.log("▸ GPT: respostas curtas com contexto e cores da logo");
  {
    const coresMarca = ["#D49FAF (destaque)", "#F7ACCF (título)", "#E0E0E0 (texto)", "#373F47 (fundo)", "#8E5374 (destaque)"];
    const est = estado("arte", { coresMarca, arte: { ...arte, fundo: "#373F47 (cor da marca)" } });
    const hist = [
      { de: "cliente", texto: "muda as cores usando as cores da logo" },
      { de: "bot", texto: "Claro! 🎨 Onde você quer as cores da logo: no título, nos textos menores ou no destaque (selo e botão)?" },
    ];
    const hexDaMarca = (c) => typeof c === "string" && coresMarca.some((m) => m.startsWith(c.toUpperCase()));
    const [r1, r2, r3] = await Promise.all([
      interpretMessage({ mensagem: "A cor do título", historico: hist, estado: est, enviouFoto: false }),
      interpretMessage({ mensagem: "muda as cores usando as cores da logo — aplicar em: A cor do texto", historico: hist, estado: est, enviouFoto: false }),
      interpretMessage({ mensagem: "coloca o título na cor da logo", historico: [], estado: est, enviouFoto: false }),
    ]);
    check(r1.intencao === "editar" && r1.acoes.some((a) => a.tipo === "cor_texto" && a.alvo === "titulo" && hexDaMarca(a.cor)), `"A cor do título" (após pedir as cores da logo) → título com cor oficial [${r1.intencao}: ${JSON.stringify(r1.acoes)}]`);
    check(r2.intencao === "editar" && r2.acoes.some((a) => a.tipo === "cor_texto" && hexDaMarca(a.cor)), `pedido completado "— aplicar em: A cor do texto" → texto com cor oficial [${r2.intencao}: ${JSON.stringify(r2.acoes)}]`);
    check(r3.acoes.some((a) => a.tipo === "cor_texto" && a.alvo === "titulo" && hexDaMarca(a.cor)), `"título na cor da logo" → hex da lista oficial, não "marca" [${JSON.stringify(r3.acoes)}]`);
  }

  console.log("▸ GPT: estilos editoriais novos pedidos na conversa");
  {
    const pedidos = [
      ["quero no estilo tipográfico, com o título bem grande tipo manchete", "tipografico"],
      ["faz um color block com as cores da marca, mais moderno", "bloco"],
      ["deixa com cara de revista, papel off-white com bastante respiro", "atelier"],
    ];
    const rs = await Promise.all(pedidos.map(([m]) => interpretMessage({ mensagem: m, historico: [], estado: estado("arte"), enviouFoto: false })));
    pedidos.forEach(([m, alvo], i) =>
      check(rs[i].acoes.some((a) => a.tipo === "estilo" && a.estilo === alvo), `"${m}" → estilo ${alvo} [${rs[i].intencao}: ${JSON.stringify(rs[i].acoes)}]`),
    );
  }

  console.log("▸ GPT: versões anteriores (rosa do primeiro pôster, pega a versão N)");
  {
    const comVersoes = {
      ...estado("arte"),
      versaoAtual: 3,
      versoes: [
        "v1: estilo Luxury Frame, fundo #373F47, título #F7ACCF, textos #E0E0E0, destaque #D49FAF, foto do banco, feed",
        "v2: estilo Luxury Frame, fundo #FAF7F2, título #885F72, textos #6E5A52, destaque #755760, foto do banco, feed",
      ],
    };
    const [rosa, volta] = await Promise.all([
      interpretMessage({ mensagem: "Quero o tom de rosa que estava no primeiro pôster só que no fundo branco", historico: [], estado: comVersoes, enviouFoto: false }),
      interpretMessage({ mensagem: "Pega a versão 1 e muda a legenda para mim", historico: [], estado: comVersoes, enviouFoto: false }),
    ]);
    const corTit = rosa.acoes.find((a) => a.tipo === "cor_texto");
    const fundo = rosa.acoes.find((a) => a.tipo === "cor_fundo");
    check(corTit?.cor?.toUpperCase() === "#F7ACCF" && /^#(FFFFFF|FAF7F2|FFF)/i.test(fundo?.cor ?? ""),
      `"rosa do primeiro pôster no fundo branco" → cor da v1 (#F7ACCF) + fundo branco [${JSON.stringify(rosa.acoes)}]`);
    check(volta.acoes.some((a) => a.tipo === "voltar_versao" && Number(a.versao) === 1) && volta.acoes.some((a) => a.tipo === "legenda") && !volta.acoes.some((a) => a.tipo === "desfazer"),
      `"pega a versão 1 e muda a legenda" → voltar_versao 1 + legenda (não "desfazer") [${JSON.stringify(volta.acoes)}]`);
  }

  console.log("▸ GPT: edição enxuta (vídeo 2)");
  {
    const { novaFraseDaArte } = await import("../lib/ai/interpret.ts");
    const { alvoCitado } = await import("../lib/flow/context.ts");
    const e = estado("arte");
    const frases = [
      "Muda o texto, cola outra frase uma mais chamativa menos robótica",
      "A cor da fonte do texto coloca um rosa mais claro um #D49FAF",
      "tira o selo e o botão",
      "aumenta o texto",
      "Cria um um pôster para stores promoção 20 desconto volume russo",
    ];
    const [texto, cor, selo, tam, story] = await Promise.all(frases.map((m, i) => interpretMessage({ mensagem: m, historico: [], estado: i === 4 ? null : e, enviouFoto: false })));
    const ta = texto.acoes.find((a) => a.tipo === "texto_arte");
    check(ta && ta.subtitulo && ta.subtitulo !== e.arte.subtitulo, `"muda o texto… mais chamativa" → texto_arte com subtítulo novo [${JSON.stringify(texto.acoes)}]`);
    const ct = cor.acoes.find((a) => a.tipo === "cor_texto");
    const alvoFinal = ct && alvoCitado(frases[1]) === "todos" && ct.alvo === "textos" ? "todos" : ct?.alvo;
    check(ct?.cor?.toUpperCase() === "#D49FAF" && alvoFinal === "todos", `"cor da fonte do texto… #D49FAF" → #D49FAF em título + textos [${JSON.stringify(cor.acoes)}]`);
    check(selo.acoes.filter((a) => a.tipo === "mostrar_elemento" && a.visivel === false).length === 2, `"tira o selo e o botão" → esconde os dois [${JSON.stringify(selo.acoes)}]`);
    check(tam.acoes.some((a) => a.tipo === "tamanho_texto" && a.direcao === "maior"), `"aumenta o texto" → tamanho_texto maior [${JSON.stringify(tam.acoes)}]`);
    check(story.intencao === "novo_post" && (story.acoes.some((a) => a.tipo === "formato" && a.formato === "story")), `"pôster para stores" → post novo em story [${JSON.stringify(story.acoes)}]`);
    const nova = await novaFraseDaArte({ mensagem: "Muda a legenda da arte", titulo: "Volume russo em promoção", subtitulo: "Extensão de cílios", oferta: "20% de desconto em volume russo", servicos: ["extensão de cílios"] });
    check(nova?.subtitulo && nova.subtitulo !== "Extensão de cílios" && nova.subtitulo.split(" ").length <= 9 && !/\d+\s*%|R\$/.test(nova.subtitulo.replace("20%", "")),
      `"muda a legenda da arte" → frase nova DA ARTE: "${nova?.subtitulo}"`);
  }

  console.log("▸ GPT: segunda leitura de correção de texto");
  const { corrigirTextoArte } = await import("../lib/ai/interpret.ts");
  const [c1, c2, c3] = await Promise.all([
    corrigirTextoArte({ mensagem: "faltou o fio a fio no final", historico: [], titulo: "Extensão de cílios", subtitulo: "Olhar marcante e natural" }),
    corrigirTextoArte({ mensagem: "extensão de cílios e design de sobrancelha", historico: [], titulo: "Extensão de cílios", subtitulo: "Olhar marcante e natural" }),
    corrigirTextoArte({ mensagem: "deixa o fundo preto", historico: [], titulo: "Extensão de cílios", subtitulo: "Olhar marcante e natural" }),
  ]);
  check(/fio a fio/i.test(c1?.titulo ?? "") && /extens/i.test(c1?.titulo ?? ""), `"faltou o fio a fio" completa o título (${JSON.stringify(c1)})`);
  check(/sobrancelha/i.test(c2?.titulo ?? ""), `frase do título reescrita vira o novo título (${JSON.stringify(c2)})`);
  check(c3 === null, "pedido de cor não vira correção de texto");

  console.log("▸ GPT: legenda final (só depois da aprovação)");
  const d = { ...dados, acao_promocional: "extensão de cílios fio a fio por R$ 120", legenda: "" };
  const nova = await writeCaption({ dados: d, modo: "nova", abordagem: "pergunta", instrucoes: ["tom: mais divertida"], marca: { nome: "Emily Matos Studio", cidade: "Teixeira de Freitas · BA" } });
  const curta = await writeCaption({ dados: d, modo: "encurtar", abordagem: "pergunta", legendaAtual: nova.legenda, instrucoes: ["encurtar: bem mais curta"] });
  const outra = await writeCaption({ dados: d, modo: "reescrever", abordagem: "cena", legendaAtual: nova.legenda, instrucoes: ["reescrever"] });
  console.log(nova.legenda.split("\n").map((l) => "      | " + l).join("\n"));
  console.log("      --- mais curta:");
  console.log(curta.legenda.split("\n").map((l) => "      | " + l).join("\n"));
  check([nova, curta, outra].every((c) => clichesNaLegenda(c.legenda).length === 0), "legendas sem clichês");
  check(curta.legenda.length < nova.legenda.length * 0.85, `"mais curta" encurta de verdade (${nova.legenda.length} → ${curta.legenda.length} caracteres)`);
  check(semelhancaLegendas(outra.legenda, nova.legenda) < 0.6, `"outra legenda" é diferente (semelhança ${semelhancaLegendas(outra.legenda, nova.legenda).toFixed(2)})`);
  check(!/\b\d{1,2}% ?(off|de desconto)/i.test(nova.legenda + outra.legenda) && !/R\$\s?(?!120)\d+/.test(nova.legenda + curta.legenda + outra.legenda), "não inventa desconto nem outro preço");

  console.log("▸ GPT: primeira arte com o DNA da marca (nicho + briefing + referências)");
  const dnaMod = await import("../lib/design/brand-dna.ts");
  const { extractPostData: extrair } = await import("../lib/ai/openai.ts");
  const refsClaras = dnaMod.resumirReferencias([{ url: "https://x/r.jpg", analise: { clima: "claro", densidadeTexto: "pouco", estilo: "atelier", composicao: 0, fundo: "#F5EEF0", cores: [], resumo: "delicado e minimalista" } }]);
  const perfilDna = dnaMod.briefingParaPrompt({ nichoCategoria: "beleza_cilios_maquiagem", tomVoz: "sofisticado", preferenciasTexto: "nunca usar as palavras imperdível, arrase ou transforme", dna: refsClaras });
  const [comDna, unhas, barba] = await Promise.all([
    extrair("quero divulgar design de sobrancelha com henna", { perfil: perfilDna }),
    extrair("faz um post de alongamento em gel pra minha agenda de dezembro", {}),
    extrair("post do corte degradê com barba", {}),
  ]);
  console.log(`      sobrancelha: "${comDna.texto_destaque}" / "${comDna.subtitulo}" (${comDna.categoria_imagem})`);
  check(comDna.categoria_imagem === "beleza_cilios_maquiagem" && unhas.categoria_imagem === "unhas_manicure" && barba.categoria_imagem === "barbearia",
    `categoria certa dos nichos focados (${comDna.categoria_imagem}, ${unhas.categoria_imagem}, ${barba.categoria_imagem})`);
  const textoDna = `${comDna.texto_destaque} ${comDna.subtitulo} ${comDna.legenda}`;
  check(!/imperd[ií]vel|arras|transform/i.test(textoDna), "o que a marca pediu para evitar não aparece no texto");
  check(comDna.texto_destaque.split(/\s+/).length <= 5, `referências com pouco texto → título enxuto ("${comDna.texto_destaque}")`);

  console.log("▸ GPT: legenda final fiel (sem dia de postar, 1ª pessoa, hashtags do post)");
  const { writeCaption: escreverLegenda } = await import("../lib/ai/openai.ts");
  const capMod = await import("../lib/design/caption.ts");
  const dadosLimpeza = {
    nicho: "estética facial", acao_promocional: "Limpeza de pele profunda com 20% de desconto", texto_destaque: "Limpeza de pele 20% OFF",
    subtitulo: "Pele leve e renovada", legenda: "", hashtags: [], servicos: ["Limpeza de pele"], selo: "20% OFF", quando_postar: "segunda-feira",
  };
  const perfilComCurso = "Base do perfil do Instagram:\n- Hashtags de referência (priorize as relevantes ao post): cursosdeestetica, cursodeestetica, esteticateixeira, microagulhamento, peeling, limpezadepele";
  const capR = await escreverLegenda({
    dados: dadosLimpeza, modo: "nova", abordagem: "conversa", marca: { nome: "Emily Matos Studio", cidade: "Teixeira de Freitas · BA" },
    perfil: perfilComCurso, diaDePostar: "segunda-feira", pessoa: "primeira_singular",
  });
  console.log(`      legenda: "${capR.legenda.replace(/\n+/g, " / ").slice(0, 220)}…"`);
  check(!capMod.diaDePostarNaLegenda(capR.legenda, "segunda-feira", dadosLimpeza.acao_promocional), "legenda não cita o dia de postar");
  check(!capMod.marcaEmTerceiraPessoa(capR.legenda, "Emily Matos Studio"), "legenda não fala da marca em 3ª pessoa");
  check(!capMod.clichesNaLegenda(capR.legenda).length, `sem clichês robóticos (${capMod.clichesNaLegenda(capR.legenda).join(", ") || "nenhum"})`);
  const finalR = buildInstagramCaption({ ...specBase, titulo: "LIMPEZA DE PELE 20% OFF" }, { ...dadosLimpeza, legenda: capR.legenda, hashtags: capR.hashtags });
  const tagsR = finalR.split("\n\n").pop();
  check(!/curso/.test(tagsR) && !/#microagulhamento/.test(tagsR), `hashtags do post, sem curso nem catálogo (${tagsR})`);

  console.log("▸ online: Memória de Aprovações no Storage (gravar, ler, limpar) + legenda com exemplos de voz");
  const memDados = await import("../lib/data/brand-memory.ts");
  const memPura = await import("../lib/design/approval-memory.ts");
  const idTeste = `teste-${Date.now()}`; // nunca a marca real: arquivo próprio, apagado no fim
  const apT = { em: new Date().toISOString(), postId: "t1", layoutStyle: "atelier", composicao: 1, clima: "claro", cores: { titulo: "#F7ACCF" }, formato: "feed",
    titulo: "Cílios fio a fio", subtitulo: "Olhar leve", legenda: "Aqui no meu estúdio cada fio é aplicado com calma.", preferencias: ["primeira_pessoa"] };
  try {
    const n1 = await memDados.registrarAprovacao(apT, idTeste);
    const n2 = await memDados.registrarAprovacao({ ...apT, postId: "t2", layoutStyle: "minimal", clima: "escuro" }, idTeste);
    const lidas = await memDados.carregarAprovacoes(idTeste);
    check(n1 === 1 && n2 === 2 && lidas.length === 2 && lidas[0].cores.titulo === "#F7ACCF" && lidas[1].layoutStyle === "minimal", "aprovações gravadas e lidas do Storage");
    const aprendida = await memDados.getMemoriaAprendida(idTeste);
    check(aprendida?.total === 2 && aprendida.preferencias.some((p) => p.tag === "primeira_pessoa"), "perfil aprendido montado a partir do Storage");
    await memDados.limparMemoria(idTeste);
    check((await memDados.carregarAprovacoes(idTeste)).length === 0 && (await memDados.getMemoriaAprendida(idTeste)) === null, "limpar memória zera o aprendizado");
  } finally {
    await memDados.limparMemoria(idTeste).catch(() => {});
  }
  const { writeCaption: legendaComMemoria } = await import("../lib/ai/openai.ts");
  const capMem = await legendaComMemoria({
    dados: { nicho: "cílios", acao_promocional: "Extensão de cílios fio a fio", texto_destaque: "Cílios fio a fio", subtitulo: "Olhar leve", legenda: "", hashtags: [], servicos: ["Extensão de cílios"], selo: "" },
    modo: "nova", abordagem: "resultado", marca: { nome: "Emily Matos Studio" }, pessoa: "primeira_singular",
    exemplos: ["Aqui no meu estúdio cada fio é aplicado com calma, pra você acordar pronta sem pesar o olhar.", "Eu cuido de cada detalhe pra que o resultado pareça seu, só que mais."],
    perfil: memPura.memoriaParaPrompt(memPura.resumirMemoria([{ ...apT, preferencias: ["primeira_pessoa", "legenda_curta"] }, { ...apT, postId: "t3", preferencias: ["legenda_curta"] }])),
  });
  console.log(`      legenda com memória: "${capMem.legenda.replace(/\n+/g, " / ").slice(0, 200)}…"`);
  check(!capMem.legenda.includes("Aqui no meu estúdio cada fio é aplicado com calma, pra você acordar pronta"), "exemplos de voz não são copiados");
  check(capMem.legenda.length < 600, `preferência aprendida (legenda curta) respeitada (${capMem.legenda.length} caracteres)`);
  console.log("▸ GPT: campanha de Natal (a data fica na arte e orienta a legenda)");
  const { extractPostData, writeCaption: legendaNatal } = await import("../lib/ai/openai.ts");
  const ctxN = await import("../lib/flow/context.ts");
  const sazN = await import("../lib/design/seasonal.ts");
  for (const pedidoNatal of ["faz uma campanha de promoção para o Natal de extensão de cílios fio a fio com 15% off", "post de promoção de Natal: limpeza de pele por 99 reais"]) {
    const dN = await extractPostData(pedidoNatal, { marca: { servicos: ["Extensão de cílios", "Limpeza de pele"] } });
    const stN = { dados: dN, mensagens: [pedidoNatal] };
    const idN = sazN.dataComemorativaCitada(pedidoNatal);
    const specN = applyDesign({ ...dN, layoutStyle: "minimal", mensagem_original: ctxN.mensagemDaOferta([pedidoNatal]), diaDePostar: ctxN.diaDePostarDo(stN), sazonal: { id: idN, modo: "tema" } }, marca);
    console.log(`      "${pedidoNatal}" → quando_postar=${JSON.stringify(dN.quando_postar ?? null)} | arte: "${specN.titulo}" / "${specN.subtitulo}"`);
    check(ctxN.diaDePostarDo(stN) === null && /natal/i.test(`${specN.titulo} ${specN.subtitulo}`) && specN.paleta.fundo === sazN.DATAS_COMEMORATIVAS.natal.paleta.fundo,
      "Natal não vira dia de postar, aparece na arte e a paleta é a natalina");
    const capN = await legendaNatal({ dados: dN, modo: "nova", abordagem: "resultado", marca: { nome: "Emily Matos Studio" }, pessoa: "primeira_singular", campanha: idN, diaDePostar: ctxN.diaDePostarDo(stN) });
    console.log(`      legenda: "${capN.legenda.replace(/\n+/g, " / ").slice(0, 180)}…"`);
    check(/natal/i.test(capN.legenda), "a legenda entra no clima da campanha e cita o Natal");
  }
  console.log("▸ GPT: fundo vermelho editorial, harmonizar, subtítulo sem cardápio, cores do Namorados, versão híbrida, Natal sem meninas e foto mais para a direita");
  {
    const ctxG2 = await import("../lib/flow/context.ts");
    const ecG = await import("../lib/design/editorial-colors.ts");
    const sazG2 = await import("../lib/design/seasonal.ts");
    const { extractPostData: extrairG2 } = await import("../lib/ai/openai.ts");
    const { hexToHsl } = await import("../lib/design/color.ts");
    const eLux = estado("arte", { arte: { ...arte, estilo: "luxury" } });
    const [rVerm, rNam, rHib, rHarm] = await Promise.all([
      interpretMessage({ mensagem: "coloca o fundo vermelho", historico: [], estado: eLux, enviouFoto: false }),
      interpretMessage({ mensagem: "coloca as cores do amor, relacionado ao dia dos namorados", historico: [], estado: eLux, enviouFoto: false }),
      interpretMessage({ mensagem: "usa essas mesmas cores só que na versão 2", historico: [], estado: { ...eLux, versaoAtual: 3, versoes: [{ versao: 1, estilo: "minimal" }, { versao: 2, estilo: "magazine" }, { versao: 3, estilo: "luxury" }] }, enviouFoto: false }),
      interpretMessage({ mensagem: "armoniza melhor o tom do vermelho", historico: [], estado: estado("arte", { arte: { ...arte, fundo: "#E3262F (pedido)" } }), enviouFoto: false }),
    ]);
    const verm = ctxG2.coresEditoriaisNasAcoes(rVerm.acoes, "coloca o fundo vermelho");
    const fundoV = verm.acoes.find((a) => a.tipo === "cor_fundo")?.cor;
    console.log(`      GPT "fundo vermelho": ${JSON.stringify(rVerm.acoes)} → ${fundoV} (${verm.corEditorial?.nome})`);
    check(fundoV === "#7A1E2E" && verm.corEditorial && contrastRatio(verm.corEditorial.titulo, fundoV) >= 7, `"coloca o fundo vermelho" (GPT real) → rubi editorial ${fundoV} com textos creme`);
    const ficamNam = ctxG2.acoesDoPedidoSazonal(rNam.acoes, "coloca as cores do amor, relacionado ao dia dos namorados");
    console.log(`      GPT "cores do amor": intenção ${rNam.intencao}, ações ${JSON.stringify(rNam.acoes)} → ficam ${JSON.stringify(ficamNam)}`);
    check(sazG2.pedidoSazonal("coloca as cores do amor, relacionado ao dia dos namorados")?.id === "namorados" && !ficamNam.some((a) => a.tipo === "estilo" || a.tipo === "composicao") &&
      !(rNam.intencao === "novo_post" && ctxG2.pedeNovoPost("coloca as cores do amor, relacionado ao dia dos namorados")),
      "cores do Dia dos Namorados (GPT real): fica ajuste da arte, sem trocar o estilo Luxury");
    const v2 = { ...dados, versao: 2, layoutStyle: "magazine", composicao: 1, sazonal: undefined };
    const at3 = { ...dados, versao: 3, layoutStyle: "luxury", sazonal: { id: "natal", modo: "tema" }, historico: [v2] };
    const hib = ctxG2.visualDoHibrido(at3, "usa essas mesmas cores só que na versão 2", rHib.acoes);
    console.log(`      GPT "essas mesmas cores na versão 2": ${JSON.stringify(rHib.acoes)} → híbrido ${JSON.stringify(hib?.hibrido)} ficam ${JSON.stringify(hib?.acoes)}`);
    check(hib?.hibrido.traz === "layout" && { ...at3, ...hib.campos }.layoutStyle === "magazine" && { ...at3, ...hib.campos }.sazonal?.id === "natal" &&
      !hib.acoes.some((a) => ["voltar_versao", "estilo", "paleta_marca", "cor_fundo"].includes(a.tipo)),
      "\"usa essas mesmas cores só que na versão 2\" (GPT real): cores atuais no layout da v2");
    const harm = ecG.harmonizarCor("#E3262F");
    console.log(`      GPT "armoniza": ${JSON.stringify(rHarm.acoes)} → o pipeline aplica ${harm}`);
    check(ecG.pedidoHarmonizar("armoniza melhor o tom do vermelho") && (hexToHsl(harm)[0] >= 340 || hexToHsl(harm)[0] <= 15) && harm !== "#E0E0E0",
      `"armoniza melhor o tom do vermelho": o pipeline ignora o que o GPT mandou e harmoniza na mesma matiz (${harm})`);
    const pedidoTodos = "faz um post de promoção do dia dos namorados com 15% em todos os procedimentos";
    const dT = await extrairG2(pedidoTodos, { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination", "Lash lifting"] } });
    const specT = applyDesign({ ...dT, layoutStyle: "luxury", mensagem_original: pedidoTodos, sazonal: sazG2.campanhaDoPedido(pedidoTodos, dT.tema_comemorativo) }, {});
    console.log(`      GPT "todos os procedimentos": servicos ${JSON.stringify(dT.servicos)} | sub GPT "${dT.subtitulo}" → arte "${specT.titulo}" / "${specT.subtitulo}"`);
    check(!/[•·].*[•·]/.test(specT.subtitulo) && specT.subtitulo.length <= 48 && !/brow lamination.*lash lifting|lash lifting.*brow lamination/i.test(specT.subtitulo),
      `"todos os procedimentos" (GPT real): subtítulo curto, sem despejar os serviços ("${specT.subtitulo}")`);
    const pedidoNatal = "promoção de Natal todos os procedimentos com 10% de desconto";
    const dN = await extrairG2(pedidoNatal, { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination", "Lash lifting"] } });
    const specN = applyDesign({ ...dN, layoutStyle: "magazine", mensagem_original: pedidoNatal, sazonal: sazG2.campanhaDoPedido(pedidoNatal, dN.tema_comemorativo) }, {});
    console.log(`      GPT "Natal todos os procedimentos": sub GPT "${dN.subtitulo}" → arte "${specN.titulo}" / "${specN.subtitulo}"`);
    check(!/menina|mulherada|galera/i.test(`${specN.titulo} ${specN.subtitulo}`) && /procedimentos|tudo/i.test(`${specN.titulo} ${specN.subtitulo}`) && specN.subtitulo.length <= 48,
      `"promoção de Natal todos os procedimentos" (GPT real): tom editorial e "todos os procedimentos" na arte ("${specN.subtitulo}")`);
    const rDir = await interpretMessage({ mensagem: "Mais para direita", historico: [], estado: eLux, enviouFoto: false });
    const posDir = ctxG2.pedidoDePosicaoFoto("Mais para direita");
    console.log(`      GPT "Mais para direita": intenção ${rDir.intencao}, ações ${JSON.stringify(rDir.acoes)} → leitura direta ${JSON.stringify(posDir)}`);
    check(posDir?.horizontal === "direita", `"Mais para direita" (qualquer que seja a leitura do GPT): o pipeline move a foto para a direita`);
  }


  console.log("▸ GPT: tema fora dos presets (Halloween / Primavera) com paleta gerada e validada");
  {
    const { extractPostData: extrairL, writeCaption: legendaL, paletaDeTema } = await import("../lib/ai/openai.ts");
    const ctxG = await import("../lib/flow/context.ts");
    const sazG = await import("../lib/design/seasonal.ts");
    const legivelG = (p) => ["titulo", "destaque", "texto"].every((k) => contrastRatio(p[k], p.fundo) >= 4.5);
    const pedidoH = "faz um post de promoção pro Halloween de design de sobrancelhas com 15% off";
    const dH = await extrairL(pedidoH, { marca: { servicos: ["Design de sobrancelhas"] } });
    let campH = sazG.campanhaDoPedido(pedidoH, dH.tema_comemorativo);
    // Mesmo fluxo do pipeline: o extrator reconhece o tema; a paleta vem da chamada dedicada à data.
    if (campH?.id === "personalizada") campH = sazG.campanhaPersonalizada(campH.tema.nome, await paletaDeTema(campH.tema.nome));
    const stH = { dados: dH, mensagens: [pedidoH] };
    const specH = campH && applyDesign({ ...dH, layoutStyle: "minimal", mensagem_original: ctxG.mensagemDaOferta([pedidoH]), diaDePostar: ctxG.diaDePostarDo(stH), sazonal: campH }, marca);
    console.log(`      tema do GPT: ${JSON.stringify(dH.tema_comemorativo)} | quando_postar=${JSON.stringify(dH.quando_postar ?? "")} | arte: "${specH?.titulo}" / "${specH?.subtitulo}" | paleta ${JSON.stringify(campH?.tema?.paleta)}`);
    check(campH?.id === "personalizada" && /halloween/i.test(campH.tema.nome) && legivelG(campH.tema.paleta) && ctxG.diaDePostarDo(stH) === null &&
      /halloween/i.test(`${specH.titulo} ${specH.subtitulo}`),
      "Halloween: o extrator gera a paleta, o motor valida (≥ 4.5:1), a data fica na arte e não vira dia de postar");
    const capH = await legendaL({ dados: dH, modo: "nova", abordagem: "resultado", marca: { nome: "Emily Matos Studio" }, pessoa: "primeira_singular", campanha: campH });
    console.log(`      legenda: "${capH.legenda.replace(/\n+/g, " / ").slice(0, 160)}…"`);
    check(/halloween/i.test(capH.legenda), "a legenda entra no clima do Halloween");
    const bruta = await paletaDeTema("Primavera");
    const prim = sazG.campanhaPersonalizada("Primavera", bruta);
    console.log(`      "usa as cores da Primavera": GPT ${JSON.stringify(bruta)} → validada ${JSON.stringify(prim.tema.paleta)}`);
    check(bruta !== null && legivelG(prim.tema.paleta), "edição com tema livre: paleta da Primavera gerada pelo GPT e validada no contraste");
  }
  console.log("▸ GPT: retoque dentro da foto e \"volta a imagem que tava\"");
  {
    const ctxRG = await import("../lib/flow/context.ts");
    const estR = estado("arte");
    const histR = { fotoUrl: "", fotoPropria: false, fotoSeed: 41, enquadramento: { zoom: 1 }, historico: [{ versao: 1, fotoUrl: "", fotoPropria: false, fotoSeed: 40, enquadramento: { zoom: 1 } }] };
    for (const frase of ["deixa os cílios mais cheios", "aumenta o volume dos cílios na foto", "tira a olheira"]) {
      const r = await interpretMessage({ mensagem: frase, historico: [], estado: estR, enviouFoto: false });
      const t = ctxRG.tratarPedidoDeFoto(frase, r.acoes, r.naoSuportado, histR);
      console.log(`      GPT "${frase}": ${r.intencao} ${JSON.stringify(r.acoes)} nao_suportado=${JSON.stringify(r.naoSuportado)}`);
      check(!t.acoes.some((a) => a.tipo === "trocar_foto" || a.tipo === "legenda" || a.tipo === "texto_arte" || (a.tipo === "estilo" && a.estilo === "outro")) && t.retoque.length === 1,
        `(a) "${frase}" (GPT real): aviso honesto, sem sortear foto nem trocar o estilo`);
    }
    const fraseB = "Volta a imagem que tava porém coloca os cílios mais cheios";
    const rB = await interpretMessage({ mensagem: fraseB, historico: [], estado: estR, enviouFoto: false });
    const tB = ctxRG.tratarPedidoDeFoto(fraseB, rB.acoes, rB.naoSuportado, histR);
    console.log(`      GPT "${fraseB}": ${rB.intencao} ${JSON.stringify(rB.acoes)} nao_suportado=${JSON.stringify(rB.naoSuportado)}`);
    check(!tB.acoes.some((a) => a.tipo === "trocar_foto") && tB.fotoDeVolta?.fotoSeed === 40 && tB.retoque.length === 1,
      "(b) \"volta a imagem que tava porém coloca os cílios mais cheios\" (GPT real): foto anterior de volta + aviso do retoque");
  }

  console.log("▸ GPT: fotos do estúdio escolhidas pelo tema extraído");
  {
    const { extractPostData: extrairE } = await import("../lib/ai/openai.ts");
    const sp = await import("../lib/design/studio-photos.ts");
    const foto = (id, tags) => ({ id, url: `https://st.ex/fotos-estudio/b/${id}.jpg`, tags, criadaEm: "2026-11-23T00:00:00Z" });
    const estudio = [foto("cilios", ["Extensão de cílios"]), foto("sobrancelha", ["Design de sobrancelhas"]), foto("turma", [sp.TAG_CURSOS]), foto("recepcao", [sp.TAG_GERAL])];
    const marcaE = { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Lash lifting", "Brow lamination"] } };
    const casosE = [
      ["abriu a nova turma do curso de extensão de cílios, inscrições até sexta", "turma"],
      ["faz um post de design de sobrancelhas por 45 reais", "sobrancelha"],
      ["promoção de extensão de cílios volume russo por 150", "cilios"],
    ];
    for (const [pedido, esperada] of casosE) {
      const d = await extrairE(pedido, marcaE);
      const spec = applyDesign({ ...d, mensagem_original: pedido, fotoSeed: 3 }, { fotosEstudio: estudio });
      console.log(`      "${pedido}" → "${d.texto_destaque}" / servicos ${JSON.stringify(d.servicos)} → foto ${spec.fotoUrl.split("/").pop()}`);
      check(spec.fotoEstudio && spec.fotoUrl.endsWith(`/${esperada}.jpg`), `(c) GPT real: "${pedido.slice(0, 40)}…" usa a foto do estúdio "${esperada}"`);
    }
  }

  console.log("▸ GPT: aviso só do turno, selo ≠ posição da foto, kit de Story e foto da Emily");
  {
    const histRetoque = [
      { de: "cliente", texto: "deixa os cílios mais cheios" },
      { de: "bot", texto: "📸 Retocar detalhes dentro da foto eu não consigo (deixar os cílios mais cheios): eu não edito a pessoa na imagem. Posso trocar por outra foto do banco (é só dizer \"troca a foto\") ou usar uma foto sua com o resultado." },
    ];
    const comSelo = estado("arte", { arte: { ...arte, selo: "30% OFF", oferta: "30% off em extensão de cílios" } });
    const [rFoto, rEstilo, rSobe, rRemove] = await Promise.all([
      interpretMessage({ mensagem: "Muda a foto", historico: histRetoque, estado: estado("arte"), enviouFoto: false }),
      interpretMessage({ mensagem: "Muda o estilo", historico: histRetoque, estado: estado("arte"), enviouFoto: false }),
      interpretMessage({ mensagem: "coloca o 30% mais para cima", historico: [], estado: comSelo, enviouFoto: false }),
      interpretMessage({ mensagem: "remove o 30% off ou reposiciona ele", historico: [], estado: comSelo, enviouFoto: false }),
    ]);
    const ver = (r) => `[${r.intencao}: ${JSON.stringify(r.acoes)}${r.naoSuportado.length ? ` | não suportado: ${r.naoSuportado.join("; ")}` : ""}]`;
    check(!rFoto.naoSuportado.some((s) => /c[ií]lio|cheio/i.test(s)) && !rEstilo.naoSuportado.some((s) => /c[ií]lio|cheio/i.test(s)),
      `GPT real: "Muda a foto" / "Muda o estilo" depois do retoque não repetem o aviso dos cílios ${ver(rFoto)} ${ver(rEstilo)}`);
    check(!rSobe.acoes.some((a) => a.tipo === "posicao_foto") && rSobe.naoSuportado.some((s) => /selo/i.test(s)),
      `GPT real: "coloca o 30% mais para cima" não move a foto e oferece alternativa ${ver(rSobe)}`);
    check(!rRemove.acoes.some((a) => a.tipo === "posicao_foto") && rRemove.acoes.some((a) => a.tipo === "mostrar_elemento" && a.elemento === "selo" && a.visivel === false) && !rRemove.naoSuportado.length,
      `GPT real: "remove o 30% off ou reposiciona ele" esconde o selo sem aviso de falha ${ver(rRemove)}`);

    // Story: aprovação → kit curto a partir dos dados REAIS extraídos (sem textão nem hashtags).
    const { extractPostData: extrairS } = await import("../lib/ai/openai.ts");
    const { kitDeStory, textoDoKitDeStory } = await import("../lib/flow/story-kit.ts");
    const dS = await extrairS("faz um story da turma nova do curso de extensão de cílios, últimas vagas", { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas"] } });
    const txtS = textoDoKitDeStory(kitDeStory(dS, 0));
    console.log(`      kit do story: ${txtS.replace(/\n/g, " | ")}`);
    check(!/#\w/.test(txtS) && txtS.length < 180 && /vaga/i.test(txtS) && /caixinha|enquete/i.test(txtS), "GPT real: story de curso aprovado → kit curto (adesivo de vaga + caixinha), sem hashtags");

    // "usa a foto da Emily" no ajuste: o interpretador não troca por foto do banco; o pipeline usa a do estúdio.
    const sp = await import("../lib/design/studio-photos.ts");
    const rEmily = await interpretMessage({ mensagem: "usa a foto da Emily", historico: [], estado: estado("arte"), enviouFoto: false });
    const pedidoE = sp.pedidoDeFotoDaPessoa("usa a foto da Emily", "Emily Matos Studio");
    const fotoE = sp.fotosDaPessoa([{ id: "e", url: "https://st.ex/e.jpg", tags: [sp.TAG_RETRATO], criadaEm: "x" }], pedidoE)[0];
    check(fotoE?.id === "e" && !rEmily.naoSuportado.some((s) => /emily/i.test(s)), `GPT real + busca: "usa a foto da Emily" → retrato do estúdio ${ver(rEmily)}`);
  }

  console.log("▸ GPT: extração estruturada do Campanha Pro (só o que a cliente disse)");
  {
    const { extractPostData: extrairC } = await import("../lib/ai/openai.ts");
    const ctxC = await import("../lib/flow/context.ts");
    const marcaC = { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Lash lifting", "Brow lamination"] } };
    const pedidoBF = "Black Friday das formações: formação VIP com 50% de desconto e turma com 30% de desconto, pode ser VIP ou turma, datas combinadas comigo, só para esta semana";
    const pedidoSimples = "faz um post de design de sobrancelhas por 45 reais";
    const [dBF, dS] = await Promise.all([extrairC(pedidoBF, marcaC), extrairC(pedidoSimples, marcaC)]);
    console.log(`      BF → título "${dBF.texto_destaque}" script "${dBF.titulo_script}" ofertas ${JSON.stringify(dBF.ofertas)} modalidade "${dBF.modalidade}" agenda "${dBF.detalhe_agenda}" urgência "${dBF.urgencia}"`);
    check(dBF.ofertas?.length === 2 && dBF.ofertas.some((o) => /50/.test(o.destaque)) && dBF.ofertas.some((o) => /30/.test(o.destaque)) && /semana/i.test(dBF.urgencia ?? "") && /vip/i.test(dBF.modalidade ?? ""),
      "GPT real: Black Friday das formações → 2 ofertas (50% e 30%), modalidade VIP/turma e urgência da semana");
    const specBF = applyDesign({ ...dBF, mensagem_original: pedidoBF, layoutStyle: ctxC.pedidoDeCampanhaPro(pedidoBF, dBF) ? "campanha" : undefined, fotoSeed: 1 }, {});
    check(specBF.layoutStyle === "campanha" && specBF.campanha.ofertas.length === 2 && !specBF.ajustes.some((a) => /oferta .* fora da mensagem/.test(a)),
      `GPT real: pedido de Black Friday ativa o Campanha Pro com as 2 ofertas conferidas (${specBF.campanha.ofertas.map((o) => o.numero).join(" + ")})`);
    check(specBF.campanha.tituloScript === "das Formações", `GPT real: complemento em script com as palavras dela ("${specBF.campanha.tituloScript}")`);
    check(!dS.titulo_script && !dS.modalidade && !dS.detalhe_agenda && !dS.urgencia && (dS.ofertas ?? []).length <= 1 && !ctxC.pedidoDeCampanhaPro(pedidoSimples, dS),
      `GPT real: post simples não inventa campos de campanha nem ativa o Campanha Pro (${JSON.stringify({ s: dS.titulo_script, o: dS.ofertas, m: dS.modalidade, a: dS.detalhe_agenda, u: dS.urgencia })})`);
  }

  console.log("▸ GPT: teste real no WhatsApp — assunto corrigido na legenda, voz de formação, avisos falsos");
  {
    const itpG = await import("../lib/ai/interpret.ts");
    const { extractPostData: extrairF } = await import("../lib/ai/openai.ts");
    const capG = await import("../lib/design/caption.ts");
    const dadosBF = {
      ...dados, texto_destaque: "Advanced Brow", subtitulo: "Formação profissional", servicos: ["curso de extensão de cílios"], selo: "50% OFF",
      acao_promocional: "Promoção Black Friday no curso de extensão de cílios. 50% de desconto",
    };
    const correcao = "O advanced brow é sobre brow lamination que é sobrancelhas não cilios";
    const assunto = await itpG.assuntoCorrigido({ mensagem: correcao, servicos: dadosBF.servicos, acao_promocional: dadosBF.acao_promocional, titulo: dadosBF.texto_destaque });
    console.log(`      assunto: ${JSON.stringify(assunto)}`);
    check(assunto && assunto.servicos.some((s) => /brow|sobrancelh/i.test(s)) && !assunto.servicos.some((s) => /c[ií]lio/i.test(s)) && !/c[ií]lio/i.test(assunto.acao_promocional) && /50%/.test(assunto.acao_promocional),
      "GPT real: correção de assunto na etapa da legenda → serviços/oferta de brow lamination (50% mantido, cílios fora)");
    const dadosOk = { ...dadosBF, ...(assunto ?? {}) };
    const leg1 = await writeCaption({ dados: dadosOk, modo: "reescrever", abordagem: "pergunta", instrucoes: [correcao], marca: { nome: "Emily Matos Studio" }, campanha: { id: "black_friday" } });
    const leg2 = await writeCaption({ dados: dadosOk, modo: "reescrever", abordagem: "lista", legendaAtual: leg1.legenda, instrucoes: ["escreve outra legenda, com outra abordagem"], marca: { nome: "Emily Matos Studio" }, campanha: { id: "black_friday" } });
    const problemas = (l) => [
      /c[ií]lio|extens[aã]o/i.test(l) ? "vazou cílios/extensão" : "",
      /\b(neste|no|do) black friday/i.test(l) ? "Black Friday no masculino" : "",
      capG.clichesNaLegenda(l).length ? `clichês ${capG.clichesNaLegenda(l)}` : "",
      /agende (o )?seu hor[aá]rio/i.test(l) ? "chamada de atendimento" : "",
    ].filter(Boolean);
    console.log(`      legenda: ${leg1.legenda.slice(0, 140).replace(/\n/g, " ")}…\n      outra:   ${leg2.legenda.slice(0, 140).replace(/\n/g, " ")}…`);
    check(!problemas(leg1.legenda).length && !problemas(leg2.legenda).length && !leg1.hashtags.concat(leg2.hashtags).some((h) => /cilio|extensao/.test(h)),
      `GPT real: legenda e "Outra legenda" falam de brow lamination (sem vazar cílios, "Nesta Black Friday", sem clichês nem "agende seu horário") ${JSON.stringify([...problemas(leg1.legenda), ...problemas(leg2.legenda)])}`);

    const arteCamp = { ...arte, estilo: "campanha", titulo: "Advanced Brow", subtitulo: "Formação profissional", oferta: "Black Friday no curso Advanced Brow", selo: "" };
    const [rCard, rTitulo] = await Promise.all([
      interpretMessage({ mensagem: "Adiciona um card 50% de desconto", historico: [], estado: estado("arte", { arte: arteCamp }), enviouFoto: false }),
      interpretMessage({ mensagem: "Gostei da primeira opção, porém não gostei do texto do título nem da cor do título. Troca o título e a cor pra mim", historico: [], estado: estado("arte", { arte: arteCamp }), enviouFoto: false }),
    ]);
    const verG = (r) => `[${JSON.stringify(r.acoes)}${r.naoSuportado.length ? ` | não suportado: ${r.naoSuportado.join("; ")}` : ""}]`;
    check(!rCard.naoSuportado.some((s) => /card|selo|desconto/i.test(s)) && rCard.acoes.some((a) => a.tipo === "oferta" || (a.tipo === "mostrar_elemento" && a.elemento === "selo")),
      `GPT real: "Adiciona um card 50% de desconto" aplicado sem falso "não suportado" ${verG(rCard)}`);
    check(!rTitulo.naoSuportado.some((s) => /t[ií]tulo|cor/i.test(s)) && rTitulo.acoes.some((a) => a.tipo === "texto_arte") && rTitulo.acoes.some((a) => a.tipo === "cor_texto"),
      `GPT real: "troca o título e a cor do título" sem restrição inventada ${verG(rTitulo)}`);

    const pedidoBFC = "Fala chat, vamos fazer uma black friday, promoção, curso de extensão de cílios.";
    const dBFC = await extrairF(pedidoBFC, { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas"] } });
    const sBFC = applyDesign({ ...dBFC, mensagem_original: pedidoBFC, layoutStyle: "campanha", fotoSeed: 1 }, {});
    console.log(`      BF curso → título "${sBFC.titulo}" / script "${sBFC.campanha?.tituloScript}" / sub "${sBFC.subtitulo}"`);
    check(/BLACK FRIDAY/.test(`${sBFC.titulo} ${sBFC.campanha?.kicker ?? ""}`) && !/transform|realc/i.test(`${sBFC.titulo} ${sBFC.subtitulo}`) && !/^aproveite/i.test(sBFC.subtitulo),
      "GPT real: Black Friday de curso com manchete de verdade e voz de formação (sem \"transforme seu olhar\" nem subtítulo genérico)");
  }

  console.log("▸ GPT: briefing relâmpago respondido, cursos reais e endereço do Kit da marca");
  {
    const { extractPostData: extrairB } = await import("../lib/ai/openai.ts");
    const ctxB = await import("../lib/flow/context.ts");
    const cursos = ["Advanced Brow", "Formação em Extensão de Cílios"];
    const endereco = "Centro · Teixeira de Freitas";
    const marcaB = { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination"], cursos, endereco } };
    const curto = "Fala chat, vamos fazer uma black friday, promoção, curso de sobrancelha.";
    const mesclado = ctxB.mesclarBriefing(curto, "50% de desconto, turma VIP, datas combinadas comigo, só esta semana, inclui apostila e certificado, horário das 9h às 18h, coloca o endereço", endereco);
    const [dM, dCurso] = await Promise.all([extrairB(mesclado, marcaB), extrairB("faz um post de promoção do curso de sobrancelha na black friday com 40% de desconto", marcaB)]);
    const sM = applyDesign({ ...dM, mensagem_original: mesclado, layoutStyle: "campanha", fotoSeed: 1 }, {});
    console.log(`      mesclado → ${JSON.stringify({ t: dM.texto_destaque, o: dM.ofertas, m: dM.modalidade, a: dM.detalhe_agenda, u: dM.urgencia, b: dM.bonus, l: dM.local_horario })}`);
    console.log(`      no pôster → ${JSON.stringify({ ofertas: sM.campanha.ofertas.map((o) => o.numero), m: sM.campanha.modalidade, a: sM.campanha.agenda, u: sM.campanha.urgencia, b: sM.campanha.bonus, l: sM.campanha.local })}`);
    const blocos = [sM.campanha.ofertas.length > 0, sM.campanha.modalidade, sM.campanha.agenda, sM.campanha.urgencia, sM.campanha.bonus, sM.campanha.local].filter(Boolean).length;
    check(blocos >= 5 && /apostila|certificad/i.test(sM.campanha.bonus ?? "") && /50/.test(sM.campanha.ofertas[0]?.numero ?? ""),
      `GPT real: resposta do briefing mesclada preenche a vitrine do pôster (${blocos}/6 blocos, bônus e oferta conferidos)`);
    console.log(`      curso genérico → título "${dCurso.texto_destaque}" / serviços ${JSON.stringify(dCurso.servicos)} / oferta "${dCurso.acao_promocional}"`);
    check(/advanced brow/i.test(`${dCurso.texto_destaque} ${dCurso.servicos.join(" ")} ${dCurso.acao_promocional} ${dCurso.titulo_script ?? ""}`),
      "GPT real: \"curso de sobrancelha\" usa o curso REAL cadastrado (Advanced Brow) em vez de inventar nome");
  }

  console.log("▸ GPT: Campanha Pro com 2 cursos (1 fora do painel), tirar blocos e aumentar o nome do curso");
  {
    const { extractPostData: extrairC } = await import("../lib/ai/openai.ts");
    const ctxC = await import("../lib/flow/context.ts");
    const marcaC = { marca: { servicos: ["Extensão de cílios", "Design de sobrancelhas", "Brow lamination"], cursos: ["Advanced Brow"] } };
    const pedido = "Faz um post de Black Friday dos cursos de extensão de cílios + curso Advanced Brow, os dois com 50% de desconto. Até dia 01/10";
    const d = await extrairC(pedido, marcaC);
    const sC = applyDesign({ ...d, mensagem_original: pedido, layoutStyle: "campanha", sazonal: { id: "black_friday", modo: "tema" } }, marca);
    const nomes = sC.campanha.ofertas.map((o) => o.nome).join(" | ");
    console.log(`      extraído → servicos ${JSON.stringify(d.servicos)} / ofertas ${JSON.stringify(d.ofertas)} / subtítulo "${d.subtitulo}" / urgência "${d.urgencia}"`);
    check(/c[ií]lios/i.test(d.servicos.join(" ")) && /advanced brow/i.test(d.servicos.join(" ")),
      "GPT real: \"extensão de cílios\" (fora do painel) e \"Advanced Brow\" (cadastrado) ficam os DOIS em servicos");
    check(sC.campanha.ofertas.length === 2 && /C[IÍ]LIOS/.test(nomes) && /ADVANCED BROW/.test(nomes) && sC.campanha.ofertas.every((o) => o.numero === "50%"),
      `GPT real: 2 cards, um por curso, com 50% [${nomes}]`);
    check(!/vagas?/i.test(`${d.subtitulo} ${sC.subtitulo}`), `GPT real: subtítulo sem "vagas" inventadas ("${sC.subtitulo}")`);

    const k = { ...sC.campanha, urgencia: "Até dia 01/10", agenda: "Dia 12/12", modalidade: "Turma VIP", tituloScript: "Advanced Brow", bonus: "Certificado e apostila" };
    const blocos = `titulo_script (nome do curso)="${k.tituloScript}", ofertas=["EXTENSÃO DE CÍLIOS: 50% DE DESCONTO","ADVANCED BROW: 50% DE DESCONTO"], modalidade="${k.modalidade}", detalhe_agenda="${k.agenda}", urgencia="${k.urgencia}", bonus="${k.bonus}", local_horario=""`;
    const eC = estado("arte", { arte: { ...arte, estilo: "campanha", composicao: "Palco Lateral", titulo: "Black Friday Advanced Brow", subtitulo: "Até dia 01/10", campanha: blocos } });
    const frases = ["Tira o até dia 01/10", "Remova o dia de encerramento", "Aumenta o nome do curso", "Aumenta o nome \"advanced Brow\""];
    const rs = await Promise.all(frases.map((m) => interpretMessage({ mensagem: m, historico: [], estado: eC, enviouFoto: false })));
    // Como no pipeline: a leitura sem GPT completa/corrige o que o interpretador devolveu.
    const final = (m, r) => {
      const ed = ctxC.edicaoDaCampanha(m, k);
      const tam = ctxC.pedidoDeTamanhoDoScript(m, k.tituloScript);
      if (tam) return [{ tipo: "tamanho_texto", direcao: tam, alvo: "nome_curso" }];
      return ed.length ? [...r.acoes.filter((a) => a.tipo !== "texto_arte" && a.tipo !== "editar_campanha"), ...ed] : r.acoes;
    };
    for (const [i, m] of frases.slice(0, 2).entries()) {
      const f = final(m, rs[i]);
      check(f.some((a) => a.tipo === "editar_campanha" && a.campo === "urgencia" && a.valor === "") && !f.some((a) => a.tipo === "texto_arte"),
        `"${m}" → urgência limpa no pôster, sem mexer no subtítulo [GPT: ${JSON.stringify(rs[i].acoes)}]`);
    }
    for (const [i, m] of frases.slice(2).entries()) {
      const r = rs[i + 2];
      const f = final(m, r);
      check(f.length === 1 && f[0].tipo === "tamanho_texto" && f[0].alvo === "nome_curso" && f[0].direcao === "maior",
        `"${m}" → só o nome do curso maior [GPT: ${JSON.stringify(r.acoes)}]`);
    }
  }
  console.log("▸ GPT: campanha de impacto com 2 opções — as duas no Campanha Pro, em composições distintas");
  {
    const { extractPostData: extrairO } = await import("../lib/ai/openai.ts");
    const ctxO = await import("../lib/flow/context.ts");
    const pedidoO = "Faz um post de Black Friday da formação VIP com 50% de desconto e da turma com 30%, só esta semana";
    const dO = await extrairO(pedidoO, { marca: { servicos: ["Extensão de cílios"], cursos: ["Formação em Extensão de Cílios"] } });
    const pro = ctxO.pedidoDeCampanhaPro(pedidoO, dO);
    const st1 = { ...base, dados: dO, mensagens: [pedidoO], layoutStyle: "campanha", composicao: 0, fotoPropria: false, fotoUrl: "", sazonal: { id: "black_friday", modo: "tema" } };
    const op = ctxO.opcao2DaCampanha(st1, { layoutPadrao: "auto", duasOpcoes: true });
    const s1 = applyDesign(ctxO.entradaDeDesign(st1, 1), marca);
    const s2 = applyDesign(ctxO.entradaDeDesign({ ...st1, layoutStyle: op.layoutStyle, composicao: op.composicao, sazonal: undefined }, 1), marca);
    console.log(`      campanha: ${JSON.stringify(pro)} · opção 1 c${s1.composicao} ${s1.campanha.ofertas.map((o) => o.numero).join("/")} · opção 2 c${s2.composicao} ${s2.campanha.ofertas.map((o) => o.numero).join("/")}`);
    check(pro && s1.layoutStyle === "campanha" && s2.layoutStyle === "campanha" && s1.composicao !== s2.composicao && s2.campanha.ofertas.length === 2 && s1.campanha.ofertas.length === 2,
      "GPT real: pedido de Black Friday com 2 ofertas → Opção 1 e Opção 2 no Campanha Pro, composições distintas, os 2 cards nas duas");
  }
}

console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ bot OK");
process.exit(falhas ? 1 : 0);
