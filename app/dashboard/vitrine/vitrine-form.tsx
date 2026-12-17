"use client";

import { useState } from "react";
import { BellRing, BookHeart, CalendarClock, Check, Copy, ExternalLink, Image as ImageIcon, Loader2, Palette, Plus, Save, Trash2, Type } from "lucide-react";
import { salvarVitrineAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { FotoUpload } from "@/components/studio/foto-upload";
import { Panel } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, Textarea } from "@/components/ui/textarea";
import { horariosLivres, NOMES_DIAS, SIGLAS_DIAS } from "@/lib/studio/horarios";
import { TEMA_INFO } from "@/lib/studio/temas";
import { VITRINE_TEMAS, type StudioConfig } from "@/lib/studio/types";
import type { LandingInput } from "@/lib/validations/studio";
import { FotoSobre, type FotoDoEstudio } from "./foto-sobre";
import { cn } from "@/lib/utils";


const FOTOS_LOCAIS = [
  { src: "/images/studio/emily-retrato.jpeg", rotulo: "Retrato" },
  { src: "/images/studio/emily-pinceis.jpg", rotulo: "Pincéis" },
  { src: "/images/studio/emily-tablet.jpg", rotulo: "Tablet" },
];

type PorDia = Record<number, { inicio: string; fim: string }>;

export function VitrineForm({
  cfg,
  linkVitrine,
  enderecoKit,
  landing,
  recortadas = [],
  fotosEstudio = [],
  marca = { nome: "", nicho: "" },
}: {
  cfg: StudioConfig;
  linkVitrine: string;
  enderecoKit: string;
  landing: LandingInput;
  /** Fotos recortadas (sem fundo) de "Fotos do estúdio" para o hero editorial. */
  recortadas?: { src: string; rotulo: string; selo: string }[];
  /** Fotos do estúdio (inclusive recortadas) para a foto do bloco "Conheça sua Lash". */
  fotosEstudio?: FotoDoEstudio[];
  /** Nome e nicho do Kit da marca (o que o topo mostra quando os textos ficam em branco). */
  marca?: { nome: string; nicho: string };
}) {
  const acao = useStudioAction();
  const [salvo, setSalvo] = useState(false);
  const padrao = cfg.horarios.padrao ?? { inicio: cfg.horarios.inicio, fim: cfg.horarios.fim };
  const [f, setF] = useState({
    topo_titulo: cfg.vitrine.topo_titulo,
    topo_texto: cfg.vitrine.topo_texto,
    rodape: cfg.vitrine.rodape,
    foto: cfg.vitrine.foto,
    tema: cfg.vitrine.tema,
    dias: cfg.horarios.dias,
    inicio: padrao.inicio,
    fim: padrao.fim,
    por_dia: { ...(cfg.horarios.porDia ?? {}) } as PorDia,
    almoco: Boolean(cfg.horarios.almoco_inicio),
    almoco_inicio: cfg.horarios.almoco_inicio ?? "12:00",
    almoco_fim: cfg.horarios.almoco_fim ?? "13:00",
    antecedencia_min_horas: String(cfg.horarios.antecedencia_min_horas),
    intervalo_min: String(cfg.horarios.intervalo_min),
    janela_dias: String(cfg.horarios.janela_dias),
    whatsapp_notificacao: cfg.whatsapp_notificacao ?? "",
    landing: { frase: landing.frase, historia: landing.historia, diferenciais: [0, 1, 2].map((i) => landing.diferenciais[i] ?? ""), faq: landing.faq.map((q) => ({ ...q })), tituloSobre: landing.tituloSobre, destaqueExperiencia: landing.destaqueExperiencia, fotoSobre: landing.fotoSobre, subtituloTopo: landing.subtituloTopo, depoimento: landing.depoimento },
  });
  const set = (p: Partial<typeof f>) => {
    setF({ ...f, ...p });
    setSalvo(false);
  };
  // "Alterações não salvas": compara com o que está gravado (atualiza a cada salvamento).
  const [base, setBase] = useState(() => JSON.stringify(f));
  const naoSalvo = JSON.stringify(f) !== base;
  const [porDiaAberto, setPorDiaAberto] = useState(Object.keys(f.por_dia).length > 0);
  const horarioDoDia = (d: number) => f.por_dia[d] ?? { inicio: f.inicio, fim: f.fim };
  const setHorarioDoDia = (d: number, p: Partial<{ inicio: string; fim: string }>) => set({ por_dia: { ...f.por_dia, [d]: { ...horarioDoDia(d), ...p } } });

  // Prévia: horários de um procedimento de 1h numa terça qualquer, com a configuração atual.
  const previa = horariosLivres({
    dia: "2030-01-08",
    duracaoMin: 60,
    cfg: {
      dias: [2],
      inicio: f.inicio,
      fim: f.fim,
      almoco_inicio: f.almoco ? f.almoco_inicio : null,
      almoco_fim: f.almoco ? f.almoco_fim : null,
      antecedencia_min_horas: 0,
      intervalo_min: Number(f.intervalo_min) || 30,
      janela_dias: 99999,
    },
    ocupados: [],
    agora: new Date("2030-01-01T00:00:00-03:00"),
  });

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        // Só vão os dias de atendimento com horário próprio (os iguais ao padrão o servidor descarta).
        const por_dia = porDiaAberto ? Object.fromEntries(Object.entries(f.por_dia).filter(([d]) => f.dias.includes(Number(d)))) : {};
        const enviado = JSON.stringify(f);
        acao.run(() => salvarVitrineAction({ ...f, por_dia }), () => {
          setSalvo(true);
          setBase(enviado);
        }, "Vitrine e horários salvos.");
      }}
    >
      <LinkDaVitrine link={linkVitrine} naoSalvo={naoSalvo} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Panel title="Textos da vitrine" icon={<Type />}>
          <Field>
            <FieldLabel htmlFor="topo">Selo acima do título</FieldLabel>
            <Input id="topo" required maxLength={80} value={f.topo_titulo} onChange={(e) => set({ topo_titulo: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="titulo-topo">Título principal (opcional)</FieldLabel>
            <Input id="titulo-topo" maxLength={90} value={f.landing.frase} onChange={(e) => set({ landing: { ...f.landing, frase: e.target.value } })} placeholder={marca.nome || "Nome do estúdio"} />
            <FieldDescription>Em branco, mostra o nome do estúdio. Use *asteriscos* no trecho em itálico rosa (ex.: Realce o seu olhar com *naturalidade*).</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="subtitulo-topo">Subtítulo em itálico rosa (opcional)</FieldLabel>
            <Input id="subtitulo-topo" maxLength={80} value={f.landing.subtituloTopo} onChange={(e) => set({ landing: { ...f.landing, subtituloTopo: e.target.value } })} placeholder={marca.nicho || "Ex.: Lash designer e estética de beleza"} />
            <FieldDescription>Em branco (e sem título próprio), mostra o nicho do Kit da marca.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="topotexto">Bio do topo</FieldLabel>
            <Textarea id="topotexto" rows={3} maxLength={600} value={f.topo_texto} onChange={(e) => set({ topo_texto: e.target.value })} placeholder="Ex.: Especialista em extensão de cílios e design de sobrancelhas, com atendimento personalizado." />
          </Field>
          <Field>
            <FieldLabel htmlFor="rodape">Rodapé / endereço</FieldLabel>
            <Textarea id="rodape" rows={2} maxLength={600} value={f.rodape} onChange={(e) => set({ rodape: e.target.value })} placeholder={enderecoKit || "Ex.: Rua…, Centro · Estacionamento na porta"} />
            {!f.rodape.trim() && enderecoKit ? (
              <FieldDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                Em branco, a vitrine mostra o endereço do Kit da marca: <strong className="font-medium text-foreground">{enderecoKit}</strong>
                <button type="button" onClick={() => set({ rodape: enderecoKit })} className="text-primary underline-offset-2 hover:underline">
                  Usar e editar
                </button>
              </FieldDescription>
            ) : (
              <FieldDescription>Endereço, referências e avisos (ex.: política de atraso).</FieldDescription>
            )}
          </Field>
        </Panel>

        <HistoriaPanel valor={f.landing} onChange={(landing) => set({ landing })} fotos={fotosEstudio} fotoTopo={f.foto} />

        <Panel title="Foto de destaque" icon={<ImageIcon />}>
          <FotoUpload valor={f.foto} onChange={(foto) => set({ foto })} tipo="destaque" opcoesLocais={[...recortadas, ...FOTOS_LOCAIS]} permitirRemover={false} proporcao="aspect-[4/5] max-w-xs" />
          <FieldDescription>
            {recortadas.length
              ? "Escolha uma foto recortada (sem fundo) para o destaque editorial: você integrada ao fundo da vitrine, com uma luz suave atrás."
              : "Dica: em Marca e posts → Fotos do estúdio, use “Recortar fundo” numa foto sua para ganhar o destaque editorial na vitrine."}
          </FieldDescription>
        </Panel>

        <Panel title="Tema da vitrine" icon={<Palette />}>
          <div className="grid gap-2 sm:grid-cols-3">
            {VITRINE_TEMAS.map((t) => {
              const info = TEMA_INFO[t];
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={f.tema === t}
                  onClick={() => set({ tema: t })}
                  className={cn("flex flex-col gap-2 rounded-xl border p-3 text-left transition", f.tema === t ? "border-primary ring-2 ring-primary/30" : "hover:border-foreground/30")}
                >
                  <span className="flex h-12 items-end gap-1.5 rounded-lg p-2" style={{ backgroundColor: info.fundo }}>
                    <span className="h-6 flex-1 rounded" style={{ backgroundColor: info.card }} />
                    <span className="size-6 rounded-full" style={{ backgroundColor: info.destaque }} />
                  </span>
                  <span className="flex items-center justify-between text-sm font-medium">
                    {info.nome} {f.tema === t && <Check className="size-4 text-primary" />}
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel title="Aviso de novo agendamento" icon={<BellRing />}>
          <Field>
            <FieldLabel htmlFor="wa">WhatsApp que recebe o aviso</FieldLabel>
            <Input id="wa" inputMode="tel" placeholder="Em branco = telefone de contato do Kit da marca" value={f.whatsapp_notificacao} onChange={(e) => set({ whatsapp_notificacao: e.target.value })} />
            <FieldDescription>
              Cada agendamento feito na vitrine chega aqui com cliente, procedimento, valor, data, horário e alergias. Use o número da Emily, nunca o do bot.
            </FieldDescription>
          </Field>
        </Panel>
      </div>

      <Panel title="Dias e horários de atendimento" icon={<CalendarClock />}>
        <Field>
          <FieldLabel>Dias de atendimento</FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {SIGLAS_DIAS.map((sigla, d) => {
              const on = f.dias.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={NOMES_DIAS[d]}
                  onClick={() => set({ dias: on ? f.dias.filter((x) => x !== d) : [...f.dias, d].sort() })}
                  className={cn("h-10 w-14 rounded-xl border text-sm font-medium transition", on ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
                >
                  {sigla}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="ini">{porDiaAberto ? "Padrão: abre às" : "Abre às"}</FieldLabel>
            <Input id="ini" type="time" required value={f.inicio} onChange={(e) => set({ inicio: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="fim">Fecha às</FieldLabel>
            <Input id="fim" type="time" required value={f.fim} onChange={(e) => set({ fim: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="ai">Almoço de</FieldLabel>
            <Input id="ai" type="time" disabled={!f.almoco} value={f.almoco_inicio} onChange={(e) => set({ almoco_inicio: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="af">até</FieldLabel>
            <Input id="af" type="time" disabled={!f.almoco} value={f.almoco_fim} onChange={(e) => set({ almoco_fim: e.target.value })} />
          </Field>
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={f.almoco} onChange={(e) => set({ almoco: e.target.checked })} className="size-4 accent-primary" />
          Bloquear intervalo de almoço
        </label>
        <div className="flex flex-col gap-3 rounded-xl border p-3">
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={porDiaAberto}
              onChange={(e) => {
                setPorDiaAberto(e.target.checked);
                if (!e.target.checked) set({ por_dia: {} });
              }}
              className="size-4 accent-primary"
            />
            Horário diferente em alguns dias (ex.: sábado até 14:00)
          </label>
          {porDiaAberto && (
            <>
              <ul className="flex flex-col gap-2" aria-label="Horário de cada dia">
                {[...f.dias].sort().map((d) => {
                  const h = horarioDoDia(d);
                  const proprio = Boolean(f.por_dia[d]) && (h.inicio !== f.inicio || h.fim !== f.fim);
                  return (
                    <li key={d} className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-2 sm:grid-cols-[6rem_9rem_9rem_1fr]">
                      <span className={cn("text-sm font-medium", proprio ? "text-primary" : "text-muted-foreground")}>{NOMES_DIAS[d].slice(0, 3)}</span>
                      <Input type="time" aria-label={`${NOMES_DIAS[d]}: abre às`} value={h.inicio} onChange={(e) => setHorarioDoDia(d, { inicio: e.target.value })} />
                      <Input type="time" aria-label={`${NOMES_DIAS[d]}: fecha às`} value={h.fim} onChange={(e) => setHorarioDoDia(d, { fim: e.target.value })} />
                      <span className="col-span-3 text-xs text-muted-foreground sm:col-span-1">{proprio ? "Horário próprio" : "Igual ao padrão"}</span>
                    </li>
                  );
                })}
              </ul>
              <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => set({ por_dia: {} })}>
                Aplicar o horário padrão a todos os dias
              </Button>
            </>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="ant">Antecedência mínima</FieldLabel>
            <NativeSelect id="ant" value={f.antecedencia_min_horas} onChange={(e) => set({ antecedencia_min_horas: e.target.value })}>
              {[0, 1, 2, 3, 4, 6, 12, 24, 48].map((h) => (
                <option key={h} value={h}>
                  {h === 0 ? "Sem antecedência" : h < 24 ? `${h} hora(s)` : `${h / 24} dia(s)`}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="int">Horários a cada</FieldLabel>
            <NativeSelect id="int" value={f.intervalo_min} onChange={(e) => set({ intervalo_min: e.target.value })}>
              {[15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m} minutos
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="jan">Agenda aberta por</FieldLabel>
            <NativeSelect id="jan" value={f.janela_dias} onChange={(e) => set({ janela_dias: e.target.value })}>
              {[7, 14, 21, 30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} dias
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <div className="rounded-xl border bg-background/40 p-3">
          <p className="text-xs text-muted-foreground">Prévia (procedimento de 1h, dia livre):</p>
          <p className="mt-1 flex flex-wrap gap-1.5 text-sm">
            {previa.length ? previa.map((h) => <span key={h} className="rounded-md bg-muted px-2 py-0.5 tabular-nums">{h}</span>) : <span className="text-destructive">Nenhum horário: revise abertura, fechamento e almoço.</span>}
          </p>
        </div>
      </Panel>

      <div className="z-10 md:sticky md:bottom-4 flex flex-col gap-3 rounded-2xl border bg-background/90 p-4 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-5 text-sm">
          {acao.erro ? (
            <FormError msg={acao.erro} />
          ) : naoSalvo ? (
            <span className="flex items-center gap-2 font-medium text-amber-300">
              <span aria-hidden className="size-2 rounded-full bg-amber-300" /> Alterações não salvas — a vitrine só muda depois de salvar.
            </span>
          ) : (
            <span className={salvo ? "text-emerald-300" : "text-muted-foreground"}>{salvo ? "Vitrine e horários salvos: a vitrine já está atualizada." : "Tudo salvo. Alterações aparecem na vitrine assim que salvar."}</span>
          )}
        </div>
        <Button type="submit" size="lg" className="gap-2" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Salvar vitrine e horários
        </Button>
      </div>
    </form>
  );
}

/** Link público da vitrine: abrir e copiar em 1 toque (avisa quando há alterações não salvas). */
function LinkDaVitrine({ link, naoSalvo }: { link: string; naoSalvo: boolean }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Navegador sem permissão de área de transferência: seleciona um campo temporário.
      const t = document.createElement("textarea");
      t.value = link;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2200);
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Link da vitrine</p>
        <p className="truncate font-mono text-sm" title={link}>{link}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="lg" className="gap-1.5" onClick={copiar} aria-live="polite">
          {copiado ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />} {copiado ? "Link copiado!" : "Copiar link"}
        </Button>
        <a
          href="/studio"
          target="_blank"
          rel="noopener"
          title={naoSalvo ? "Há alterações não salvas: a vitrine ainda mostra a versão anterior" : undefined}
          className={buttonVariants({ variant: "outline", size: "lg", className: cn("gap-1.5", naoSalvo && "border-amber-300/60") })}
        >
          <ExternalLink className="size-4" /> Ver vitrine
          {naoSalvo && <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">não salvo</span>}
        </a>
      </div>
    </div>
  );
}

const DIFERENCIAIS_SUGERIDOS = ["Atendimento individual e com hora marcada", "Materiais de qualidade e biossegurança", "Resultado natural e personalizado"];
const FAQ_SUGERIDAS = [
  { pergunta: "Como faço para agendar?", resposta: "Escolha o procedimento aqui na vitrine, toque em Agendar e escolha o dia e o horário livres. A confirmação sai na hora." },
  { pergunta: "Posso remarcar ou cancelar?", resposta: "Pode sim: fale com o estúdio pelo WhatsApp com antecedência para escolher outro horário." },
  { pergunta: "Quais são as formas de pagamento?", resposta: "" },
];

/** "História e apresentação (Me conheça)": frase do topo, história, 3 diferenciais e FAQ (tudo opcional). */
function HistoriaPanel({ valor, onChange, fotos, fotoTopo }: { valor: LandingInput; onChange: (v: LandingInput) => void; fotos: FotoDoEstudio[]; fotoTopo: string }) {
  const set = (p: Partial<LandingInput>) => onChange({ ...valor, ...p });
  const faqLivres = FAQ_SUGERIDAS.filter((s) => !valor.faq.some((q) => q.pergunta === s.pergunta));
  return (
    <Panel title="História e apresentação · Conheça sua Lash" icon={<BookHeart />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="titulo-sobre">Título da seção (opcional)</FieldLabel>
          <Input id="titulo-sobre" maxLength={60} value={valor.tituloSobre} onChange={(e) => set({ tituloSobre: e.target.value })} placeholder="Conheça sua *Lash*" />
        </Field>
        <Field>
          <FieldLabel htmlFor="destaque-exp">Destaque de experiência (opcional)</FieldLabel>
          <Input id="destaque-exp" maxLength={40} value={valor.destaqueExperiencia} onChange={(e) => set({ destaqueExperiencia: e.target.value })} placeholder="5+ anos de experiência" />
        </Field>
      </div>
      <Field>
        <FieldLabel>Foto desta seção</FieldLabel>
        <FotoSobre valor={valor.fotoSobre} onChange={(fotoSobre) => set({ fotoSobre })} fotos={fotos} fotoTopo={fotoTopo} />
      </Field>
      <Field>
        <FieldLabel htmlFor="historia">Sua história (opcional)</FieldLabel>
        <Textarea id="historia" rows={4} maxLength={700} value={valor.historia} onChange={(e) => set({ historia: e.target.value })} placeholder="De 2 a 5 linhas: como começou, sua especialidade e o que você ensina nas formações." />
        <FieldDescription>Em branco, a seção &ldquo;Conheça sua Lash&rdquo; não aparece. Ela fica no fim da vitrine, antes do convite para agendar.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="depoimento">Frase / depoimento pessoal (opcional)</FieldLabel>
        <Textarea id="depoimento" rows={2} maxLength={300} value={valor.depoimento} onChange={(e) => set({ depoimento: e.target.value })} placeholder="Ex.: Cada olhar que eu realço é uma história de autoestima." />
        <FieldDescription>Aparece em itálico, com filete rosa, no bloco final.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>3 diferenciais (opcional)</FieldLabel>
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Input
              key={i}
              aria-label={`Diferencial ${i + 1}`}
              maxLength={60}
              value={valor.diferenciais[i] ?? ""}
              placeholder={DIFERENCIAIS_SUGERIDOS[i]}
              onChange={(e) => set({ diferenciais: [0, 1, 2].map((j) => (j === i ? e.target.value : (valor.diferenciais[j] ?? ""))) })}
            />
          ))}
        </div>
        {valor.diferenciais.every((d) => !d.trim()) && (
          <button type="button" className="w-fit text-xs text-primary underline-offset-2 hover:underline" onClick={() => set({ diferenciais: [...DIFERENCIAIS_SUGERIDOS] })}>
            Usar sugestões (você edita depois)
          </button>
        )}
      </Field>
      <Field>
        <FieldLabel>Dúvidas frequentes (opcional · até 5)</FieldLabel>
        <ul className="flex flex-col gap-3">
          {valor.faq.map((q, i) => (
            <li key={i} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex items-center gap-2">
                <Input aria-label={`Pergunta ${i + 1}`} maxLength={120} value={q.pergunta} placeholder="Pergunta" onChange={(e) => set({ faq: valor.faq.map((x, j) => (j === i ? { ...x, pergunta: e.target.value } : x)) })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remover pergunta ${i + 1}`} onClick={() => set({ faq: valor.faq.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <Textarea aria-label={`Resposta ${i + 1}`} rows={2} maxLength={400} value={q.resposta} placeholder="Resposta curta" onChange={(e) => set({ faq: valor.faq.map((x, j) => (j === i ? { ...x, resposta: e.target.value } : x)) })} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-1.5">
          {valor.faq.length < 5 && (
            <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => set({ faq: [...valor.faq, { pergunta: "", resposta: "" }] })}>
              <Plus className="size-3.5" /> Nova pergunta
            </Button>
          )}
          {valor.faq.length < 5 &&
            faqLivres.slice(0, 5 - valor.faq.length).map((s) => (
              <button key={s.pergunta} type="button" onClick={() => set({ faq: [...valor.faq, { ...s }] })} className="flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary">
                <Plus className="size-3" /> {s.pergunta}
              </button>
            ))}
        </div>
        <FieldDescription>Só aparecem na vitrine as perguntas com resposta.</FieldDescription>
      </Field>
    </Panel>
  );
}
