import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { AtSign, BadgeCheck, CalendarDays, ChevronDown, Clock, GraduationCap, MapPin, MessageCircle } from "lucide-react";
import { FOTOS } from "@/components/studio/fotos";
import type { Vitrine, VitrineServico } from "@/lib/data/public/vitrine";
import { formatBRL } from "@/lib/studio/format";
import { TEMA_INFO, temaCssVars } from "@/lib/studio/temas";
import { tonsEditoriais } from "@/lib/studio/vitrine-tons";
import { ehRecortada, fotoDoSobre, secoesDaVitrine, textosDoCartao, trechosDaFrase } from "@/lib/studio/vitrine-texto";
import { AtalhosVitrine } from "./atalhos";
import { CartaoProcedimento, CartaoPromocao } from "./cartao";
import { BotaoDetalhes } from "./detalhes";
import { CTA, duracaoTexto, instaUrl, whatsLink } from "./links";
import { Revelar } from "./revelar";
import { WhatsFlutuante } from "./whats-flutuante";

// Vitrine PÚBLICA como landing page editorial escura (tons de rosa da marca), a partir de uma
// Vitrine já carregada — serve a /studio hoje e rotas por marca (/[slug]) no futuro. Só dados
// públicos (identidade, textos, portfólio, horários) — nada de clientes, agenda ou financeiro.

const LOCAIS: Record<string, (typeof FOTOS)[keyof typeof FOTOS]> = {
  "/images/studio/emily-retrato.jpeg": FOTOS.retrato,
  "/images/studio/emily-pinceis.jpg": FOTOS.pinceis,
  "/images/studio/emily-tablet.jpg": FOTOS.tablet,
};

/** Título editorial com o trecho em itálico rosa. */
function Frase({ frase, className }: { frase: string; className?: string }) {
  return (
    <span className={className}>
      {trechosDaFrase(frase).map((t, i) =>
        t.italico ? (
          <em key={i} className="font-normal italic text-[var(--brand-rosa)]">
            {t.texto}
          </em>
        ) : (
          <span key={i}>{t.texto}</span>
        ),
      )}
    </span>
  );
}

/**
 * Foto recortada (sem fundo) fundida ao cenário: contra-luz rosado suave atrás da silhueta e a
 * cintura dissolvendo em vários pontos no degradê escuro de baixo (sem corte seco, sem moldura).
 * No celular a dissolução começa mais cedo: o texto seguinte sobe sobre ela sem cobrir roupa/mãos.
 */
function FiguraRecortada({
  src,
  alt,
  prioridade = false,
  testid,
  tamanho = "mx-auto h-[328px] w-full max-w-[26rem] min-[380px]:h-[362px] sm:h-[440px] sm:max-w-md md:h-[520px] md:max-w-lg",
  encaixe = "object-contain object-bottom",
}: {
  src: Parameters<typeof Image>[0]["src"];
  alt: string;
  prioridade?: boolean;
  testid?: string;
  /** Caixa da figura até 1023 px (no desktop é sempre 4:5 na coluna). */
  tamanho?: string;
  /** Encaixe da imagem até 1023 px (no desktop é sempre `contain` pela base). */
  encaixe?: string;
}) {
  return (
    <figure className={`relative ${tamanho} lg:mx-auto lg:aspect-[4/5] lg:h-auto lg:w-full lg:max-w-none`} data-testid={testid}>
      {/* Contra-luz: halo rosado atrás de ombros/cabelo + calor no alto da cabeça. */}
      <div aria-hidden className="absolute inset-x-[4%] bottom-[18%] top-[6%] rounded-full bg-[radial-gradient(closest-side,var(--aura),transparent)] blur-2xl" />
      <div aria-hidden className="absolute inset-x-[24%] top-[2%] h-[40%] rounded-full bg-[radial-gradient(closest-side,var(--aura-quente),transparent)] blur-2xl" />
      <Image
        src={src}
        alt={alt}
        fill
        priority={prioridade}
        sizes="(min-width: 1024px) 480px, 90vw"
        className={`${encaixe} lg:object-contain lg:object-bottom [filter:drop-shadow(0_0_28px_var(--aura))_drop-shadow(0_20px_36px_rgba(0,0,0,0.5))] [mask-image:linear-gradient(to_bottom,black_0%,black_62%,rgba(0,0,0,0.86)_71%,rgba(0,0,0,0.5)_81%,rgba(0,0,0,0.18)_90%,transparent_97%)] lg:[mask-image:linear-gradient(to_bottom,black_0%,black_60%,rgba(0,0,0,0.84)_70%,rgba(0,0,0,0.48)_81%,rgba(0,0,0,0.14)_91%,transparent_99%)]`}
      />
    </figure>
  );
}

function Rotulo({ children, centro = false }: { children: React.ReactNode; centro?: boolean }) {
  return (
    <span className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.32em] text-[var(--brand-rosa)]">
      <span aria-hidden className="h-px w-8 bg-[var(--brand-rosa)]/70" />
      {children}
      {/* Selo centralizado (hero no celular/tablet): filete também à direita, simétrico. */}
      {centro && <span aria-hidden className="h-px w-8 bg-[var(--brand-rosa)]/70 lg:hidden" />}
    </span>
  );
}

// Foto do cenário (já desfocada na origem; o next/image entrega em WebP/AVIF no tamanho da tela).
const CENARIO_ESTUDIO = "/images/hero-studio-dark.jpg";

/**
 * CENÁRIO real do estúdio (foto já desfocada de espelhos iluminados) atrás de uma foto recortada,
 * com um leve tingimento na cor da marca (serve para qualquer cliente). Sem enfeites de CSS nem
 * linhas: quem o usa decide os degradês de fusão. `espelhado` inverte o cenário (seção "Sobre").
 */
function Cenario({ className, espelhado = false, opacidade = "opacity-100", prioridade = false }: { className: string; espelhado?: boolean; opacidade?: string; prioridade?: boolean }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute -z-10 overflow-hidden ${className}`}>
      <div className={`absolute inset-0 ${opacidade} ${espelhado ? "scale-x-[-1]" : ""}`}>
        <Image src={CENARIO_ESTUDIO} alt="" fill priority={prioridade} sizes="100vw" className="scale-110 object-cover object-center blur-[2px]" />
      </div>
      <div className="absolute inset-0 bg-[color-mix(in_oklch,var(--brand-malva)_22%,transparent)] mix-blend-soft-light" />
      <div className="absolute inset-0 bg-[color-mix(in_oklch,var(--brand-malva)_10%,transparent)]" />
    </div>
  );
}

/** Divisor único e delicado ──── ✦ ──── entre o título e o texto. */
function Divisor({ className }: { className?: string }) {
  return (
    <span aria-hidden className={`flex items-center gap-3 text-[var(--brand-rosa)] ${className ?? ""}`}>
      <span className="h-px w-12 bg-gradient-to-r from-transparent to-[var(--brand-rosa)]/70" />
      <span className="text-[10px] leading-none">✦</span>
      <span className="h-px w-12 bg-gradient-to-l from-transparent to-[var(--brand-rosa)]/70" />
    </span>
  );
}

export function VitrinePublica({ v }: { v: Vitrine }) {
  // Tema da marca + escuro quente editorial derivado dele (obsidiana/ameixa, nunca cinza-azulado).
  const tema = { ...temaCssVars(v.tema), ...tonsEditoriais(TEMA_INFO[v.tema]).vars } as React.CSSProperties;
  const foto = LOCAIS[v.foto] ?? v.foto;
  const secoes = secoesDaVitrine(v);
  const temCursos = v.cursos.length > 0 || v.cursosKit.length > 0;
  const { landing } = v;
  const local = [v.endereco, v.cidade].filter(Boolean).join(" · ");
  const msgDuvida = "Olá! Vim pela vitrine e tenho uma dúvida. ✨";
  // Foto do bloco "Conheça sua Lash": nunca a mesma do topo.
  const fotoSobre = fotoDoSobre({ escolhida: landing.fotoSobre, hero: v.foto, galeria: v.galeria });
  const sobreRecortada = ehRecortada(fotoSobre, v.recortadas);
  // Subtítulo do topo: o escrito no painel; sem título próprio, o nicho do Kit da marca.
  const subtituloTopo = landing.subtituloTopo || (landing.frase ? "" : v.nicho);
  const temSobre = Boolean(landing.historia || landing.depoimento);

  return (
    <main id="topo" className="theme-studio vitrine-publica relative isolate flex min-h-full flex-1 flex-col overflow-x-clip bg-background text-foreground" style={tema}>
      <AtalhosVitrine secoes={secoes} logoUrl={v.logoUrl} nomeMarca={v.nomeMarca} />
      <h1 className="sr-only">{v.nomeMarca}</h1>

      {/* HERO editorial: capa de revista sobre o CENÁRIO real do estúdio (desfocado, tingido na cor da
          marca). Celular/tablet: foto recortada no alto, o cenário desce numa fusão vertical contínua
          para o fundo e o texto sobe sobre ela (1ª dobra: selo, título, divisor e AGENDAR). Desktop:
          cenário em largura cheia, escuro atrás do texto à esquerda e espelhos acesos à direita.
          --h-foto = altura da foto no celular (cabe a 1ª dobra inteira de 360×800 a 390×844). */}
      <div className="relative isolate bg-background [--h-foto:clamp(320px,calc(100svh-21.5rem),500px)] sm:[--h-foto:560px]">
        <Cenario prioridade className="inset-x-0 -top-14 h-[calc(var(--h-foto)+6rem)] md:-top-20 lg:inset-y-0 lg:-top-20 lg:h-auto" />
        {/* Fusão vertical (celular/tablet): cenário visível no alto, dissolvendo no fundo sem linha. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-14 -z-10 h-[calc(var(--h-foto)+6rem+1px)] bg-gradient-to-b from-transparent from-45% via-background/70 via-[78%] to-background md:-top-20 lg:hidden" />
        {/* Desktop: escuro atrás do texto (esquerda) abrindo para os espelhos atrás da profissional. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-20 bottom-0 -z-10 hidden bg-gradient-to-r from-background from-10% via-background/75 via-45% to-transparent lg:block" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 hidden h-40 bg-gradient-to-b from-transparent via-background/70 to-background lg:block" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-20 -z-10 hidden h-48 bg-gradient-to-b from-background/60 to-transparent lg:block" />
      <section aria-labelledby="hero-titulo" className="mx-auto grid w-full max-w-6xl items-center px-4 pb-16 pt-0 sm:px-6 sm:pb-20 sm:pt-6 lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[1.05fr_0.95fr] lg:content-center lg:gap-14 lg:py-12">
        <Revelar className={`relative z-10 order-2 flex flex-col items-center gap-3.5 text-center sm:gap-6 ${v.fotoRecortada ? "-mt-8 min-[380px]:-mt-12 sm:-mt-20" : "mt-8 sm:mt-10"} lg:order-1 lg:mt-0 lg:items-start lg:gap-7 lg:text-left`}>
          {v.topoTitulo && (
            <span className="[&>span]:tracking-[0.42em]">
              <Rotulo centro>{v.topoTitulo}</Rotulo>
            </span>
          )}
          <p id="hero-titulo" className="font-heading text-[2.6rem] font-semibold leading-[1.04] tracking-tight text-balance [overflow-wrap:anywhere] [text-shadow:0_2px_18px_rgba(11,9,13,0.45)] lg:[text-shadow:none] min-[380px]:text-[2.85rem] sm:text-6xl lg:text-[4.5rem]">
            {landing.frase ? <Frase frase={landing.frase} /> : v.nomeMarca}
            {/* Subtítulo menor SÓ no celular (< 640 px); a partir de sm o tamanho é o de sempre (0.6em). */}
            {subtituloTopo && <em className="mt-3 block text-[0.46em] font-normal italic leading-snug text-[var(--brand-rosa)] sm:mt-2 sm:text-[0.6em] sm:leading-tight">{subtituloTopo}</em>}
          </p>
          <Divisor className="lg:-my-1" />
          {v.topoTexto && <p className="max-lg:order-2 max-w-[34ch] text-base leading-relaxed text-foreground/80 [overflow-wrap:anywhere] sm:max-w-xl sm:text-lg">{v.topoTexto}</p>}
          {/* Faixa única de cidade + horário: cápsula translúcida com filete rosa. No celular, um item
              inteiro por linha (nada partido no meio); a partir de 640 px, 1 linha com divisor "•". */}
          <ul
            className="flex w-full max-w-md flex-col items-center gap-1.5 rounded-[1.75rem] max-lg:order-3 border border-[var(--brand-rosa)]/30 bg-white/[0.03] px-5 py-3 text-xs leading-snug text-foreground/85 backdrop-blur-sm sm:w-fit sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-3 sm:gap-y-1 sm:rounded-full sm:px-6 sm:py-2.5 lg:justify-start"
            aria-label="Endereço e horário"
          >
            {local && (
              <>
                <li className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                  <MapPin className="size-3.5 text-[var(--brand-rosa)]" /> {local}
                </li>
                <li aria-hidden className="hidden text-[var(--brand-rosa)]/70 sm:block">•</li>
              </>
            )}
            {/* Horário: a MESMA fonte do rodapé (horariosLinhas), um grupo de dias por linha no celular. */}
            {v.horariosLinhas.map((h, i) => (
              <Fragment key={h}>
                {i > 0 && <li aria-hidden className="hidden text-[var(--brand-rosa)]/70 sm:block">•</li>}
                <li className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                  {i === 0 && <Clock className="size-3.5 text-[var(--brand-rosa)]" />} {h}
                </li>
              </Fragment>
            ))}
          </ul>
          {/* Celular/tablet: "contents" deixa o AGENDAR subir para logo depois do divisor (1ª dobra). */}
          <div className="contents lg:flex lg:w-auto lg:max-w-none lg:flex-row lg:flex-wrap lg:gap-3">
            <a
              href="#procedimentos"
              className={`flex h-14 w-full max-w-md items-center justify-center gap-2.5 rounded-full px-8 max-lg:order-1 max-lg:mt-1 lg:w-auto text-sm font-semibold uppercase tracking-[0.2em] shadow-[0_18px_40px_-16px_var(--aura)] ring-1 ring-inset ring-white/25 ${CTA} focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--brand-rosa)]/50 lg:h-13`}
            >
              <CalendarDays className="size-4" /> Agendar horário
            </a>
            {/* Segurança no momento do clique (verdadeiro: o modal confirma na hora e só pede nome e
                WhatsApp) + selo de experiência do painel, quando houver. Celular: logo abaixo do botão;
                desktop: linha própria entre o botão e WhatsApp/Instagram. */}
            <p data-testid="hero-confianca" className="-mt-1 flex flex-col items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:flex-row sm:flex-wrap leading-snug text-foreground/75 max-lg:order-1 lg:mt-0 lg:basis-full lg:justify-start">
              {landing.destaqueExperiencia && (
                <>
                  <span className="font-semibold uppercase tracking-[0.18em] text-[var(--brand-rosa)]">{landing.destaqueExperiencia}</span>
                  <span aria-hidden className="hidden text-[var(--brand-rosa)]/60 sm:inline">•</span>
                </>
              )}
              <span className="flex items-center gap-1.5">
                <BadgeCheck aria-hidden className="size-3.5 text-[var(--brand-rosa)]" /> Confirmação na hora
              </span>
            </p>
            <div className="grid w-full max-w-md grid-cols-2 gap-3 max-lg:order-4 lg:flex lg:w-auto">
              <a href={whatsLink(v, msgDuvida)} target="_blank" rel="noopener noreferrer" className="flex h-13 items-center justify-center gap-2 rounded-full border border-[var(--borda-forte)] bg-white/[0.02] px-6 text-sm font-medium transition hover:border-[var(--brand-rosa)] hover:bg-[var(--brand-rosa)]/[0.06]">
                <MessageCircle className="size-4 text-[var(--brand-rosa)]" /> WhatsApp
              </a>
              <a href={instaUrl(v)} target="_blank" rel="noopener noreferrer" className="flex h-13 items-center justify-center gap-2 rounded-full border border-[var(--borda-forte)] bg-white/[0.02] px-6 text-sm font-medium transition hover:border-[var(--brand-rosa)] hover:bg-[var(--brand-rosa)]/[0.06]">
                <AtSign className="size-4 text-[var(--brand-rosa)]" /> Instagram
              </a>
            </div>
          </div>
        </Revelar>

        <Revelar className="order-1 -mt-2 sm:mt-0 lg:order-2" atraso={120}>
          {v.fotoRecortada ? (
            /* Hero editorial RECORTADO (estilo Campanha Pro): a profissional sem caixa, sobre o fundo,
               com aura rosa e contra-luz quente atrás e a base dissolvendo no escuro (sem corte seco). */
            <FiguraRecortada
              src={foto}
              alt={`${v.nomeMarca} — foto de destaque`}
              prioridade
              testid="hero-recortado"
              tamanho="-mx-4 h-(--h-foto) w-[calc(100%+2rem)] sm:mx-auto sm:w-full sm:max-w-lg"
              encaixe="object-cover object-top sm:object-contain sm:object-bottom"
            />
          ) : (
            <figure className="relative mx-auto w-full max-w-md lg:max-w-none">
              {/* Moldura editorial: filete rosa deslocado atrás da foto. */}
              <div aria-hidden className="absolute -right-3 -top-3 bottom-6 left-6 rounded-[36px] border border-[var(--brand-rosa)]/35 sm:-right-5 sm:-top-5" />
              <div className="relative aspect-[4/5] overflow-hidden rounded-[32px] shadow-[0_30px_70px_-20px_rgba(0,0,0,0.8)]">
                <Image src={foto} alt={`${v.nomeMarca} — foto de destaque`} fill priority sizes="(min-width: 1024px) 480px, 90vw" className="object-cover object-top" />
                {/* Vinheta suave nas bordas: integra a foto ao fundo escuro. */}
                <div aria-hidden className="absolute inset-0 shadow-[inset_0_0_80px_rgba(8,7,10,0.55)]" />
                <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
              </div>
            </figure>
          )}
        </Revelar>
      </section>
      </div>

      {/* PROCEDIMENTOS (promoções em destaque no topo) */}
      <section id="procedimentos" aria-labelledby="procedimentos-titulo" className="mx-auto flex w-full max-w-6xl scroll-mt-20 md:scroll-mt-24 flex-col gap-10 px-4 py-20 sm:px-6 lg:py-28">
        {/* Âncora antiga (/studio#servicos) continua funcionando. */}
        <span id="servicos" aria-hidden className="-mb-10 block h-0 scroll-mt-20 md:scroll-mt-24" />
        <Revelar className="flex flex-col gap-4">
          <Rotulo>Procedimentos</Rotulo>
          <h2 id="procedimentos-titulo" className="font-heading text-4xl font-semibold leading-tight text-balance sm:text-5xl">
            Escolha o seu <em className="font-normal italic text-[var(--brand-rosa)]">momento</em>
          </h2>
          <p className="max-w-2xl text-foreground/75">Veja preço e duração, toque em Agendar e escolha o dia e o horário livres — a confirmação sai na hora.</p>
        </Revelar>
        {v.campanhas.length > 0 && (
          <ul id="promocoes" className="flex scroll-mt-20 flex-col gap-6 md:scroll-mt-28" aria-label="Promoções">
            {v.campanhas.map((c) => (
              <li key={c.id}>
                <Revelar>
                  <CartaoPromocao item={c} horarios={v.horarios} tema={tema} />
                </Revelar>
              </li>
            ))}
          </ul>
        )}
        {v.servicos.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-[var(--borda-forte)] bg-card/60 px-5 py-10 text-center text-sm text-muted-foreground">
            Em breve, todos os procedimentos com preços por aqui. Enquanto isso, fale com o estúdio pelo {v.whatsapp ? "WhatsApp" : "Instagram"}! ✨
          </p>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Procedimentos">
            {v.servicos.map((sv) => (
              <li key={sv.id}>
                <Revelar className="h-full">
                  <CartaoProcedimento item={sv} horarios={v.horarios} tema={tema} />
                </Revelar>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* CURSOS & FORMAÇÕES (bloco VIP) */}
      {temCursos && (
        <section id="cursos" aria-labelledby="cursos-titulo" className="scroll-mt-20 md:scroll-mt-24 border-y border-[var(--borda)] bg-[var(--superficie)]">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-4 py-20 sm:px-6 lg:py-28">
            <Revelar className="flex flex-col gap-4">
              <Rotulo>Cursos &amp; Formações</Rotulo>
              <h2 id="cursos-titulo" className="font-heading text-4xl font-semibold leading-tight text-balance sm:text-5xl">
                Aprenda com quem <em className="font-normal italic text-[var(--brand-rosa)]">faz todo dia</em>
              </h2>
            </Revelar>
            {v.cursos.map((c) => (
              <Revelar key={c.id}>
                <CursoVip curso={c} v={v} tema={tema} />
              </Revelar>
            ))}
            {v.cursosKit.length > 0 && (
              <Revelar>
                <div className="flex flex-col gap-5 rounded-[28px] border border-[var(--brand-rosa)]/25 bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
                  <div className="flex flex-col gap-3">
                    <p className="font-heading text-2xl font-semibold">{v.cursos.length ? "Outras formações" : "Formações"}</p>
                    <ul className="flex flex-wrap gap-2">
                      {v.cursosKit.map((c) => (
                        <li key={c} className="rounded-full border border-[var(--borda-forte)] px-3 py-1 text-sm">
                          {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <BotaoTurmas v={v} msg="Olá! Quero saber sobre as próximas turmas. ✨" />
                </div>
              </Revelar>
            )}
          </div>
        </section>
      )}

      {/* CONHEÇA SUA LASH: fechamento humano e de autoridade, logo antes do FAQ e do convite final */}
      {temSobre && (
        <section id="conheca" aria-labelledby="conheca-titulo" className={`relative isolate scroll-mt-20 md:scroll-mt-24 ${sobreRecortada ? "bg-background" : "border-y border-[var(--borda)] bg-[var(--superficie)]"}`}>
          {sobreRecortada ? (
            <>
              {/* Mesmo cenário do topo, espelhado e mais contido, fundindo em cima e embaixo. Celular:
                  atrás da foto (faixa de cima); desktop: largura cheia, escuro atrás do texto à direita. */}
              <Cenario espelhado opacidade="opacity-55" className="inset-x-0 top-0 h-[600px] sm:h-[680px] md:h-[720px] lg:inset-y-0 lg:h-auto" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 bg-gradient-to-b from-background to-transparent lg:h-40" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[601px] bg-gradient-to-b from-transparent from-50% via-background/70 via-[80%] to-background sm:h-[681px] md:h-[721px] lg:hidden" />
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 hidden bg-gradient-to-l from-background from-15% via-background/75 via-50% to-transparent lg:block" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 hidden h-40 bg-gradient-to-b from-transparent to-background lg:block" />
            </>
          ) : (
            <div aria-hidden className="mx-auto h-px max-w-6xl bg-gradient-to-r from-transparent via-[var(--brand-rosa)]/60 to-transparent" />
          )}
          <div className={`mx-auto grid w-full max-w-6xl items-center px-4 py-20 sm:px-6 lg:gap-16 lg:py-28 ${sobreRecortada ? "gap-0 pt-10 sm:gap-6 sm:pt-16" : "gap-12"} ${fotoSobre ? "lg:grid-cols-[0.9fr_1.1fr]" : "max-w-3xl"}`}>
            {fotoSobre && (
              <Revelar>
                <figure className="relative mx-auto w-full max-w-md lg:max-w-none">
                  {sobreRecortada ? (
                    /* Foto sem fundo: o MESMO estilo recortado do topo (sem caixa, aura rosa, base suave). */
                    <FiguraRecortada
                      src={fotoSobre}
                      alt={`${v.nomeMarca} — sobre a profissional`}
                      testid="sobre-recortado"
                      // Celular: largura cheia e mesmo porte do topo (cabeça inteira, ombros preenchendo).
                      tamanho="-mx-4 h-[clamp(460px,124vw,540px)] w-[calc(100%+2rem)] sm:mx-auto sm:h-[560px] sm:w-full sm:max-w-lg"
                      encaixe="object-cover object-top sm:object-contain sm:object-bottom"
                    />
                  ) : (
                    <>
                      {/* Moldura editorial limpa: filete rosa deslocado + selo discreto de experiência. */}
                      <div aria-hidden className="absolute -bottom-3 -left-3 right-6 top-6 rounded-[32px] border border-[var(--brand-rosa)]/30 sm:-bottom-5 sm:-left-5" />
                      <div className="relative aspect-[4/5] overflow-hidden rounded-[28px] border border-[var(--borda)] shadow-[0_30px_70px_-24px_rgba(0,0,0,0.85)]">
                        <Image src={fotoSobre} alt={`${v.nomeMarca} — sobre a profissional`} fill sizes="(min-width: 1024px) 460px, 90vw" className="object-cover object-top" />
                        <div aria-hidden className="absolute inset-0 shadow-[inset_0_0_70px_rgba(8,7,10,0.5)]" />
                      </div>
                    </>
                  )}
                  {landing.destaqueExperiencia && (
                    <figcaption className="absolute bottom-5 right-0 flex max-w-[85%] max-sm:bottom-24 items-center gap-2 rounded-full border border-[var(--borda-forte)] bg-background/85 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--brand-rosa)] shadow-lg backdrop-blur-md sm:-right-4">
                      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-[var(--brand-rosa)]" />
                      {landing.destaqueExperiencia}
                    </figcaption>
                  )}
                </figure>
              </Revelar>
            )}
            {/* Foto recortada no celular: o texto sobe sobre a base que já dissolve (sem vão escuro). */}
            <Revelar className={`flex flex-col gap-6 ${sobreRecortada ? "relative z-10 -mt-14 sm:mt-0" : ""}`} atraso={100}>
              <Rotulo>Sobre</Rotulo>
              <h2 id="conheca-titulo" className="font-heading text-4xl font-semibold leading-tight text-balance [overflow-wrap:anywhere] sm:text-5xl">
                <Frase frase={landing.tituloSobre || "Conheça a *profissional*"} />
              </h2>
              {!fotoSobre && landing.destaqueExperiencia && (
                <span className="w-fit rounded-full border border-[var(--borda-forte)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--brand-rosa)]">{landing.destaqueExperiencia}</span>
              )}
              {landing.historia && <p className="whitespace-pre-line text-base leading-relaxed text-foreground/80 [overflow-wrap:anywhere] sm:text-lg">{landing.historia}</p>}
              {landing.depoimento && (
                <blockquote className="border-l-2 border-[var(--brand-rosa)] pl-5 font-heading text-xl italic leading-relaxed text-foreground/90 [overflow-wrap:anywhere] sm:text-2xl" data-testid="depoimento">
                  &ldquo;{landing.depoimento}&rdquo;
                </blockquote>
              )}
              {landing.diferenciais.length > 0 && (
                <ol className="grid gap-4 pt-2 sm:grid-cols-3">
                  {landing.diferenciais.map((d, i) => (
                    <li key={d} className="flex flex-col gap-2 border-t border-[var(--brand-rosa)]/40 pt-4">
                      <span className="font-heading text-2xl italic text-[var(--brand-rosa)]">{String(i + 1).padStart(2, "0")}</span>
                      <span className="text-sm leading-snug text-foreground/90">{d}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Revelar>
          </div>
        </section>
      )}

      {/* DÚVIDAS FREQUENTES */}
      {landing.faq.length > 0 && (
        <section id="duvidas" aria-labelledby="duvidas-titulo" className="mx-auto grid w-full max-w-6xl scroll-mt-20 md:scroll-mt-24 gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:py-28">
          <Revelar className="flex flex-col gap-4">
            <Rotulo>Dúvidas</Rotulo>
            <h2 id="duvidas-titulo" className="font-heading text-4xl font-semibold leading-tight text-balance sm:text-5xl">
              Perguntas <em className="font-normal italic text-[var(--brand-rosa)]">frequentes</em>
            </h2>
          </Revelar>
          <Revelar atraso={100}>
            <div className="flex flex-col divide-y divide-[var(--borda)] border-y border-[var(--borda)]">
              {landing.faq.map((f) => (
                <details key={f.pergunta} className="group py-5">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 text-left text-base font-medium [&::-webkit-details-marker]:hidden">
                    {f.pergunta}
                    <ChevronDown className="size-5 shrink-0 text-[var(--brand-rosa)] transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="pt-3 text-sm leading-relaxed text-foreground/75 [overflow-wrap:anywhere]">{f.resposta}</p>
                </details>
              ))}
            </div>
          </Revelar>
        </section>
      )}

      {/* RODAPÉ: convite + identidade (sem links repetidos de Instagram/WhatsApp) */}
      <footer className="border-t border-[var(--borda)] bg-[var(--superficie)]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-8 px-4 py-20 text-center sm:px-6">
          <p className="font-heading text-3xl font-semibold leading-tight text-balance sm:text-4xl">
            Pronta para o seu <em className="font-normal italic text-[var(--brand-rosa)]">horário</em>?
          </p>
          <a
            href="#procedimentos"
            className={`flex h-13 items-center gap-2 rounded-full px-8 text-sm font-semibold uppercase tracking-[0.16em] ${CTA}`}
          >
            <CalendarDays className="size-4" /> Agendar horário
          </a>
          <div className="flex flex-col items-center gap-2 pt-6 text-sm text-muted-foreground">
            {v.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- logo do Storage (PNG transparente)
              <img src={v.logoUrl} alt={v.nomeMarca} className="my-4 h-20 w-auto max-w-[280px] scale-[1.6] object-contain [filter:brightness(1.35)_drop-shadow(0_0_1px_rgba(255,255,255,0.4))_drop-shadow(0_0_16px_var(--aura))] sm:h-24" />
            ) : (
              <span className="font-heading text-lg text-foreground">{v.nomeMarca}</span>
            )}
            {v.rodape && v.rodape !== v.endereco && <p className="max-w-md whitespace-pre-line">{v.rodape}</p>}
            {local && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5 text-[var(--brand-rosa)]" /> {local}
              </span>
            )}
            <span className="flex flex-col items-center gap-0.5">
              {v.horariosLinhas.map((h, i) => (
                <span key={h} className="flex items-center gap-1.5">
                  {i === 0 && <Clock className="size-3.5 text-[var(--brand-rosa)]" />} {h}
                </span>
              ))}
            </span>
            <nav aria-label="Informações legais" className="flex items-center gap-3 pt-4 text-xs text-muted-foreground/80">
              <Link href="/privacidade" className="transition hover:text-foreground">
                Privacidade
              </Link>
              <span aria-hidden className="text-[var(--brand-rosa)]/50">·</span>
              <Link href="/termos" className="transition hover:text-foreground">
                Termos
              </Link>
            </nav>
          </div>
        </div>
      </footer>

      {v.whatsapp && <WhatsFlutuante href={whatsLink(v, msgDuvida)} />}
    </main>
  );
}

function BotaoTurmas({ v, msg }: { v: Vitrine; msg: string }) {
  return (
    <a
      href={whatsLink(v, msg)}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold sm:w-auto ${CTA}`}
    >
      <MessageCircle className="size-4" /> Quero saber sobre as turmas
    </a>
  );
}

/**
 * Card largo editorial de um curso (foto + resumo + carga horária + chamada para as turmas). Com
 * "valor sob consulta" (padrão dos cursos que preferem atender pelo WhatsApp) o investimento some
 * e o CTA leva à conversa com o estúdio.
 */
function CursoVip({ curso, v, tema }: { curso: VitrineServico; v: Vitrine; tema: React.CSSProperties }) {
  const { descricao } = textosDoCartao(curso.combo, curso.descricao);
  const resumo = descricao.length > 320 ? `${descricao.slice(0, 320).replace(/\s+\S*$/, "")}…` : descricao;
  const msg = curso.exibirValor
    ? `Olá! Quero saber sobre as próximas turmas do curso *${curso.nome}* (${formatBRL(curso.preco)}). ✨`
    : `Olá! Tenho interesse no curso *${curso.nome}* e gostaria de saber valores, datas e mais informações. ✨`;
  const whatsHref = whatsLink(v, msg);
  return (
    <article className="grid overflow-hidden rounded-[32px] border border-[var(--brand-rosa)]/30 bg-gradient-to-br from-[var(--brand-malva)]/20 via-card to-card shadow-2xl shadow-black/40 md:grid-cols-2">
      <div className="relative aspect-[4/3] w-full md:aspect-auto md:min-h-[380px] lg:min-h-[420px]">
        {curso.imagemUrl ? (
          <Image src={curso.imagemUrl} alt={curso.nome} fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover object-[50%_30%]" />
        ) : (
          <div aria-hidden className="size-full bg-[radial-gradient(circle_at_30%_30%,var(--brand-malva),transparent_70%)]" />
        )}
      </div>
      <div className="flex flex-col justify-center gap-5 p-6 sm:p-8 lg:p-10">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-[var(--brand-rosa)]">
          <GraduationCap className="size-4" /> Formação VIP
        </span>
        <h3 className="font-heading text-4xl font-semibold leading-tight">{curso.nome}</h3>
        {resumo && <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/80 sm:text-base">{resumo}</p>}
        {(descricao.length > resumo.length || curso.fotos.length > 0) && <BotaoDetalhes item={curso} horarios={v.horarios} tema={tema} whatsHref={whatsHref} />}
        {(curso.exibirValor || curso.duracaoMin) && (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {curso.exibirValor && (
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Investimento</dt>
                <dd className="font-heading text-3xl font-semibold tabular-nums text-[var(--brand-rosa)]">{formatBRL(curso.preco)}</dd>
              </div>
            )}
            {curso.duracaoMin && (
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Carga horária</dt>
                <dd className="font-heading text-3xl font-semibold">{duracaoTexto(curso.duracaoMin)}</dd>
              </div>
            )}
          </dl>
        )}
        <div className="flex flex-col gap-2 pt-1">
          {!curso.exibirValor && <p className="text-sm text-foreground/75">Valores, datas e vagas direto no WhatsApp — a resposta é rápida.</p>}
          <a
            href={whatsHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex h-12 w-full shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold sm:w-fit ${CTA}`}
          >
            <MessageCircle className="size-4" /> {curso.exibirValor ? "Quero saber sobre as turmas" : "Saber valores e próximas turmas"}
          </a>
        </div>
      </div>
    </article>
  );
}
