// Agente Diretor de Arte (GPT-4o-mini): para QUALQUER pedido, escolhe a arquitetura do Kit
// Editorial (entre as que cabem no conteúdo), a atmosfera, o par cursiva + serifa com a palavra de
// destaque e os textos curtos de cada arquitetura. A resposta passa por normalizarDirecao (limites,
// nada inventado, arquitetura possível); sem GPT, direcaoPadrao.

import { structured } from "@/lib/ai/openai";
import {
  ARQUITETURA_INFO,
  ARQUITETURAS,
  ATMOSFERAS,
  arquiteturasPossiveis,
  direcaoPadrao,
  LIMITES_DIRECAO,
  normalizarDirecao,
  type ConteudoDoPost,
  type Direcao,
  type DirecaoBruta,
} from "@/lib/design/kit";

const SCHEMA = {
  type: "object",
  properties: {
    arquitetura: { type: "string", enum: [...ARQUITETURAS] },
    atmosfera: { type: "string", enum: [...ATMOSFERAS] },
    cursiva: { type: "string" },
    serifa: { type: "string" },
    kicker: { type: "string" },
    pilulas: { type: "array", items: { type: "string" } },
    diferenciais: { type: "array", items: { type: "string" } },
  },
  required: ["arquitetura", "atmosfera", "cursiva", "serifa", "kicker", "pilulas", "diferenciais"],
  additionalProperties: false,
} as const;

const PROMPT = `Você é a diretora de arte de um estúdio de beleza e decide o visual de UM post de Instagram no Kit \
Editorial do estúdio (fotos reais, tipografia de revista). Escolha:
- arquitetura (só entre as POSSÍVEIS informadas): ${ARQUITETURAS.map((a) => `${a} = ${ARQUITETURA_INFO[a].descricao}`).join("; ")}.
- atmosfera: editorial-claro (papel claro, leve, informativo), soft-marca (fundo no tom rosado da marca, delicado), \
luxo-escuro (fundo escuro, sofisticado, impacto, ofertas e lançamentos).
- cursiva + serifa: UMA frase lida em sequência, a cursiva (1 a ${LIMITES_DIRECAO.cursiva.palavras} palavras, a parte \
emocional/de entrada) e a serifa (manchete curta, até ${LIMITES_DIRECAO.serifa.palavras} palavras). Exemplos: "é dia de" + \
"MANUTENÇÃO"; "Agenda" + "*aberta*"; "o que muda no" + "seu *olhar*"; "Black" + "*Friday* nos cílios". Marque UMA palavra \
da serifa com *asteriscos* (o destaque de cor). Frases completas, nada cortado no meio. Cursiva pode ser "" se não couber.
- kicker: linha curta em caixa alta com o serviço/tema ("Extensão de cílios", "Lembrete de manutenção").
- pilulas (educativo_callout, ou sempre que a cliente pedir "benefícios"/"vantagens"): 3 ou 4 benefícios REAIS e curtos do \
procedimento pedido (até ${LIMITES_DIRECAO.pilula.palavras} palavras; ex. brow lamination: "Fios *alinhados*", "Volume *natural*", \
"Efeito *duradouro*", "Rotina mais *prática*"), cada um com *uma palavra* destacada. Use os tópicos da cliente se houver; senão \
escreva com conhecimento confiável de estética. [] nas outras arquiteturas quando ela não pediu benefícios.
- diferenciais (agenda_vitrine): até 3 itens curtos (2-3 palavras) SÓ se a cliente ou a marca disseram; senão [].
- A serifa carrega o TEMA do post (o serviço ou o assunto: cílios, sobrancelha, manutenção, agenda) e usa as palavras-chave \
do pedido: "agenda aberta" -> cursiva "Agenda" + serifa "*aberta*"; "manutenção" -> "é dia de" + "*manutenção*". Nada de \
frase genérica ("Descubra vantagens para você"). Se o pedido cita um procedimento (ex.: "Brow Lamination", "Lash Lifting"), \
o NOME dele aparece na serifa ou na cursiva. PROIBIDO clichê vazio: "realce sua beleza", "beleza natural", "sobrancelhas \
perfeitas", "olhar poderoso", "autoestima lá em cima", "se sinta linda". Cursiva e serifa nunca repetem as mesmas palavras \
nem o subtítulo informado.
- promocao_oferta: o valor (%, R$) tem bloco próprio na arte; NÃO repita o valor na cursiva nem na serifa.
Regras: nunca invente preço, desconto, data, prazo ou número; nada de promessa médica; português do Brasil; sem emojis.`;

function isBruta(v: unknown): v is DirecaoBruta {
  const o = v as DirecaoBruta;
  return typeof o?.arquitetura === "string" && typeof o.atmosfera === "string" && typeof o.cursiva === "string" &&
    typeof o.serifa === "string" && typeof o.kicker === "string" && Array.isArray(o.pilulas) && Array.isArray(o.diferenciais);
}

export interface PedidoDeDirecao {
  mensagem: string;
  titulo: string;
  subtitulo: string;
  servicos: string[];
  selo: string;
  oferta: string;
  itens: string[];
  conteudo: ConteudoDoPost;
  seed: number;
}

/** Direção de arte do post (GPT + normalização); falha = direção de reserva por regras. */
export async function dirigirArte(p: PedidoDeDirecao): Promise<Direcao> {
  const possiveis = arquiteturasPossiveis(p.conteudo);
  const user = [
    `Pedido da cliente: ${p.mensagem}`,
    `Título sugerido: ${p.titulo}`,
    p.subtitulo ? `Subtítulo: ${p.subtitulo}` : "",
    p.servicos.length ? `Serviços: ${p.servicos.join(", ")}` : "",
    p.selo ? `Valor da oferta (dito pela cliente): ${p.selo}` : "",
    p.oferta ? `Oferta: ${p.oferta}` : "",
    p.itens.length ? `Tópicos: ${p.itens.join(" | ")}` : "",
    `Arquiteturas POSSÍVEIS para este conteúdo: ${possiveis.join(", ")}`,
  ].filter(Boolean).join("\n");
  try {
    const bruta = await structured("direcao_de_arte", SCHEMA, PROMPT, user, isBruta, 0.5);
    return normalizarDirecao(bruta, { conteudo: p.conteudo, titulo: p.titulo, mensagem: `${p.mensagem} ${p.selo} ${p.oferta}`, seed: p.seed });
  } catch (e) {
    console.warn("[diretor] falha no GPT — direção por regras:", e instanceof Error ? e.message : e);
    return direcaoPadrao({ titulo: p.titulo, subtitulo: p.subtitulo, servicos: p.servicos, itens: p.itens, conteudo: p.conteudo, seed: p.seed });
  }
}
