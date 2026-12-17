// Tipos da gestão do estúdio (tabelas da migração 20261119000000_studio_gestao.sql).
// Compartilhados entre servidor e painel (sem segredos aqui).

export type CatalogoTipo = "servico" | "produto" | "campanha" | "curso";
export type AgendamentoStatus = "agendado" | "confirmado" | "concluido" | "cancelado" | "faltou";
/** Fim da mensagem que pede confirmação para reativar por cima de outro atendimento (painel ↔ servidor). */
export const REATIVAR_MESMO_ASSIM = "Reativar mesmo assim?";
/** O mesmo, ao criar ou reagendar pelo painel. */
export const ENCAIXAR_MESMO_ASSIM = "Encaixar mesmo assim?";
export type LancamentoTipo = "receita" | "despesa";
export const DESPESA_PESSOAL_CATEGORIAS = ["Pessoal", "Saúde/Beleza", "Lazer", "Casa", "Metas"] as const;
export type DespesaPessoalCategoria = (typeof DESPESA_PESSOAL_CATEGORIAS)[number];

export interface StudioConfig {
  brand_id: string;
  vip_limite: number;
  msg_aniversario: string;
  msg_confirmacao: string;
  dizimo_percentual: number;
  fuso_horario: string;
  moeda: string;
  vitrine: VitrineConfig;
  horarios: HorariosConfig;
  /** WhatsApp (só dígitos, com 55) que recebe o aviso de novo agendamento; null = telefone do Kit da marca. */
  whatsapp_notificacao: string | null;
}

export const VITRINE_TEMAS = ["grafite-rosa", "noir-dourado", "vinho-rose"] as const;
export type VitrineTema = (typeof VITRINE_TEMAS)[number];

export interface VitrineConfig {
  topo_titulo: string;
  topo_texto: string;
  rodape: string;
  /** Caminho de uma foto do estúdio (/images/studio/...) ou URL pública enviada pelo painel. */
  foto: string;
  tema: VitrineTema;
}

export interface HorariosConfig {
  /** 0 = domingo … 6 = sábado. */
  dias: number[];
  inicio: string; // "09:00"
  fim: string;
  almoco_inicio: string | null;
  almoco_fim: string | null;
  antecedencia_min_horas: number;
  intervalo_min: number;
  janela_dias: number;
  /**
   * Horário próprio de alguns dias (0 = domingo … 6 = sábado), ex.: sábado 09:00–14:00. Dia sem
   * entrada usa o horário padrão. Com horários por dia, inicio/fim acima são o "envelope"
   * (menor abertura e maior fechamento), que é o que o banco revalida ao reservar.
   */
  porDia?: Partial<Record<number, { inicio: string; fim: string }>>;
  /** Horário padrão escolhido no painel (quando há horários por dia, inicio/fim viram o envelope). */
  padrao?: { inicio: string; fim: string };
}

export interface Cliente {
  id: string;
  nome: string;
  telefone: string | null;
  whatsapp: string | null;
  data_nascimento: string | null;
  observacoes: string;
  /** Alergias/sensibilidades (destacadas antes do atendimento). */
  alergias: string;
  arquivado_em: string | null;
  created_at: string;
}

/** Linha da visão clientes_resumo. */
export interface ClienteResumo extends Cliente {
  total_gasto: number;
  qtd_atendimentos: number;
  ultimo_atendimento: string | null;
  aniversario_no_mes: boolean;
  vip: boolean;
}

export interface ItemCatalogo {
  id: string;
  tipo: CatalogoTipo;
  nome: string;
  preco: number;
  custo: number;
  duracao_min: number | null;
  estoque: number | null;
  mensagem_marketing: string | null;
  /** Foto do procedimento/curso na vitrine. */
  imagem_url: string | null;
  /** O que é feito (aparece na vitrine). */
  descricao: string;
  /** Fotos extras da galeria (além da capa), na ordem escolhida. */
  fotos_galeria: string[];
  /** false = valor sob consulta na vitrine. */
  exibir_valor: boolean;
  ativo: boolean;
  /** Campanhas: serviços do combo. */
  itens?: string[];
}

export interface Agendamento {
  id: string;
  cliente_id: string;
  servico_id: string | null;
  inicio: string;
  duracao_min: number;
  valor: number;
  status: AgendamentoStatus;
  observacoes: string;
  /** Alergias informadas no agendamento (vitrine). */
  alergias: string;
  origem: "painel" | "vitrine";
  notificado_em: string | null;
  notificacao_erro: string | null;
  /** Estado real do aviso à dona (webhook statuses); null em linhas anteriores ao rastreio. */
  notificacao_status?: "aceito" | "entregue" | "lido" | "falhou" | null;
  concluido_em: string | null;
  cliente: { id: string; nome: string; telefone: string | null; whatsapp: string | null; alergias: string } | null;
  servico: { id: string; nome: string; tipo: CatalogoTipo } | null;
}

export interface Lancamento {
  id: string;
  tipo: LancamentoTipo;
  categoria: string;
  descricao: string;
  valor: number;
  custo: number;
  data: string;
  cliente_id: string | null;
  servico_id: string | null;
  agendamento_id: string | null;
  cliente: { nome: string } | null;
}

export interface FinanceiroResumo {
  receitas: number;
  custos_material: number;
  despesas: number;
  lucro: number;
}

export interface DespesaPessoal {
  id: string;
  descricao: string;
  valor: number;
  categoria: DespesaPessoalCategoria;
  data: string;
  meta_deposito_id: string | null;
}

export interface MetaSaldo {
  id: string;
  nome: string;
  objetivo: number;
  icone: string;
  guardado: number;
  progresso: number;
  concluida_em: string | null;
}
