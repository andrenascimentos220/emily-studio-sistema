import OpenAI, { toFile } from "openai";
import {
  ABORDAGENS_LEGENDA,
  categoriaDoProcedimento,
  CLICHES_LEGENDA,
  clichesNaLegenda,
  hashtagsDaCategoria,
  diaDePostarNaLegenda,
  ehPostDeCurso,
  generoBlackFriday,
  marcaEmTerceiraPessoa,
  polirLegenda,
  semDiaDePostar,
  semelhancaLegendas,
  semFrasesComCliche,
  VOZ_DE_FORMACAO,
  type AbordagemLegenda,
} from "@/lib/design/caption";
import { vozDaLegendaPrompt, type PessoaLegenda } from "@/lib/design/brand-dna";
import { normalizeText, overlapWithTitle } from "@/lib/design/copy";
import { capitalizarProcedimentos } from "@/lib/design/kit";
import { climaDaCampanha, type Sazonal } from "@/lib/design/seasonal";
import {
  isNicheCategory,
  NICHE_CATEGORIES,
  type NicheCategory,
} from "@/lib/images/niche-photos";

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------

let client: OpenAI | null = null;

/** Cliente lazy: evita quebrar o build/import quando a chave não está definida. */
function getClient(): OpenAI {
  if (client) return client;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY não configurada");
  }
  // O padrão da biblioteca é 10 min com 2 novas tentativas, e a função do webhook dura 120 s: sem
  // prazo, uma chamada travada derruba tudo antes de o bot conseguir avisar a cliente.
  client = new OpenAI({ apiKey, timeout: 35_000, maxRetries: 1 });
  return client;
}

// ---------------------------------------------------------------------------
// Transcrição de áudio (Whisper)
// ---------------------------------------------------------------------------

/** Formatos aceitos pelo Whisper. Notas de voz do WhatsApp chegam como audio/ogg (opus). */
const AUDIO_EXTENSIONS = {
  "audio/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
} as const satisfies Record<string, string>;

export type SupportedAudioMimeType = keyof typeof AUDIO_EXTENSIONS;

export type AudioInput = Parameters<typeof toFile>[0];

export interface TranscribeAudioOptions {
  /** MIME type do áudio. Aceita parâmetros, ex: "audio/ogg; codecs=opus". */
  mimeType: string;
  /** Idioma ISO-639-1 (melhora precisão e latência). Padrão: "pt". */
  language?: string;
  /** Termos do negócio (serviços da marca) para o Whisper grafar certo. */
  vocabulario?: string[];
}

/**
 * Contexto passado ao Whisper: orienta a grafia de termos comuns dos pedidos
 * (sem ele, "extensão de cílios" já saiu como "sem-somicílios").
 */
const WHISPER_VOCABULARY =
  "Pedido de post de Instagram para um estúdio de beleza: promoção de extensão de cílios fio a fio, " +
  "volume russo, lash lifting, lash designer, design de sobrancelhas, brow lamination, henna, " +
  "micropigmentação, limpeza de pele, drenagem linfática, microagulhamento, peeling, manicure, " +
  "nail designer, alongamento em gel, esmaltação em gel, salão de beleza, mechas, escova, " +
  "barbearia, barba, degradê, pigmentação.";

function resolveAudioExtension(mimeType: string): string {
  const baseType = mimeType.split(";")[0].trim().toLowerCase();
  if (baseType in AUDIO_EXTENSIONS) {
    return AUDIO_EXTENSIONS[baseType as SupportedAudioMimeType];
  }
  throw new Error(`Formato de áudio não suportado: ${mimeType}`);
}

/**
 * Converte um arquivo de áudio (.ogg, .mp3, ...) em texto usando o Whisper.
 * O Whisper detecta o formato pela extensão do nome do arquivo, por isso ela
 * é derivada do MIME type.
 */
export async function transcribeAudio(
  audio: AudioInput,
  { mimeType, language = "pt", vocabulario = [] }: TranscribeAudioOptions,
): Promise<string> {
  const extension = resolveAudioExtension(mimeType);
  const file = await toFile(audio, `audio.${extension}`, {
    type: mimeType.split(";")[0].trim(),
  });

  const transcription = await getClient().audio.transcriptions.create({
    file,
    model: "whisper-1",
    language,
    prompt: vocabulario.length
      ? `${WHISPER_VOCABULARY} Serviços da marca: ${vocabulario.join(", ")}.`
      : WHISPER_VOCABULARY,
    response_format: "json",
  });

  return transcription.text.trim();
}

// ---------------------------------------------------------------------------
// Extração estruturada dos dados do post (GPT-4o-mini + Structured Outputs)
// ---------------------------------------------------------------------------

export interface PostData {
  nicho: string;
  acao_promocional: string;
  texto_destaque: string;
  /** Subtítulo curto da arte, complementar ao título (as cores vêm do motor de design). */
  subtitulo: string;
  /** Tópicos de um post educativo/lista (3 a 5, curtos); [] nos posts de oferta. Vão no layout Editorial List. */
  itens?: string[];
  /** Corpo da legenda do Instagram (sem título, CTA nem hashtags: montados em lib/design/caption.ts). */
  legenda: string;
  /** Hashtags estratégicas, sem "#". */
  hashtags: string[];
  /** Todos os serviços/produtos citados pelo cliente (aparecem todos na arte). */
  servicos: string[];
  /** Selo de oferta ("20% OFF", "R$ 35") ou "" se o cliente não disse valor. */
  selo: string;
  /** Categoria da foto do template (ver lib/images/niche-photos.ts). */
  categoria_imagem: NicheCategory;
  /** Dia/momento em que a cliente quer PUBLICAR ("segunda-feira"), ou "". Nunca vai para a arte. */
  quando_postar?: string;
  /**
   * Data/tema comemorativo da campanha (Natal, Halloween, Primavera, Setembro Amarelo…) com uma
   * paleta editorial sugerida; nome "" quando o post não é de campanha. A paleta é validada no
   * contraste antes de ir para a arte (lib/design/seasonal validarPaletaTema).
   */
  tema_comemorativo?: TemaComemorativoGpt;
  // Campanha Pro (pôster promocional): SÓ o que a cliente citou; "" / [] quando não disse.
  /** Complemento curto para letra cursiva ("das Formações"). */
  titulo_script?: string;
  /** Até 2 ofertas com nome e destaque numérico ("Formação VIP" / "50% de desconto"). */
  ofertas?: { nome: string; destaque: string }[];
  /** Modalidade ("VIP ou Turma"). */
  modalidade?: string;
  /** Agenda ("Datas combinadas comigo"). */
  detalhe_agenda?: string;
  /** Urgência ("Só para esta semana"). */
  urgencia?: string;
  /** Bônus/diferencial dito pela cliente ("Inclui apostila e certificado"). */
  bonus?: string;
  /** Local e/ou horário ditos ("09h às 18h · Centro" ou o endereço cadastrado, se ela pediu). */
  local_horario?: string;
}

export interface TemaComemorativoGpt {
  nome: string;
  fundo: string;
  titulo: string;
  destaque: string;
  texto: string;
}

const COR_TEMA = { type: "string", description: "Cor #RRGGBB OBRIGATÓRIA sempre que nome não estiver vazio (string vazia só se não há tema)." } as const;
const TEMA_SCHEMA = {
  type: "object",
  description:
    "Data comemorativa / estação / tema da campanha que a cliente PEDIU (ex.: 'Natal', 'Halloween', 'Primavera', " +
    "'Setembro Amarelo', 'Novembro Azul', 'Dia da Amiga'), com uma paleta editorial sofisticada para ele: tons " +
    "dessaturados de estúdio de beleza (nada de neon nem cores puras), texto, título e destaque legíveis sobre o fundo " +
    "(contraste alto). Nome '' e cores '' quando o post não é de campanha comemorativa.",
  properties: { nome: { type: "string" }, fundo: COR_TEMA, titulo: COR_TEMA, destaque: COR_TEMA, texto: COR_TEMA },
  required: ["nome", "fundo", "titulo", "destaque", "texto"],
  additionalProperties: false,
} as const;

const POST_DATA_SCHEMA = {
  type: "object",
  properties: {
    nicho: {
      type: "string",
      description:
        "Segmento do negócio do cliente em português natural, ex: 'estética', 'lash designer', " +
        "'nail designer', 'salão de beleza', 'barbearia'. Não use o código da categoria_imagem aqui.",
    },
    acao_promocional: {
      type: "string",
      description:
        "A oferta ou ação exatamente como o cliente descreveu (serviço/produto, condição, data). " +
        "Nunca acrescente descontos, percentagens, preços ou brindes que o cliente não disse.",
    },
    texto_destaque: {
      type: "string",
      description:
        "Título da arte: de 2 a 7 palavras, forte e direto, com TODOS os serviços citados pelo NOME " +
        "(ex: 'Extensão de cílios e sobrancelhas', 'Brow Lamination'). O valor da oferta vai no selo, não no título. " +
        "Proibido clichê genérico no lugar do procedimento ('Realce sua beleza', 'Sobrancelhas perfeitas', 'Beleza natural').",
    },
    servicos: {
      type: "array",
      description:
        "Lista de TODOS os serviços/produtos citados pelo cliente, cada um curto " +
        "(ex: ['extensão de cílios', 'design de sobrancelhas']). Nunca omita o segundo serviço.",
      items: { type: "string" },
    },
    selo: {
      type: "string",
      description:
        "Selo curto com o valor da oferta DITO pelo cliente: '20% OFF', 'R$ 35', 'R$ 49,90', " +
        "'2 POR 1'. String vazia se o cliente não disse desconto nem preço.",
    },
    subtitulo: {
      type: "string",
      description:
        "Frase complementar elegante e curta (3 a 8 palavras) que aparece abaixo do título. " +
        "Traz o detalhe que o título não tem (condição, data dita pelo cliente ou benefício do " +
        "serviço). PROIBIDO repetir o título ou as mesmas palavras dele, e proibido clichê vazio " +
        "('Com sobrancelhas perfeitas', 'Realce sua beleza'): diga um resultado concreto do procedimento.",
    },
    itens: {
      type: "array",
      items: { type: "string" },
      description:
        "Tópicos da ARTE quando o post é EDUCATIVO/LISTA (\"5 benefícios de…\", \"3 cuidados\", \"dicas\", \"mitos\") ou quando a " +
        "cliente mandou itens numerados: 3 a 5 itens (ou os N pedidos, até 5), cada um uma frase COMPLETA e curta (até 8 " +
        "palavras), escaneável, sem número nem ponto final. Itens enviados pela cliente: use todos, só encurtando. Sem itens " +
        "escritos (\"5 benefícios de ter cílios feitos\", \"pesquise sobre…\"): escreva você mesma, com conhecimento técnico " +
        "confiável de estética/beleza (nada de promessa médica nem número inventado). Post de oferta/promoção: [].",
    },
    legenda: {
      type: "string",
      description:
        "Corpo da legenda do Instagram: 2 ou 3 parágrafos curtos separados por linha em branco, " +
        "tom profissional e acolhedor, no máximo 3 emojis no total. Gancho na primeira linha, benefício, " +
        "desejo/resultado e uma chamada natural no fim, fiel ao cliente (datas e condições ditas), com " +
        "frases concretas e sem clichês. NÃO inclua o título, telefone, @, cidade nem hashtags.",
    },
    hashtags: {
      type: "array",
      description:
        "De 8 a 12 hashtags estratégicas sem o '#': mistura de nicho, serviço e intenção de compra " +
        "(ex. cílios: extensaodecilios, lashdesigner; sobrancelhas: browlamination, designdesobrancelhas — nunca as da outra categoria). " +
        "Minúsculas, sem acentos nem espaços. " +
        "Sem cidade (o cliente não informou).",
      items: { type: "string" },
    },
    quando_postar: {
      type: "string",
      description:
        "Dia/momento em que a cliente quer PUBLICAR o post ('um post pra segunda-feira', 'quero postar amanhã', " +
        "'arte pro fim de semana') ou '' se não disse. NÃO é condição da oferta: não aparece no título, subtítulo, selo nem acao_promocional.",
    },
    tema_comemorativo: TEMA_SCHEMA,
    titulo_script: {
      type: "string",
      description:
        "Complemento CURTO do título (1 a 3 palavras) para letra cursiva, SÓ se a cliente disse algo assim: 'Black Friday das " +
        "marcas' -> titulo_script 'das Marcas' (e texto_destaque 'Black Friday'). Copie as palavras EXATAS dela, sem abreviar. Senão ''.",
    },
    ofertas: {
      type: "array",
      description:
        "Até 2 ofertas DIFERENTES citadas na mesma arte, cada uma com nome e destaque numérico ditos pela cliente " +
        "('formação VIP com 50% e turma com 30%' -> [{nome:'Formação VIP', destaque:'50% de desconto'}, {nome:'Turma', destaque:'30% de desconto'}]). " +
        "DOIS cursos/serviços com a MESMA condição ('50% de desconto em extensão de cílios e no Advanced Brow') -> 2 itens, um por " +
        "curso, com o mesmo destaque ([{nome:'Extensão de cílios', destaque:'50% de desconto'}, {nome:'Advanced Brow', destaque:'50% de desconto'}]). " +
        "Uma oferta só com valor -> 1 item. Sem valor/número dito -> []. Nunca invente números.",
      items: {
        type: "object",
        properties: { nome: { type: "string" }, destaque: { type: "string" } },
        required: ["nome", "destaque"],
        additionalProperties: false,
      },
    },
    modalidade: { type: "string", description: "Modalidade dita pela cliente ('VIP ou turma', 'online ou presencial'), curta; senão ''." },
    detalhe_agenda: { type: "string", description: "Detalhe de agenda dito pela cliente ('datas combinadas comigo', 'turma dia 10'), curto; senão ''." },
    urgencia: { type: "string", description: "Urgência/prazo DA OFERTA dito pela cliente ('só para esta semana', 'últimas vagas'), curto; senão ''. Nunca o dia de postar." },
    bonus: { type: "string", description: "Bônus/diferencial dito pela cliente ('inclui apostila e certificado', 'kit de materiais'), curto; senão ''." },
    local_horario: { type: "string", description: "Local e/ou horário ditos pela cliente ('09h às 18h · Centro'), curto; o endereço cadastrado só se ela pediu o endereço na arte; senão ''." },
    categoria_imagem: {
      type: "string",
      enum: NICHE_CATEGORIES,
      description:
        "Nicho do post: estetica_facial (estética facial, corporal e procedimentos), " +
        "beleza_cilios_maquiagem (cílios e sobrancelhas: extensão, lash lifting, design, henna, brow lamination), " +
        "unhas_manicure (unhas / nail designer), cabeleireiro_salao (salão de beleza), barbearia. " +
        "Escolha a mais próxima do serviço pedido.",
    },
  },
  required: [
    "nicho",
    "acao_promocional",
    "texto_destaque",
    "subtitulo",
    "itens",
    "legenda",
    "hashtags",
    "servicos",
    "selo",
    "categoria_imagem",
    "quando_postar",
    "tema_comemorativo",
    "titulo_script",
    "ofertas",
    "modalidade",
    "detalhe_agenda",
    "urgencia",
    "bonus",
    "local_horario",
  ],
  additionalProperties: false,
} as const;

const SYSTEM_PROMPT = `Você é um redator publicitário de estúdios de beleza, estética e barbearia que \
transforma pedidos de clientes (vindos de texto ou áudio transcrito do WhatsApp) em dados para gerar \
um post de Instagram. Quando houver "DNA criativo da marca", siga o tom de voz e as preferências dela \
já no primeiro texto.
Extraia o nicho do negócio e a ação promocional e escreva o título e o subtítulo da arte \
em português do Brasil. As cores e o layout são definidos pelo sistema: não sugira cores.

Regras de fidelidade (obrigatórias):
- Use apenas o que o cliente disse. NUNCA invente descontos, percentagens, preços, \
"leve X pague Y", brindes, datas ou prazos ("amanhã", "só hoje", "sexta") que não foram mencionados.
- Se o cliente não especificou o benefício, destaque o serviço/produto, sem números: \
"promoção de corte feminino" -> título "Corte feminino em promoção".
- O título reescreve a mesma oferta de forma curta, sem mudar o sentido: \
"a segunda sessão de limpeza de pele sai pela metade do preço" -> "Segunda limpeza de pele pela metade" \
(e não "Limpeza em dobro" nem "Compre 1, leve 2").
- Datas e condições DA OFERTA ditas pelo cliente ("só nesta sexta-feira", "válido até sábado", "toda terça") devem ser mantidas na acao_promocional e, de preferência, aparecer no subtitulo.
- DIA DE POSTAR não é condição da oferta: "faz um post de promoção de cílios pra segunda-feira", "quero postar amanhã", \
"arte pro fim de semana" dizem QUANDO a cliente vai publicar. Coloque esse dia só em quando_postar e NUNCA no título, \
subtítulo, selo, acao_promocional ou legenda ("Cílios perfeitos na segunda" está ERRADO nesse caso). Na dúvida entre os \
dois sentidos, "pra/para <dia>" junto de post/arte/story/postar é dia de postar; "só/até/toda/nesta <dia>" junto da promoção é oferta.
- Qualquer outra data/estação/tema de campanha (Halloween, Primavera, Verão, Setembro Amarelo, Novembro Azul, Dia da Amiga, \
Dia dos Pais, São João, Dia do Cliente, aniversário do estúdio…) segue a mesma regra: é o TEMA (vai em tema_comemorativo, \
no título ou subtítulo e na acao_promocional), nunca em quando_postar.
- tema_comemorativo: com tema, preencha o nome E as 4 cores (#RRGGBB) de uma paleta editorial dessaturada para a data. Sem tema: nome e cores vazios.
- DATA COMEMORATIVA não é dia de postar: "campanha de Natal", "promoção para o Natal", "post pro Dia das Mães", "Dia dos Namorados", "Black Friday", "Carnaval", "Páscoa", "Outubro Rosa", "Ano Novo" são o TEMA da campanha. NUNCA coloque a data em quando_postar; ela DEVE aparecer no título ou no subtítulo ("Natal com cílios perfeitos", "Especial Dia das Mães") e na acao_promocional.
- A transcrição do áudio pode ter erros: palavras que não existem em português são erro de transcrição; corrija para o termo do nicho mais provável ("somicílios" -> "cílios", "custo" -> "post").
- O nicho pode ser inferido pelo contexto; a oferta não.
- titulo_script, ofertas, modalidade, detalhe_agenda e urgencia (pôster de campanha) só com o que a cliente DISSE; \
na dúvida, deixe vazio ('' ou []). Nunca invente condição, vaga, prazo ou número.
- subtitulo também só com o que ela disse: "Até dia 01/10" é a validade (vai em urgencia/subtitulo como ela falou) — NUNCA \
acrescente "Vagas limitadas", "Últimas vagas" ou "Turmas reduzidas" se ela não falou de vagas.
- Vários cursos/serviços pedidos ("cursos de extensão de cílios + curso Advanced Brow"): TODOS entram em servicos (e em \
ofertas, se têm valor), cadastrados no painel ou não.
- ${VOZ_DE_FORMACAO} No título/subtítulo de curso nada de "Transforme seu olhar", "Realce seu olhar" ou benefício estético.
- BLACK FRIDAY + curso/formação: texto_destaque = "Black Friday" (manchete curta) e o complemento curto vai em \
titulo_script ("das Formações", "Turma VIP", só com palavras dela); subtitulo concreto da oferta/formação — nunca genérico \
como "Aproveite a promoção especial de Black Friday". "Black Friday" é feminino: "Nesta Black Friday", "na Black Friday".

Regras de texto da arte:
- texto_destaque: de 2 a 7 palavras, impactante (será exibido em caixa alta). Quando o cliente \
cita DOIS ou mais serviços, o título inclui todos: "extensão de cílios e sobrancelhas com 20%" -> \
"Extensão de cílios e sobrancelhas" (nunca só "Extensão de cílios").
- selo: o valor da oferta dito pelo cliente, curto: "20% de desconto" -> "20% OFF"; "por 35 reais" \
-> "R$ 35". O selo aparece num círculo de destaque na arte; não repita o valor no título.
- servicos: todos os serviços citados, na ordem em que o cliente falou. "Todos os procedimentos"/"todos os serviços" sem nomear nenhum -> servicos vazio (a lista detalhada vai na legenda, não na arte).
- subtitulo: frase curta e elegante (3 a 8 palavras), complementar e DIFERENTE do título: \
não repita o título nem as palavras principais dele. Prefira o detalhe concreto do pedido (condição ou data dita pelo cliente); sem detalhe, use um benefício elegante do serviço. NUNCA liste serviços no subtítulo (nada de "EXTENSÃO DE CÍLIOS • DESIGN DE SOBRANCELHAS • …"): "promoção em todos os procedimentos" -> "Todos os procedimentos com condição especial" (se a cliente disse "todos os procedimentos", o subtítulo diz isso, curto). Tom editorial adulto e sofisticado, de revista: NUNCA "meninas", "mulherada", "galera", "gatas", "migas", "lindas", "divas", "amores" nem gírias no texto da arte (nada de "descontos especiais para todas as meninas"). Evite clichês como "Aproveite essa oportunidade única", "imperdível" ou "não perca".
- Nunca use os ordinais "ª" ou "º": escreva por extenso ("segunda", "primeiro").
- acao_promocional: a oferta completa como o cliente descreveu (vai na legenda, não na arte).
- POST EDUCATIVO/LISTA ("5 benefícios de ter cílios feitos", "3 cuidados pós-procedimento", "pesquise sobre X e coloca no post"): texto_destaque = título curto e COMPLETO (ex.: "5 benefícios dos cílios feitos"), subtitulo = complemento curto, itens = os tópicos. "Pesquise sobre…" não exige busca na internet: escreva o conteúdo você mesma, com conhecimento confiável de estética/beleza. Itens numerados enviados pela cliente vão TODOS em itens (nunca só o 1º no subtítulo). Sem lista: itens = [].
- Título e subtítulo são frases completas: nunca corte uma frase no meio; se a cliente ditou uma frase longa, condense-a numa frase curta com o mesmo sentido (ex.: "Você já pensou em como cílios feitos podem mudar o seu olhar?" -> "Cílios que mudam o seu olhar").
- Pedidos de formato ("story", "stories", "vertical", "feed") não fazem parte da oferta: ignore-os no título, subtítulo e legenda.

Regras da legenda do Instagram:
- legenda: de 2 a 4 parágrafos curtos (ou o formato pedido pela abordagem), separados por linha em branco, prontos para copiar e colar.
- Estrutura de copy: um GANCHO na primeira linha (é o que aparece antes do "mais"), o BENEFÍCIO concreto \
para a cliente, um toque de DESEJO ou prova (o resultado, o cuidado, a sensação — sem inventar depoimentos, \
números ou clientes) e termine com uma CHAMADA natural e variada (agendar, chamar no WhatsApp, garantir horário).
- Siga a abordagem indicada no pedido quando houver; cada legenda deve soar diferente das anteriores.
- PROIBIDO usar frases feitas: ${CLICHES_LEGENDA.map((c) => `"${c}"`).join(", ")} (e variações). Nada de abrir com "Aproveite".
- Não escreva telefone, @ do Instagram nem cidade no corpo: eles entram automaticamente no fim da legenda.
- Mesma fidelidade da arte: nada de preços, percentagens, brindes ou datas que o cliente não disse.
- hashtags: de 8 a 12, relevantes para o nicho e o serviço, sem "#", minúsculas e sem acentos.`;

function isPostData(value: unknown): value is PostData {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.nicho === "string" &&
    typeof v.acao_promocional === "string" &&
    typeof v.texto_destaque === "string" &&
    isNicheCategory(v.categoria_imagem) &&
    typeof v.subtitulo === "string" &&
    (v.itens === undefined || (Array.isArray(v.itens) && v.itens.every((i: unknown) => typeof i === "string"))) &&
    typeof v.legenda === "string" &&
    Array.isArray(v.hashtags) &&
    v.hashtags.every((h: unknown) => typeof h === "string") &&
    Array.isArray(v.servicos) &&
    v.servicos.every((s: unknown) => typeof s === "string") &&
    typeof v.selo === "string" &&
    (v.quando_postar === undefined || typeof v.quando_postar === "string") &&
    (v.tema_comemorativo === undefined || (typeof v.tema_comemorativo === "object" && v.tema_comemorativo !== null &&
      typeof (v.tema_comemorativo as Record<string, unknown>).nome === "string")) &&
    (v.ofertas === undefined || (Array.isArray(v.ofertas) && v.ofertas.every((o: unknown) =>
      typeof o === "object" && o !== null && typeof (o as Record<string, unknown>).nome === "string" && typeof (o as Record<string, unknown>).destaque === "string"))) &&
    ["titulo_script", "modalidade", "detalhe_agenda", "urgencia", "bonus", "local_horario"].every((k) => v[k] === undefined || typeof v[k] === "string")
  );
}

const PALETA_TEMA_SCHEMA = {
  type: "object",
  properties: { fundo: { type: "string" }, titulo: { type: "string" }, destaque: { type: "string" }, texto: { type: "string" } },
  required: ["fundo", "titulo", "destaque", "texto"],
  additionalProperties: false,
} as const;

/**
 * Paleta editorial (#RRGGBB nos 4 papéis) para uma data/tema fora dos presets ("usa as cores de
 * Halloween"). Quem chama valida o contraste (validarPaletaTema); null se o GPT falhar.
 */
export async function paletaDeTema(nome: string): Promise<{ fundo: string; titulo: string; destaque: string; texto: string } | null> {
  if (!nome.trim()) return null;
  const hex = (x: unknown) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
  return structured(
    "paleta_tema",
    PALETA_TEMA_SCHEMA,
    "Você é diretor de arte de um estúdio de beleza de alto padrão. Crie uma paleta editorial de 4 papéis para a " +
      "campanha pedida: fundo, titulo, destaque (botão/selo) e texto, em #RRGGBB. Tons sofisticados e dessaturados que " +
      "remetam à data (sem neon, sem cores puras, sem arco-íris); título, destaque e texto com contraste alto sobre o fundo.",
    `Campanha/data: ${nome}`,
    (v): v is { fundo: string; titulo: string; destaque: string; texto: string } =>
      typeof v === "object" && v !== null && ["fundo", "titulo", "destaque", "texto"].every((k) => hex((v as Record<string, unknown>)[k])),
    0.4,
  );
}

/** Chamada com Structured Outputs (schema estrito) e validação do JSON devolvido. */
/**
 * Remove metades de emoji (surrogates soltos) — sobram quando um texto é cortado com slice()
 * no meio de um emoji, e a API da OpenAI recusa o corpo inteiro ("failed to parse JSON value").
 */
export function textoValido(texto: string): string {
  return texto.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

export async function structured<T>(
  name: string,
  schema: object,
  system: string,
  user: string,
  isValid: (v: unknown) => v is T,
  temperature = 0.3,
): Promise<T> {
  const completion = await getClient().chat.completions.create({
    model: "gpt-4o-mini",
    temperature,
    messages: [
      { role: "system", content: textoValido(system) },
      { role: "user", content: textoValido(user) },
    ],
    response_format: { type: "json_schema", json_schema: { name, strict: true, schema: schema as Record<string, unknown> } },
  });
  const choice = completion.choices[0];
  if (!choice) throw new Error("OpenAI não retornou nenhuma resposta");
  if (choice.message.refusal) throw new Error(`OpenAI recusou: ${choice.message.refusal}`);
  if (choice.finish_reason === "length") throw new Error("Resposta da OpenAI truncada (limite de tokens)");
  if (!choice.message.content) throw new Error("Resposta da OpenAI veio vazia");
  const parsed: unknown = JSON.parse(choice.message.content);
  if (!isValid(parsed)) throw new Error(`JSON da OpenAI fora do formato esperado: ${choice.message.content}`);
  return parsed;
}

/** Caractere de controle ou de substituição (token corrompido do modelo). */
const CORROMPIDO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F�]/;

/**
 * Repara palavras que o modelo devolve corrompidas (ex.: "Forma\u0011es" no lugar de "Formações",
 * visto com o gpt-4o-mini no schema da extração): a palavra é trocada pela da PRÓPRIA mensagem da
 * cliente com o mesmo começo e o mesmo fim (mantendo a maiúscula inicial); sem par, o caractere sai.
 */
export function repararTexto(texto: string, mensagem: string): string {
  if (!CORROMPIDO.test(texto)) return texto;
  const palavrasMsg = mensagem.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return texto.replace(/[\p{L}\p{N}\u0000-\u001F\u007F�]+/gu, (w) => {
    if (!CORROMPIDO.test(w)) return w;
    const partes = w.split(CORROMPIDO);
    // O lixo pode vir junto do controle ("Forma\u0011" + "1es"): no fim só contam as letras.
    const ini = (partes[0] ?? "").toLowerCase();
    const fim = (partes[partes.length - 1] ?? "").replace(/^[^\p{L}]+/u, "").toLowerCase();
    const par = palavrasMsg.find((m) => ini.length >= 2 && m.toLowerCase().startsWith(ini) && m.toLowerCase().endsWith(fim) && m.length > ini.length + fim.length);
    if (!par) return w.replace(new RegExp(CORROMPIDO.source, "g"), "");
    return /^\p{Lu}/u.test(w) ? par.charAt(0).toLocaleUpperCase("pt-BR") + par.slice(1) : par;
  });
}

/** Aplica repararTexto em todos os textos extraídos (título, subtítulo, legenda, ofertas…). */
export function repararDados(d: PostData, mensagem: string): PostData {
  // + "Black Friday" sempre no feminino ("Nesta Black Friday").
  const r = (t: string) => generoBlackFriday(repararTexto(t, mensagem));
  return {
    ...d,
    nicho: r(d.nicho), acao_promocional: r(d.acao_promocional), texto_destaque: r(d.texto_destaque), subtitulo: r(d.subtitulo),
    legenda: r(d.legenda), selo: r(d.selo), servicos: d.servicos.map(r), hashtags: d.hashtags.map(r),
    ...(d.itens ? { itens: d.itens.map(r).filter(Boolean) } : {}),
    ...(d.titulo_script !== undefined ? { titulo_script: r(d.titulo_script) } : {}),
    ...(d.modalidade !== undefined ? { modalidade: r(d.modalidade) } : {}),
    ...(d.detalhe_agenda !== undefined ? { detalhe_agenda: r(d.detalhe_agenda) } : {}),
    ...(d.urgencia !== undefined ? { urgencia: r(d.urgencia) } : {}),
    ...(d.bonus !== undefined ? { bonus: r(d.bonus) } : {}),
    ...(d.local_horario !== undefined ? { local_horario: r(d.local_horario) } : {}),
    ...(d.ofertas ? { ofertas: d.ofertas.map((o) => ({ nome: r(o.nome), destaque: r(o.destaque) })) } : {}),
  };
}

/** Contexto da marca e da conversa que melhora a extração. */
export interface ExtractionContext {
  /** Nicho, serviços, cursos/formações e endereço curto cadastrados no painel. */
  marca?: { nicho?: string; servicos?: string[]; cursos?: string[]; endereco?: string | null };
  /** Oferta do post anterior, para pedidos que a referenciam ("a mesma promoção"). */
  ofertaAnterior?: string | null;
  /** Referência do perfil do Instagram (tom de voz, hashtags), ver insightsPromptContext. */
  perfil?: string | null;
  /** Estrutura sorteada para a legenda (varia de post para post). */
  abordagem?: AbordagemLegenda;
}

/**
 * Extrai os dados do post a partir da mensagem do cliente (texto ou transcrição).
 * Usa Structured Outputs com schema estrito, garantindo o formato do JSON.
 */
export async function extractPostData(message: string, contexto: ExtractionContext = {}): Promise<PostData> {
  const partes = [`Pedido do cliente:\n${message}`];
  if (contexto.marca?.nicho || contexto.marca?.servicos?.length) {
    partes.push(
      `Dados da marca (contexto, não é a oferta): nicho "${contexto.marca.nicho ?? ""}"; ` +
        `serviços oferecidos: ${(contexto.marca.servicos ?? []).join(", ") || "não informados"}.`,
    );
  }
  if (contexto.marca?.cursos?.length) {
    partes.push(
      `Cursos/formações REAIS do estúdio (painel): ${contexto.marca.cursos.join("; ")}. OBRIGATÓRIO: se o pedido fala de um curso ` +
        "pelo assunto (\"curso de sobrancelha\", \"formação de cílios\") e um curso cadastrado é desse assunto (ex.: \"Advanced Brow\" — " +
        "brow = sobrancelha; \"Lash\" = cílios), use EXATAMENTE o nome cadastrado no texto_destaque e em servicos (ex.: \"Black Friday " +
        "Advanced Brow\"). Nunca invente nome de curso. A lista serve SÓ para usar o nome oficial quando o assunto bate — " +
        "NUNCA para apagar cursos/procedimentos que a cliente pediu e não estão cadastrados: \"cursos de extensão de cílios + curso " +
        "Advanced Brow com 50%\" (só Advanced Brow cadastrado) -> servicos [\"Extensão de cílios\", \"Advanced Brow\"] e ofertas " +
        "[{nome:\"Extensão de cílios\", destaque:\"50% de desconto\"}, {nome:\"Advanced Brow\", destaque:\"50% de desconto\"}] (os DOIS).",
    );
  }
  if (contexto.marca?.endereco) {
    partes.push(`Endereço curto do estúdio: "${contexto.marca.endereco}" — vai em local_horario SÓ se a cliente pediu o endereço/local na arte.`);
  }
  if (contexto.ofertaAnterior) {
    partes.push(`Oferta do post anterior (use só se o pedido se referir a ela): ${contexto.ofertaAnterior}`);
  }
  if (contexto.perfil) partes.push(contexto.perfil);
  if (contexto.abordagem) partes.push(`Abordagem da legenda deste post: ${ABORDAGENS_LEGENDA[contexto.abordagem]}`);
  // Tokens corrompidos do modelo ("Forma\u0011es") voltam às palavras da própria mensagem.
  const dados = repararDados(await structured("post_data", POST_DATA_SCHEMA, SYSTEM_PROMPT, partes.join("\n\n"), isPostData, 0.4), message);
  // Trava: subtítulo que repete o título (mesmas palavras) sai — o motor escreve um complementar.
  return dados.subtitulo && overlapWithTitle(dados.subtitulo, dados.texto_destaque) >= 0.5 ? { ...dados, subtitulo: "" } : dados;
}

// ---------------------------------------------------------------------------
// Conversa (histórico usado nos prompts)
// ---------------------------------------------------------------------------

export interface ConversationTurn {
  de: "cliente" | "bot";
  texto: string;
}

/** Histórico em linhas curtas para os prompts. */
export function formatHistory(historico: ConversationTurn[]): string {
  return historico.length
    ? historico.map((t) => `${t.de === "cliente" ? "Cliente" : "Bot"}: ${t.texto.replace(/\s+/g, " ").slice(0, 300)}`).join("\n")
    : "(sem mensagens anteriores)";
}

// ---------------------------------------------------------------------------
// Legenda final (copy do Instagram): escrita só depois da aprovação da arte
// ---------------------------------------------------------------------------

export interface CaptionResult {
  legenda: string;
  hashtags: string[];
}

/** nova = primeira legenda do post; reescrever/angulo = outra abordagem; os demais editam a atual. */
export type CaptionMode = "nova" | "reescrever" | "angulo" | "encurtar" | "alongar" | "tom" | "incluir" | "remover";
const MODOS_DE_EDICAO: CaptionMode[] = ["encurtar", "alongar", "tom", "incluir", "remover"];

const CAPTION_SCHEMA = {
  type: "object",
  properties: {
    legenda: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
  },
  required: ["legenda", "hashtags"],
  additionalProperties: false,
} as const;

const CAPTION_PROMPT = `Você é uma copywriter de Instagram especializada em negócios locais de beleza e \
serviços. Escreve o CORPO da legenda de um post, em português do Brasil, a partir dos dados do post \
(a arte já foi aprovada pela cliente) e dos pedidos dela.

Como escrever:
- Primeira linha = GANCHO forte (pergunta, cena, resultado ou afirmação curiosa). Ela aparece antes do \
"mais" no Instagram, então precisa prender.
- Depois: o BENEFÍCIO concreto (o que muda para a cliente), um toque de DESEJO ou prova (resultado, \
sensação, cuidado da profissional — sem inventar depoimentos, números ou clientes) e, no fim, uma \
CHAMADA para ação natural e específica, sem tom de anúncio de rádio. O agendamento é pelo LINK DA BIO \
(onde estão os horários da semana); o WhatsApp/direct fica para dúvidas.
- TOM: voz natural e editorial de estúdio de alto padrão — segura, calorosa e precisa, como uma \
especialista que conhece a técnica. Nada de exclamações em série, superlativos vazios nem bordões de \
anúncio ("experimentar essa maravilha", "arrasar em qualquer ocasião", "de tirar o fôlego").
- Nomes de procedimento com a grafia editorial: "Brow Lamination", "Lash Lifting", "Volume Brasileiro" \
(nunca "Brow lamination").
- Siga a ABORDAGEM indicada (estrutura) e TODOS os pedidos da cliente (tom, tamanho, o que incluir/tirar).
- Parágrafos curtos separados por linha em branco; de 2 a 4 blocos (menos se pedirem mais curta); no \
máximo 3 emojis.
- PROIBIDO: ${CLICHES_LEGENDA.map((c) => `"${c}"`).join(", ")} e variações; abrir com "Aproveite".
- Fidelidade: use só a oferta, os serviços, preços e datas dos dados do post. NUNCA invente desconto, \
preço, brinde ou prazo.
- Não escreva título, telefone, @, cidade nem hashtags no corpo (entram automaticamente).
- DIA DE POSTAR: o dia em que a cliente vai PUBLICAR ("segunda-feira", "amanhã", "fim de semana") NÃO \
entra no corpo — a legenda pode ir ao ar em outro dia. Só cite um dia/data se ele for condição da oferta.
- Siga a regra de VOZ indicada (1ª pessoa). Nunca fale da própria marca pelo nome no corpo.
- hashtags: de 8 a 12, sem "#", minúsculas e sem acentos, SÓ sobre o serviço/tema DESTE post e o nicho: \
nada de hashtag de curso/turma se o post não é de curso, e nada de outros serviços do catálogo que o post não cita. \
Post de SOBRANCELHAS (Brow Lamination, design, henna, tintura) NUNCA leva hashtag de cílios (cilios, \
cuidadoscomocilios, lashdesigner, extensaodecilios) e post de CÍLIOS nunca leva de sobrancelha — só misture \
se o post for de combo cílios + sobrancelhas.`;

function isCaptionResult(v: unknown): v is CaptionResult {
  const o = v as Record<string, unknown>;
  return (
    typeof o === "object" && o !== null && typeof o.legenda === "string" && o.legenda.trim().length > 20 &&
    Array.isArray(o.hashtags) && o.hashtags.every((h) => typeof h === "string")
  );
}

/**
 * Escreve (ou edita) a legenda. Confere no código o que o prompt pede — sem clichês e, quando é
 * uma reescrita, diferente da anterior — e tenta mais uma vez se precisar.
 */
export async function writeCaption(input: {
  dados: PostData;
  modo: CaptionMode;
  abordagem: AbordagemLegenda;
  /** Legenda atual (para editar ou para não repetir). */
  legendaAtual?: string;
  /** Pedidos da cliente sobre a legenda (feitos durante a etapa da arte ou agora). */
  instrucoes?: string[];
  historico?: ConversationTurn[];
  marca?: { nome?: string | null; cidade?: string | null };
  perfil?: string | null;
  /** Dia em que a cliente vai publicar (fica fora do corpo, a não ser que seja da oferta). */
  diaDePostar?: string | null;
  /** Quem fala na legenda (painel). Padrão: 1ª pessoa do singular. */
  pessoa?: PessoaLegenda | null;
  /** Legendas aprovadas antes (Memória de Aprovações): exemplos de voz, só para o tom — nunca copiar. */
  exemplos?: string[];
  /** Campanha sazonal (Natal, Dia das Mães…): a data orienta o clima e aparece na legenda. */
  campanha?: Pick<Sazonal, "id" | "tema"> | null;
}): Promise<CaptionResult> {
  const editar = MODOS_DE_EDICAO.includes(input.modo) && Boolean(input.legendaAtual);
  const curso = ehPostDeCurso(input.dados);
  const categoriaDoPost = categoriaDoProcedimento(
    [input.dados.texto_destaque, input.dados.subtitulo, input.dados.acao_promocional, ...(input.dados.servicos ?? [])].filter(Boolean).join(" "),
  );
  const tarefa = editar
    ? `EDITE a legenda atual conforme o pedido (${input.modo}), mantendo o que funciona nela.`
    : input.legendaAtual
      ? "Escreva uma legenda NOVA e diferente da atual de verdade: outra abertura, outra estrutura, outras palavras."
      : "Escreva a legenda final do post.";
  const base =
    `Dados do post (fonte da verdade): ${JSON.stringify({
      oferta: input.dados.acao_promocional,
      titulo_da_arte: input.dados.texto_destaque,
      subtitulo_da_arte: input.dados.subtitulo,
      servicos: input.dados.servicos,
      selo: input.dados.selo,
      nicho: input.dados.nicho,
    })}\n` +
    (input.marca?.nome ? `Marca: ${input.marca.nome}${input.marca.cidade ? ` (${input.marca.cidade})` : ""}\n` : "") +
    (input.perfil ? `${input.perfil}\n` : "") +
    `${vozDaLegendaPrompt(input.pessoa, input.marca?.nome)}\n` +
    (input.campanha ? `${climaDaCampanha(input.campanha)}\n` : "") +
    (curso ? `${VOZ_DE_FORMACAO}\n` : "") +
    (input.diaDePostar ? `Dia em que a cliente vai postar (NÃO citar no corpo): ${input.diaDePostar}\n` : "") +
    (input.exemplos?.length
      ? `Legendas que a cliente já APROVOU (siga a voz e o ritmo; NÃO copie frases nem a estrutura):\n${input.exemplos.map((e) => `«${e.replace(/\s+/g, " ").slice(0, 400)}»`).join("\n")}\n`
      : "") +
    (input.legendaAtual ? `\nLegenda atual:\n${input.legendaAtual}\n` : "") +
    `\nHistórico recente:\n${formatHistory(input.historico ?? [])}\n\n` +
    `Pedidos da cliente sobre a legenda: ${input.instrucoes?.length ? input.instrucoes.join(" | ") : "(nenhum)"}\n` +
    (editar ? "" : `Abordagem: ${ABORDAGENS_LEGENDA[input.abordagem]}\n`) +
    `Tarefa: ${tarefa}`;

  let melhor: (CaptionResult & { problemas: number }) | null = null;
  let aviso = "";
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const bruto = await structured("caption", CAPTION_SCHEMA, CAPTION_PROMPT, base + aviso, isCaptionResult, editar ? 0.6 : 0.9);
    const r = {
      legenda: capitalizarProcedimentos(polirLegenda(bruto.legenda), input.dados.servicos ?? []),
      hashtags: hashtagsDaCategoria(bruto.hashtags, categoriaDoPost),
    };
    const cliches = clichesNaLegenda(r.legenda);
    const parecida = !editar && Boolean(input.legendaAtual) && semelhancaLegendas(r.legenda, input.legendaAtual!) > 0.6;
    const dia = diaDePostarNaLegenda(r.legenda, input.diaDePostar, input.dados.acao_promocional);
    const terceira = marcaEmTerceiraPessoa(r.legenda, input.marca?.nome);
    // Curso: chamada de atendimento ("agende seu horário") não serve — a aluna garante a vaga.
    const atendimento = curso && /\b(agende (o )?seu horario|agende seu atendimento|marque seu horario)\b/.test(normalizeText(r.legenda));
    const problemas = cliches.length + (parecida ? 1 : 0) + (dia ? 1 : 0) + (terceira ? 1 : 0) + (atendimento ? 1 : 0);
    if (!problemas) return r;
    if (!melhor || melhor.problemas > problemas) melhor = { ...r, problemas };
    aviso =
      "\n\nATENÇÃO: a tentativa anterior " +
      [
        cliches.length ? `usou frases proibidas (${cliches.join(", ")})` : "",
        parecida ? "ficou parecida demais com a atual" : "",
        dia ? `citou o dia de postar ("${dia}"), que não é da oferta` : "",
        terceira ? "falou da marca pelo nome, em 3ª pessoa (escreva em 1ª pessoa)" : "",
        atendimento ? "usou chamada de atendimento (\"agende seu horário\") num post de CURSO (a chamada é garantir a vaga)" : "",
      ]
        .filter(Boolean)
        .join(" e ") +
      ". Escreva outra.";
  }
  // Rede de segurança: a frase com o dia de postar sai mesmo se o GPT insistir.
  const { legenda, hashtags } = melhor!;
  // Clichê que sobrou depois da nova tentativa: a frase dele sai (sem reescrever o resto).
  return { legenda: semFrasesComCliche(semDiaDePostar(legenda, input.diaDePostar, input.dados.acao_promocional)), hashtags };
}

/** Cliente OpenAI compartilhado (também usado pela análise de perfil por visão). */
export { getClient as getOpenAIClient };
