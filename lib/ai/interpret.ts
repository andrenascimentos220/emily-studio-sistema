// Interpretação semântica das mensagens do WhatsApp: recebe a etapa do fluxo, o estado atual
// da arte e da legenda, o histórico e a mensagem (texto, áudio transcrito ou legenda de foto)
// e devolve a intenção + uma lista de AÇÕES estruturadas (lib/flow/actions). O GPT só decide
// o quê; o efeito de cada ação é aplicado por código determinístico.

import { formatHistory, structured, type ConversationTurn } from "@/lib/ai/openai";
import { acoesParaPrompt, NAO_SUPORTADO, schemaDasAcoes, validarAcoes, type AcaoPedida } from "@/lib/flow/actions";
import { mentionsPhoto, naoSuportadoDoTurno, pedidoDeMoverElemento, pedidoDoSelo, semFalsosNaoSuportados } from "@/lib/flow/commands";
import { VOZ_DE_FORMACAO } from "@/lib/design/caption";

export const INTENCOES = ["saudacao", "duvida", "conversa", "novo_post", "editar", "aprovar", "cancelar"] as const;
export type Intencao = (typeof INTENCOES)[number];

/** Etapa do fluxo do último post do cliente. */
export type Etapa = "sem_post" | "arte" | "legenda" | "finalizado" | "cancelado";

export interface EstadoParaInterpretar {
  etapa: Etapa;
  minutosAtras: number;
  arte: {
    titulo: string;
    subtitulo: string;
    /** Tópicos do layout de lista (Editorial List), se houver. */
    itens?: string[];
    oferta: string;
    selo: string;
    servicos: string[];
    botao: string;
    formato: string;
    estilo: string;
    fundo: string;
    destaque: string;
    corTitulo: string;
    corTexto: string;
    logo: number;
    zoom: number;
    rotacao: number;
    brilho: number;
    foto: "enviada pelo cliente" | "foto do estúdio (painel)" | "banco profissional";
    composicao: string;
    /** Variação da paleta oficial em uso ("Grafite & Rosa"…) ou "única". */
    paleta: string;
    /** Campanha Pro: os blocos desenhados no pôster (campo=valor), para editar_campanha. */
    campanha?: string;
  };
  podeDesfazer: boolean;
  /** Versões anteriores do post (mais antiga → mais recente): estilo e cores reais de cada uma. */
  versoes?: string[];
  /** Número da versão atual. */
  versaoAtual?: number;
  /** Cores oficiais da marca/logo em hex, com o papel de cada uma ("#D9A3B5 destaque"). */
  coresMarca?: string[];
  /** Legenda já enviada (etapa "legenda") ou "" (ainda não gerada). */
  legenda: string;
  /** Pedidos de legenda anotados para quando a arte for aprovada. */
  pedidosDeLegenda: string[];
}

export interface Interpretacao {
  intencao: Intencao;
  /** Resposta pronta para saudação, dúvida e conversa ("" nas outras). */
  resposta: string;
  acoes: AcaoPedida[];
  /** Coisas pedidas que o sistema ainda não faz (descrição curta, em português). */
  naoSuportado: string[];
  /** Reclamou sem dizer o que mudar. */
  insatisfeito: boolean;
}

const SCHEMA = {
  type: "object",
  properties: {
    intencao: { type: "string", enum: INTENCOES },
    resposta: { type: "string" },
    acoes: { type: "array", items: schemaDasAcoes() },
    nao_suportado: { type: "array", items: { type: "string" } },
    insatisfeito: { type: "boolean" },
  },
  required: ["intencao", "resposta", "acoes", "nao_suportado", "insatisfeito"],
  additionalProperties: false,
};

const PROMPT = `Você é a assistente de WhatsApp de um serviço que cria artes e legendas de Instagram \
para pequenos negócios (aqui, um estúdio de beleza). Interprete a NOVA mensagem da cliente — pode ser \
texto, áudio transcrito (com erros de transcrição) ou várias mensagens seguidas juntas — usando a etapa \
do fluxo, o estado atual do post e o histórico. Entenda o SENTIDO, não palavras exatas.

Fluxo: a cliente descreve a promoção → recebe só a ARTE → ajusta a arte quantas vezes quiser → aprova a \
arte → recebe a LEGENDA final → ajusta a legenda se quiser → aprovação final (publica).

Intenções:
- saudacao: só cumprimento ("oi", "bom dia", "fala chat", "e aí"), sem pedido.
- duvida: pergunta sobre o serviço. Responda em "resposta" de forma curta e simpática.
- conversa: comentário que não pede nada ("obrigada", "que lindo", "ok, já volto"). Responda curto em "resposta".
- novo_post: pedido de arte para OUTRA oferta/produto, ou quando não há post e a mensagem descreve uma promoção.
- editar: qualquer pedido de mudança no post atual (arte ou legenda), inclusive reclamações e "faz de novo", \
mesmo se o post foi cancelado há pouco. Preencha "acoes".
- aprovar: aprova a etapa atual ("aprovado", "pode postar", "ficou ótimo, pode seguir", "perfeito, manda a legenda"). \nPedido de mudança ("deixa a legenda mais curta", "muda o título") é editar, NUNCA aprovar.
- cancelar: SOMENTE pedido explícito de cancelar/desistir. Reclamação não é cancelamento.
Sem post (etapa sem_post): editar/aprovar/cancelar não se aplicam.

Ações disponíveis (use só estas; uma mensagem pode pedir várias — inclua todas, na ordem; não inclua \
nada que não foi pedido; "manter"/"" nos parâmetros sem mudança):
${acoesParaPrompt()}

Regras:
- Pedido de texto SEM dizer onde ("muda o texto", "texto mais atraente que envolva os leitores", "muda o tom") \
= texto_arte (reescrita com outro ângulo) + legenda (reescrever ou tom).
- CORREÇÃO ou COMPLEMENTO de um texto da arte (digitado ou falado): "na verdade é X", "o certo é X", "faltou 'fio a fio'", "não é Y, é X", ou a cliente reescreve/completa a frase do título = texto_arte com o texto COMPLETO já corrigido (aplique a correção sobre o texto atual; não resuma, não reescreva o resto). Nunca responda que não entendeu nesse caso.
- Cores da LOGO/MARCA num elemento ("título na cor da logo", "usa as cores da marca no texto", "o selo com o rosa da logo") \
= cor_texto (alvo titulo/textos/todos) ou cor_destaque com um hex das "cores oficiais da marca/logo" do estado que contraste \
com o fundo atual — nunca "marca" (isso só volta ao padrão) nem uma cor fora da lista. Sem dizer o elemento ("muda as cores \
usando a logo") = paleta_marca "outra".
- RESPOSTA CURTA que completa o pedido anterior do histórico ("A cor do texto", "o título", "no selo", "só o subtítulo", \
ou "pedido anterior — aplicar em: …") = editar, aplicando o pedido anterior SÓ nesse elemento ("texto" sem mais = alvo todos). \
Nunca trate como conversa nem responda que não entendeu.
- VERSÕES ANTERIORES (listadas no estado): "a primeira", "o primeiro pôster", "a versão 2", "a de antes" referem-se a \
elas. Voltar a arte INTEIRA ("pega a versão 7", "volta pra primeira") = voltar_versao com o número; se a mesma \
mensagem pede outra coisa, inclua a outra ação também ("pega a versão 7 e muda a legenda" = voltar_versao 7 + legenda \
modo reescrever). Pegar SÓ uma característica ("o tom de rosa que estava no primeiro pôster, só que no fundo branco", \
"o estilo da primeira") = as ações de cor/estilo com o valor DAQUELA versão, copiando SÓ o que ela citou (ex.: \
cor_texto titulo com o hex do título da v1 + cor_fundo #FFFFFF — sem copiar as outras cores da v1). Nunca invente \
uma cor que não está nas versões.
- Foto: "usa a minha foto"/"a foto que te mandei" = usar_foto_cliente. Se a arte usa a foto da cliente, trocar_foto só com pedido explícito de foto do banco/profissional.
- RETOQUE DENTRO DA FOTO ("deixa os cílios mais cheios", "aumenta o volume dos cílios na foto", "tira a olheira", \
"muda a cor do olho/cabelo", "adiciona maquiagem") não é possível: descreva em nao_suportado (ex.: "deixar os cílios \
mais cheios na foto") — NUNCA trocar_foto, estilo nem insatisfeito por causa disso. "Volta a imagem que tava" / "volta \
pra foto anterior" = editar sem trocar_foto (o sistema devolve a foto anterior); se vier junto de um retoque, os dois \
valem: a foto volta e o retoque vai em nao_suportado.
- MENSAGEM LONGA, COM VÁRIAS LINHAS OU LISTA NUMERADA (1. 2. 3., •, -) na etapa da arte = texto_arte, NUNCA "não entendi" \
nem nao_suportado. Separe: a frase antes da lista (sem a instrução "O título:", "Tem que colocar no título:") = titulo; cada \
item numerado = um tópico em itens (TODOS, separados por " | ", curtos e completos); "coloca os 5 benefícios completos na arte" \
sem reescrever o título = itens com os tópicos (título ""). O sistema troca sozinho para o layout de lista (Editorial List). \
Nunca coloque um tópico no subtítulo nem descarte os itens 2 a 5.
- PESQUISAR/CONTEÚDO ("pesquise sobre os benefícios de cílios e coloca no post", "procura umas dicas de cuidados", "busca \
informação sobre brow lamination") = escreva VOCÊ o conteúdo com conhecimento confiável de estética/beleza: texto_arte \
(título + itens) e, se pedir no texto do post, legenda. NUNCA é nao_suportado (não precisa de internet) e nunca diga que não \
conseguiu pesquisar. Sem promessas médicas nem números/estatísticas inventados.
- Pedido que NÃO cabe no layout atual (lista, texto longo): faça mesmo assim (o sistema adapta o layout e avisa); nunca \
recuse por falta de espaço.
- "muda o estilo", "troca o estilo", "outro estilo", "muda o visual", "quero outro modelo/layout" ou a resposta curta \
"o estilo"/"o visual" = estilo "outro" (o sistema escolhe a próxima variação). NUNCA pergunte qual estilo nem coloque \
em nao_suportado. O estilo do estado pode ser um nome do Kit Editorial (ex.: "Kit Editorial promocao_oferta"): use "outro".
- "legenda", "copy", "descrição", "texto do post" = só a legenda. "título", "subtítulo", "na arte", "na imagem" = só texto_arte.
- Na etapa da ARTE, "muda o texto", "cola outra frase mais chamativa/menos robótica", "gera outra frase de promoção", \
"a legenda da arte", "a frase da arte" = texto_arte com um subtítulo NOVO de verdade (outro ângulo) — nunca a ação legenda \
(a legenda do Instagram só sai depois da aprovação), nunca "não entendi".
- "a cor da fonte do texto", "a cor do texto", "a cor das letras" (sem dizer só o subtítulo) = cor_texto alvo "todos". \
Hex dito pela cliente (ex.: #D49FAF) = use exatamente esse hex.
- "tira o selo"/"sem o selo" = mostrar_elemento selo false; "tira o botão" = mostrar_elemento botao false ("volta o selo" = true). \
"aumenta o texto"/"letra maior" = tamanho_texto maior; "diminui o texto" = menor. Mover elementos de lugar continua não suportado.
- Reclamação geral sem dizer o quê ("não gostei", "tá simples", "deixa mais bonito") -> estilo "outro" e insatisfeito=true. \
Reclamação específica ("não gostei do título", "tira o marrom") ajusta só aquilo.
- Pedido que depende do contexto ("faz de novo", "cria com a sua foto") mantém a mesma oferta. "faz de novo" sem \
mais detalhes num post cancelado = editar sem ações (o sistema reativa o post).
- Valores ditos agora valem; nunca invente preço, desconto ou data.
- O sistema AINDA NÃO FAZ: ${NAO_SUPORTADO.join("; ")}. Se a cliente pedir algo assim (ou qualquer coisa \
fora das ações), descreva em poucas palavras em nao_suportado para o sistema avisar com transparência. \
NUNCA substitua por uma ação parecida: margem/espaçamento não é trocar_foto nem estilo; mover o selo, a \
logo ou o texto não é posicao_foto (que move só a FOTO dentro da área dela); fonte não é texto_arte. \
Se parte do pedido for possível, inclua só essa parte em acoes.
- nao_suportado descreve SÓ o que a NOVA mensagem pede. Nunca repita um aviso de um pedido anterior do histórico \
(ex.: depois de "deixa os cílios mais cheios", a mensagem "muda a foto" não leva aviso nenhum).
- SELO/DESCONTO ("o 30%", "o 30% off", "o desconto", "o selo") nunca é posicao_foto. "Remove o 30% off ou reposiciona" \
= mostrar_elemento selo false (sem aviso). Só mover o selo ("coloca o 30% mais para cima") = nao_suportado "mover o selo de lugar".
- O sistema PODE: trocar o título/subtítulo por QUALQUER texto (texto_arte), mudar a cor do título/textos para QUALQUER \
cor (cor_texto, hex), adicionar/mudar o selo ou o card de desconto do pôster ("adiciona um card 50% de desconto" = oferta com \
selo "50% OFF" + mostrar_elemento selo true). NUNCA coloque essas coisas em nao_suportado nem invente restrição ("não posso \
mudar o título para algo não relacionado", "cor fora da marca").
- CAMPANHA PRO (estado com "blocos do pôster"): "tira o até dia 01/10", "remova o dia de encerramento", "tira a data 12/12", \
"tira o VIP", "muda o bônus para …", "muda o nome do curso para …" = editar_campanha no campo do bloco que tem esse texto \
(valor "" remove; ofertas "" tira os cards) — nunca texto_arte só no subtítulo (ele não aparece no pôster) e nunca "não entendi". \
"Aumenta o nome do curso" / "aumenta o Advanced Brow" (o texto em letra cursiva) = tamanho_texto alvo nome_curso.
- "Troca o título por algo mais chamativo" (sem ditar o texto) = texto_arte com um título NOVO de verdade, diferente do atual.
- Post de CURSO/FORMAÇÃO: título e subtítulo na voz de formação (técnica, método, turma, vagas) — nunca "Transforme seu \
olhar"/"Realce seu olhar".
- Não inclua ação "vazia" (todos os parâmetros "manter" ou "").
- Em "resposta" nunca prometa algo que não está nas ações. Fora de saudacao/duvida/conversa, resposta = "".`;

function formatarEstado(e: EstadoParaInterpretar | null): string {
  if (!e) return "nenhum post recente (etapa sem_post)";
  const a = e.arte;
  return [
    `etapa=${e.etapa} (há ${e.minutosAtras} min)`,
    `arte: título="${a.titulo}", subtítulo="${a.subtitulo}", ${a.itens?.length ? `tópicos da lista=${JSON.stringify(a.itens)}, ` : ""}selo="${a.selo}", botão="${a.botao}", oferta="${a.oferta}", serviços=${JSON.stringify(a.servicos)}`,
    `visual: formato=${a.formato}, estilo=${a.estilo} (composição ${a.composicao}), paleta=${a.paleta}, fundo=${a.fundo}, destaque=${a.destaque}, cor do título=${a.corTitulo}, cor dos textos=${a.corTexto}, logo=${a.logo}, zoom=${a.zoom}, rotação=${a.rotacao}°, brilho=${a.brilho}, foto=${a.foto}`,
    a.campanha ? `blocos do pôster Campanha Pro (o subtítulo NÃO aparece quando há nome do curso): ${a.campanha}` : "",
    e.coresMarca?.length ? `cores oficiais da marca/logo: ${e.coresMarca.join(", ")}` : "",
    e.versoes?.length ? `versões anteriores deste post (a atual é a v${e.versaoAtual ?? "?"}):\n${e.versoes.map((v) => `  ${v}`).join("\n")}` : "",
    `pode desfazer: ${e.podeDesfazer ? "sim" : "não (é a primeira versão)"}`,
    e.legenda ? `legenda enviada:\n${e.legenda.slice(0, 900)}` : "legenda: ainda não gerada (sai depois da aprovação da arte)",
    e.pedidosDeLegenda.length ? `pedidos de legenda anotados: ${e.pedidosDeLegenda.join(" | ")}` : "",
  ].filter(Boolean).join("\n");
}

function isRaw(v: unknown): v is { intencao: Intencao; resposta: string; acoes: unknown[]; nao_suportado: string[]; insatisfeito: boolean } {
  const o = v as Record<string, unknown>;
  return (
    typeof o === "object" && o !== null && (INTENCOES as readonly string[]).includes(o.intencao as string) &&
    typeof o.resposta === "string" && Array.isArray(o.acoes) && Array.isArray(o.nao_suportado) &&
    o.nao_suportado.every((x) => typeof x === "string") && typeof o.insatisfeito === "boolean"
  );
}

/** Linha de contexto sobre quem fala: o nome para a resposta e o papel (dona ou admin/dev). */
function quemFala(r?: { papel: "proprietaria" | "admin"; nome: string | null; estudio: string | null }): string {
  if (!r) return "";
  const estudio = r.estudio ? ` "${r.estudio}"` : "";
  const nome = r.nome ? `${r.nome}, ` : "";
  return r.papel === "admin"
    ? `Quem fala: ${nome}administrador/desenvolvedor do sistema do estúdio${estudio}. Tem acesso total e testa os fluxos (posts, agenda) em nome do estúdio; trate-o pelo nome${r.nome ? ` (${r.nome})` : ""} e siga o fluxo normalmente.\n\n`
    : `Quem fala: ${nome}proprietária do estúdio${estudio}, com acesso total (posts, agenda, informações do estúdio); trate-a pelo nome${r.nome ? ` (${r.nome})` : ""}.\n\n`;
}

export async function interpretMessage(input: {
  mensagem: string;
  historico: ConversationTurn[];
  estado: EstadoParaInterpretar | null;
  enviouFoto: boolean;
  /** Quem está falando (só números autorizados chegam aqui). */
  remetente?: { papel: "proprietaria" | "admin"; nome: string | null; estudio: string | null };
}): Promise<Interpretacao> {
  const user =
    quemFala(input.remetente) +
    `Estado do post:\n${formatarEstado(input.estado)}\n\n` +
    `Histórico recente:\n${formatHistory(input.historico)}\n\n` +
    (input.enviouFoto ? "A cliente ENVIOU UMA FOTO junto com esta mensagem (o sistema já vai usá-la na arte).\n\n" : "") +
    `Nova mensagem da cliente:\n${input.mensagem}`;
  const r = await structured("interpretacao", SCHEMA, PROMPT, user, isRaw, 0);
  const lido: Interpretacao = {
    intencao: r.intencao,
    resposta: r.resposta.trim(),
    acoes: validarAcoes(r.acoes),
    // Só o que ESTA mensagem pede: o recado de um turno anterior não volta a cada mensagem.
    // "Pesquisar sobre…" e listas na arte nunca são "não consigo" (o bot escreve o conteúdo e troca o layout).
    naoSuportado: semFalsosNaoSuportados(naoSuportadoDoTurno(input.mensagem, r.nao_suportado.map((s) => s.trim()).filter(Boolean).slice(0, 4), input.historico)),
    insatisfeito: r.insatisfeito,
  };
  return semRestricaoFalsa(comSeloTratado(input.mensagem, comMoverElementoAvisado(input.mensagem, lido)));
}

/**
 * Tira os "não suportado" ALUCINADOS sobre o que o próprio pedido aplicou: título/texto (texto_arte),
 * cor (cor_texto/cor_destaque/cor_fundo/paleta), selo/card/desconto (oferta, mostrar_elemento selo).
 * Ex. real: "Adiciona um card 50% de desconto" aplicado + aviso "adicionar um card".
 */
export function semRestricaoFalsa(interp: Interpretacao): Interpretacao {
  if (!interp.naoSuportado.length) return interp;
  const tipos = new Set(interp.acoes.map((a) => a.tipo));
  const temSelo = tipos.has("oferta") || interp.acoes.some((a) => a.tipo === "mostrar_elemento" && a.elemento === "selo");
  const temTexto = tipos.has("texto_arte");
  const temCor = ["cor_texto", "cor_destaque", "cor_fundo", "paleta_marca"].some((t) => tipos.has(t));
  const naoSuportado = interp.naoSuportado.filter((s) => {
    const t = s.toLowerCase();
    if (temSelo && /card|cart[aã]o|selo|desconto|oferta|%/.test(t)) return false;
    if (temTexto && /t[ií]tulo|subt[ií]tulo|texto|frase|chamativ|relacionad/.test(t)) return false;
    if (temCor && /\bcor(es)?\b|tom|marca/.test(t) && !/foto|imagem|olho|cabelo/.test(t)) return false;
    return true;
  });
  return naoSuportado.length === interp.naoSuportado.length ? interp : { ...interp, naoSuportado };
}

/**
 * Selo de desconto ≠ posição da foto: "coloca o 30% mais para cima" e "remove o 30% off ou
 * reposiciona ele" nunca movem a FOTO. Remover (mesmo com "ou reposiciona") esconde o selo sem
 * aviso de falha; só mover oferece tirar o selo ou trocar a disposição.
 */
export function comSeloTratado(mensagem: string, interp: Interpretacao): Interpretacao {
  const selo = pedidoDoSelo(mensagem);
  if (!selo) return interp;
  // A foto só se move se a cliente falou da foto também ("move a foto pra cima e tira o selo").
  const semFoto = mentionsPhoto(mensagem) ? interp.acoes : interp.acoes.filter((a) => a.tipo !== "posicao_foto");
  const semAvisoDoSelo = interp.naoSuportado.filter((s) => !/selo|desconto|%|off|mov|posi|lugar|reposic/i.test(s));
  if (selo.remover) {
    const acoes = [...semFoto.filter((a) => !(a.tipo === "mostrar_elemento" && a.elemento === "selo")), { tipo: "mostrar_elemento", elemento: "selo", visivel: false }];
    return { ...interp, intencao: interp.intencao === "aprovar" ? interp.intencao : "editar", acoes, naoSuportado: semAvisoDoSelo, insatisfeito: false };
  }
  // Só mover: o que dá é tirar o selo ou trocar a disposição (outra composição muda onde ele fica).
  // Mostrar/esconder o selo que o GPT devolve para "mover o selo" não é o pedido (mover ≠ tirar): sai, e o aviso fica.
  const acoes = semFoto.filter((a) => !(a.tipo === "mostrar_elemento" && a.elemento === "selo"));
  if (acoes.some((a) => a.tipo === "estilo" || a.tipo === "composicao")) {
    return { ...interp, acoes, naoSuportado: semAvisoDoSelo };
  }
  return { ...interp, acoes, naoSuportado: [...semAvisoDoSelo, MOVER_SELO].slice(0, 4), insatisfeito: false };
}

/** Aviso de "mover o selo": o que não dá e as duas saídas que dão. */
export const MOVER_SELO = 'mover o selo de lugar (posso tirar o selo — "tira o selo" — ou trocar a disposição — "muda a disposição" —, que muda onde ele fica)';

/**
 * Rede de segurança para pedido misto ("coloca o selo no canto esquerdo e deixa o fundo
 * vinho"): mover selo/logo/botão/texto não existe — o GPT às vezes troca por posicao_foto
 * (que move a FOTO) ou simplesmente não avisa. Aqui a ação parecida sai, o que é possível
 * fica, e o pedido não suportado é sempre avisado.
 */
export function comMoverElementoAvisado(mensagem: string, interp: Interpretacao): Interpretacao {
  const mover = pedidoDeMoverElemento(mensagem);
  // "logo em cima"/"texto embaixo" pode ser outra disposição (estilo/composição): aí é suportado.
  if (!mover || interp.acoes.some((a) => a.tipo === "estilo" || a.tipo === "composicao")) return interp;
  const acoes = mentionsPhoto(mensagem) ? interp.acoes : interp.acoes.filter((a) => a.tipo !== "posicao_foto");
  const jaAvisou = interp.naoSuportado.some((s) => /mov|posi|lugar|canto|lado|esquerd|direit/i.test(s));
  const naoSuportado = jaAvisou ? interp.naoSuportado : [...interp.naoSuportado, mover].slice(0, 4);
  // A intenção fica: "editar" aplica o possível e avisa o resto; conversa/dúvida respondem com o aviso.
  return { ...interp, acoes, naoSuportado };
}

// ---------------------------------------------------------------------------
// Rede de segurança: correção/complemento de texto da arte
// ---------------------------------------------------------------------------

const SCHEMA_TEXTO = {
  type: "object",
  properties: {
    e_correcao: { type: "boolean" },
    titulo: { type: "string" },
    subtitulo: { type: "string" },
  },
  required: ["e_correcao", "titulo", "subtitulo"],
  additionalProperties: false,
};

const PROMPT_TEXTO = `A cliente está ajustando uma arte de Instagram por WhatsApp (texto ou áudio transcrito). Decida se a mensagem CORRIGE ou COMPLETA o título ou o subtítulo da arte (erro de digitação, palavra que faltou, nome do serviço errado, frase completada, "na verdade é…", ou a frase reescrita por ela).
Se sim: e_correcao=true e devolva o texto COMPLETO corrigido do campo que mudou (o outro = ""). Aplique exatamente o que ela disse sobre o texto atual; mantenha o resto; não invente preço, desconto ou data; não use o pedido em si como texto ("corrige o título" não é título).
Se não for correção de texto da arte: e_correcao=false, titulo="", subtitulo="".`;

/**
 * Segunda leitura, focada só no texto da arte: usada quando o interpretador não devolveu ação
 * nenhuma mas a mensagem parece corrigir/completar o título ou o subtítulo.
 */
export async function corrigirTextoArte(input: {
  mensagem: string;
  historico: ConversationTurn[];
  titulo: string;
  subtitulo: string;
}): Promise<{ titulo: string; subtitulo: string } | null> {
  const user =
    `Título atual: "${input.titulo}"
Subtítulo atual: "${input.subtitulo}"

` +
    `Histórico recente:
${formatHistory(input.historico)}

Mensagem:
${input.mensagem}`;
  const ok = (v: unknown): v is { e_correcao: boolean; titulo: string; subtitulo: string } => {
    const o = v as Record<string, unknown>;
    return typeof o === "object" && o !== null && typeof o.e_correcao === "boolean" && typeof o.titulo === "string" && typeof o.subtitulo === "string";
  };
  const r = await structured("correcao_texto", SCHEMA_TEXTO, PROMPT_TEXTO, user, ok, 0);
  const titulo = r.titulo.trim();
  const subtitulo = r.subtitulo.trim();
  if (!r.e_correcao || (!titulo && !subtitulo)) return null;
  return { titulo, subtitulo };
}

// ---------------------------------------------------------------------------
// Frase nova para o TEXTO DA ARTE ("outra frase mais chamativa", "a legenda da arte")
// ---------------------------------------------------------------------------

const SCHEMA_FRASE = {
  type: "object",
  properties: { titulo: { type: "string" }, subtitulo: { type: "string" } },
  required: ["titulo", "subtitulo"],
  additionalProperties: false,
};

const PROMPT_FRASE = `Você escreve o TEXTO DESENHADO numa arte de Instagram de um estúdio de beleza (não a legenda do post).
A cliente pediu outra frase (mais chamativa, menos robótica, de promoção). Reescreva o SUBTÍTULO com outro ângulo de verdade
(benefício, desejo ou resultado), 3 a 7 palavras, natural, em português do Brasil, sem emoji, sem hashtag, sem ponto de exclamação
duplo, sem clichê ("imperdível", "não perca") e sem palavras de tempo ("hoje", "agora", dias da semana). Só reescreva o TÍTULO se ela falou do título ("título", "manchete", "nome"); senão
titulo = "". O título, se reescrito, tem 2 a 6 palavras e mantém o serviço. Nunca invente preço, desconto ou data que não estejam na oferta.`;

/** Frase nova para o título/subtítulo da arte, a partir do pedido da cliente; null se falhar. */
export async function novaFraseDaArte(input: {
  mensagem: string;
  titulo: string;
  subtitulo: string;
  oferta: string;
  servicos: string[];
  /** Post de curso/formação: voz de formação profissional (nada de "transforme seu olhar"). */
  curso?: boolean;
}): Promise<{ titulo: string; subtitulo: string } | null> {
  const user =
    `Título atual: "${input.titulo}"\nSubtítulo atual: "${input.subtitulo}"\nOferta: "${input.oferta}"\n` +
    `Serviços: ${input.servicos.join(", ") || "—"}\n` +
    (input.curso ? `${VOZ_DE_FORMACAO} Título de curso: nome da formação, "Turma VIP", método ou técnica — curto e forte.\n` : "") +
    `O título novo, se pedido, tem de ser DIFERENTE do atual.\n\nPedido da cliente:\n${input.mensagem}`;
  const ok = (v: unknown): v is { titulo: string; subtitulo: string } => {
    const o = v as Record<string, unknown>;
    return typeof o === "object" && o !== null && typeof o.titulo === "string" && typeof o.subtitulo === "string";
  };
  const r = await structured("frase_arte", SCHEMA_FRASE, PROMPT_FRASE, user, ok, 0.8);
  const titulo = r.titulo.trim();
  const subtitulo = r.subtitulo.trim().replace(/!+$/, "");
  if (!subtitulo && !titulo) return null;
  if (subtitulo && subtitulo.toLowerCase() === input.subtitulo.trim().toLowerCase() && !titulo) return null;
  return { titulo, subtitulo };
}

// ---------------------------------------------------------------------------
// Benefícios do procedimento ("coloca os benefícios" sem dizer quais)
// ---------------------------------------------------------------------------

const SCHEMA_BENEFICIOS = {
  type: "object",
  properties: { itens: { type: "array", items: { type: "string" } } },
  required: ["itens"],
  additionalProperties: false,
};

const PROMPT_BENEFICIOS = `Você escreve os benefícios que vão DENTRO da arte de um post de estúdio de beleza. Devolva 4 \
benefícios REAIS e específicos do procedimento informado (ex. brow lamination: "Fios alinhados e penteados", "Volume \
natural", "Efeito duradouro", "Rotina mais prática"), cada um com 2 a 5 palavras, frase completa, sem número, sem emoji, \
sem ponto final, sem promessa médica, sem preço/data e sem clichê ("realce sua beleza", "autoestima"). Português do Brasil.`;

/** 3–4 benefícios curtos do procedimento do post; [] se falhar. */
export async function beneficiosDoProcedimento(input: { mensagem: string; titulo: string; servicos: string[] }): Promise<string[]> {
  const user = `Procedimento/serviços: ${input.servicos.join(", ") || input.titulo}\nTítulo da arte: "${input.titulo}"\nPedido da cliente: ${input.mensagem}`;
  const ok = (v: unknown): v is { itens: string[] } => Array.isArray((v as { itens?: unknown })?.itens);
  const r = await structured("beneficios_arte", SCHEMA_BENEFICIOS, PROMPT_BENEFICIOS, user, ok, 0.5);
  return r.itens
    .map((i) => String(i).replace(/\p{Extended_Pictographic}|️/gu, "").replace(/^\s*\d+\s*[.)-]\s*/, "").replace(/[.;!]+$/, "").trim())
    .filter((i) => i && !/\d/.test(i) && i.split(/\s+/).length <= 6)
    .slice(0, 4);
}

// ---------------------------------------------------------------------------
// Assunto do post corrigido ("o advanced brow é sobre brow lamination, sobrancelhas, não cílios")
// ---------------------------------------------------------------------------

const SCHEMA_ASSUNTO = {
  type: "object",
  properties: {
    mudou: { type: "boolean" },
    servicos: { type: "array", items: { type: "string" } },
    acao_promocional: { type: "string" },
  },
  required: ["mudou", "servicos", "acao_promocional"],
  additionalProperties: false,
};

const PROMPT_ASSUNTO = `Você mantém os dados de um post de Instagram de um estúdio de beleza. A cliente corrigiu ou trocou o \
ASSUNTO do post (o procedimento/curso de que o post fala) — no título que ela mandou trocar ou numa mensagem. Se a mensagem \
(ou o título novo) muda o assunto, mudou=true e devolva: servicos = os serviços/cursos CORRETOS do post agora (nomes curtos, \
na ordem em que importam; troque o serviço errado pelo certo, sem manter o antigo) e acao_promocional = a oferta reescrita \
com o assunto certo, MANTENDO exatamente valores, descontos, datas e condições que já existiam. Nunca invente preço, \
desconto, data ou vaga. Se o assunto não mudou (só tom, cor, tamanho, outra frase sobre o mesmo serviço), mudou=false e \
devolva os dados como estão.`;

/**
 * Assunto corrigido/trocado: serviços e oferta do post com o procedimento certo (a legenda, o botão
 * "Outra legenda" e as hashtags passam a falar dele, sem vazar o serviço do pedido original).
 * null = o assunto não mudou (ou falhou).
 */
export async function assuntoCorrigido(input: {
  mensagem: string;
  tituloNovo?: string;
  servicos: string[];
  acao_promocional: string;
  titulo: string;
  /** Cursos/formações cadastrados no painel (nome → assunto real). */
  cursos?: string[];
}): Promise<{ servicos: string[]; acao_promocional: string } | null> {
  const user =
    `Título da arte: "${input.titulo}"\n` +
    (input.tituloNovo ? `Título NOVO pedido agora: "${input.tituloNovo}"\n` : "") +
    `Serviços atuais: ${JSON.stringify(input.servicos)}\nOferta atual: "${input.acao_promocional}"\n` +
    (input.cursos?.length ? `Cursos/formações do estúdio (painel): ${input.cursos.join("; ")}\n` : "") +
    `\nMensagem da cliente:\n${input.mensagem}`;
  const ok = (v: unknown): v is { mudou: boolean; servicos: string[]; acao_promocional: string } => {
    const o = v as Record<string, unknown>;
    return typeof o === "object" && o !== null && typeof o.mudou === "boolean" && Array.isArray(o.servicos) && o.servicos.every((s) => typeof s === "string") && typeof o.acao_promocional === "string";
  };
  const r = await structured("assunto_corrigido", SCHEMA_ASSUNTO, PROMPT_ASSUNTO, user, ok, 0);
  const servicos = r.servicos.map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const acao = r.acao_promocional.trim();
  if (!r.mudou || (!servicos.length && !acao)) return null;
  return { servicos: servicos.length ? servicos : input.servicos, acao_promocional: acao || input.acao_promocional };
}

/** Na etapa da legenda (arte aprovada), o pedido fala EXPLICITAMENTE da arte? Só então a arte muda. */
export function pedeMexerNaArte(mensagem: string): boolean {
  const t = mensagem.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return /\b(arte|imagem|foto|fotos|cor|cores|fundo|layout|estilo|disposicao|composicao|selo|card|logo|botao|titulo|subtitulo|letra|fonte|design da arte|desenho|pdf|story|stories|feed|formato|versao|opcao|zoom|gira)\b/.test(t);
}

// ---------------------------------------------------------------------------
// Textos da arte que não cabem: reescrita em frase COMPLETA (nunca corte no meio)
// ---------------------------------------------------------------------------

const SCHEMA_CONDENSAR = {
  type: "object",
  properties: {
    titulo: { type: "string" },
    itens: { type: "array", items: { type: "string" } },
  },
  required: ["titulo", "itens"],
  additionalProperties: false,
};

const PROMPT_CONDENSAR = `Você é editora de texto de artes de Instagram de um estúdio de beleza. Reescreva os textos para \
CABEREM no espaço da arte sem perder o sentido: cada texto vira uma frase COMPLETA, natural e gramaticalmente correta, \
dentro do limite de palavras e caracteres indicado. Nunca corte uma frase no meio, nunca termine em artigo/preposição, \
não invente informação, preço, data ou número. Pergunta pode continuar pergunta. Mantenha a MESMA quantidade de itens \
e a mesma ordem; item que já cabe fica igual. Português do Brasil, sem emojis, sem ponto final nos itens.`;

function isCondensado(v: unknown): v is { titulo: string; itens: string[] } {
  const o = v as { titulo?: unknown; itens?: unknown };
  return typeof o?.titulo === "string" && Array.isArray(o.itens) && o.itens.every((i) => typeof i === "string");
}

/**
 * Título/tópicos longos demais para o layout → versões completas que cabem (GPT-4o-mini). Só é
 * chamado quando algo passa do limite; a rede de segurança determinística é lib/design/copy fraseQueCabe.
 */
export async function condensarTextosDaArte(input: {
  titulo: string;
  itens: string[];
  limiteTitulo: { palavras: number; caracteres: number };
  limiteItem: { palavras: number; caracteres: number };
}): Promise<{ titulo: string; itens: string[] }> {
  const user =
    `Título (até ${input.limiteTitulo.palavras} palavras e ${input.limiteTitulo.caracteres} caracteres): ${input.titulo}\n\n` +
    (input.itens.length
      ? `Itens (cada um até ${input.limiteItem.palavras} palavras e ${input.limiteItem.caracteres} caracteres):\n${input.itens.map((i, n) => `${n + 1}. ${i}`).join("\n")}`
      : "Itens: nenhum (devolva itens = []).");
  const r = await structured("textos_da_arte", SCHEMA_CONDENSAR, PROMPT_CONDENSAR, user, isCondensado, 0.2);
  const itens = r.itens.map((i) => i.trim()).filter(Boolean);
  return {
    titulo: r.titulo.trim() || input.titulo,
    // Quantidade diferente = resposta fora do pedido: fica a lista original (o motor encurta sem cortar frase).
    itens: itens.length === input.itens.length ? itens : input.itens,
  };
}
