import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Cake, CalendarDays, Crown, ImageIcon, TrendingUp, Wallet } from "lucide-react";
import { AvisosPush } from "@/components/studio/avisos-push";
import { Badge, EmptyState, PageHeader, PageSkeleton, Panel, StatCard } from "@/components/studio/page-parts";
import { getStudioConfig } from "@/lib/data/studio/config";
import { resumoDoDia } from "@/lib/data/studio/resumo";
import { formatAniversario, formatBRL, formatDiaLongo, formatHora, nomeDoMes } from "@/lib/studio/format";
import { linkWhatsApp, preencherMensagem } from "@/lib/studio/whatsapp";

export const metadata: Metadata = { title: "Resumo · Painel do estúdio" };

const STATUS_TOM = { concluido: "success", cancelado: "danger", faltou: "warning", agendado: "default", confirmado: "primary" } as const;
const STATUS_NOME = { concluido: "Concluído", cancelado: "Cancelado", faltou: "Faltou", agendado: "Agendado", confirmado: "Confirmado" } as const;

export default function ResumoPage() {
  return (
    <div className="toque flex flex-col gap-8">
      <PageHeader eyebrow="Painel" title="Resumo do dia" description="O que importa hoje no estúdio, num olhar." />
      <AvisosPush />
      <Suspense fallback={<PageSkeleton linhas={5} />}>
        <Resumo />
      </Suspense>
    </div>
  );
}

async function Resumo() {
  // Dados privados e "hoje" são de cada requisição (Cache Components: nada pré-renderizado).
  await connection();
  const [{ hoje, agenda, aniversariantes, financeiro, posts }, config] = await Promise.all([resumoDoDia(), getStudioConfig()]);
  const ativos = agenda.filter((a) => a.status !== "cancelado");
  const previsto = ativos.reduce((s, a) => s + a.valor, 0);
  const concluidos = agenda.filter((a) => a.status === "concluido").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={<CalendarDays />} label="Atendimentos hoje" value={String(ativos.length)} hint={`${concluidos} concluído(s) · previsto ${formatBRL(previsto)}`} />
        <StatCard icon={<Wallet />} label={`Receita · ${nomeDoMes(hoje)}`} value={formatBRL(financeiro.receitas)} />
        <StatCard icon={<TrendingUp />} label="Lucro real do mês" value={formatBRL(financeiro.lucro)} tone="highlight" hint="Receitas − custos de material − despesas" />
        <StatCard icon={<Cake />} label="Aniversariantes" value={String(aniversariantes.length)} hint="neste mês" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel
          title={`Agenda · ${formatDiaLongo(hoje)}`}
          icon={<CalendarDays />}
          action={
            <Link href="/dashboard/agenda" className="flex items-center gap-1 text-xs text-primary hover:underline">
              Abrir agenda <ArrowRight className="size-3" />
            </Link>
          }
        >
          {agenda.length === 0 ? (
            <EmptyState icon={<CalendarDays />} title="Dia livre" description="Nenhum atendimento marcado para hoje." />
          ) : (
            <ul className="flex flex-col gap-2">
              {agenda.map((a) => (
                <li key={a.id} className="flex items-center gap-4 rounded-xl border bg-background/40 p-3">
                  <span className="w-14 shrink-0 text-center font-heading text-lg font-semibold tabular-nums">{formatHora(a.inicio)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{a.cliente?.nome ?? "Cliente removida"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {a.servico?.nome ?? "Serviço"} · {formatBRL(a.valor)}
                    </p>
                  </div>
                  <Badge tone={STATUS_TOM[a.status]}>{STATUS_NOME[a.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Aniversariantes do mês" icon={<Cake />}>
            {aniversariantes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma cliente faz aniversário neste mês.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {aniversariantes.slice(0, 8).map((c) => {
                  const link = linkWhatsApp(c.telefone, preencherMensagem(config.msg_aniversario, { nome: c.nome }));
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border bg-background/40 px-3 py-2">
                      <Link href={`/dashboard/clientes/${c.id}`} className="min-w-0 hover:text-primary">
                        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                          {c.nome} {c.vip && <Crown className="size-3.5 shrink-0 text-amber-300" aria-label="VIP" />}
                        </p>
                        <p className="text-xs text-muted-foreground">{c.data_nascimento ? formatAniversario(c.data_nascimento) : ""}</p>
                      </Link>
                      {link && (
                        <a href={link} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg border px-2.5 py-1 text-xs text-emerald-300 transition hover:bg-emerald-400/10">
                          Parabenizar
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Posts aguardando aprovação"
            icon={<ImageIcon />}
            action={<span className="text-xs text-muted-foreground">via WhatsApp</span>}
          >
            {posts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma arte esperando sua resposta. 🎉</p>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {posts.map((p) => (
                  <li key={p.id} className="flex flex-col gap-1">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- arte já otimizada (JPEG no Storage)
                      <img src={p.image_url} alt={p.texto_destaque} className="aspect-square w-full rounded-lg border object-cover" />
                    ) : (
                      <div className="aspect-square w-full rounded-lg border bg-muted" />
                    )}
                    <span className="line-clamp-2 text-[11px] text-muted-foreground">{p.texto_destaque}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
