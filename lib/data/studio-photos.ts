import "server-only";
import { randomBytes } from "node:crypto";
import {
  limparNota,
  limparTags,
  MAX_FOTOS_ESTUDIO,
  normalizarCatalogo,
  vagasNoCatalogo,
  type FotoEstudio,
} from "@/lib/design/studio-photos";
import { FotoArquivoError, girarArquivoDaFoto, processarFotoEstudio, type FotoTratada } from "@/lib/render/studio-photo-file";
import { giroParaFicarEmPe } from "@/lib/ai/orientacao";
import { analisarFoto } from "@/lib/ai/analise-foto";
import { VERSAO_ANALISE } from "@/lib/design/kit";
import { BUCKETS, ensureBucket } from "@/lib/storage/buckets";
import { lerConfig } from "@/lib/storage/json-config";
import { getSupabaseAdmin } from "@/lib/supabase/client";

// Fotos do estúdio (aba "Fotos do estúdio" do painel): os arquivos ficam no bucket público
// "fotos-estudio" (<brand id>/<foto id>.jpg, ou .png quando tem fundo transparente) e o catálogo (etiquetas, nota) no Storage privado
// "config" (fotos-estudio/<brand id>.json). Até 20 fotos por marca.

const catalogoPath = (brandId: string) => `fotos-estudio/${brandId}.json`;
const arquivoPath = (brandId: string, id: string, png = false) => `${brandId}/${id}.${png ? "png" : "jpg"}`;
const config = () => getSupabaseAdmin().storage.from(BUCKETS.config.name);
const fotos = () => getSupabaseAdmin().storage.from(BUCKETS.fotosEstudio.name);

/** Maior arquivo aceito no envio (antes do tratamento, que deixa a foto bem menor). O proxy
 * (proxy.ts cobre /api/brand) guarda no máximo 10 MB do corpo: 9 MB por foto, uma por requisição. */
export const FOTO_ENVIO_MAX_BYTES = 9 * 1024 * 1024;
export class FotoEstudioError extends Error {}

/** Caminho do arquivo no bucket a partir da URL pública (sem o ?v= de cache). */
function caminhoDaUrl(url: string): string | null {
  try {
    const marcador = `/${BUCKETS.fotosEstudio.name}/`;
    const p = new URL(url).pathname;
    const i = p.indexOf(marcador);
    return i >= 0 ? decodeURIComponent(p.slice(i + marcador.length)) : null;
  } catch {
    return null;
  }
}

/** URL pública com cache-busting (o painel e o bot veem a versão nova na hora). */
const urlPublica = (path: string, versao?: number) => {
  const u = fotos().getPublicUrl(path).data.publicUrl;
  return versao ? `${u}?v=${versao.toString(36)}` : u;
};

async function tratar(buf: Buffer): Promise<FotoTratada> {
  try {
    return await processarFotoEstudio(buf);
  } catch (e) {
    if (e instanceof FotoArquivoError) throw new FotoEstudioError(e.message);
    throw e;
  }
}

async function enviarArquivo(path: string, f: FotoTratada, upsert: boolean): Promise<void> {
  await ensureBucket(BUCKETS.fotosEstudio);
  const { error } = await fotos().upload(path, f.buf, { contentType: f.semFundo ? "image/png" : "image/jpeg", upsert, cacheControl: "31536000" });
  if (error) throw new Error(`Storage (enviar foto do estúdio): ${error.message}`);
}

/** Catálogo da marca (vazio se ainda não há fotos ou o arquivo está corrompido). Falha de leitura lança. */
export async function carregarFotosEstudio(brandId: string): Promise<FotoEstudio[]> {
  const texto = await lerConfig(catalogoPath(brandId));
  if (!texto) return [];
  try {
    return normalizarCatalogo(JSON.parse(texto));
  } catch {
    return [];
  }
}

/** Fotos do estúdio para o bot: falha de leitura = sem fotos (o bot usa o banco do nicho). */
export async function getFotosEstudio(brandId: string | null | undefined): Promise<FotoEstudio[]> {
  if (!brandId) return [];
  return carregarFotosEstudio(brandId).catch(() => []);
}

async function salvar(brandId: string, lista: FotoEstudio[]): Promise<void> {
  await ensureBucket(BUCKETS.config);
  // Catálogo vazio não deixa arquivo para trás.
  if (!lista.length) {
    const { error } = await config().remove([catalogoPath(brandId)]);
    if (error) throw new Error(`Storage (fotos do estúdio): ${error.message}`);
    return;
  }
  const corpo = JSON.stringify({ versao: 1, atualizadoEm: new Date().toISOString(), fotos: lista });
  const { error } = await config().upload(catalogoPath(brandId), corpo, { upsert: true, contentType: "application/json" });
  if (error) throw new Error(`Storage (fotos do estúdio): ${error.message}`);
}

/** Envia uma foto (já validada no tamanho) e acrescenta ao catálogo. */
export async function adicionarFotoEstudio(brandId: string, buf: Buffer, tags: string[] = []): Promise<{ foto: FotoEstudio; fotos: FotoEstudio[] }> {
  if (buf.length > FOTO_ENVIO_MAX_BYTES) throw new FotoEstudioError("A foto passa de 9 MB.");
  const atual = await carregarFotosEstudio(brandId);
  if (!vagasNoCatalogo(atual)) throw new FotoEstudioError(`O limite é de ${MAX_FOTOS_ESTUDIO} fotos. Remova uma para enviar outra.`);
  let tratada = await tratar(buf);
  // Foto gravada deitada nos pixels (sem EXIF, ex.: close de cílios com a cliente na maca): gira já no envio.
  const giro = await giroParaFicarEmPe(tratada.buf);
  if (giro) {
    console.log(`[fotos] foto do estúdio chegou deitada — girada ${giro}° no envio`);
    tratada = await girarArquivoDaFoto(tratada.buf, giro);
  }

  const id = `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
  const path = arquivoPath(brandId, id, tratada.semFundo);
  await enviarArquivo(path, tratada, false);
  // Diretor de Arte: tipo, ponto focal e alvos de callout analisados 1 vez, já na foto em pé.
  const analise = await analisarFoto(tratada.buf);
  const foto: FotoEstudio = {
    id, url: urlPublica(path), tags: limparTags(tags), criadaEm: new Date().toISOString(),
    ...(tratada.semFundo ? { semFundo: true } : {}),
    ...(analise ? { analise } : {}),
  };

  // Relê antes de salvar (outro envio pode ter entrado no meio).
  const lista = await carregarFotosEstudio(brandId);
  if (!vagasNoCatalogo(lista)) {
    await fotos().remove([path]);
    throw new FotoEstudioError(`O limite é de ${MAX_FOTOS_ESTUDIO} fotos. Remova uma para enviar outra.`);
  }
  const nova = [...lista, foto];
  await salvar(brandId, nova);
  return { foto, fotos: nova };
}

/** Muda as etiquetas e/ou a nota de uma foto. */
export async function atualizarFotoEstudio(brandId: string, id: string, campos: { tags?: unknown[]; nota?: string }): Promise<FotoEstudio[]> {
  const lista = await carregarFotosEstudio(brandId);
  const i = lista.findIndex((f) => f.id === id);
  if (i < 0) throw new FotoEstudioError("Foto não encontrada.");
  const f = { ...lista[i] };
  if (campos.tags) f.tags = limparTags(campos.tags);
  if (typeof campos.nota === "string") {
    const nota = limparNota(campos.nota);
    if (nota) f.nota = nota;
    else delete f.nota;
  }
  const nova = lista.map((x, j) => (j === i ? f : x));
  await salvar(brandId, nova);
  return nova;
}

/** Gira de vez o arquivo da foto (90° no sentido horário) e atualiza a URL com cache-busting. */
export async function girarFotoEstudio(brandId: string, id: string, graus: 90 | 180 | 270 = 90): Promise<FotoEstudio[]> {
  const lista = await carregarFotosEstudio(brandId);
  const atual = lista.find((f) => f.id === id);
  if (!atual) throw new FotoEstudioError("Foto não encontrada.");
  const path = caminhoDaUrl(atual.url) ?? arquivoPath(brandId, id, atual.semFundo);
  await ensureBucket(BUCKETS.fotosEstudio);
  const { data, error } = await fotos().download(path);
  if (error || !data) throw new Error(`Storage (baixar foto do estúdio): ${error?.message ?? "sem arquivo"}`);
  const girada = await girarArquivoDaFoto(Buffer.from(await data.arrayBuffer()), graus);
  // Mesmo formato, mesmo caminho: só a versão (?v=) muda.
  await enviarArquivo(path, girada, true);
  // Girou: os pontos da análise antiga não valem mais.
  const analise = await analisarFoto(girada.buf);
  const releitura = await carregarFotosEstudio(brandId);
  const nova = releitura.map((f) => {
    if (f.id !== id) return f;
    const { analise: _antiga, ...resto } = f;
    void _antiga;
    return { ...resto, url: urlPublica(path, Date.now()), ...(analise ? { analise } : {}) };
  });
  await salvar(brandId, nova);
  return nova;
}

/**
 * Troca o arquivo de uma foto (ex.: a versão com o fundo recortado no navegador), mantendo
 * etiquetas e nota. PNG transparente vira <id>.png com semFundo; o arquivo antigo de outro formato sai.
 */
export async function substituirArquivoFotoEstudio(brandId: string, id: string, buf: Buffer): Promise<FotoEstudio[]> {
  if (buf.length > FOTO_ENVIO_MAX_BYTES) throw new FotoEstudioError("A foto passa de 9 MB.");
  const lista = await carregarFotosEstudio(brandId);
  const atual = lista.find((f) => f.id === id);
  if (!atual) throw new FotoEstudioError("Foto não encontrada.");
  const tratada = await tratar(buf);
  const path = arquivoPath(brandId, id, tratada.semFundo);
  await enviarArquivo(path, tratada, true);
  const antigo = caminhoDaUrl(atual.url);
  const releitura = await carregarFotosEstudio(brandId);
  const nova = releitura.map((f) => {
    if (f.id !== id) return f;
    const { semFundo: _antes, ...resto } = f;
    void _antes;
    return { ...resto, url: urlPublica(path, Date.now()), ...(tratada.semFundo ? { semFundo: true } : {}) };
  });
  await salvar(brandId, nova);
  if (antigo && antigo !== path) await fotos().remove([antigo]).catch(() => undefined);
  return nova;
}

/** Remove a foto do catálogo E o arquivo do Storage. */
export async function removerFotoEstudio(brandId: string, id: string): Promise<FotoEstudio[]> {
  const lista = await carregarFotosEstudio(brandId);
  if (!lista.some((f) => f.id === id)) throw new FotoEstudioError("Foto não encontrada.");
  await ensureBucket(BUCKETS.fotosEstudio);
  const foto = lista.find((f) => f.id === id);
  // O arquivo atual (pela URL) e os dois formatos possíveis: nada fica para trás no Storage.
  const caminhos = [...new Set([foto ? caminhoDaUrl(foto.url) : null, arquivoPath(brandId, id), arquivoPath(brandId, id, true)].filter((c): c is string => Boolean(c)))];
  const { error } = await fotos().remove(caminhos);
  if (error) throw new Error(`Storage (remover foto do estúdio): ${error.message}`);
  const nova = lista.filter((f) => f.id !== id);
  await salvar(brandId, nova);
  return nova;
}

/**
 * Completa a análise de visão das fotos do catálogo que ainda não têm (ou estão numa versão antiga),
 * no máximo `max` por chamada. Relê o catálogo antes de salvar (não perde envios do painel no meio).
 */
export async function garantirAnalisesDoCatalogo(brandId: string, max = 4): Promise<FotoEstudio[]> {
  const lista = await carregarFotosEstudio(brandId);
  const pendentes = lista.filter((f) => !f.analise || f.analise.v < VERSAO_ANALISE).slice(0, max);
  if (!pendentes.length) return lista;
  const novas = new Map<string, NonNullable<FotoEstudio["analise"]>>();
  for (const f of pendentes) {
    try {
      const res = await fetch(f.url);
      if (!res.ok) continue;
      const a = await analisarFoto(Buffer.from(await res.arrayBuffer()));
      if (a) novas.set(f.id, a);
    } catch {
      // foto indisponível: tenta de novo numa próxima vez
    }
  }
  if (!novas.size) return lista;
  const releitura = await carregarFotosEstudio(brandId);
  const atualizada = releitura.map((f) => (novas.has(f.id) ? { ...f, analise: novas.get(f.id)! } : f));
  await salvar(brandId, atualizada);
  return atualizada;
}
