import "server-only";
import { getOpenAIClient } from "@/lib/ai/openai";
import { adaptToBackground, isHexColor } from "@/lib/design/color";
import { LAYOUT_STYLES } from "@/lib/design/styles";
import {
  EMOJI_LEVELS,
  POST_TYPES,
  profileInsightsSchema,
  type ProfileInsights,
} from "@/lib/profile/insights";

// Análise de prints do Instagram da marca (feed, destaques, artes antigas) com visão
// (GPT-4o-mini + Structured Outputs). Devolve a base de referência para revisão no painel.

const HEX_SCHEMA = { type: "string", description: "Cor #RRGGBB" } as const;
const LIST = (description: string) => ({ type: "array", items: { type: "string" }, description }) as const;

const INSIGHTS_SCHEMA = {
  type: "object",
  properties: {
    resumo: { type: "string", description: "2 a 4 frases sobre a identidade visual e editorial do perfil" },
    paleta: {
      type: "object",
      properties: { fundo: HEX_SCHEMA, titulo: HEX_SCHEMA, destaque: HEX_SCHEMA, texto: HEX_SCHEMA },
      required: ["fundo", "titulo", "destaque", "texto"],
      additionalProperties: false,
    },
    paletaObservacao: { type: "string" },
    estilosVisuais: LIST("3 a 6 estilos visuais predominantes, concretos"),
    layoutsPreferidos: { type: "array", items: { type: "string", enum: [...LAYOUT_STYLES] } },
    tiposPost: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tipo: { type: "string", enum: [...POST_TYPES] },
          percentual: { type: "number" },
          observacao: { type: "string" },
        },
        required: ["tipo", "percentual", "observacao"],
        additionalProperties: false,
      },
    },
    tomDeVoz: {
      type: "object",
      properties: {
        descricao: { type: "string" },
        emojis: { type: "string", enum: [...EMOJI_LEVELS] },
        tratamento: { type: "string" },
        expressoes: LIST("expressões típicas das legendas visíveis"),
      },
      required: ["descricao", "emojis", "tratamento", "expressoes"],
      additionalProperties: false,
    },
    composicao: LIST("3 a 6 recomendações de composição para as próximas artes"),
    hashtags: LIST("hashtags visíveis ou recomendadas, sem #"),
  },
  required: ["resumo", "paleta", "paletaObservacao", "estilosVisuais", "layoutsPreferidos", "tiposPost", "tomDeVoz", "composicao", "hashtags"],
  additionalProperties: false,
} as const;

const PROMPT = `Você é diretor(a) de arte e estrategista de conteúdo de uma agência de Instagram \
para negócios de beleza. Analise os prints do perfil (grade do feed, destaques, posts e artes antigas) \
e extraia uma base de referência para criar os PRÓXIMOS posts com a mesma identidade, em nível \
profissional.

Regras:
- paleta: 4 cores por função tiradas da identidade visual predominante (não do fundo branco da \
interface do Instagram): fundo (cor de fundo das artes), titulo (cor principal dos títulos), destaque \
(selos, botões, detalhes) e texto (subtítulos). Sofisticadas, nunca saturadas/neon; titulo, destaque e \
texto precisam ter contraste com o fundo. Em paletaObservacao, diga de onde vieram as cores.
- estilosVisuais: traços visuais CONCRETOS que você vê (enquadramento das fotos, luz, tipografia, \
uso de molduras, selos, cores, textura). NUNCA use os nomes dos estilos do motor (editorial, luxury, \
magazine, minimal) aqui: eles vão só em layoutsPreferidos. Descreva o que é específico DESTES prints, \
com suas palavras, e evite frases genéricas que serviriam para qualquer perfil.
- layoutsPreferidos: dos estilos do nosso motor, escolha 1 a 3 que mais combinam com o perfil: \
editorial (foto ocupando a arte inteira, textos sobre degradê), luxury (moldura fina metálica, foto em \
arco, ar de luxo), magazine (foto ampla no topo e card de texto embaixo), minimal (fundo limpo na cor \
da marca, foto menor com sombra suave).
- tiposPost: conte os posts visíveis de cada tipo e converta em percentual (soma 100): promocao, \
educativo, resultado (antes/depois, trabalho pronto), bastidor, curso, depoimento, institucional. \
Inclua SOMENTE tipos que aparecem de fato nos prints (se todos são promoções, promocao = 100). \
Em observacao, um detalhe útil (ex.: "promoções com selo de % no canto").
- tomDeVoz: pelas legendas visíveis. Se não houver legendas legíveis, deduza pela bio e pelos textos \
das artes e diga isso na descrição. tratamento = como a marca chama a cliente ("você", "amiga", \
"linda", "maravilhosa"). expressoes = frases curtas típicas, copiadas ou parafraseadas.
- composicao: recomendações concretas e acionáveis (enquadramento das fotos, onde vai a logo, \
hierarquia do título, uso de selos, respiro), coerentes com o que funciona no perfil.
- hashtags: as visíveis; se não houver, até 10 recomendadas para o nicho (e para a cidade, SÓ se ela \
for informada), sem #, em minúsculas, sem acentos. Nunca use marcadores genéricos como "cidadenome".
- Não invente dados que contradigam os prints. Responda em português do Brasil.`;

export interface ScreenshotInput {
  /** data:image/jpeg;base64,... */
  dataUrl: string;
}

/** Analisa os prints e devolve a base normalizada (cores com contraste, mix somando 100). */
export async function analyzeProfileScreenshots(
  prints: ScreenshotInput[],
  contexto: { nomeMarca?: string; nicho?: string; cidade?: string; servicos?: string[] } = {},
): Promise<ProfileInsights> {
  if (!prints.length) throw new Error("Envie ao menos um print");
  const intro =
    `Marca: ${contexto.nomeMarca || "não informada"}. Nicho: ${contexto.nicho || "beleza"}. ` +
    `Cidade: ${contexto.cidade || "não informada"}. ` +
    `Serviços: ${contexto.servicos?.join(", ") || "não informados"}. ${prints.length} print(s) a seguir.`;

  const completion = await getOpenAIClient().chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.2,
    max_tokens: 2500,
    messages: [
      { role: "system", content: PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: intro },
          ...prints.map((p) => ({ type: "image_url" as const, image_url: { url: p.dataUrl, detail: "auto" as const } })),
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "profile_insights", strict: true, schema: INSIGHTS_SCHEMA as unknown as Record<string, unknown> },
    },
  });

  const choice = completion.choices[0];
  if (!choice?.message.content) throw new Error(choice?.message.refusal ? `OpenAI recusou: ${choice.message.refusal}` : "Resposta vazia da OpenAI");
  if (choice.finish_reason === "length") throw new Error("Resposta da OpenAI truncada (limite de tokens)");
  return normalizeInsights(JSON.parse(choice.message.content));
}

/** Corrige o que a IA pode errar (cores, duplicatas, "#" nas hashtags) e valida com o schema. */
export function normalizeInsights(raw: unknown): ProfileInsights {
  const r = raw as ProfileInsights;
  const fundo = isHexColor(r.paleta?.fundo) ? r.paleta.fundo.toUpperCase() : "#1E1416";
  const cor = (c: string, fallback: string) => adaptToBackground(isHexColor(c) ? c.toUpperCase() : fallback, fundo);
  const unicos = <T,>(xs: T[]) => [...new Set(xs)];
  const tipos = new Map<string, ProfileInsights["tiposPost"][number]>();
  for (const t of r.tiposPost ?? []) if (!tipos.has(t.tipo)) tipos.set(t.tipo, { ...t, percentual: Math.max(0, Math.min(100, Math.round(t.percentual))) });

  return profileInsightsSchema.parse({
    resumo: (r.resumo ?? "").slice(0, 800),
    paleta: {
      fundo,
      titulo: cor(r.paleta?.titulo, "#E8C4B8"),
      destaque: cor(r.paleta?.destaque, "#C98F86"),
      texto: cor(r.paleta?.texto, "#F3E6E1"),
    },
    paletaObservacao: (r.paletaObservacao ?? "").slice(0, 300),
    estilosVisuais: unicos(r.estilosVisuais ?? []).filter(Boolean).slice(0, 8).map((s) => s.slice(0, 120)),
    layoutsPreferidos: unicos((r.layoutsPreferidos ?? []).filter((l) => (LAYOUT_STYLES as readonly string[]).includes(l))).slice(0, 4),
    tiposPost: [...tipos.values()],
    tomDeVoz: {
      descricao: (r.tomDeVoz?.descricao ?? "").slice(0, 400),
      emojis: (EMOJI_LEVELS as readonly string[]).includes(r.tomDeVoz?.emojis) ? r.tomDeVoz.emojis : "poucos",
      tratamento: (r.tomDeVoz?.tratamento ?? "").slice(0, 40),
      expressoes: unicos(r.tomDeVoz?.expressoes ?? []).filter(Boolean).slice(0, 8).map((s) => s.slice(0, 100)),
    },
    composicao: unicos(r.composicao ?? []).filter(Boolean).slice(0, 8).map((s) => s.slice(0, 200)),
    hashtags: unicos(
      (r.hashtags ?? [])
        // Minúsculas e sem acento (padrão do Instagram); fora marcadores genéricos inventados.
        .map((h) => h.replace(/^#+/, "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9_]/g, ""))
        .filter((h) => h.length >= 2 && h.length <= 40 && !/cidadenome|nomedacidade|suacidade|seubairro/.test(h)),
    ).slice(0, 20),
  });
}
