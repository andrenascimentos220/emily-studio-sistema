import "server-only";
import { sendNotification } from "web-push";
import { studioDb } from "@/lib/data/studio/db";
import {
  avisoNovoAgendamento,
  chavesVapid,
  enviarParaInscricoes,
  type AvisoPush,
  type DadosNovoAgendamento,
  type InscricaoPush,
  type ResultadoPush,
} from "@/lib/push/nucleo";

// Web Push do painel no servidor: inscrições por estúdio (brand_id vem SEMPRE da sessão ou do
// resolvedor público, nunca do navegador) e envio isolado — nada aqui lança para quem chama.

const TABELA = "push_subscriptions";
const LOG = "[push]";

export interface NovaInscricao extends InscricaoPush {
  userAgent?: string | null;
}

/** Grava (ou atualiza) o aparelho inscrito. O mesmo endpoint troca de estúdio se relogar em outro. */
export async function salvarInscricao(brandId: string, s: NovaInscricao): Promise<void> {
  const { error } = await studioDb()
    .from(TABELA)
    .upsert(
      { brand_id: brandId, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, user_agent: s.userAgent?.slice(0, 300) ?? null },
      { onConflict: "endpoint" },
    );
  if (error) throw new Error(`Não consegui salvar a inscrição: ${error.message}`);
}

/** Remove o aparelho, só se for deste estúdio. */
export async function removerInscricao(brandId: string, endpoint: string): Promise<void> {
  const { error } = await studioDb().from(TABELA).delete().eq("brand_id", brandId).eq("endpoint", endpoint);
  if (error) throw new Error(`Não consegui cancelar a inscrição: ${error.message}`);
}

/** Envia um aviso para todos os aparelhos do estúdio. Nunca lança. */
export async function enviarPushParaEstudio(brandId: string, aviso: AvisoPush): Promise<ResultadoPush> {
  const chaves = chavesVapid();
  if (!chaves) return { enviados: 0, removidos: 0, falhas: 0, pulado: "sem-chaves" };
  try {
    const { data, error } = await studioDb().from(TABELA).select("endpoint, p256dh, auth").eq("brand_id", brandId);
    if (error) throw new Error(error.message);
    return await enviarParaInscricoes((data ?? []) as InscricaoPush[], aviso, chaves, {
      enviar: (sub, payload, opts) => sendNotification(sub, payload, { ...opts, timeout: 10_000 }),
      remover: async (endpoints) => {
        const { error: e } = await studioDb().from(TABELA).delete().eq("brand_id", brandId).in("endpoint", endpoints);
        if (e) throw new Error(e.message);
      },
      marcarUso: async (endpoints) => {
        await studioDb().from(TABELA).update({ last_used_at: new Date().toISOString() }).eq("brand_id", brandId).in("endpoint", endpoints);
      },
    });
  } catch (e) {
    console.error(`${LOG} falha ao enviar para o estúdio:`, e instanceof Error ? e.message : e);
    return { enviados: 0, removidos: 0, falhas: 1 };
  }
}

/** Aviso de novo agendamento pela vitrine. Nunca lança. */
export async function avisarNovoAgendamentoPorPush(brandId: string, dados: DadosNovoAgendamento): Promise<ResultadoPush> {
  const r = await enviarPushParaEstudio(brandId, avisoNovoAgendamento(dados));
  if (r.pulado !== "sem-chaves") console.log(`${LOG} novo agendamento: ${r.enviados} enviado(s), ${r.removidos} expirado(s) removido(s), ${r.falhas} falha(s)`);
  return r;
}
