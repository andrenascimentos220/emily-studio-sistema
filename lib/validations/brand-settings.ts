import { z } from "zod";
import { NICHE_CATEGORIES } from "@/lib/images/niche-photos";
import { COMPOSICOES, LAYOUT_STYLES, LOGO_SCALE, PALETTE_PRESETS } from "@/lib/design/styles";
import { CTAS_PADRAO } from "@/lib/design/copy";
import { CLIMAS_VISUAIS, DENSIDADES_TEXTO, MAX_PREFERENCIAS_TEXTO, MAX_REFERENCIAS, PESSOA_PADRAO, PESSOAS_LEGENDA, TONS_DE_VOZ } from "@/lib/design/brand-dna";

// Perfil completo da marca: schema compartilhado entre o painel (client) e a Server Action.
// Persistência: brand_settings (@, nicho, logo, cores por função) + perfil estendido no
// Storage privado "config" (nome da marca, contato, cidade, serviços, logo, estilo).

const HEX = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Cor inválida (use #RRGGBB)");

export const MAX_SERVICOS = 12;

const MAX_COMPOSICOES = Math.max(...Object.values(COMPOSICOES).map((c) => c.length));

/** Imagem de post de referência salva no painel + a análise automática dela. */
export const referenciaSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  analise: z
    .object({
      clima: z.enum(["claro", "escuro"]),
      densidadeTexto: z.enum(DENSIDADES_TEXTO),
      estilo: z.enum(LAYOUT_STYLES),
      composicao: z.number().int().min(0).max(MAX_COMPOSICOES - 1),
      fundo: HEX,
      cores: z.array(HEX).max(5),
      resumo: z.string().max(60),
    })
    .nullable(),
});

/** Cursos/formações cadastrados no Kit da marca (opcional). */
export const MAX_CURSOS = 12;

export const brandProfileSchema = z.object({
  id: z.uuid().optional(),
  nomeMarca: z.string().trim().min(2, "Informe o nome da marca").max(60, "Máximo de 60 caracteres"),
  instaName: z
    .string()
    .trim()
    .min(1, "Informe o @ do Instagram")
    .max(31, "Máximo de 30 caracteres")
    .regex(/^@?[A-Za-z0-9._]{1,30}$/, "Use apenas letras, números, ponto e underline"),
  telefone: z
    .string()
    .trim()
    .max(25)
    .regex(/^[\d\s()+-]*$/, "Use apenas números, espaços, parênteses, + e -"),
  cidade: z.string().trim().max(60, "Máximo de 60 caracteres"),
  nicho: z
    .string()
    .trim()
    .min(2, "Descreva o nicho (ex: lash designer, nail designer)")
    .max(60, "Máximo de 60 caracteres"),
  nichoCategoria: z.enum(["auto", ...NICHE_CATEGORIES] as [string, ...string[]]),
  servicos: z
    .array(z.string().trim().min(2).max(40))
    .max(MAX_SERVICOS, `Máximo de ${MAX_SERVICOS} serviços`),
  logoUrl: z.union([
    z.literal(""),
    z.url({ protocol: /^https?$/, error: "Informe uma URL válida (https://...)" }),
  ]),
  logoScale: z.number().min(LOGO_SCALE.min).max(LOGO_SCALE.max),
  paleta: z.object({ fundo: HEX, titulo: HEX, destaque: HEX, texto: HEX }),
  presetId: z.string().nullable(),
  layoutPadrao: z.enum(["auto", ...LAYOUT_STYLES]),
  /** Estilos que se alternam no modo automático ([] = todos, ou os sugeridos pela análise do perfil). */
  estilosRodizio: z.array(z.enum(LAYOUT_STYLES)).max(LAYOUT_STYLES.length),
  /** Primeira arte de cada post em 2 opções de estilo (a cliente escolhe 1 ou 2). */
  duasOpcoes: z.boolean(),
  /** Briefing criativo: tom de voz, gostos/evitar nos textos, clima visual e botão preferido. */
  tomVoz: z.enum(TONS_DE_VOZ),
  preferenciasTexto: z.string().trim().max(MAX_PREFERENCIAS_TEXTO, `Máximo de ${MAX_PREFERENCIAS_TEXTO} caracteres`),
  climaVisual: z.enum(CLIMAS_VISUAIS),
  /** Quem fala na legenda: eu (padrão), nós ou automático (sempre 1ª pessoa). */
  pessoaLegenda: z.enum(PESSOAS_LEGENDA),
  ctaPadrao: z.enum(["", ...CTAS_PADRAO]),
  /** Cursos/formações do estúdio (opcional): o bot usa os nomes reais nos posts de curso. */
  cursos: z.array(z.string().trim().min(2).max(60)).max(MAX_CURSOS, `Máximo de ${MAX_CURSOS} cursos`),
  /** Endereço curto (opcional) para pôsteres presenciais: "Centro · Teixeira de Freitas". */
  endereco: z.string().trim().max(60, "Máximo de 60 caracteres"),
  /** 1 a 3 posts de referência de estilo (analisados no envio). */
  referencias: z.array(referenciaSchema).max(MAX_REFERENCIAS, `Máximo de ${MAX_REFERENCIAS} referências`),
});

export type BrandProfileInput = z.infer<typeof brandProfileSchema>;

export const DEFAULT_BRAND_PROFILE: BrandProfileInput = {
  nomeMarca: "",
  instaName: "",
  telefone: "",
  cidade: "",
  nicho: "",
  nichoCategoria: "auto",
  servicos: [],
  logoUrl: "",
  logoScale: LOGO_SCALE.padrao,
  paleta: PALETTE_PRESETS[0].paleta,
  presetId: PALETTE_PRESETS[0].id,
  layoutPadrao: "auto",
  estilosRodizio: [],
  duasOpcoes: true,
  tomVoz: "auto",
  preferenciasTexto: "",
  climaVisual: "alternar",
  pessoaLegenda: PESSOA_PADRAO,
  ctaPadrao: "",
  cursos: [],
  endereco: "",
  referencias: [],
};
