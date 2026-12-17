// Kit da marca × Catálogo (funções puras, usadas no painel e nos testes).
// Os procedimentos e cursos ATIVOS do Catálogo são a base dos "Serviços" e "Cursos" do Kit; a
// profissional só digita os extras que quer usar nos posts. Ao salvar, o Kit guarda a lista
// completa (catálogo + extras) nos mesmos campos de sempre (servicos/cursos do brandProfileSchema),
// então o bot continua lendo exatamente o mesmo formato.

import { MAX_CURSOS, MAX_SERVICOS, type BrandProfileInput } from "@/lib/validations/brand-settings";

export interface CatalogoDoKit {
  /** Procedimentos ativos (tipo "servico") do Catálogo. */
  servicos: string[];
  /** Cursos ativos (tipo "curso") do Catálogo. */
  cursos: string[];
}

const chave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Itens do Kit que NÃO vêm do Catálogo (os extras "só para posts"). */
export function extrasDoKit(lista: readonly string[], catalogo: readonly string[]): string[] {
  const doCatalogo = new Set(catalogo.map(chave));
  return lista.filter((s) => !doCatalogo.has(chave(s)));
}

/** Catálogo + extras, sem repetir, no limite e no tamanho que o schema aceita. */
export function listaComCatalogo(extras: readonly string[], catalogo: readonly string[], max: number, maxLen: number): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const s of [...catalogo, ...extras]) {
    const v = s.trim().slice(0, maxLen).trim();
    if (v.length < 2 || vistos.has(chave(v))) continue;
    vistos.add(chave(v));
    out.push(v);
  }
  return out.slice(0, max);
}

/**
 * O que o formulário envia ao salvar: TODOS os valores do perfil (inclusive os avançados, mesmo
 * com a sanfona fechada) e serviços/cursos = Catálogo + extras. Nada que não é editado muda.
 */
export function payloadDoKit(valores: BrandProfileInput, catalogo: CatalogoDoKit): BrandProfileInput {
  return {
    ...valores,
    servicos: listaComCatalogo(extrasDoKit(valores.servicos, catalogo.servicos), catalogo.servicos, MAX_SERVICOS, 40),
    cursos: listaComCatalogo(extrasDoKit(valores.cursos, catalogo.cursos), catalogo.cursos, MAX_CURSOS, 60),
  };
}

/** Campos da sanfona "Configurações avançadas" (erro em algum deles abre a sanfona). */
export const CAMPOS_AVANCADOS = [
  "logoScale",
  "estilosRodizio",
  "duasOpcoes",
  "tomVoz",
  "preferenciasTexto",
  "climaVisual",
  "pessoaLegenda",
  "ctaPadrao",
  "referencias",
] as const satisfies readonly (keyof BrandProfileInput)[];

export const temErroAvancado = (erros: object) => CAMPOS_AVANCADOS.some((c) => c in erros);
