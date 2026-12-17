// Diagnóstico do motor Takumi NA VERCEL (Preview): binário nativo carregado, fontes .woff2 do Kit
// Editorial presentes no bundle da função e tempo de renderização em ambiente serverless.
// Fora de produção apenas (em produção responde 404). Não usa Supabase nem dados de clientes:
// a foto de teste é a do próprio repositório (public/images/studio).
//   GET /api/diagnostico/takumi        -> JSON com o resultado
//   GET /api/diagnostico/takumi?png=1  -> a arte de teste

import { existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { connection } from "next/server";
import { render } from "takumi-js";
import { rendererEditorial, FONTE } from "@/lib/render/editorial/fontes";

const FONTES = [
  "playfair-display-600-normal.woff2", "playfair-display-700-normal.woff2", "playfair-display-500-italic.woff2",
  "montserrat-500-normal.woff2", "montserrat-600-normal.woff2", "montserrat-700-normal.woff2", "pinyon-script-400-normal.woff2",
];

export async function GET(request: Request): Promise<Response> {
  // Sempre na requisição (nunca pré-renderizada no build): mede a função serverless de verdade.
  await connection();
  if (process.env.VERCEL_ENV === "production") return new Response("Not found", { status: 404 });
  const dir = join(process.cwd(), "assets", "fonts", "editorial");
  const fontes = FONTES.map((f) => ({ arquivo: f, presente: existsSync(join(dir, f)), bytes: existsSync(join(dir, f)) ? statSync(join(dir, f)).size : 0 }));
  const resultado: Record<string, unknown> = { plataforma: `${process.platform}-${process.arch}`, node: process.version, fontes };
  try {
    const t0 = performance.now();
    const renderer = await rendererEditorial();
    const t1 = performance.now();
    const foto = await readFile(join(process.cwd(), "public", "images", "studio", "emily-retrato.jpeg"));
    const src = `data:image/jpeg;base64,${foto.toString("base64")}`;
    const arvore = {
      type: "div",
      props: {
        style: { display: "flex", position: "relative", width: 1080, height: 1350, backgroundColor: "#373F47" },
        children: [
          { type: "img", props: { src, style: { position: "absolute", left: 0, top: 0, width: 1080, height: 900, objectFit: "cover", maskImage: "linear-gradient(to bottom, #000 60%, rgba(0,0,0,0) 100%)" } } },
          { type: "div", props: { style: { position: "absolute", left: 80, top: 420, display: "flex", padding: "16px 30px", borderRadius: 999, backgroundColor: "rgba(55,63,71,0.6)", backdropFilter: "blur(16px)", color: "#F7F2EF", fontFamily: FONTE.sans, fontWeight: 600, fontSize: 30 }, children: "Teste de vidro · Montserrat" } },
          { type: "div", props: { style: { position: "absolute", left: 80, top: 900, display: "block", fontFamily: FONTE.cursiva, fontSize: 130, color: "#F7ACCF" }, children: "é dia de" } },
          { type: "div", props: { style: { position: "absolute", left: 80, top: 1030, display: "block", fontFamily: FONTE.serifa, fontWeight: 700, fontSize: 120, color: "#F7F2EF" }, children: "MANUTENÇÃO" } },
        ],
      },
    };
    const png = Buffer.from(await render(arvore, { renderer, width: 1080, height: 1350, format: "png" }));
    const t2 = performance.now();
    // Segunda renderização: instância já aquecida (o caso comum no Fluid Compute).
    await render(arvore, { renderer, width: 1080, height: 1350, format: "png" });
    const t3 = performance.now();
    Object.assign(resultado, {
      ok: fontes.every((f) => f.presente),
      msRegistrarFontes: Math.round(t1 - t0),
      msPrimeiraArte: Math.round(t2 - t1),
      msArteAquecida: Math.round(t3 - t2),
      bytesPng: png.length,
    });
    if (new URL(request.url).searchParams.get("png") === "1") {
      return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
    }
  } catch (e) {
    Object.assign(resultado, { ok: false, erro: e instanceof Error ? e.message : String(e) });
  }
  return Response.json(resultado, { headers: { "Cache-Control": "no-store" } });
}
