// Planejamento semanal de posts a partir da base do perfil (puro: roda no painel e no servidor).
//
// A grade respeita o mix de tipos de post do perfil, alterna os estilos de layout preferidos,
// distribui os serviços da marca e sugere dia/horário/formato. Cada item traz um
// `pedidoSugerido`: o mesmo tipo de texto que a cliente manda no WhatsApp, para que o fluxo
// atual (extractPostData → motor de design → aprovação) gere o post sem nenhuma mudança.

import { ESTILOS_DO_RODIZIO, LAYOUT_STYLES, rodizioSugerido, type LayoutStyle } from "@/lib/design/styles";
import { hojeISO, somarDias } from "@/lib/studio/format";
import { z } from "zod";
import { normalizedPostMix, POST_TYPE_INFO, POST_TYPES, type PostType, type ProfileInsights } from "@/lib/profile/insights";

export const WEEK_DAYS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export const WEEK_DAY_NAMES: Record<WeekDay, string> = {
  seg: "Segunda", ter: "Terça", qua: "Quarta", qui: "Quinta", sex: "Sexta", sab: "Sábado", dom: "Domingo",
};

export type PlanItemStatus = "planejado" | "gerado" | "aprovado" | "publicado" | "pulado";

export interface WeeklyPlanItem {
  id: string;
  /** Data local (YYYY-MM-DD). */
  data: string;
  dia: WeekDay;
  /** Horário sugerido (HH:MM, horário de Brasília). */
  horario: string;
  tipo: PostType;
  formato: "feed" | "story";
  layoutStyle: LayoutStyle;
  tema: string;
  servico: string | null;
  objetivo: string;
  /** Texto pronto para o fluxo do WhatsApp gerar o post. */
  pedidoSugerido: string;
  status: PlanItemStatus;
  /** Post gerado a partir deste item (tabela posts), quando houver. */
  postId: string | null;
}

export interface WeeklyPlan {
  /** Segunda-feira da semana (YYYY-MM-DD). */
  semana: string;
  postsPorSemana: number;
  geradoEm: string;
  /** A grade usou a base do perfil (false = mix padrão). */
  usouPerfil: boolean;
  itens: WeeklyPlanItem[];
}

export const POSTS_PER_WEEK = { min: 3, max: 7, padrao: 4 } as const;

/** Dias de cada grade (índices em WEEK_DAYS), espalhados pela semana. */
const DAY_SPREAD: Record<number, number[]> = {
  3: [0, 2, 4],
  4: [0, 2, 4, 5],
  5: [0, 1, 3, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

const DEFAULT_TIME: Record<PostType, string> = {
  promocao: "19:00", educativo: "12:00", resultado: "19:00", bastidor: "11:00",
  curso: "20:00", depoimento: "18:00", institucional: "18:00",
};

const OBJETIVO: Record<PostType, string> = {
  promocao: "Gerar agendamentos com uma oferta clara e prazo",
  educativo: "Gerar autoridade e salvamentos com uma dica útil",
  resultado: "Provar a qualidade do trabalho e despertar desejo",
  bastidor: "Aproximar e humanizar a marca",
  curso: "Captar alunas para a próxima turma",
  depoimento: "Gerar confiança com prova social",
  institucional: "Apresentar o estúdio e seus diferenciais",
};

function tema(tipo: PostType, servico: string | null): string {
  const s = servico ?? "nossos serviços";
  switch (tipo) {
    case "promocao": return `Oferta especial de ${s}`;
    case "educativo": return `Dica de cuidados: ${s}`;
    case "resultado": return `Resultado: ${s}`;
    case "bastidor": return `Bastidores do atendimento de ${s}`;
    case "curso": return `Turma aberta: curso de ${s}`;
    case "depoimento": return `O que as clientes dizem sobre ${s}`;
    case "institucional": return "Conheça o estúdio";
  }
}

function pedido(tipo: PostType, servico: string | null, formato: "feed" | "story"): string {
  const s = servico ?? "os serviços do estúdio";
  const onde = formato === "story" ? " em story" : "";
  switch (tipo) {
    case "promocao": return `Quero um post${onde} de promoção de ${s}`;
    case "educativo": return `Quero um post educativo${onde} com uma dica de cuidados com ${s}`;
    case "resultado": return `Quero um post${onde} mostrando o resultado de ${s}`;
    case "bastidor": return `Quero um post${onde} de bastidores do atendimento de ${s}`;
    case "curso": return `Quero um post${onde} divulgando a turma do curso de ${s}`;
    case "depoimento": return `Quero um post${onde} com depoimento de cliente sobre ${s}`;
    case "institucional": return `Quero um post${onde} apresentando o estúdio`;
  }
}

/** Distribui `n` posts entre os tipos pelo maior resto (garante a soma exata). */
function allocate(mix: { tipo: PostType; percentual: number }[], n: number): PostType[] {
  const exatos = mix.map((m) => ({ tipo: m.tipo, v: (m.percentual / 100) * n }));
  const base = exatos.map((e) => ({ tipo: e.tipo, qtd: Math.floor(e.v), resto: e.v - Math.floor(e.v) }));
  let faltam = n - base.reduce((s, b) => s + b.qtd, 0);
  for (const b of [...base].sort((a, b2) => b2.resto - a.resto)) {
    if (faltam <= 0) break;
    b.qtd++;
    faltam--;
  }
  // Intercala os tipos (evita dois iguais seguidos) começando pelo mais frequente.
  const filas = base.filter((b) => b.qtd > 0).sort((a, b) => b.qtd - a.qtd);
  const out: PostType[] = [];
  while (out.length < n) {
    const prox = filas.filter((f) => f.qtd > 0).sort((a, b) => b.qtd - a.qtd);
    const escolha = prox.find((f) => f.tipo !== out[out.length - 1]) ?? prox[0];
    out.push(escolha.tipo);
    escolha.qtd--;
  }
  // Promoção rende mais perto do fim de semana: move a primeira promoção para a 2ª metade,
  // só se a troca não deixar dois tipos iguais lado a lado.
  const semVizinhoIgual = (arr: PostType[]) => arr.every((t, k) => k === 0 || t !== arr[k - 1]);
  const i = out.indexOf("promocao");
  if (i >= 0 && i < Math.floor(n / 2)) {
    for (let j = n - 1; j >= Math.floor(n / 2); j--) {
      const teste = [...out];
      [teste[i], teste[j]] = [teste[j], teste[i]];
      if (semVizinhoIgual(teste)) return teste;
    }
  }
  return out;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Segunda-feira da semana de `ref`, no fuso do estúdio (o servidor da Vercel roda em UTC). */
export function mondayOf(ref: Date): string {
  const dia = hojeISO(ref);
  return somarDias(dia, -((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function buildWeeklyPlan(input: {
  /** Segunda-feira da semana (YYYY-MM-DD). */
  semana: string;
  postsPorSemana: number;
  insights: ProfileInsights | null;
  servicos: string[];
}): WeeklyPlan {
  const n = Math.min(POSTS_PER_WEEK.max, Math.max(POSTS_PER_WEEK.min, Math.round(input.postsPorSemana)));
  const tipos = allocate(normalizedPostMix(input.insights), n);
  const layouts: LayoutStyle[] = rodizioSugerido(input.insights?.layoutsPreferidos) ?? [...ESTILOS_DO_RODIZIO];
  // Serviços vão no meio da frase: "promoção de extensão de cílios" (sem maiúscula inicial).
  const servicos = input.servicos
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (/^\p{Lu}\p{Ll}/u.test(s) ? s.charAt(0).toLocaleLowerCase("pt-BR") + s.slice(1) : s));
  const [y, m, d] = input.semana.split("-").map(Number);

  let layoutIdx = 0;
  let servicoIdx = 0;
  const itens = DAY_SPREAD[n].map((diaIdx, k): WeeklyPlanItem => {
    const tipo = tipos[k];
    const data = new Date(y, m - 1, d + diaIdx);
    const dia = WEEK_DAYS[diaIdx];
    // Bastidor rende mais em story; o resto vai para o feed.
    const formato = tipo === "bastidor" ? "story" : "feed";
    const servico = tipo === "institucional" || !servicos.length ? null : servicos[servicoIdx++ % servicos.length];
    // Alterna os estilos preferidos sem repetir em sequência.
    const layoutStyle = layouts[layoutIdx++ % layouts.length];
    const horario = dia === "sab" || dia === "dom" ? (tipo === "promocao" ? "10:00" : "11:00") : DEFAULT_TIME[tipo];
    return {
      id: `${input.semana}-${k + 1}`,
      data: iso(data),
      dia,
      horario,
      tipo,
      formato,
      layoutStyle,
      tema: tema(tipo, servico),
      servico,
      objetivo: OBJETIVO[tipo],
      pedidoSugerido: pedido(tipo, servico, formato),
      status: "planejado",
      postId: null,
    };
  });

  return {
    semana: input.semana,
    postsPorSemana: n,
    geradoEm: new Date().toISOString(),
    usouPerfil: Boolean(input.insights),
    itens,
  };
}

export function postTypeLabel(tipo: PostType): string {
  return `${POST_TYPE_INFO[tipo].emoji} ${POST_TYPE_INFO[tipo].nome}`;
}

// ---------------------------------------------------------------------------
// Validação (ao salvar uma grade editada no painel)
// ---------------------------------------------------------------------------


export const weeklyPlanSchema = z.object({
  semana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  postsPorSemana: z.number().int().min(POSTS_PER_WEEK.min).max(POSTS_PER_WEEK.max),
  geradoEm: z.string(),
  usouPerfil: z.boolean(),
  itens: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        dia: z.enum(WEEK_DAYS),
        horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (HH:MM)"),
        tipo: z.enum(POST_TYPES),
        formato: z.enum(["feed", "story"]),
        layoutStyle: z.enum(LAYOUT_STYLES),
        tema: z.string().trim().min(2).max(120),
        servico: z.string().trim().max(60).nullable(),
        objetivo: z.string().trim().max(200),
        pedidoSugerido: z.string().trim().min(5).max(300),
        status: z.enum(["planejado", "gerado", "aprovado", "publicado", "pulado"]),
        postId: z.string().nullable(),
      }),
    )
    .max(POSTS_PER_WEEK.max),
});
