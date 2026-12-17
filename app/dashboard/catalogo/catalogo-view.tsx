"use client";

import { useState } from "react";
import { Check, Clock, Crown, Eye, EyeOff, GraduationCap, Images, Loader2, Lock, Megaphone, MessageCircle, Package, Pencil, Plus, Scissors, Trash2, Users } from "lucide-react";
import { excluirItemCatalogoAction, salvarItemCatalogoAction } from "@/app/actions/studio";
import { FormError } from "@/components/studio/form-error";
import { FotoUpload } from "@/components/studio/foto-upload";
import { GaleriaUpload } from "@/components/studio/galeria-upload";
import { ASPECTO_CARTAO_VITRINE } from "@/lib/studio/enquadramento";
import { Badge, EmptyState } from "@/components/studio/page-parts";
import { useStudioAction } from "@/components/studio/use-action";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { formatBRL } from "@/lib/studio/format";
import type { CatalogoTipo, ItemCatalogo } from "@/lib/studio/types";
import { linkWhatsApp, preencherMensagem } from "@/lib/studio/whatsapp";
import { GALERIA_MAX } from "@/lib/validations/studio";

type ClienteDisparo = { id: string; nome: string; telefone: string | null; vip: boolean; total: number };
type Filtro = "todos" | CatalogoTipo;

const TIPO = {
  servico: { nome: "Serviço", plural: "Serviços", icon: Scissors },
  curso: { nome: "Curso", plural: "Cursos", icon: GraduationCap },
  campanha: { nome: "Campanha", plural: "Campanhas", icon: Megaphone },
  produto: { nome: "Produto", plural: "Produtos", icon: Package },
} as const;
const TIPOS = ["servico", "curso", "campanha", "produto"] as const;

interface Form {
  id?: string;
  tipo: CatalogoTipo;
  nome: string;
  preco: string;
  custo: string;
  duracao_min: string;
  estoque: string;
  mensagem_marketing: string;
  descricao: string;
  imagem_url: string;
  fotos_galeria: string[];
  exibir_valor: boolean;
  ativo: boolean;
  itens: string[];
}

const vazio = (tipo: CatalogoTipo): Form => ({
  tipo,
  nome: "",
  preco: "",
  custo: "0",
  duracao_min: tipo === "servico" || tipo === "campanha" ? "60" : "",
  estoque: tipo === "produto" ? "0" : "",
  mensagem_marketing: tipo === "campanha" ? "Oi [NOME]! ✨ Liberamos o combo de [SERVICO] por apenas [PRECO] neste mês. Vamos agendar?" : "",
  descricao: "",
  imagem_url: "",
  fotos_galeria: [],
  exibir_valor: true,
  ativo: true,
  itens: [],
});

export function CatalogoView({ itens, clientes }: { itens: ItemCatalogo[]; clientes: ClienteDisparo[] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [form, setForm] = useState<Form | null>(null);
  const [campanha, setCampanha] = useState<ItemCatalogo | null>(null);
  const excluir = useStudioAction();
  const servicos = itens.filter((i) => i.tipo === "servico");
  const lista = itens.filter((i) => filtro === "todos" || i.tipo === filtro);

  const editar = (i: ItemCatalogo) =>
    setForm({
      id: i.id,
      tipo: i.tipo,
      nome: i.nome,
      preco: String(i.preco),
      custo: String(i.custo),
      duracao_min: i.duracao_min != null ? String(i.duracao_min) : "",
      estoque: i.estoque != null ? String(i.estoque) : "",
      mensagem_marketing: i.mensagem_marketing ?? "",
      descricao: i.descricao ?? "",
      imagem_url: i.imagem_url ?? "",
      fotos_galeria: i.fotos_galeria ?? [],
      exibir_valor: i.exibir_valor ?? true,
      ativo: i.ativo,
      itens: i.itens ?? [],
    });

  return (
    <div className="toque flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["todos", ...TIPOS] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={filtro === t}
              onClick={() => setFiltro(t)}
              className={`min-h-10 rounded-full border px-3 py-1.5 text-sm transition ${filtro === t ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              {t === "todos" ? "Tudo" : TIPO[t].plural} <span className="text-xs opacity-70">{t === "todos" ? itens.length : itens.filter((i) => i.tipo === t).length}</span>
            </button>
          ))}
        </div>
        <Button size="lg" className="gap-1.5" onClick={() => setForm(vazio(filtro === "todos" ? "servico" : filtro))}>
          <Plus className="size-4" /> Novo {filtro === "todos" ? "item" : TIPO[filtro].nome.toLowerCase()}
        </Button>
      </div>
      <FormError msg={excluir.erro} />

      {lista.length === 0 ? (
        <EmptyState
          icon={<Scissors />}
          title="Nada por aqui ainda"
          description="Cadastre seus serviços com preço e duração: eles aparecem na agenda e na vitrine pública."
          action={
            <Button className="gap-1.5" onClick={() => setForm(vazio(filtro === "todos" ? "servico" : filtro))}>
              <Plus className="size-4" /> Cadastrar
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((i) => {
            const Icon = TIPO[i.tipo].icon;
            const lucro = i.preco - i.custo;
            const margem = i.preco > 0 ? Math.round((lucro / i.preco) * 100) : 0;
            const combo = i.tipo === "campanha" ? servicos.filter((s) => i.itens?.includes(s.id)).map((s) => s.nome) : [];
            return (
              <li key={i.id} className={`flex flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-5 ${i.ativo ? "" : "opacity-60"}`}>
                {i.imagem_url && (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura no painel
                  <img src={i.imagem_url} alt={i.nome} className="-mx-5 -mt-5 aspect-[4/3] w-[calc(100%+2.5rem)] max-w-none object-cover" />
                )}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-heading text-lg font-semibold">{i.nome}</p>
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        {TIPO[i.tipo].nome}
                        {i.duracao_min && (
                          <span className="flex items-center gap-0.5">
                            <Clock className="size-3" /> {i.duracao_min}min
                          </span>
                        )}
                        {i.tipo === "produto" && <span>· estoque {i.estoque ?? 0}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label={`Editar ${i.nome}`} onClick={() => editar(i)} className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground">
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Excluir ${i.nome}`}
                      disabled={excluir.pending}
                      onClick={() => window.confirm(`Excluir "${i.nome}"? Os atendimentos antigos continuam no histórico.`) && excluir.run(() => excluirItemCatalogoAction(i.id), undefined, "Item excluído do catálogo.")}
                      className="flex size-10 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                {combo.length > 0 && <p className="text-xs text-muted-foreground">Combo: {combo.join(" + ")}</p>}
                {i.tipo !== "produto" && (i.fotos_galeria.length > 0 || !i.exibir_valor) && (
                  <div className="flex flex-wrap gap-1.5">
                    {i.fotos_galeria.length > 0 && (
                      <Badge>
                        <Images /> +{i.fotos_galeria.length} {i.fotos_galeria.length === 1 ? "foto" : "fotos"} na galeria
                      </Badge>
                    )}
                    {!i.exibir_valor && (
                      <Badge>
                        <Lock /> Valor sob consulta
                      </Badge>
                    )}
                  </div>
                )}
                {i.descricao && <p className="line-clamp-2 text-sm text-muted-foreground">{i.descricao}</p>}
                <div className="mt-auto flex items-end justify-between border-t pt-3">
                  <div>
                    <p className="font-heading text-2xl font-semibold tabular-nums">{formatBRL(i.preco)}</p>
                    <p className="text-xs text-emerald-300">
                      Lucro {formatBRL(lucro)} · {margem}%
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {i.tipo !== "produto" && (
                      <Badge tone={i.ativo ? "primary" : "default"}>
                        {i.ativo ? <Eye /> : <EyeOff />} {i.ativo ? "Na vitrine" : "Oculto"}
                      </Badge>
                    )}
                    {i.tipo === "campanha" && i.ativo && (
                      <Button size="sm" className="gap-1" onClick={() => setCampanha(i)}>
                        <MessageCircle className="size-3.5" /> Disparar
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form && <ItemModal form={form} setForm={setForm} servicos={servicos} />}
      {campanha && <DisparoModal campanha={campanha} servicos={servicos} clientes={clientes} onClose={() => setCampanha(null)} />}
    </div>
  );
}

function ItemModal({ form, setForm, servicos }: { form: Form; setForm: (f: Form | null) => void; servicos: ItemCatalogo[] }) {
  const acao = useStudioAction();
  const set = (p: Partial<Form>) => setForm({ ...form, ...p });
  const preco = Number(form.preco) || 0;
  const custo = Number(form.custo) || 0;
  const margem = preco > 0 ? Math.round(((preco - custo) / preco) * 100) : 0;

  return (
    <Modal open protegerFormulario onClose={() => setForm(null)} title={`${form.id ? "Editar" : "Novo"} ${TIPO[form.tipo].nome.toLowerCase()}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.run(() => salvarItemCatalogoAction(form), () => setForm(null), form.tipo === "produto" ? "Produto salvo." : "Salvo. A vitrine já está atualizada.");
        }}
      >
        {!form.id && (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-4">
            {TIPOS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={form.tipo === t}
                onClick={() => setForm({ ...vazio(t), nome: form.nome, preco: form.preco, custo: form.custo })}
                className={`rounded-lg py-1.5 text-sm transition ${form.tipo === t ? "bg-card font-medium text-foreground shadow" : "text-muted-foreground"}`}
              >
                {TIPO[t].nome}
              </button>
            ))}
          </div>
        )}
        <Field>
          <FieldLabel htmlFor="nome">{form.tipo === "campanha" ? "Título da promoção" : "Nome"}</FieldLabel>
          <Input id="nome" required maxLength={120} autoFocus value={form.nome} onChange={(e) => set({ nome: e.target.value })} placeholder={form.tipo === "campanha" ? "Ex.: Especial Mês das Mães" : "Ex.: Volume russo"} />
        </Field>

        {form.tipo === "campanha" && (
          <Field>
            <FieldLabel>Serviços do combo</FieldLabel>
            {servicos.length === 0 ? (
              <FieldDescription>Cadastre serviços primeiro para montar o combo.</FieldDescription>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {servicos.map((s) => {
                  const on = form.itens.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ itens: on ? form.itens.filter((x) => x !== s.id) : [...form.itens, s.id] })}
                      className={`flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition ${on ? "border-primary bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {on && <Check className="size-3.5" />} {s.nome}
                    </button>
                  );
                })}
              </div>
            )}
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="preco">{form.tipo === "campanha" ? "Preço do combo (R$)" : "Preço de venda (R$)"}</FieldLabel>
            <Input id="preco" type="number" min={0} step="0.01" inputMode="decimal" required value={form.preco} onChange={(e) => set({ preco: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor="custo">Custo de material (R$)</FieldLabel>
            <Input id="custo" type="number" min={0} step="0.01" inputMode="decimal" required value={form.custo} onChange={(e) => set({ custo: e.target.value })} />
          </Field>
          {form.tipo !== "produto" && (
            <Field>
              <FieldLabel htmlFor="dur">{form.tipo === "curso" ? "Carga horária (min)" : "Duração (min)"}</FieldLabel>
              <Input id="dur" type="number" min={5} max={600} step={5} value={form.duracao_min} onChange={(e) => set({ duracao_min: e.target.value })} />
            </Field>
          )}
          {form.tipo === "produto" && (
            <Field>
              <FieldLabel htmlFor="est">Estoque (unidades)</FieldLabel>
              <Input id="est" type="number" min={0} step={1} value={form.estoque} onChange={(e) => set({ estoque: e.target.value })} />
            </Field>
          )}
        </div>

        <div className="flex items-center justify-between rounded-xl border bg-background/40 px-4 py-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Lucro estimado</p>
            <p className="font-heading text-xl font-semibold text-emerald-300">{formatBRL(preco - custo)}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Margem</p>
            <p className="font-heading text-xl font-semibold text-primary">{margem}%</p>
          </div>
        </div>

        {form.tipo === "campanha" && (
          <Field>
            <FieldLabel htmlFor="msg">Mensagem de disparo</FieldLabel>
            <Textarea id="msg" rows={3} maxLength={1000} value={form.mensagem_marketing} onChange={(e) => set({ mensagem_marketing: e.target.value })} />
            <FieldDescription>
              Use <strong className="text-primary">[NOME]</strong>, <strong className="text-primary">[SERVICO]</strong> e <strong className="text-primary">[PRECO]</strong>.
            </FieldDescription>
          </Field>
        )}

        {form.tipo !== "produto" && (
          <>
            <Field>
              <FieldLabel htmlFor="descricao">{form.tipo === "curso" ? "O que a aluna aprende" : "O que é feito no procedimento"}</FieldLabel>
              <Textarea
                id="descricao"
                rows={4}
                maxLength={2000}
                value={form.descricao}
                onChange={(e) => set({ descricao: e.target.value })}
                placeholder={form.tipo === "curso" ? "Conteúdo, carga horária, material incluso, certificado…" : "Técnica, resultado esperado, cuidados e manutenção…"}
              />
              <FieldDescription>Aparece na vitrine pública, abaixo do nome.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>Foto de capa na vitrine</FieldLabel>
              {/* Moldura = proporção dos cartões da vitrine (4:3): o que ela enquadra aqui é o que a cliente vê. */}
              <FotoUpload valor={form.imagem_url} onChange={(imagem_url) => set({ imagem_url, fotos_galeria: form.fotos_galeria.filter((f) => f !== imagem_url) })} proporcao="aspect-[4/3]" enquadrar={ASPECTO_CARTAO_VITRINE} />
              <FieldDescription>Ao escolher a foto você ajusta posição, zoom e rotação — igual ao cartão da vitrine.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>Galeria de fotos extras</FieldLabel>
              <GaleriaUpload
                fotos={form.fotos_galeria}
                onChange={(fotos_galeria) => set({ fotos_galeria })}
                capa={form.imagem_url}
                onCapa={(imagem_url) => setForm({ ...form, imagem_url, fotos_galeria: [...form.fotos_galeria.filter((f) => f !== imagem_url), ...(form.imagem_url ? [form.imagem_url] : [])].slice(0, GALERIA_MAX) })}
                max={GALERIA_MAX}
              />
              <FieldDescription>Antes e depois, ângulos e detalhes: aparecem no carrossel ao tocar no {form.tipo === "curso" ? "curso" : "procedimento"} na vitrine. A ⭐ troca a capa.</FieldDescription>
            </Field>
          </>
        )}

        {form.tipo !== "produto" && (
          <div className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={form.ativo} onChange={(e) => set({ ativo: e.target.checked })} className="size-4 accent-primary" />
              Mostrar na vitrine pública e na agenda
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" checked={form.exibir_valor} onChange={(e) => set({ exibir_valor: e.target.checked })} className="mt-0.5 size-4 accent-primary" />
              <span>
                Mostrar o valor na vitrine
                <span className="block text-xs text-muted-foreground">Desmarcado: aparece “Valor sob consulta” e o botão leva a cliente ao seu WhatsApp. O preço continua salvo para a agenda e o financeiro.</span>
              </span>
            </label>
          </div>
        )}

        <FormError msg={acao.erro} />
        <Button type="submit" size="lg" className="h-10 gap-2" disabled={acao.pending}>
          {acao.pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Salvar
        </Button>
      </form>
    </Modal>
  );
}

function DisparoModal({ campanha, servicos, clientes, onClose }: { campanha: ItemCatalogo; servicos: ItemCatalogo[]; clientes: ClienteDisparo[]; onClose: () => void }) {
  const [alvo, setAlvo] = useState<"todas" | "vip">("todas");
  const [enviadas, setEnviadas] = useState<Set<string>>(new Set());
  const combo = servicos.filter((s) => campanha.itens?.includes(s.id)).map((s) => s.nome).join(" + ");
  const lista = clientes.filter((c) => (alvo === "vip" ? c.vip : true));
  const modelo = campanha.mensagem_marketing || "Olá [NOME], temos uma oferta especial para você: [SERVICO] por [PRECO]!";

  return (
    <Modal open onClose={onClose} title="Disparar campanha" description={`${campanha.nome} · ${formatBRL(campanha.preco)}`} className="sm:max-w-2xl">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          <button type="button" aria-pressed={alvo === "todas"} onClick={() => setAlvo("todas")} className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm ${alvo === "todas" ? "bg-card font-medium shadow" : "text-muted-foreground"}`}>
            <Users className="size-4" /> Todas ({clientes.length})
          </button>
          <button type="button" aria-pressed={alvo === "vip"} onClick={() => setAlvo("vip")} className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm ${alvo === "vip" ? "bg-card font-medium shadow" : "text-muted-foreground"}`}>
            <Crown className="size-4" /> Só VIPs ({clientes.filter((c) => c.vip).length})
          </button>
        </div>
        <p className="text-xs text-muted-foreground">Cada botão abre a conversa no WhatsApp com a mensagem pronta; você confere e envia.</p>
        <ul className="flex max-h-[45dvh] flex-col gap-2 overflow-y-auto pr-1">
          {lista.length === 0 && <li className="text-sm text-muted-foreground">Nenhuma cliente neste grupo.</li>}
          {lista.map((c) => {
            const link = linkWhatsApp(c.telefone, preencherMensagem(modelo, { nome: c.nome, servico: combo || campanha.nome, preco: campanha.preco }));
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border bg-background/40 px-3 py-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {c.nome} {c.vip && <Crown className="size-3.5 text-amber-300" aria-label="VIP" />}
                  </p>
                  <p className="text-xs text-muted-foreground">Consumo {formatBRL(c.total)}</p>
                </div>
                {link ? (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setEnviadas((s) => new Set(s).add(c.id))}
                    className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition ${enviadas.has(c.id) ? "border-emerald-400/40 text-emerald-300" : "text-foreground hover:bg-muted"}`}
                  >
                    {enviadas.has(c.id) ? <Check className="size-3.5" /> : <MessageCircle className="size-3.5" />}
                    {enviadas.has(c.id) ? "Aberto" : "Enviar"}
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">sem WhatsApp</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
