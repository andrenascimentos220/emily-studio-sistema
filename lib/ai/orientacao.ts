import "server-only";
import sharp from "sharp";
import { getOpenAIClient } from "@/lib/ai/openai";

// Fotos gravadas DEITADAS nos próprios pixels (sem tag EXIF): o .rotate() do sharp não tem o que
// corrigir. Acontece muito com close de cílios/sobrancelha feito com a cliente deitada na maca e
// fotos repassadas por apps que tiram o EXIF. Uma olhada rápida (GPT-4o-mini, miniatura de 384 px,
// detail "low") diz quantos graus girar para o rosto/olho ficar em pé. Só gira com confiança alta.

export type Giro = 0 | 90 | 180 | 270;

const SCHEMA = {
  type: "object",
  properties: {
    giro: {
      type: "string",
      enum: ["0", "90", "180", "270"],
      description: "Graus no sentido HORÁRIO para a foto ficar em pé (0 = já está em pé)",
    },
    confianca: { type: "string", enum: ["alta", "baixa"] },
  },
  required: ["giro", "confianca"],
  additionalProperties: false,
} as const;

const PROMPT =
  "Você confere a orientação de fotos de um estúdio de beleza. Diga quantos graus a imagem precisa girar no sentido " +
  "HORÁRIO para ficar em pé como uma pessoa a veria de frente: rosto com a testa para cima, sobrancelha ACIMA do olho, " +
  "cílios saindo do olho para baixo/para frente, texto (se houver) legível na horizontal. Close de olho em que a " +
  "sobrancelha está à ESQUERDA do olho precisa de 90; sobrancelha à DIREITA do olho precisa de 270; de cabeça para " +
  "baixo, 180. Paisagem, produto ou ambiente sem pista clara: giro 0 e confiança baixa.";

/** Graus (horário) para a foto ficar em pé; 0 se já está, se a confiança for baixa ou se a checagem falhar. */
export async function giroParaFicarEmPe(foto: Buffer): Promise<Giro> {
  try {
    const mini = await sharp(foto).rotate().resize(384, 384, { fit: "inside" }).jpeg({ quality: 70 }).toBuffer();
    const completion = await getOpenAIClient().chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0,
      max_tokens: 40,
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${mini.toString("base64")}`, detail: "low" } }] },
      ],
      response_format: { type: "json_schema", json_schema: { name: "orientacao", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
    });
    const r = JSON.parse(completion.choices[0]?.message.content ?? "{}") as { giro?: string; confianca?: string };
    const giro = Number(r.giro);
    return r.confianca === "alta" && (giro === 90 || giro === 180 || giro === 270) ? giro : 0;
  } catch (e) {
    console.warn("[fotos] checagem de orientação falhou — a foto fica como veio:", e instanceof Error ? e.message : e);
    return 0;
  }
}
