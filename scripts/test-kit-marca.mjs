// Kit da marca (Rodada 3): salvar com a sanfona "Configurações avançadas" FECHADA preserva todos
// os campos avançados já salvos, e serviços/cursos vêm do Catálogo (+ extras só para posts).
// Só LÊ o perfil e o Catálogo reais (nada é gravado no Supabase).
//
// Uso: node --no-warnings scripts/test-kit-marca.mjs
import { readFileSync } from "node:fs";
import "./_ts-alias.mjs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ??= l.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}
const { getBrandProfile } = await import("../lib/data/brand-profile.ts");
const { catalogoDaMarca } = await import("../lib/data/studio/catalogo.ts");
const { brandProfileSchema, DEFAULT_BRAND_PROFILE, MAX_SERVICOS } = await import("../lib/validations/brand-settings.ts");
const kit = await import("../lib/brand/kit-catalogo.ts");

let falhas = 0;
const check = (c, m) => {
  if (!c) falhas++;
  console.log(`  ${c ? "✔" : "✘"} ${m}`);
};
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("▸ integração com o Catálogo (puro)");
{
  const cat = { servicos: ["Brow Lamination", "Lash Lifting"], cursos: ["Advanced Brow"] };
  check(igual(kit.extrasDoKit(["brow lamination", "Limpeza de pele", "Lash Lifting "], cat.servicos), ["Limpeza de pele"]), "extras = itens do Kit que não estão no Catálogo (sem diferenciar maiúsculas/espaços)");
  const p = kit.payloadDoKit({ ...DEFAULT_BRAND_PROFILE, servicos: ["Limpeza de pele", "Brow Lamination"], cursos: [] }, cat);
  check(igual(p.servicos, ["Brow Lamination", "Lash Lifting", "Limpeza de pele"]) && igual(p.cursos, ["Advanced Brow"]), "ao salvar: Catálogo primeiro + extras, sem repetir");
  const muitos = Array.from({ length: 20 }, (_, i) => `Serviço número ${i + 1}`);
  check(kit.payloadDoKit({ ...DEFAULT_BRAND_PROFILE, servicos: muitos }, { servicos: [], cursos: [] }).servicos.length === MAX_SERVICOS, `limite de ${MAX_SERVICOS} serviços respeitado (schema e bot inalterados)`);
  check(kit.temErroAvancado({ ctaPadrao: {} }) && kit.temErroAvancado({ referencias: [] }) && !kit.temErroAvancado({ nomeMarca: {} }), "erro em campo avançado abre a sanfona; erro em campo essencial não");
}

console.log("▸ fotos do estúdio: filtro rápido por etiqueta (puro)");
{
  const ff = await import("../lib/brand/fotos-filtro.ts");
  const fotos = [
    { tags: ["Profissional / Retrato"], semFundo: true },
    { tags: ["Brow Lamination"] },
    { tags: ["Cursos / Formação", "Brow Lamination"] },
    { tags: ["Geral / Estúdio"] },
    { tags: [] },
  ];
  const c = ff.contarPorFiltro(fotos);
  check(c.todas === 5 && c.retrato === 1 && c.cursos === 1 && c.procedimentos === 2 && c.semfundo === 1 && ff.FILTROS_FOTOS.map((f) => f.rotulo).join(" · ") === "Todas · Profissional / Retrato · Cursos / Formação · Procedimentos · Sem fundo",
    `pílulas com contador: ${ff.FILTROS_FOTOS.map((f) => `${f.rotulo} ${c[f.id]}`).join(" · ")}`);
}

console.log("▸ perfil e Catálogo reais (somente leitura)");
const marca = await getBrandProfile();
const catalogo = await catalogoDaMarca(marca.id);
check(catalogo.servicos.length > 0 && catalogo.servicos.every((s) => typeof s === "string") && Array.isArray(catalogo.cursos),
  `Catálogo lido: ${catalogo.servicos.length} procedimento(s) e ${catalogo.cursos.length} curso(s) ativos (${catalogo.servicos.slice(0, 3).join(", ")}…)`);

// Simula o formulário: a usuária mexe SÓ no Essencial (sanfona fechada) e salva.
const AVANCADOS = [...kit.CAMPOS_AVANCADOS];
const antes = structuredClone(marca);
const editado = { ...structuredClone(marca), nomeMarca: marca.nomeMarca, cidade: marca.cidade, endereco: (marca.endereco || "Centro").slice(0, 60) };
const payload = kit.payloadDoKit(editado, catalogo);
check(AVANCADOS.every((c) => igual(payload[c], antes[c])), `campos avançados intactos no que é salvo: ${AVANCADOS.join(", ")}`);
check(brandProfileSchema.safeParse(payload).success, "o que é salvo passa no brandProfileSchema (o mesmo que o servidor revalida)");
check(catalogo.servicos.every((s) => payload.servicos.some((x) => x.toLowerCase() === s.slice(0, 40).toLowerCase())) || payload.servicos.length === MAX_SERVICOS,
  `serviços salvos incluem o Catálogo: ${payload.servicos.length} item(ns)`);
const extrasAntes = kit.extrasDoKit(antes.servicos, catalogo.servicos);
check(extrasAntes.every((e) => payload.servicos.includes(e)) || payload.servicos.length === MAX_SERVICOS, `extras já salvos preservados (${extrasAntes.join(", ") || "nenhum"})`);
check(igual(await getBrandProfile(), antes), "nada foi gravado: o perfil real segue igual");

console.log(falhas ? `✘ ${falhas} falha(s)` : "✔ kit da marca OK");
process.exit(falhas ? 1 : 0);
