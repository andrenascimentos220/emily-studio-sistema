import { applyDesign, type ArtFormat } from "@/lib/design/engine";
import { requireStudioApi } from "@/lib/auth/session";
import { clampLogoScale, isLayoutStyle } from "@/lib/design/styles";
import { isNicheCategory, categoryFromNiche } from "@/lib/images/niche-photos";
import { renderArt } from "@/lib/render/art";
import { imagemDoNossoStorage } from "@/lib/net/imagem-permitida";
import { getFotosEstudio } from "@/lib/data/studio-photos";
import { ATMOSFERAS, comPalavraDestaque, isArquitetura, isAtmosfera, kitEditorialAtivo, type Direcao } from "@/lib/design/kit";

/** Conteúdo de exemplo da prévia do Kit (genérico do nicho; no WhatsApp vem do pedido). */
function direcaoDaPrevia(q: URLSearchParams, headline: string): Direcao | undefined {
  const arquitetura = q.get("arquitetura");
  if (!isArquitetura(arquitetura)) return undefined;
  const atm = q.get("atmosfera");
  return {
    arquitetura,
    atmosfera: isAtmosfera(atm) ? atm : ATMOSFERAS[0],
    cursiva: arquitetura === "agenda_vitrine" ? "Agenda" : arquitetura === "impacto_lembrete" ? "é dia de" : "",
    serifa: arquitetura === "agenda_vitrine" ? "*aberta*" : comPalavraDestaque(headline),
    kicker: headline,
    pilulas: ["Resultado *natural*", "Feito com *cuidado*", "Atendimento *exclusivo*"],
    diferenciais: [],
    tituloBase: headline,
  };
}

// GET /api/preview?layout=…&comp=<n>&formato=…&fundo=…&titulo=…&destaque=…&texto=…&logo=…&escala=…
//   &nicho=…&categoria=…&headline=…&sub=…&selo=…&insta=…&nome=…&foto=<n>
// Prévia ao vivo do painel: o MESMO motor de design e renderizador das artes do WhatsApp.

const HEX = /^#[0-9A-Fa-f]{6}$/;

export async function GET(request: Request): Promise<Response> {
  // Prévia do painel: só para administradores logados (renderizar custa CPU).
  const auth = await requireStudioApi();
  if (auth instanceof Response) return auth;
  const q = new URL(request.url).searchParams;
  const color = (k: string, fallback: string) => {
    const v = q.get(k);
    return v && HEX.test(v) ? v : fallback;
  };
  const formato: ArtFormat = q.get("formato") === "story" ? "story" : "feed";
  const layout = q.get("layout");
  const nicho = q.get("nicho") || "beleza";
  const cat = q.get("categoria");
  const categoria = cat && isNicheCategory(cat) ? cat : categoryFromNiche(nicho);
  const selo = (q.get("selo") ?? "").slice(0, 14);
  const headline = (q.get("headline") || "Sua promoção em destaque").slice(0, 80);
  // Kit Editorial: a prévia é das arquiteturas novas, com as fotos reais do catálogo da marca logada.
  const kit = kitEditorialAtivo();
  const direcao = kit ? direcaoDaPrevia(q, headline) : undefined;
  const fotosEstudio = kit ? await getFotosEstudio(auth.brandId) : undefined;
  const seloDaPrevia = direcao && direcao.arquitetura !== "promocao_oferta" ? "" : selo;
  const itensDaPrevia = direcao?.arquitetura === "lista_editorial" ? ["Avaliação antes do procedimento", "Materiais de alta qualidade", "Técnica feita sob medida", "Cuidados explicados no final"] : undefined;

  const spec = applyDesign(
    {
      nicho,
      categoria_imagem: categoria,
      texto_destaque: headline,
      subtitulo: (q.get("sub") || "Agende seu horário").slice(0, 80),
      acao_promocional: seloDaPrevia,
      selo: seloDaPrevia,
      mensagem_original: seloDaPrevia,
      direcao,
      itens: itensDaPrevia,
      formato,
      fotoSeed: Number(q.get("foto") ?? 0) || 0,
      layoutStyle: isLayoutStyle(layout) ? layout : "editorial",
      // Composição dentro do estilo (o motor limita ao intervalo de COMPOSICOES).
      composicao: Number(q.get("comp") ?? 0) || 0,
      logoScale: clampLogoScale(Number(q.get("escala"))),
    },
    {
      paleta: {
        fundo: color("fundo", "#1E1416"),
        titulo: color("titulo", "#E8C4B8"),
        destaque: color("destaque", "#C98F86"),
        texto: color("texto", "#F3E6E1"),
      },
      logoUrl: imagemDoNossoStorage(q.get("logo")) ? q.get("logo") : null,
      instaName: q.get("insta"),
      nomeMarca: q.get("nome"),
      fotosEstudio,
    },
  );

  try {
    const png = await renderArt(spec, { format: "png", outputWidth: 540 });
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=60" },
    });
  } catch (error) {
    console.error("[preview] falha ao renderizar:", error);
    return Response.json({ error: "Falha ao gerar a prévia" }, { status: 500 });
  }
}
