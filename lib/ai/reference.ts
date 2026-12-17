// Leitura visual (GPT-4o-mini) de uma imagem enviada como REFERÊNCIA de estilo: ocasião, clima,
// disposição mais próxima das que o motor faz e elementos que não dá para copiar. A imagem
// nunca entra na arte; isto só orienta cor, composição e texto.

import { getOpenAIClient } from "@/lib/ai/openai";
import { DISPOSICOES_REFERENCIA, type LeituraReferencia } from "@/lib/design/reference";
import { DENSIDADES_TEXTO, ESTILOS_PARA_VISAO, type AnaliseReferencia } from "@/lib/design/brand-dna";
import { clampComposicao, isLayoutStyle, LAYOUT_STYLES } from "@/lib/design/styles";

type Visao = NonNullable<LeituraReferencia["visao"]>;

const SCHEMA = {
  type: "object",
  properties: {
    ocasiao: { type: "string", description: 'Data/tema sazonal se houver ("Natal", "Dia das Mães", "Black Friday"); "" se não houver' },
    clima: { type: "string", description: 'Clima visual em até 5 palavras ("delicado e romântico", "elegante e escuro")' },
    disposicao: {
      type: "string",
      enum: [...DISPOSICOES_REFERENCIA],
      description:
        "Disposição mais próxima: foto_grande (foto ocupa a peça, texto por cima/embaixo), texto_central (título " +
        "centralizado tipo capa), foto_lateral (foto de um lado, texto do outro), moldura_arco (foto em arco ou " +
        "moldura), foto_e_card (foto no topo e bloco de texto embaixo), so_texto (tipográfico, pouca ou nenhuma foto)",
    },
    elementos: {
      type: "array",
      items: { type: "string" },
      description:
        'Até 3 ORNAMENTOS ilustrados (enfeites, laços, estrelas, flores desenhadas, confete, colagem). NÃO liste fundo, ' +
        'cores, textos, foto, botões, cards nem formas geométricas simples (barras, círculos, retângulos); [] se não houver',
    },
  },
  required: ["ocasiao", "clima", "disposicao", "elementos"],
  additionalProperties: false,
} as const;

const PROMPT =
  "Você é diretor de arte. A cliente mandou esta imagem como REFERÊNCIA de estilo para um post de um estúdio " +
  "de beleza. Descreva só o que serve de referência visual (ocasião, clima, disposição, elementos gráficos). " +
  "Não transcreva textos da imagem. Responda em português do Brasil.";

/** O que o motor reproduz (fundo, cores, card, botão, formas simples) não é "elemento que não copio". */
const NAO_ORNAMENTO = /(?:^|\s)(fundo|cor|cores|tom|texto|t[ií]tulos?|letras?|fontes?|fotos?|imagem|bot(?:ão|ao|ões|oes)|cards?|caixas?|barras?|faixas?|ret[aâ]ngulos?|c[ií]rculos?|formas?|linhas?|molduras?|logo)(?=$|[\s,.;])/i;

function valida(v: unknown): v is Visao {
  const r = v as Visao;
  return typeof r?.ocasiao === "string" && typeof r.clima === "string" && (DISPOSICOES_REFERENCIA as readonly string[]).includes(r.disposicao) && Array.isArray(r.elementos);
}

export async function lerReferenciaVisual(image: Buffer, mimeType: string): Promise<Visao> {
  const dataUrl = `data:${mimeType || "image/jpeg"};base64,${image.toString("base64")}`;
  const completion = await getOpenAIClient().chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.2,
    max_tokens: 300,
    messages: [
      { role: "system", content: PROMPT },
      { role: "user", content: [{ type: "image_url", image_url: { url: dataUrl, detail: "low" } }] },
    ],
    response_format: { type: "json_schema", json_schema: { name: "referencia_visual", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new Error("Resposta vazia da OpenAI (referência)");
  const parsed: unknown = JSON.parse(content);
  if (!valida(parsed)) throw new Error(`Leitura da referência fora do formato: ${content}`);
  return {
    ocasiao: parsed.ocasiao.trim().slice(0, 40),
    clima: parsed.clima.trim().slice(0, 60),
    disposicao: parsed.disposicao,
    elementos: parsed.elementos.map((e) => e.trim()).filter((e) => e && !NAO_ORNAMENTO.test(e)).slice(0, 3),
  };
}

// ---------------------------------------------------------------------------
// Referência de estilo salva no PAINEL ("Adicionar estilo de post")
// ---------------------------------------------------------------------------

type VisaoPainel = Pick<AnaliseReferencia, "estilo" | "composicao" | "densidadeTexto" | "resumo">;

const SCHEMA_PAINEL = {
  type: "object",
  properties: {
    foto: { type: "string", description: "Antes de escolher: onde a foto está na peça, quanto ela ocupa e que forma tem (até 15 palavras)" },
    estilo: { type: "string", enum: [...LAYOUT_STYLES], description: `Layout mais próximo: ${ESTILOS_PARA_VISAO}` },
    composicao: {
      type: "integer",
      description:
        "Variação do layout (0 = a clássica). editorial: 0 texto na base, 1 coluna lateral, 2 capa centralizada; " +
        "luxury: 0 arco, 1 arco espelhado, 2 janela redonda; magazine: 0 foto no topo, 1 foto na base; minimal: 0 foto " +
        "central, 1 lado a lado; atelier: 0 galeria, 1 retrato com respiro; tipografico: 0 manchete, 1 manchete " +
        "invertida; bloco: 0 campo no alto, 1 invertido",
    },
    densidadeTexto: { type: "string", enum: [...DENSIDADES_TEXTO], description: "Quanto texto a peça tem: pouco (só título/1 linha), medio, muito (vários blocos)" },
    resumo: { type: "string", description: 'Clima visual em até 5 palavras ("delicado e romântico", "elegante e escuro")' },
  },
  required: ["foto", "estilo", "composicao", "densidadeTexto", "resumo"],
  additionalProperties: false,
} as const;

const PROMPT_PAINEL =
  "Você é diretor de arte de um estúdio de beleza. A dona do estúdio salvou esta imagem como REFERÊNCIA do estilo de " +
  "post que ela gosta. Primeiro descreva onde está a foto e que forma ela tem; depois escolha, pelas pistas visuais, qual " +
  "dos nossos 7 layouts é o mais próximo, nesta ordem de decisão: duas cores de fundo chapadas = bloco; foto em arco ou " +
  "janela redonda = luxury; fundo claro com a foto afastada das bordas = atelier; título grande ACIMA da foto = tipografico; " +
  "foto cobrindo a peça inteira = editorial; foto encostada nas bordas + card de texto = magazine; foto pequena sobre " +
  "fundo liso = minimal. Diga também a variação, quanto texto a peça tem e o clima visual. Não transcreva textos da " +
  "imagem. Responda em português do Brasil.";

function validaPainel(v: unknown): v is VisaoPainel {
  const r = v as VisaoPainel;
  return isLayoutStyle(r?.estilo) && Number.isInteger(r.composicao) && (DENSIDADES_TEXTO as readonly string[]).includes(r.densidadeTexto) && typeof r.resumo === "string";
}

export async function lerReferenciaDoPainel(image: Buffer, mimeType: string): Promise<VisaoPainel> {
  const dataUrl = `data:${mimeType || "image/jpeg"};base64,${image.toString("base64")}`;
  const completion = await getOpenAIClient().chat.completions.create({
    // Roda só no upload do painel (até 3 imagens): o modelo maior distingue os 7 layouts de verdade.
    model: "gpt-4o",
    temperature: 0.2,
    max_tokens: 260,
    messages: [
      { role: "system", content: PROMPT_PAINEL },
      { role: "user", content: [{ type: "image_url", image_url: { url: dataUrl, detail: "high" } }] },
    ],
    response_format: { type: "json_schema", json_schema: { name: "referencia_painel", strict: true, schema: SCHEMA_PAINEL as unknown as Record<string, unknown> } },
  });
  const content = completion.choices[0]?.message.content;
  if (!content) throw new Error("Resposta vazia da OpenAI (referência do painel)");
  const parsed: unknown = JSON.parse(content);
  if (!validaPainel(parsed)) throw new Error(`Leitura da referência fora do formato: ${content}`);
  return {
    estilo: parsed.estilo,
    composicao: clampComposicao(parsed.estilo, parsed.composicao),
    densidadeTexto: parsed.densidadeTexto,
    resumo: parsed.resumo.trim().slice(0, 60),
  };
}
