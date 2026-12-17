import sharp from "sharp";
import { getOpenAIClient } from "@/lib/ai/openai";
import { analiseValida, TIPOS_FOTO, VERSAO_ANALISE, ZONAS_LIVRES, type AnaliseFoto } from "@/lib/design/kit";
import { lerImagem } from "@/lib/storage/foto-privada";

// Análise fotográfica do Diretor de Arte (GPT-4o-mini com visão), feita UMA vez por foto e guardada
// no catálogo: tipo da foto, ponto focal, até 3 pontos de interesse (alvos das setas de callout) e a
// zona livre para texto. Coordenadas em frações (0–1) da foto JÁ orientada pelo EXIF.
// Nunca altera a foto: só lê.

const PONTO = {
  type: "object",
  properties: { x: { type: "number" }, y: { type: "number" } },
  required: ["x", "y"],
  additionalProperties: false,
} as const;

const SCHEMA = {
  type: "object",
  properties: {
    tipo: { type: "string", enum: [...TIPOS_FOTO] },
    focal: PONTO,
    alvos: { type: "array", items: PONTO },
    zonaLivre: { type: "string", enum: [...ZONAS_LIVRES] },
  },
  required: ["tipo", "focal", "alvos", "zonaLivre"],
  additionalProperties: false,
} as const;

const PROMPT =
  "Você é diretora de arte de um estúdio de beleza e analisa UMA foto real do portfólio. A imagem tem uma GRADE de " +
  "referência por cima: linhas finas a cada 0,1 com os valores escritos na borda de cima (x) e na da esquerda (y). " +
  "Use a grade para LOCALIZAR com precisão: leia entre quais linhas o detalhe está e interpole (ex.: a linha dos cílios " +
  "entre 0,6 e 0,7 de altura = y 0,64). NÃO responda o centro (0,5) por padrão: cada ponto precisa estar sobre o " +
  "detalhe real. Coordenadas são frações da largura (x, 0 = esquerda) e da altura (y, 0 = topo). Responda:\n" +
  "- tipo: macro_olho (close de olho/cílios/sobrancelha), rosto (rosto ou retrato), procedimento (mãos/profissional " +
  "trabalhando, maca), ambiente (estúdio, produtos, sem pessoa em destaque), recorte (pessoa sobre fundo liso/transparente).\n" +
  "- focal: o ponto principal da foto (em macro de olho, o centro do olho/linha dos cílios; em rosto, entre os olhos).\n" +
  "- alvos: 3 pontos EXATAMENTE sobre o detalhe, nesta ordem. Em macro_olho: (1) a linha dos cílios superiores, onde " +
  "os fios nascem, acima do centro da íris; (2) a ponta dos fios mais longos no canto externo do olho; (3) o meio da " +
  "sobrancelha. Em rosto: (1) o olho da esquerda da imagem; (2) o olho da direita; (3) o meio da sobrancelha mais " +
  "visível. Nunca marque pele vazia. Nos outros tipos, [].\n" +
  "- zonaLivre: a faixa da foto mais vazia (pele lisa, fundo) onde caberia texto sem cobrir o detalhe; nenhuma se não houver.";

/** Miniatura em pé (EXIF) com a grade 0,1 rotulada por cima — só para a leitura do modelo, nunca vai para a arte. */
async function fotoComGrade(foto: Buffer): Promise<Buffer> {
  const mini = await sharp(foto).rotate().resize(896, 896, { fit: "inside" }).toBuffer();
  const { width: w = 896, height: h = 896 } = await sharp(mini).metadata();
  let svg = "";
  for (let i = 1; i < 10; i++) {
    const x = Math.round((w * i) / 10);
    const y = Math.round((h * i) / 10);
    svg += `<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#00E5FF" stroke-opacity="0.55" stroke-width="1"/>`;
    svg += `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#00E5FF" stroke-opacity="0.55" stroke-width="1"/>`;
    svg += `<text x="${x + 3}" y="16" font-size="15" font-family="Arial" fill="#00E5FF" stroke="#000" stroke-width="0.6">0.${i}</text>`;
    svg += `<text x="3" y="${y - 4}" font-size="15" font-family="Arial" fill="#00E5FF" stroke="#000" stroke-width="0.6">0.${i}</text>`;
  }
  const grade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`);
  return sharp(mini).composite([{ input: grade }]).jpeg({ quality: 85 }).toBuffer();
}

/** Analisa a foto (buffer original, qualquer orientação EXIF). Falha = null (a arte usa o foco automático). */
export async function analisarFoto(foto: Buffer): Promise<AnaliseFoto | null> {
  try {
    const comGrade = await fotoComGrade(foto);
    const completion = await getOpenAIClient().chat.completions.create({
      // gpt-4o (não o mini): localizar pontos exige mais visão; roda 1 vez por foto do catálogo.
      model: "gpt-4o",
      temperature: 0,
      max_tokens: 300,
      messages: [
        { role: "system", content: PROMPT },
        { role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${comGrade.toString("base64")}`, detail: "high" } }] },
      ],
      response_format: { type: "json_schema", json_schema: { name: "analise_foto", strict: true, schema: SCHEMA as unknown as Record<string, unknown> } },
    });
    const bruta = JSON.parse(completion.choices[0]?.message.content ?? "null") as Record<string, unknown> | null;
    return analiseValida({ ...bruta, v: VERSAO_ANALISE });
  } catch (e) {
    console.warn("[fotos] análise de visão falhou — a arte usa o foco automático:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Lê e analisa a foto da arte (da cliente, do estúdio ou do banco de imagens). */
export async function analisarFotoDaUrl(url: string): Promise<AnaliseFoto | null> {
  try {
    return await analisarFoto(Buffer.from((await lerImagem(url)).data));
  } catch {
    return null;
  }
}
