// Ações visuais: cores, estilo, formato, logo e foto (zoom, posição, rotação, brilho, troca).

import { isHexColor } from "@/lib/design/color";
import { clampEscalaScript, clampEscalaTexto, ESCALA_SCRIPT, ESCALA_TEXTO } from "@/lib/design/engine";
import {
  clampComposicao,
  clampFraming,
  COMPOSICOES,
  clampLogoScale,
  FRAMING,
  isLayoutStyle,
  LAYOUT_STYLE_INFO,
  LAYOUT_STYLES,
  LOGO_SCALE,
  nextLayoutStyle,
  type LayoutStyle,
} from "@/lib/design/styles";
import { defineAction, type ActionContext, type ActionOutcome } from "@/lib/flow/actions/types";
import { itensDaArte } from "@/lib/design/lista";
import {
  alternarDirecao, ARQUITETURA_INFO, ATMOSFERA_INFO, AVISO_FOTO_ABERTA, chaveDoVisual, COMPOSICAO_INFO, COMPOSICAO_PADRAO, direcaoEmRetrato, isAtmosfera, kitEditorialAtivo, proximaAtmosfera, ZOOM_KIT, zoomDoKit, type ConteudoDoPost, type Direcao,
} from "@/lib/design/kit";

/** Kit Editorial ligado e o post já tem direção de arte (senão, as ações antigas valem). */
function direcaoDoKit(ctx: ActionContext): Direcao | null {
  return kitEditorialAtivo() ? (ctx.draft.direcao ?? ctx.atual.direcao ?? null) : null;
}

function conteudoDo(ctx: ActionContext): ConteudoDoPost {
  const d = ctx.draft.dados;
  const dir = ctx.draft.direcao ?? ctx.atual.direcao;
  return {
    // Mesma fonte de benefícios do motor: os tópicos do post, senão os da direção.
    itens: itensDaArte(d.itens).length || (dir?.pilulas?.length ?? 0),
    temOferta: Boolean(d.selo?.trim() || d.urgencia?.trim()),
    fotosDoEstudio: ctx.marca.fotosDoEstudio ?? 0,
    mensagem: `${ctx.atual.mensagens?.[0] ?? ""} ${d.texto_destaque}`,
    // Foto da cliente: o "troca o estilo" nunca cai na Agenda & Vitrine (trio do catálogo).
    fotoPropria: Boolean(ctx.draft.fotoPropria && ctx.draft.fotoUrl),
  };
}

/** Visuais (arquitetura + atmosfera + composição) que a conversa já mostrou neste post: versões anteriores e a opção 2. */
function visuaisJaVistos(ctx: ActionContext): string[] {
  const { atual } = ctx;
  return [...(atual.historico ?? []).map((h) => h.direcao), atual.alternativa?.direcao, atual.direcao]
    .filter((d): d is Direcao => Boolean(d))
    .map(chaveDoVisual);
}

/**
 * "troca o estilo"/"outra composição" no Kit: na arte em retrato, a próxima COMPOSIÇÃO ainda não vista
 * (esqueleto diferente, mesmo clima e mesmos benefícios); fora dele, outra arquitetura e/ou atmosfera.
 */
function trocarVisualDoKit(ctx: ActionContext, d: Direcao): ActionOutcome {
  const conteudo = conteudoDo(ctx);
  const nova = alternarDirecao(d, conteudo, visuaisJaVistos(ctx));
  ctx.draft.direcao = nova;
  // Posição e zoom eram da composição anterior e saem; o GIRO e o tratamento (luz, contraste, cor)
  // são da FOTO e ficam — a foto girada nunca volta a ficar deitada ao trocar de estilo.
  const f = ctx.draft.enquadramento ?? ctx.atual.enquadramento;
  ctx.draft.enquadramento = f ? clampFraming({ ...f, zoom: 1, x: null, y: null }) : undefined;
  const clima = `clima ${ATMOSFERA_INFO[nova.atmosfera].nome}`;
  const mudouClima = nova.atmosfera !== d.atmosfera;
  if (direcaoEmRetrato(nova, conteudo)) {
    const comp = COMPOSICAO_INFO[nova.composicao ?? COMPOSICAO_PADRAO];
    return { resumo: `troquei para o estilo ${comp.nome} (${comp.descricao})${mudouClima ? `, no ${clima}` : ""}` };
  }
  const mudouArq = nova.arquitetura !== d.arquitetura;
  return { resumo: mudouArq ? `troquei para o estilo ${ARQUITETURA_INFO[nova.arquitetura].nome}, no ${clima}` : `mudei para o ${clima}` };
}

const PALETA_REF =
  "Use cores sofisticadas, nunca saturadas/neon. Referências: preto elegante #141414, grafite #1F1F22, " +
  "off-white #FAF7F2, nude #F1E6DD, rosé claro #F6E7E3, vinho profundo #2A1218, verde-oliva escuro #23281F, " +
  "dourado #C9A45C, rosé #D9A3B5, champanhe #E3C9A8, vinho #7A2E3A, verde-sálvia #8FA58A, terracota suave #C27C5E. " +
  '"marca" SÓ quando a cliente pedir para voltar à cor original da marca (nunca para "tirar" uma cor).';

/** "#RRGGBB" pedido → maiúsculas; "marca" → undefined (paleta do painel); outro valor → erro. */
function corPedida(cor: string): { ok: true; valor: string | undefined } | { ok: false } {
  const c = cor.trim();
  if (c.toLowerCase() === "marca") return { ok: true, valor: undefined };
  if (isHexColor(c)) return { ok: true, valor: c.toUpperCase() };
  return { ok: false };
}

const estiloAtual = (s: { layoutStyle?: string }): LayoutStyle => (isLayoutStyle(s.layoutStyle) ? s.layoutStyle : "editorial");

export const corFundo = defineAction<{ cor: string }>({
  tipo: "cor_fundo",
  grupo: "visual",
  descricao:
    'Cor de FUNDO da arte (o estado traz a cor atual em hex). "tira o marrom"/"tira essa cor" -> outra cor de verdade: neutro sem tom quente (#141414 ou #1F1F22; #FAF7F2 se pedir claro); ' +
    '"mais claro"/"mais escuro" -> clareie/escureça o fundo atual. Se o estado tem paleta diferente de "única" e o pedido ' +
    'é só "fundo claro/escuro/rosa/rosinha/mais feminino" (sem cor exata), use paleta_marca, não esta. ' + PALETA_REF,
  params: { cor: { type: "string", description: '"#RRGGBB" ou "marca"' } },
  aplicar({ draft }, { cor }) {
    const c = corPedida(cor);
    if (!c.ok) return { aviso: `cor de fundo "${cor}"` };
    draft.corFundo = c.valor;
    // Fundo novo = a paleta sai do tema da data (senão a arte seguiria nas cores do Natal).
    draft.sazonal = undefined;
    return { resumo: c.valor ? `fundo ${c.valor}` : "fundo da marca" };
  },
});

export const paletaMarca = defineAction<{ variante: string }>({
  tipo: "paleta_marca",
  grupo: "visual",
  descricao:
    "Outra VARIAÇÃO da paleta oficial da marca (mesmas cores, outro fundo): claro (névoa/off-white), escuro " +
    "(grafite ou malva), rosado (rosa blush). PREFIRA esta ação a cor_fundo quando a cliente pedir fundo claro/" +
    'escuro/rosa sem cor específica, "outras cores da marca", "muda as cores", "mais feminino", "mais clarinho". ' +
    '"outra" = a próxima variação; "principal" = a paleta do painel. Cor exata ("fundo #000", "fundo verde") -> cor_fundo.',
  params: { variante: { type: "string", enum: ["claro", "escuro", "rosado", "outra", "principal"] } },
  aplicar({ draft, atual, marca }, { variante }) {
    const vs = marca.variantes;
    if (!vs?.length) return { aviso: "variação da paleta (a marca tem uma paleta só; diga a cor que prefere)" };
    const n = vs.length;
    const de = (((atual.variantePaleta ?? 0) % n) + n) % n;
    let para = de;
    if (variante === "principal") para = 0;
    else if (variante === "outra") para = (de + 1) % n;
    else {
      // A próxima variação desse tom (ex.: "escuro" de novo alterna grafite ↔ malva).
      for (let k = 1; k <= n; k++) {
        const i = (de + k) % n;
        if (vs[i].tom === variante) { para = i; break; }
      }
    }
    // Cores pedidas antes por hex sobrepõem a paleta: a variação volta às cores oficiais.
    const tinhaCores = Boolean(draft.corFundo || draft.corDestaque || draft.corTitulo || draft.corTexto);
    draft.corFundo = draft.corDestaque = draft.corTitulo = draft.corTexto = undefined;
    draft.variantePaleta = para;
    // Paleta da marca escolhida = sai do tema sazonal (o bot nunca anuncia "Malva Noturno" e
    // continua desenhando o verde-pinheiro do Natal).
    const tinhaTema = Boolean(atual.sazonal);
    draft.sazonal = undefined;
    if (para === de && !tinhaCores && !tinhaTema) return {};
    return { resumo: `paleta ${vs[para].nome}` };
  },
});

export const corDestaque = defineAction<{ cor: string }>({
  tipo: "cor_destaque",
  grupo: "visual",
  descricao: 'Cor de DESTAQUE (selo de desconto, botão, filetes e detalhes: "o dourado", "o rosa dos detalhes"). ' + PALETA_REF,
  params: { cor: { type: "string", description: '"#RRGGBB" ou "marca"' } },
  aplicar({ draft }, { cor }) {
    const c = corPedida(cor);
    if (!c.ok) return { aviso: `cor de destaque "${cor}"` };
    draft.corDestaque = c.valor;
    return { resumo: c.valor ? `destaque ${c.valor}` : "destaque da marca" };
  },
});

export const corTexto = defineAction<{ alvo: string; cor: string }>({
  tipo: "cor_texto",
  grupo: "visual",
  descricao:
    'Cor dos TEXTOS da arte: alvo "titulo" (título principal), "textos" (subtítulo e @) ou "todos". ' +
    "O sistema ajusta o tom se faltar contraste com o fundo. " + PALETA_REF,
  params: {
    alvo: { type: "string", enum: ["titulo", "textos", "todos"] },
    cor: { type: "string", description: '"#RRGGBB" ou "marca"' },
  },
  aplicar({ draft }, { alvo, cor }) {
    const c = corPedida(cor);
    if (!c.ok) return { aviso: `cor do texto "${cor}"` };
    if (alvo !== "textos") draft.corTitulo = c.valor;
    if (alvo !== "titulo") draft.corTexto = c.valor;
    const onde = alvo === "titulo" ? "título" : alvo === "textos" ? "textos" : "título e textos";
    return { resumo: `${onde} ${c.valor ? `em ${c.valor}` : "na cor da marca"}` };
  },
});

export const estilo = defineAction<{ estilo: string }>({
  tipo: "estilo",
  grupo: "visual",
  descricao:
    "Estilo/layout da arte: editorial (foto em tela cheia, logo no topo, textos embaixo), luxury (moldura " +
    "metálica e foto em arco), magazine (foto no topo e card de texto embaixo), minimal (fundo limpo e foto com " +
    "sombra), atelier (papel off-white/claro com muito respiro, foto com fio de galeria, cara de revista; " +
    '"estilo revista", "mais clean", "off-white com respiro"), tipografico (título enorme tipo manchete/pôster e foto ' +
    'em faixa; "título bem grande", "tipográfico", "manchete"), bloco (blocos de cor da paleta com a foto ' +
    'atravessando; "color block", "blocos de cor", "mais moderno/geométrico"), campanha (Campanha Pro: pôster ' +
    'promocional escuro de alto impacto com a profissional, título enorme e cards de oferta; "estilo campanha", "pôster promocional", ' +
    '"estilo Black Friday", "cara de lançamento"), lista (Editorial List: foto + título + 3 a 5 tópicos numerados; ' +
    '"em lista", "em tópicos" — com os itens use texto_arte itens, que já troca o estilo). ' +
    '"outro" = qualquer estilo diferente do atual. Use quando pedir outro estilo/layout, outra ' +
    'disposição ("logo em cima", "texto embaixo"), moldura ("coloca moldura" -> luxury; "tira a moldura" -> ' +
    'outro), ou reclamação geral sem dizer o quê ("não gostei", "tá simples").',
  params: { estilo: { type: "string", enum: [...LAYOUT_STYLES, "outro"] } },
  aplicar(ctx, { estilo: pedido }) {
    const { draft, atual } = ctx;
    // Kit Editorial: nenhum estilo antigo; "troca o estilo" alterna arquitetura + atmosfera do Kit.
    const kit = direcaoDoKit(ctx);
    if (kit) return trocarVisualDoKit(ctx, kit);
    const de = estiloAtual(atual);
    // Post com tópicos no Editorial List: "outro estilo" espelha a composição (outro estilo perderia a lista).
    if (de === "lista" && (atual.dados.itens?.length ?? 0) >= 2 && (pedido === "outro" || !isLayoutStyle(pedido))) {
      draft.composicao = (atual.composicao ?? 0) === 0 ? 1 : 0;
      return { resumo: "lista com a foto do outro lado (o estilo de lista mantém todos os tópicos)" };
    }
    const novo: LayoutStyle = pedido === "outro" || !isLayoutStyle(pedido) ? nextLayoutStyle(de, atual.versao) : pedido;
    draft.layoutStyle = novo;
    return novo === de ? {} : { resumo: `estilo ${LAYOUT_STYLE_INFO[novo].nome}` };
  },
});

export const composicao = defineAction<{ composicao: string }>({
  tipo: "composicao",
  grupo: "visual",
  descricao:
    "Outra DISPOSIÇÃO dentro do mesmo estilo (a identidade continua): foto do outro lado, texto em coluna, " +
    'foto em cima ou embaixo, janela oval. Use para "muda a organização", "coloca a foto do outro lado", ' +
    '"texto do lado da foto", "mesmo estilo mas diferente", "foto embaixo". "outra" = a próxima composição.',
  params: { composicao: { type: "string", enum: ["outra", "classica"] } },
  aplicar(ctx, { composicao: pedido }) {
    const { draft, atual } = ctx;
    const kit = direcaoDoKit(ctx);
    if (kit) return trocarVisualDoKit(ctx, kit);
    const est = estiloAtual(draft.layoutStyle ? draft : atual);
    const de = clampComposicao(est, atual.composicao);
    const para = pedido === "classica" ? 0 : clampComposicao(est, de + 1);
    draft.composicao = para;
    if (para === de) return { aviso: COMPOSICOES[est].length > 1 ? undefined : "outra disposição (este estilo só tem uma)" };
    return { resumo: `composição "${COMPOSICOES[est][para]}"` };
  },
});

export const formato = defineAction<{ formato: string }>({
  tipo: "formato",
  grupo: "visual",
  descricao:
    '"faz em story"/"vertical"/"status" (e como sai do áudio/digitação: "stores", "stori", "istory", "estories") -> story; ' +
    '"no feed"/"quadrado" -> feed. Troca só o formato: foto, textos e cores ficam.',
  params: { formato: { type: "string", enum: ["feed", "story"] } },
  aplicar({ draft }, { formato: f }) {
    if (f !== "feed" && f !== "story") return { aviso: `formato "${f}"` };
    draft.formato = f;
    return { resumo: f === "story" ? "em story (9:16)" : "no feed (4:5)" };
  },
});

export const logo = defineAction<{ tamanho: string }>({
  tipo: "logo",
  grupo: "visual",
  descricao: 'Tamanho da logo: "maior" (aumenta, mais visível), "menor", "padrao" (volta ao tamanho da marca).',
  params: { tamanho: { type: "string", enum: ["maior", "menor", "padrao"] } },
  aplicar({ draft, atual, marca }, { tamanho }) {
    const de = clampLogoScale(atual.logoScale ?? marca.logoScale ?? undefined);
    const para =
      tamanho === "maior" ? clampLogoScale(de >= LOGO_SCALE.aumentado ? de + 0.4 : LOGO_SCALE.aumentado)
      : tamanho === "menor" ? clampLogoScale(de - 0.4)
      : clampLogoScale(marca.logoScale ?? undefined);
    draft.logoScale = para;
    if (para === de) return { aviso: tamanho === "maior" ? "logo ainda maior (já está no tamanho máximo)" : tamanho === "menor" ? "logo ainda menor (já está no mínimo)" : undefined };
    return { resumo: para > de ? "logo maior" : para < de ? "logo menor" : "" };
  },
});

export const zoomFoto = defineAction<{ direcao: string }>({
  tipo: "zoom_foto",
  grupo: "visual",
  descricao:
    '"tira o zoom", "afasta", "mostra mais", "tá cortado" -> afastar; "aproxima", "mais zoom" -> aproximar; ' +
    '"volta a foto ao normal" -> normal.',
  params: { direcao: { type: "string", enum: ["aproximar", "afastar", "normal"] } },
  aplicar(ctx, { direcao }) {
    const { draft, atual } = ctx;
    const f = clampFraming(atual.enquadramento);
    // Kit Editorial: um zoom só (direção × pedido). 1 = foto inteira cobrindo a janela, o mais aberto
    // possível sem borda vazia — abaixo disso não existe "mais afastada": aviso honesto, sem versão nova.
    const kit = direcaoDoKit(ctx);
    if (kit) {
      const de = zoomDoKit(kit.zoom, f.zoom);
      const para = direcao === "normal" ? 1 : zoomDoKit(de + (direcao === "aproximar" ? ZOOM_KIT.passo : -ZOOM_KIT.passo));
      if (para === de) {
        if (direcao === "afastar" || direcao === "normal") return { aviso: AVISO_FOTO_ABERTA };
        return { aviso: "mais zoom (a foto já está no máximo de aproximação)" };
      }
      draft.direcao = { ...kit, zoom: para };
      draft.enquadramento = clampFraming({ ...(draft.enquadramento ?? f), zoom: 1 });
      return { resumo: direcao === "aproximar" ? "foto mais aproximada" : para === 1 ? "foto o mais aberta possível" : "foto mais afastada" };
    }
    if (direcao === "normal") {
      draft.enquadramento = clampFraming({ ...f, zoom: 1, x: null, y: null });
      return { resumo: "foto no enquadramento original" };
    }
    const zoom = f.zoom + (direcao === "aproximar" ? FRAMING.passo : -FRAMING.passo);
    const novo = clampFraming({ ...(draft.enquadramento ?? f), zoom });
    draft.enquadramento = novo;
    if (novo.zoom === f.zoom) return { aviso: direcao === "aproximar" ? "mais zoom (já está no máximo)" : "menos zoom (já está no mínimo)" };
    return { resumo: direcao === "aproximar" ? "foto mais aproximada" : "foto mais afastada" };
  },
});

/**
 * Próxima posição num eixo: deslocamento a partir da posição automática (0), em passos SUAVES de
 * 15% da sobra da foto — "sobe um pouco mais" avança a cada pedido, até a borda real (±1).
 * `lado` 0 = volta ao automático (centraliza o rosto/assunto).
 */
export function passoDePosicao(atual: number | null, lado: -1 | 0 | 1 | number): number {
  if (lado === 0) return 0;
  const s = Math.sign(lado);
  return Math.round(Math.max(-1, Math.min(1, (atual ?? 0) + s * FRAMING.posicaoPasso)) * 100) / 100;
}

/**
 * Direção vertical → sinal do eixo y. "subir"/"descer" falam do MOVIMENTO que ela vê na arte
 * ("sobe o rosto" = o rosto vai para cima = a janela desce na foto original = y +).
 * "topo"/"base" = MOSTRAR mais o topo/a base da foto (o conteúdo desce/sobe na arte).
 */
export const SINAL_VERTICAL: Record<string, number> = { subir: 1, base: 1, centro: 0, descer: -1, topo: -1 };
const SINAL_HORIZONTAL: Record<string, number> = { esquerda: -1, centro: 0, direita: 1 };

/** Frase fiel ao que ela vê na arte (nada de "topo/base", que confundia o sentido). */
export function descricaoDaPosicao(horizontal: string, vertical: string): string {
  const v =
    vertical === "subir" ? "rosto/foto movido mais para cima"
    : vertical === "descer" ? "rosto/foto movido mais para baixo"
    : vertical === "topo" ? "mostrando mais a parte de cima da foto"
    : vertical === "base" ? "mostrando mais a parte de baixo da foto"
    : vertical === "centro" ? "foto centralizada no rosto" : "";
  const h = horizontal === "direita" ? "mostrando mais o lado direito" : horizontal === "esquerda" ? "mostrando mais o lado esquerdo" : horizontal === "centro" && vertical !== "centro" ? "centralizada na horizontal" : "";
  return [v, h].filter(Boolean).join(", ");
}

export const posicaoFoto = defineAction<{ horizontal: string; vertical: string }>({
  tipo: "posicao_foto",
  grupo: "visual",
  descricao:
    'Move a foto dentro da área dela, no sentido que a cliente VÊ na arte. "sobe o rosto"/"sobe a foto"/"mais pra ' +
    'cima" -> vertical subir; "desce o rosto"/"desce a foto"/"mais pra baixo" -> vertical descer; "mostra mais o ' +
    'topo"/"o rosto tá cortado em cima" -> topo; "mostra mais a parte de baixo" -> base; "centraliza"/"alinha a ' +
    'foto" -> centro e centro; esquerda/direita na horizontal. Repetir o pedido anda mais um passo (o código ' +
    'avança até a borda). "manter" no eixo não pedido.',
  params: {
    horizontal: { type: "string", enum: ["manter", "esquerda", "centro", "direita"] },
    vertical: { type: "string", enum: ["manter", "subir", "descer", "topo", "centro", "base"] },
  },
  aplicar({ draft, atual }, { horizontal, vertical }) {
    const f = clampFraming(draft.enquadramento ?? atual.enquadramento);
    const x = horizontal in SINAL_HORIZONTAL ? passoDePosicao(f.x, SINAL_HORIZONTAL[horizontal]) : f.x;
    const y = vertical in SINAL_VERTICAL ? passoDePosicao(f.y, SINAL_VERTICAL[vertical]) : f.y;
    draft.enquadramento = clampFraming({ ...f, x, y });
    const mudouH = horizontal in SINAL_HORIZONTAL && (x !== f.x || SINAL_HORIZONTAL[horizontal] === 0);
    const mudouV = vertical in SINAL_VERTICAL && (y !== f.y || SINAL_VERTICAL[vertical] === 0);
    const texto = descricaoDaPosicao(mudouH ? horizontal : "manter", mudouV ? vertical : "manter");
    // Já no limite daquele lado: nada muda aqui — o pipeline avisa que chegou na borda da foto.
    return texto ? { resumo: texto } : {};
  },
});

export const girarFoto = defineAction<{ sentido: string }>({
  tipo: "girar_foto",
  grupo: "visual",
  descricao: '"gira a foto", "a foto tá deitada/de lado" -> horario (90°); "gira para a esquerda" -> anti_horario; "tá de cabeça para baixo" -> inverter (180°).',
  params: { sentido: { type: "string", enum: ["horario", "anti_horario", "inverter"] } },
  aplicar({ draft, atual }, { sentido }) {
    const f = clampFraming(draft.enquadramento ?? atual.enquadramento);
    const graus = sentido === "anti_horario" ? 270 : sentido === "inverter" ? 180 : 90;
    draft.enquadramento = clampFraming({ ...f, rotacao: ((f.rotacao ?? 0) + graus) as 90 | 180 | 270 });
    return { resumo: sentido === "inverter" ? "foto girada 180°" : `foto girada 90° ${sentido === "horario" ? "para a direita" : "para a esquerda"}` };
  },
});

export const brilhoFoto = defineAction<{ direcao: string }>({
  tipo: "brilho_foto",
  grupo: "visual",
  descricao: 'Brilho da FOTO (não do fundo): "a foto tá escura", "clareia a foto" -> mais_claro; "escurece a foto" -> mais_escuro; "volta o brilho" -> normal.',
  params: { direcao: { type: "string", enum: ["mais_claro", "mais_escuro", "normal"] } },
  aplicar({ draft, atual }, { direcao }) {
    const f = clampFraming(draft.enquadramento ?? atual.enquadramento);
    const de = f.brilho ?? 1;
    const brilho = direcao === "normal" ? 1 : de + (direcao === "mais_claro" ? FRAMING.brilhoPasso : -FRAMING.brilhoPasso);
    const novo = clampFraming({ ...f, brilho });
    draft.enquadramento = novo;
    if ((novo.brilho ?? 1) === de) return direcao === "normal" ? {} : { aviso: `foto ${direcao === "mais_claro" ? "mais clara" : "mais escura"} (já está no limite)` };
    return { resumo: direcao === "normal" ? "brilho original da foto" : direcao === "mais_claro" ? "foto mais clara" : "foto mais escura" };
  },
});

export const acabamentoFoto = defineAction<{ contraste: string; cor: string }>({
  tipo: "acabamento_foto",
  grupo: "visual",
  descricao:
    'Tratamento da FOTO além do brilho: contraste ("foto apagada/sem vida" -> mais; "muito forte/dura" -> menos) e ' +
    'cor ("cores mais vivas" -> mais_viva; "mais natural/suave" -> mais_suave; "preto e branco" -> preto_e_branco; ' +
    '"volta a cor" -> normal). "manter" no que não foi pedido.',
  params: {
    contraste: { type: "string", enum: ["manter", "mais", "menos", "normal"] },
    cor: { type: "string", enum: ["manter", "mais_viva", "mais_suave", "preto_e_branco", "normal"] },
  },
  aplicar({ draft, atual }, { contraste, cor }) {
    const f = clampFraming(draft.enquadramento ?? atual.enquadramento);
    const c0 = f.contraste ?? 1;
    const s0 = f.saturacao ?? 1;
    const c1 = contraste === "mais" ? c0 + FRAMING.contrastePasso : contraste === "menos" ? c0 - FRAMING.contrastePasso : contraste === "normal" ? 1 : c0;
    const s1 =
      cor === "mais_viva" ? (s0 === 0 ? 1 : s0 + FRAMING.saturacaoPasso)
      : cor === "mais_suave" ? (s0 === 0 ? 0.85 : s0 - FRAMING.saturacaoPasso)
      : cor === "preto_e_branco" ? 0
      : cor === "normal" ? 1
      : s0;
    const novo = clampFraming({ ...f, contraste: c1, saturacao: s1 });
    draft.enquadramento = novo;
    const partes: string[] = [];
    const avisos: string[] = [];
    if ((novo.contraste ?? 1) !== c0) partes.push((novo.contraste ?? 1) > c0 ? "mais contraste na foto" : (novo.contraste ?? 1) === 1 ? "contraste original" : "foto mais suave");
    else if (contraste === "mais" || contraste === "menos") avisos.push("contraste (já está no limite natural)");
    if ((novo.saturacao ?? 1) !== s0) {
      const v = novo.saturacao ?? 1;
      partes.push(v === 0 ? "foto em preto e branco" : v === 1 ? "cores originais" : v > s0 ? "cores mais vivas" : "cores mais suaves");
    } else if (cor === "mais_viva" || cor === "mais_suave") avisos.push("cor da foto (já está no limite natural)");
    return { resumo: partes.join(", ") || undefined, aviso: avisos.join(", ") || undefined };
  },
});

export const usarFotoCliente = defineAction<Record<string, never>>({
  tipo: "usar_foto_cliente",
  grupo: "visual",
  descricao:
    'A cliente quer a FOTO DELA (já enviada antes): "usa a minha foto", "a foto que te mandei", "coloca minha foto", ' +
    '"volta para a minha foto". Use sozinha para a foto (nunca junto com trocar_foto).',
  params: {},
  aplicar() {
    // Tratada pelo pipeline (busca a última foto enviada pela cliente).
    return {};
  },
});

export const trocarFoto = defineAction<{ origem: string }>({
  tipo: "trocar_foto",
  grupo: "visual",
  descricao:
    'Foto do BANCO profissional: "outra foto do banco", "troca por outra foto de vocês" -> outra_do_banco; "usa uma ' +
    'foto do banco/profissional", "tira a minha foto", "cria com a sua foto" (a do sistema) -> banco. Se a arte usa a ' +
    'foto da cliente, só use com pedido EXPLÍCITO de foto do banco/profissional ("troca a foto" sem dizer qual não ' +
    "basta: o sistema pede a nova foto a ela). Se a cliente ENVIOU uma foto agora, não use esta ação: o sistema já " +
    "usa a foto enviada.",
  params: { origem: { type: "string", enum: ["outra_do_banco", "banco"] } },
  aplicar({ draft, atual }, { origem }): ActionOutcome {
    const f = clampFraming(atual.enquadramento);
    draft.fotoUrl = "";
    draft.fotoPropria = false;
    // Fotos do estúdio: o pipeline escolhe a próxima foto real (ou o banco do nicho) depois daqui.
    draft.fotoFonte = undefined;
    if (origem === "outra_do_banco" || !atual.fotoPropria) draft.fotoSeed = atual.fotoSeed + 1;
    // Rotação, brilho e enquadramento eram da foto anterior.
    draft.enquadramento = clampFraming({ zoom: f.zoom });
    return { resumo: "outra foto do banco profissional" };
  },
});

export const mostrarElemento = defineAction<{ elemento: string; visivel: boolean }>({
  tipo: "mostrar_elemento",
  grupo: "visual",
  descricao:
    'Esconder ou mostrar de volta o SELO da oferta ("tira o selo", "sem o 20%") ou o BOTÃO ("tira o botão", "sem o agende agora"). ' +
    "visivel=false esconde, true mostra. Não move elementos de lugar.",
  params: {
    elemento: { type: "string", enum: ["selo", "botao"] },
    visivel: { type: "boolean" },
  },
  aplicar({ draft }, { elemento, visivel }) {
    if (elemento !== "selo" && elemento !== "botao") return { aviso: `elemento "${elemento}"` };
    const atual = new Set(draft.ocultar ?? []);
    if (visivel) atual.delete(elemento);
    else atual.add(elemento);
    draft.ocultar = [...atual];
    const nome = elemento === "selo" ? "selo" : "botão";
    return { resumo: visivel ? `${nome} de volta` : `sem o ${nome}` };
  },
});

export const tamanhoTexto = defineAction<{ direcao: string; alvo: string }>({
  tipo: "tamanho_texto",
  grupo: "visual",
  descricao:
    'Tamanho do TEXTO da arte: "aumenta o texto"/"letra maior" = maior; "diminui"/"letra menor" = menor; "tamanho normal" = normal. ' +
    'alvo "texto" = título e subtítulo juntos; alvo "nome_curso" = SÓ o nome do curso/complemento em letra cursiva do Campanha Pro ' +
    '("aumenta o nome do curso", "aumenta o Advanced Brow").',
  params: { direcao: { type: "string", enum: ["maior", "menor", "normal"] }, alvo: { type: "string", enum: ["texto", "nome_curso"] } },
  aplicar({ draft }, { direcao, alvo }) {
    if (alvo === "nome_curso") {
      const de = clampEscalaScript(draft.escalaScript);
      const para = direcao === "normal" ? 1 : clampEscalaScript(de + (direcao === "maior" ? ESCALA_SCRIPT.passo : -ESCALA_SCRIPT.passo));
      if (para === de) return { aviso: direcao === "maior" ? "nome do curso maior (já está no tamanho máximo)" : direcao === "menor" ? "nome do curso menor (já está no mínimo)" : "" };
      draft.escalaScript = para;
      return { resumo: para > de ? "nome do curso maior" : para < de ? "nome do curso menor" : "nome do curso no tamanho normal" };
    }
    const de = clampEscalaTexto(draft.escalaTexto);
    const para = direcao === "normal" ? 1 : clampEscalaTexto(de + (direcao === "maior" ? ESCALA_TEXTO.passo : -ESCALA_TEXTO.passo));
    if (para === de) return { aviso: direcao === "maior" ? "texto maior (já está no tamanho máximo)" : direcao === "menor" ? "texto menor (já está no mínimo)" : "" };
    draft.escalaTexto = para;
    return { resumo: para > de ? "texto maior" : para < de ? "texto menor" : "texto no tamanho normal" };
  },
});

export const atmosfera = defineAction<{ atmosfera: string }>({
  tipo: "atmosfera",
  grupo: "visual",
  descricao:
    "Clima da arte no Kit Editorial: luxo-escuro (\"deixa mais escuro\", \"mais luxo\", \"mais sofisticado\", \"dark\"), " +
    "editorial-claro (\"deixa mais claro\", \"mais leve\", \"fundo claro\"), soft-marca (\"usa a cor da marca\", \"mais rosa\", " +
    "\"no tom da marca\"), outra (\"muda a atmosfera/o clima\"). Prefira esta ação a cor_fundo/paleta_marca para esses pedidos.",
  params: { atmosfera: { type: "string", enum: ["luxo-escuro", "editorial-claro", "soft-marca", "outra"] } },
  aplicar(ctx, { atmosfera: pedida }) {
    const d = direcaoDoKit(ctx);
    if (!d) return {};
    const nova = pedida === "outra" || !isAtmosfera(pedida) ? proximaAtmosfera(d.atmosfera) : pedida;
    if (nova === d.atmosfera) return { aviso: `a arte já está na atmosfera ${ATMOSFERA_INFO[nova].nome}` };
    ctx.draft.direcao = { ...d, atmosfera: nova };
    return { resumo: `atmosfera ${ATMOSFERA_INFO[nova].nome}` };
  },
});

export const focoFoto = defineAction<{ alvo: string }>({
  tipo: "foco_foto",
  grupo: "visual",
  descricao:
    "Kit Editorial: \"centraliza no olho\", \"foca nos cílios\", \"aproxima do olhar\" -> olho (aproxima a foto no olho); " +
    "\"mostra o rosto todo\", \"afasta\" -> rosto (foto inteira na janela).",
  params: { alvo: { type: "string", enum: ["olho", "rosto"] } },
  aplicar(ctx, { alvo }) {
    const d = direcaoDoKit(ctx);
    if (!d) return {};
    const de = zoomDoKit(d.zoom, (ctx.draft.enquadramento ?? ctx.atual.enquadramento)?.zoom);
    // Olho/sobrancelhas: zoom PROGRESSIVO (+0,3x sobre o atual a cada "mais próximo", até o teto de
    // nitidez), centrado na região do olhar. Rosto: a foto inteira (zoom 1).
    const zoom = alvo === "olho" ? zoomDoKit(de + ZOOM_KIT.passo) : 1;
    if (de === zoom) return { aviso: alvo === "olho" ? "mais zoom (a foto já está no máximo de aproximação)" : AVISO_FOTO_ABERTA };
    ctx.draft.direcao = { ...d, zoom, foco: undefined };
    ctx.draft.enquadramento = clampFraming({ ...(ctx.draft.enquadramento ?? ctx.atual.enquadramento ?? {}), zoom: 1, x: null, y: null });
    return { resumo: alvo === "olho" ? "foto aproximada e centrada no olhar (olhos e sobrancelhas)" : "foto inteira, mostrando o rosto" };
  },
});

export const VISUAL = [
  paletaMarca, corFundo, corDestaque, corTexto, estilo, composicao, formato, logo,
  zoomFoto, posicaoFoto, girarFoto, brilhoFoto, acabamentoFoto, usarFotoCliente, trocarFoto,
  mostrarElemento, tamanhoTexto, atmosfera, focoFoto,
];
