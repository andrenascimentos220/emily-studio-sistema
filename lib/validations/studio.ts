// Validação das entradas da gestão do estúdio (Server Actions). O servidor nunca confia no
// navegador: tudo passa por aqui antes de tocar o banco.

import { z } from "zod";
import { ORDEM_CORES, ORDEM_CURVATURAS, ORDEM_MAPPINGS, ORDEM_TECNICAS, type CorId, type CurvaturaId, type MappingId, type TecnicaId } from "@/lib/simulador/presets";
import { DESPESA_PESSOAL_CATEGORIAS, VITRINE_TEMAS } from "@/lib/studio/types";

const uuid = z.uuid("Registro inválido");
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido");
const dinheiro = z.coerce.number({ error: "Valor inválido" }).min(0, "O valor não pode ser negativo").max(1_000_000, "Valor alto demais");
const texto = (max: number) => z.string().trim().max(max, `Máximo de ${max} caracteres`);
/** Fotos que já vêm com o projeto (public/images/studio). */
const FOTO_LOCAL = /^\/images\/studio\/[\w.-]+$/;
/** Máximo de fotos extras por procedimento/curso (fora a capa). */
export const GALERIA_MAX = 8;
const obrigatorio = (max: number, nome: string) => texto(max).min(1, `Informe ${nome}`);

export const clienteSchema = z.object({
  id: uuid.optional(),
  nome: obrigatorio(120, "o nome"),
  telefone: texto(30).refine((v) => v === "" || v.replace(/\D/g, "").length >= 10, "WhatsApp com DDD (ex.: 73 99999-0000)"),
  data_nascimento: z.union([z.literal(""), data]),
  observacoes: texto(4000),
  alergias: texto(500).default(""),
});
export type ClienteInput = z.infer<typeof clienteSchema>;

export const studioConfigSchema = z.object({
  vip_limite: dinheiro,
  msg_aniversario: obrigatorio(600, "a mensagem de aniversário"),
  msg_confirmacao: obrigatorio(600, "a mensagem de confirmação"),
  dizimo_percentual: z.coerce.number().min(0).max(100),
});
export type StudioConfigInput = z.infer<typeof studioConfigSchema>;

export const itemCatalogoSchema = z
  .object({
    id: uuid.optional(),
    tipo: z.enum(["servico", "produto", "campanha", "curso"]),
    nome: obrigatorio(120, "o nome"),
    preco: dinheiro,
    custo: dinheiro,
    duracao_min: z.union([z.literal(""), z.coerce.number().int().min(5).max(600)]).optional(),
    estoque: z.union([z.literal(""), z.coerce.number().int().min(0).max(100000)]).optional(),
    mensagem_marketing: texto(1000).optional(),
    descricao: texto(2000).default(""),
    imagem_url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500), z.string().regex(FOTO_LOCAL)]).default(""),
    /** Fotos extras da galeria do procedimento/curso (além da capa); a origem é conferida no servidor. */
    fotos_galeria: z.array(z.url({ protocol: /^https$/ }).max(500)).max(GALERIA_MAX, `Até ${GALERIA_MAX} fotos extras`).default([]),
    /** false = "valor sob consulta" na vitrine (o preço continua salvo para agenda e financeiro). */
    exibir_valor: z.boolean().default(true),
    ativo: z.boolean(),
    itens: z.array(uuid).max(20).optional(),
  })
  .refine((v) => v.tipo !== "campanha" || (v.itens?.length ?? 0) > 0, { message: "Escolha ao menos um serviço para a campanha", path: ["itens"] });
export type ItemCatalogoInput = z.infer<typeof itemCatalogoSchema>;

/** Extras de um item do catálogo guardados fora da tabela (JSON por marca no bucket "config"). */
export const extrasItemSchema = z.object({
  fotos: z.array(z.string().max(500)).max(GALERIA_MAX).default([]),
  exibirValor: z.boolean().default(true),
});
export type ExtrasItem = z.infer<typeof extrasItemSchema>;
export const extrasCatalogoSchema = z.record(z.string(), extrasItemSchema);

export const agendamentoSchema = z.object({
  id: uuid.optional(),
  cliente_id: uuid,
  servico_id: z.union([z.literal(""), uuid]),
  dia: data,
  hora,
  duracao_min: z.coerce.number().int().min(5, "Duração mínima de 5 min").max(600),
  valor: dinheiro,
  observacoes: texto(1000),
});
export type AgendamentoInput = z.infer<typeof agendamentoSchema>;

export const lancamentoSchema = z
  .object({
    id: uuid.optional(),
    tipo: z.enum(["receita", "despesa"]),
    categoria: obrigatorio(40, "a categoria"),
    descricao: obrigatorio(160, "a descrição"),
    valor: dinheiro.refine((v) => v > 0, "Informe um valor maior que zero"),
    custo: dinheiro,
    data,
    cliente_id: z.union([z.literal(""), uuid]),
  })
  .transform((v) => ({ ...v, custo: v.tipo === "receita" ? v.custo : 0 }));
export type LancamentoInput = z.input<typeof lancamentoSchema>;

export const despesaPessoalSchema = z.object({
  id: uuid.optional(),
  descricao: obrigatorio(160, "a descrição"),
  valor: dinheiro.refine((v) => v > 0, "Informe um valor maior que zero"),
  categoria: z.enum(DESPESA_PESSOAL_CATEGORIAS),
  data,
});
export type DespesaPessoalInput = z.infer<typeof despesaPessoalSchema>;

export const metaSchema = z.object({
  id: uuid.optional(),
  nome: obrigatorio(80, "o nome da meta"),
  objetivo: dinheiro.refine((v) => v > 0, "Informe o valor do objetivo"),
});
export type MetaInput = z.infer<typeof metaSchema>;

export const depositoSchema = z.object({
  meta_id: uuid,
  valor: z.coerce.number().refine((v) => v !== 0 && Math.abs(v) <= 1_000_000, "Informe um valor (negativo = retirada)"),
});

export const proLaboreSchema = z.object({
  competencia: z.string().regex(/^\d{4}-\d{2}-01$/, "Mês inválido"),
  valor: dinheiro,
});

const horaHHMM = hora;
/** Só dígitos entre 10 e 13 (DDD + número, com ou sem 55). */
const whatsappValido = (v: string) => /^\d{10,13}$/.test(v.replace(/\D/g, ""));

/** "Me conheça" da vitrine (opcional; guardado num JSON por marca, sem colunas novas). */
export const landingSchema = z.object({
  /** Frase de destaque do topo; *asteriscos* marcam o trecho em itálico. */
  frase: texto(90),
  /** História curta (2 a 5 linhas) como especialista e formadora. */
  historia: texto(700),
  diferenciais: z.array(z.string().trim().max(60, "Máximo de 60 caracteres por diferencial")).max(3),
  faq: z
    .array(z.object({ pergunta: z.string().trim().max(120, "Pergunta com até 120 caracteres"), resposta: z.string().trim().max(400, "Resposta com até 400 caracteres") }))
    .max(5, "Até 5 perguntas"),
  /** Título do bloco final "sobre" (*asteriscos* = itálico); vazio = "Conheça a profissional". */
  tituloSobre: texto(60).optional().default(""),
  /** Selo curto de experiência ("5+ anos de experiência", "Especialista & Formadora"). */
  destaqueExperiencia: texto(40).optional().default(""),
  /** Foto dedicada do bloco "sobre" (das Fotos do estúdio); vazio = automática, nunca a do topo. */
  fotoSobre: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500), z.string().regex(FOTO_LOCAL)]).optional().default(""),
  /** Subtítulo do topo em itálico rosa; vazio = nicho do Kit da marca (quando não há título próprio). */
  subtituloTopo: texto(80).optional().default(""),
  /** Frase / depoimento pessoal do bloco "sobre" (itálico com filete rosa). */
  depoimento: texto(300).optional().default(""),
});
export type LandingInput = z.infer<typeof landingSchema>;
export const LANDING_VAZIA: LandingInput = { frase: "", historia: "", diferenciais: [], faq: [], tituloSobre: "", destaqueExperiencia: "", fotoSobre: "", subtituloTopo: "", depoimento: "" };

export const vitrineConfigSchema = z
  .object({
    topo_titulo: obrigatorio(80, "o título do topo"),
    topo_texto: texto(600),
    rodape: texto(600),
    foto: z.union([z.url({ protocol: /^https$/ }).max(500), z.string().regex(FOTO_LOCAL)]),
    tema: z.enum(VITRINE_TEMAS),
    dias: z.array(z.number().int().min(0).max(6)).min(1, "Escolha ao menos um dia de atendimento").max(7),
    inicio: horaHHMM,
    fim: horaHHMM,
    almoco: z.boolean(),
    almoco_inicio: horaHHMM,
    almoco_fim: horaHHMM,
    antecedencia_min_horas: z.coerce.number().int().min(0).max(168),
    intervalo_min: z.coerce.number().int().refine((v) => [10, 15, 20, 30, 45, 60].includes(v), "Intervalo inválido"),
    janela_dias: z.coerce.number().int().min(1).max(180),
    whatsapp_notificacao: z.string().trim().refine((v) => v === "" || whatsappValido(v), "WhatsApp com DDD"),
    /** Horário próprio de alguns dias ("6" = sábado). Vazio/ausente = todos no horário padrão. */
    por_dia: z
      .record(z.string().regex(/^[0-6]$/), z.object({ inicio: horaHHMM, fim: horaHHMM }).refine((f) => f.fim > f.inicio, "O fechamento de cada dia precisa ser depois da abertura"))
      .optional()
      .default({}),
    /** Seção "Me conheça", frase do topo, diferenciais e FAQ (opcional). */
    landing: landingSchema.optional(),
  })
  .refine((v) => v.fim > v.inicio, { message: "O fim do expediente precisa ser depois do início", path: ["fim"] })
  .refine((v) => !v.almoco || (v.almoco_fim > v.almoco_inicio && v.almoco_inicio >= v.inicio && v.almoco_fim <= v.fim), {
    message: "O almoço precisa ficar dentro do expediente",
    path: ["almoco_inicio"],
  });
export type VitrineConfigInput = z.infer<typeof vitrineConfigSchema>;

/** Folga/bloqueio pelo painel: dia inteiro ou faixa de horário, com motivo opcional. */
export const bloqueioSchema = z
  .object({
    dia: data,
    dia_inteiro: z.boolean(),
    de: horaHHMM,
    ate: horaHHMM,
    motivo: texto(120),
  })
  .refine((v) => v.dia_inteiro || v.ate > v.de, { message: "O fim do bloqueio precisa ser depois do início", path: ["ate"] });
export type BloqueioInput = z.infer<typeof bloqueioSchema>;

/** Agendamento feito pela cliente na vitrine (público: validação estrita). */
export const agendamentoVitrineSchema = z.object({
  servico_id: uuid,
  dia: data,
  hora: horaHHMM,
  nome: z.string().trim().min(2, "Informe seu nome").max(120),
  telefone: z.string().trim().refine(whatsappValido, "Informe seu WhatsApp com DDD"),
  nascimento: z.union([z.literal(""), data]),
  alergias: texto(500),
  observacoes: texto(500),
  /** Criada no navegador: reenviar a mesma reserva não cria outra. */
  chave: uuid.optional(),
  /** Campo-isca invisível: robôs preenchem, pessoas não. */
  site: z.string().max(0, "Envio inválido").optional().default(""),
});
export type AgendamentoVitrineInput = z.input<typeof agendamentoVitrineSchema>;

/** Simulador Lash → ficha da cliente: só as chaves da combinação (o texto é montado no servidor). */
export const anotacaoSimuladorSchema = z.object({
  cliente_id: uuid,
  tecnica: z.enum(ORDEM_TECNICAS as [TecnicaId, ...TecnicaId[]]),
  mapping: z.enum(ORDEM_MAPPINGS as [MappingId, ...MappingId[]]),
  curvatura: z.enum(ORDEM_CURVATURAS as [CurvaturaId, ...CurvaturaId[]]),
  cor: z.enum(ORDEM_CORES as [CorId, ...CorId[]]),
});

export { uuid as idSchema, data as dataSchema };
