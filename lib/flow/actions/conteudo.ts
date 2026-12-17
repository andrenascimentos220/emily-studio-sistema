// Ações de conteúdo da arte (título, subtítulo, oferta/selo, botão) e da legenda.

import { CAMPOS_CAMPANHA, ctaText, MAX_CTA, type CampoCampanha } from "@/lib/design/engine";
import { normalizeText } from "@/lib/design/copy";
import { defineAction } from "@/lib/flow/actions/types";
import { extrairLista, itensDaArte, itensDoParametro, LISTA } from "@/lib/design/lista";

export const textoArte = defineAction<{ titulo: string; subtitulo: string; itens: string }>({
  tipo: "texto_arte",
  grupo: "conteudo",
  descricao:
    "Texto DENTRO da imagem: título (frase COMPLETA e curta: até 7 palavras na capa, até 12 no layout de lista), " +
    'subtítulo (3 a 8 palavras, complementar e diferente do título) e itens (tópicos de lista). "" = manter. Use para ' +
    '"muda o título", "o subtítulo tá estranho", "escreve X na arte" e também para pedidos de texto sem dizer onde ' +
    '("texto mais atraente", "muda o tom") — nesse caso reescreva com outro ângulo DE VERDADE. Frase ditada longa ' +
    "demais: condense numa frase completa com o mesmo sentido (nunca corte no meio). LISTA (itens numerados, " +
    '"os 5 benefícios", "coloca os tópicos na arte", várias linhas com 1. 2. 3.): itens = TODOS os tópicos, cada um ' +
    'curto e completo, separados por " | " (o sistema troca para o layout Editorial List sozinho); "remover" tira a ' +
    "lista. A frase que vem antes da lista é o título (sem a instrução: \"O título: X\" -> X). Nunca invente preço, " +
    'desconto ou data, e nunca transforme o próprio pedido em título ("Faça de novo").',
  params: {
    titulo: { type: "string", description: 'novo título ou ""' },
    subtitulo: { type: "string", description: 'novo subtítulo ou ""' },
    itens: { type: "string", description: 'tópicos separados por " | ", "" = manter, "remover" = sem lista' },
  },
  aplicar({ draft }, { titulo, subtitulo, itens }) {
    let t = titulo.trim();
    let s = subtitulo.trim();
    let lista = itensDoParametro(itens);
    // Lista colada no título/subtítulo ("1. … 2. …"): vira tópicos, e o texto antes dela fica como título.
    const noTitulo = lista === null ? extrairLista(t) : null;
    if (noTitulo) {
      lista = itensDaArte(noTitulo.itens);
      t = noTitulo.titulo ?? "";
    }
    const noSubtitulo = lista === null ? extrairLista(s) : null;
    if (noSubtitulo) {
      lista = itensDaArte(noSubtitulo.itens);
      s = noSubtitulo.titulo ?? "";
    }
    if (!t && !s && lista === null) return {};
    draft.dados = {
      ...draft.dados,
      ...(t ? { texto_destaque: t } : {}),
      ...(s ? { subtitulo: s } : {}),
      ...(lista !== null ? { itens: lista } : {}),
    };
    draft.textoEditado = true; // texto da cliente: o motor não troca pelo nome do serviço
    // Com 2+ tópicos a arte vai para o Editorial List (os outros estilos não desenham lista); sem lista, sai dele.
    if (lista && lista.length >= LISTA.minItens) draft.layoutStyle = "lista";
    else if (lista && draft.layoutStyle === "lista") draft.layoutStyle = undefined;
    return {
      resumo: [
        t ? `título "${t}"` : "",
        s ? `subtítulo "${s}"` : "",
        lista?.length ? `${lista.length} tópicos na arte` : lista ? "sem a lista de tópicos" : "",
      ].filter(Boolean).join(" e "),
    };
  },
});

export const oferta = defineAction<{ descricao: string; selo: string }>({
  tipo: "oferta",
  grupo: "conteudo",
  descricao:
    'Mudança de DADO da oferta dita agora pelo cliente: preço, desconto, data, condição ("mude o preço para 40 ' +
    'reais" -> selo "R$ 40"; "é só sábado"). descricao = a oferta completa atualizada ("" = manter); selo = o ' +
    'valor curto ("20% OFF", "R$ 40"), "" = manter, "remover" = tirar o selo. Nunca invente valores.',
  params: {
    descricao: { type: "string" },
    selo: { type: "string" },
  },
  aplicar({ draft }, { descricao, selo }) {
    const d = descricao.trim();
    const s = selo.trim();
    if (!d && !s) return {};
    draft.dados = {
      ...draft.dados,
      ...(d ? { acao_promocional: d } : {}),
      ...(s ? { selo: s.toLowerCase() === "remover" ? "" : s } : {}),
    };
    return { resumo: s.toLowerCase() === "remover" ? "sem selo de oferta" : s ? `selo ${s}` : "oferta atualizada" };
  },
});

export const botao = defineAction<{ texto: string }>({
  tipo: "botao",
  grupo: "conteudo",
  descricao: `Texto do BOTÃO/chamada da arte ("troca o botão para reserve já"), até ${MAX_CTA} caracteres.`,
  params: { texto: { type: "string" } },
  aplicar({ draft }, { texto }) {
    const t = texto.trim();
    if (!t) return {};
    // Longo demais é reduzido a uma chamada completa; se não der (ou terminar em "o seu"), avisa.
    const cta = ctaText(t);
    if (!cta) return { aviso: `botão "${t}" (precisa ser uma chamada completa de até ${MAX_CTA} caracteres)` };
    // Coube inteiro: guarda como a cliente escreveu (o motor põe em caixa alta).
    draft.cta = t.length <= MAX_CTA ? t : cta;
    return { resumo: `botão "${cta}"` };
  },
});

export const etiqueta = defineAction<{ texto: string }>({
  tipo: "etiqueta",
  grupo: "conteudo",
  descricao:
    'ETIQUETA em caixa alta acima da manchete (kicker, ex.: "• DESIGN DE SOBRANCELHAS"). "tira o nome X que fica em ' +
    'cima", "retire o Curso Advanced Brow" (quando X é a etiqueta) -> texto "remover"; "troca a etiqueta para X" -> ' +
    'texto X (até 40 caracteres). "" = manter.',
  params: { texto: { type: "string" } },
  aplicar({ draft, atual }, { texto }) {
    const t = texto.trim();
    if (!t) return {};
    const ocultar = new Set(draft.ocultar ?? atual.ocultar ?? []);
    if (normalizeText(t) === "remover") {
      ocultar.add("kicker");
      draft.ocultar = [...ocultar];
      return { resumo: "sem a etiqueta acima do título" };
    }
    const direcao = draft.direcao ?? atual.direcao;
    if (!direcao) return { aviso: `etiqueta "${t}" (este estilo não tem etiqueta acima do título)` };
    ocultar.delete("kicker");
    draft.ocultar = [...ocultar];
    draft.direcao = { ...direcao, kicker: t.slice(0, 40) };
    return { resumo: `etiqueta "${t.slice(0, 40).toLocaleUpperCase("pt-BR")}"` };
  },
});

const NOME_DO_CAMPO: Record<CampoCampanha, string> = {
  titulo_script: "nome do curso", modalidade: "modalidade", detalhe_agenda: "data/agenda", urgencia: "prazo",
  bonus: "bônus", local_horario: "local/horário", ofertas: "cards de oferta",
};

/** "Turma VIP: 50% de desconto; Advanced Brow: 30%" → ofertas estruturadas (até 2). */
function ofertasDoTexto(valor: string): { nome: string; destaque: string }[] {
  return valor.split(/\s*[;|]\s*|\s+e\s+(?=[^:]+:)/).map((p) => p.trim()).filter(Boolean).slice(0, 2).map((p) => {
    const i = p.lastIndexOf(":");
    return i > 0 ? { nome: p.slice(0, i).trim(), destaque: p.slice(i + 1).trim() } : { nome: "", destaque: p };
  }).filter((o) => o.destaque);
}

export const editarCampanha = defineAction<{ campo: string; valor: string }>({
  tipo: "editar_campanha",
  grupo: "conteudo",
  descricao:
    'Edita ou REMOVE um bloco do pôster Campanha Pro (veja "blocos do pôster" no estado). campo: titulo_script (nome do curso ' +
    'em letra cursiva), modalidade ("VIP"), detalhe_agenda ("12/12", "datas combinadas"), urgencia ("Até dia 01/10", "dia de ' +
    'encerramento", prazo), bonus (certificado/apostila), local_horario, ofertas ("Nome: 50% de desconto; Nome: 30%"). valor = o ' +
    'texto novo como a cliente disse, ou "" para tirar o bloco. "tira o até dia 01/10" -> urgencia ""; "tira o VIP" -> modalidade "".',
  params: {
    campo: { type: "string", enum: CAMPOS_CAMPANHA },
    valor: { type: "string", description: 'texto novo do bloco, ou "" para remover' },
  },
  aplicar({ draft, campanha }, { campo, valor }) {
    if (!(CAMPOS_CAMPANHA as readonly string[]).includes(campo)) return { aviso: `bloco "${campo}"` };
    const c = campo as CampoCampanha;
    const v = valor.trim().replace(/^["“”']+|["“”']+$/g, "");
    const dados = { ...draft.dados };
    if (c === "ofertas") {
      const ofertas = v ? ofertasDoTexto(v) : [];
      if (v && !ofertas.length) return { aviso: `cards de oferta "${v}"` };
      dados.ofertas = ofertas;
      // Sem cards: o selo também sai (ele viraria o card único de novo).
      if (!ofertas.length) draft.ocultar = [...new Set([...(draft.ocultar ?? []), "selo" as const])];
      else draft.ocultar = (draft.ocultar ?? []).filter((e) => e !== "selo");
    } else {
      if (c === "titulo_script") {
        // O nome do curso que também está no fim do título ("BLACK FRIDAY ADVANCED BROW") acompanha a troca.
        const antigo = campanha?.tituloScript ?? dados.titulo_script ?? "";
        const t = dados.texto_destaque ?? "";
        if (antigo && normalizeText(t).endsWith(normalizeText(antigo)) && normalizeText(t) !== normalizeText(antigo)) {
          const corte = t.length - antigo.length;
          dados.texto_destaque = `${t.slice(0, corte).trim()}${v ? ` ${v}` : ""}`.trim();
          draft.textoEditado = true;
        }
      }
      (dados as Record<string, unknown>)[c] = v;
    }
    draft.dados = dados;
    draft.campanhaEditada = [...new Set([...(draft.campanhaEditada ?? []), c])];
    return { resumo: v ? `${NOME_DO_CAMPO[c]} "${v}"` : `sem o bloco de ${NOME_DO_CAMPO[c]}` };
  },
});

export const legenda = defineAction<{ modo: string; instrucao: string }>({
  tipo: "legenda",
  grupo: "legenda",
  descricao:
    "Pedido sobre a LEGENDA/copy do Instagram (o texto do post, não o da imagem): reescrever (outra abordagem), " +
    "encurtar, alongar, tom (mais divertido, elegante, direto…), angulo (outro foco: benefício, desejo, bastidor), " +
    'incluir (acrescentar uma informação) ou remover. instrucao = o pedido em uma frase ("mais divertida e curta"). ' +
    'Pedidos de texto sem dizer onde ("texto mais atraente que envolva os leitores") usam texto_arte E legenda.',
  params: {
    modo: { type: "string", enum: ["reescrever", "encurtar", "alongar", "tom", "angulo", "incluir", "remover"] },
    instrucao: { type: "string" },
  },
  aplicar({ draft }, { modo, instrucao }) {
    const pedido = `${modo}: ${instrucao.trim() || modo}`;
    draft.instrucoesLegenda = [...(draft.instrucoesLegenda ?? []), pedido].slice(-6);
    return { resumo: `legenda: ${instrucao.trim() || modo}` };
  },
});

export const desfazer = defineAction<Record<string, never>>({
  tipo: "desfazer",
  grupo: "historico",
  descricao: '"desfaz", "volta como estava", "a anterior era melhor", "volta a versão anterior" -> volta à versão anterior da arte. Use sozinha.',
  params: {},
  aplicar() {
    // Tratada pelo pipeline (restaura a versão anterior do histórico, sem renderizar de novo).
    return {};
  },
});

export const voltarVersao = defineAction<{ versao: number }>({
  tipo: "voltar_versao",
  grupo: "historico",
  descricao:
    '"pega a versão 7", "volta pra primeira", "quero a arte do primeiro pôster de volta" -> restaura a arte INTEIRA ' +
    "daquela versão (veja as versões no estado). versao = número da versão (1 = a primeira). Pode vir junto com " +
    'um pedido de legenda. "desfaz"/"como estava antes" NÃO é esta ação (é desfazer). Para pegar só UMA característica de uma versão (a cor, o estilo), use as ações de cor/estilo com o valor dela.',
  params: { versao: { type: "number", description: "número da versão (1 = primeira)" } },
  aplicar() {
    // Tratada pelo pipeline (restaura a versão pedida como uma versão nova, sem apagar o histórico).
    return {};
  },
});

export const CONTEUDO = [textoArte, oferta, botao, etiqueta, editarCampanha];
export const LEGENDA = [legenda];
export const HISTORICO = [desfazer, voltarVersao];
