import "server-only";
import { bloqueiosEntre, comoOcupados } from "@/lib/agenda/bloqueios";
import { contexto } from "@/lib/agenda/bot";
import { studioDb } from "@/lib/data/studio/db";
import { horariosParaArte, LIMITES, montarGrade, type DiaDaGrade } from "@/lib/flow/agenda-aberta/grade";
import type { PedidoAgendaAberta } from "@/lib/flow/agenda-aberta/pedido";
import { intervaloDoDia, somarDias } from "@/lib/studio/format";
import { horariosLivres, proximosDias } from "@/lib/studio/horarios";

// Horários livres REAIS para a arte de Agenda Aberta, com a MESMA regra da agenda do bot e da
// vitrine: expediente (inclusive o horário próprio do dia), almoço, antecedência, janela,
// agendamentos ativos (agendado/confirmado) e bloqueios. Só leitura: nada aqui altera a agenda.

const ATIVOS = ["agendado", "confirmado"];
/** Quantos dias abertos olhar para "os próximos dias" (a arte mostra até 5 COM vaga: montarGrade corta). */
const DIAS_ABERTOS = 7;

export interface LivresParaArte {
  brandId: string;
  duracaoMin: number;
  dias: DiaDaGrade[];
}

/** Menor duração entre os serviços ativos (mínimo 30, máximo 60 min) — como a agenda do bot. */
async function duracaoBase(brandId: string): Promise<number> {
  const { data } = await studioDb().from("servicos").select("duracao_min").eq("brand_id", brandId).eq("ativo", true).in("tipo", ["servico", "campanha"]);
  const duracoes = (data ?? []).map((s) => Number(s.duracao_min) || 60);
  return Math.max(30, Math.min(...duracoes, 60));
}

/** Livres de vários dias com 2 consultas (agendamentos + bloqueios do período inteiro). */
export async function livresParaArte(pedido: PedidoAgendaAberta, agora = new Date()): Promise<LivresParaArte | null> {
  const c = await contexto();
  if (!c) return null;
  const cfg = c.cfg.horarios;
  const candidatos =
    pedido.periodo.tipo === "dia"
      ? [pedido.periodo.dia]
      : proximosDias(cfg, pedido.periodo.inicio).filter((d) => d.aberto).slice(0, DIAS_ABERTOS).map((d) => d.dia);
  if (!candidatos.length) return { brandId: c.brandId, duracaoMin: 60, dias: [] };

  const de = intervaloDoDia(somarDias(candidatos[0], -1)).de;
  const ate = intervaloDoDia(candidatos.at(-1)!).ate;
  const [duracao, ags, bloqueios] = await Promise.all([
    duracaoBase(c.brandId),
    studioDb().from("agendamentos").select("inicio, duracao_min").eq("brand_id", c.brandId).in("status", ATIVOS).gte("inicio", de).lt("inicio", ate),
    bloqueiosEntre(c.brandId, de, ate),
  ]);
  if (ags.error) throw new Error(`agenda aberta: ${ags.error.message}`);
  const ocupados = [
    ...(ags.data ?? []).map((a) => ({ inicio: String(a.inicio), duracao_min: Number(a.duracao_min) || 60 })),
    ...comoOcupados(bloqueios),
  ];
  const lim = LIMITES[pedido.formato];
  const dias = candidatos.map((dia) => ({
    dia,
    horarios: horariosParaArte(horariosLivres({ dia, duracaoMin: duracao, cfg, ocupados, agora }), duracao, lim.umDia),
  }));
  return { brandId: c.brandId, duracaoMin: duracao, dias: montarGrade(dias, pedido.formato) };
}
