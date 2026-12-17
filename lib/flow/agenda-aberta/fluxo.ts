import "server-only";
import sharp from "sharp";
import type { BrandIdentityFull } from "@/lib/data/brand-profile";
import { resolvePalette } from "@/lib/design/palettes";
import { isApprovalCommand } from "@/lib/flow/commands";
import { desenharAgendaAberta, type MarcaDaArte } from "@/lib/flow/agenda-aberta/arte";
import { livresParaArte } from "@/lib/flow/agenda-aberta/dados";
import { aplicarEdicoesNaGrade, legendaAgendaAberta, montarGrade, resumoDaGrade, textoSemVagas, type AgendaAbertaEstado } from "@/lib/flow/agenda-aberta/grade";
import { lerEdicoesAgendaAberta, type PedidoAgendaAberta } from "@/lib/flow/agenda-aberta/pedido";
import { MARCA_NEUTRA } from "@/lib/marca/neutra";
import { uploadArt } from "@/lib/storage/artes";
import type { Conversation } from "@/lib/storage/conversation";

// Fluxo do story/post de AGENDA ABERTA no bot: gera a arte com os horários livres reais, aceita
// ajustes ("tira sábado", "tira o das 18h", "muda a foto de fundo", "deixa mais claro") e só depois
// da aprovação escreve o texto final. Estado na conversa (conv.agendaAberta), separado do post comum.

/** A arte em aprovação vale por 3 h; depois disso, "aprovado" volta a ser do fluxo normal. */
const TTL_MS = 3 * 3600_000;

export const BOTAO_AA = {
  aprovar: { id: "aa_aprovar", title: "✅ Aprovar arte" },
  ajustar: { id: "aa_ajustar", title: "✏️ Ajustar" },
} as const;

const DICAS = 'Para ajustar, é só escrever: "tira sábado", "tira o das 18h", "muda a foto de fundo", "deixa mais escuro", "sem foto" ou "faz no formato do feed".';

/** O que o fluxo precisa do pipeline (envio e marca), sem depender dele. */
export interface CanalAgendaAberta {
  conv: Conversation;
  tag: string;
  texto(msg: string): Promise<void>;
  botoes(msg: string, botoes: { id: string; title: string }[]): Promise<void>;
  /** Envia a imagem e espera ela chegar antes da próxima mensagem. */
  imagem(url: string, legenda: string): Promise<void>;
  marca(): Promise<BrandIdentityFull>;
}

export function agendaAbertaAtiva(conv: Conversation): AgendaAbertaEstado | null {
  const e = conv.agendaAberta;
  return e && Date.now() - Date.parse(e.em) < TTL_MS ? e : null;
}

function marcaDaArte(b: BrandIdentityFull): MarcaDaArte {
  const p = resolvePalette(b.nichoCategoria, "", b.paleta ?? null);
  const insta = b.instaName?.replace(/^@/, "").trim();
  return {
    paleta: { fundo: p.fundo, titulo: p.titulo, destaque: p.destaque, texto: p.texto },
    logoUrl: b.logoUrl ?? null,
    nome: b.nomeMarca || MARCA_NEUTRA.nome,
    handle: insta ? `@${insta}` : null,
  };
}

/** Fotos reais do estúdio boas para fundo (sem recortes). */
function fotosDeFundo(b: BrandIdentityFull): string[] {
  return (b.fotosEstudio ?? []).filter((f) => !f.semFundo && f.analise?.tipo !== "recorte").map((f) => f.url);
}

async function desenharEEnviar(e: AgendaAbertaEstado, canal: CanalAgendaAberta, intro: string): Promise<void> {
  const brand = await canal.marca();
  const t = Date.now();
  const png = await desenharAgendaAberta(e.dias, marcaDaArte(brand), { formato: e.formato, tom: e.tom, fotoUrl: e.foto?.url ?? null });
  const jpeg = await sharp(png).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
  const imageUrl = await uploadArt(`agenda-aberta/${brand.brandId ?? "marca"}/v${e.versao}-${Date.now()}.jpg`, jpeg);
  console.log(`${canal.tag}: agenda aberta v${e.versao} (${e.formato}, ${e.tom}${e.foto ? ", com foto" : ""}, ${e.dias.length} dia(s)) em ${Date.now() - t} ms — ${imageUrl}`);
  const salvo: AgendaAbertaEstado = { ...e, imageUrl, em: new Date().toISOString() };
  canal.conv.agendaAberta = salvo;
  await canal.imagem(imageUrl, intro);
  await canal.botoes(`${resumoDaGrade(e.dias)}\n\nSe estiver tudo certo, toque em *Aprovar arte* e eu mando o texto para postar.\n${DICAS}`, [BOTAO_AA.aprovar, BOTAO_AA.ajustar]);
}

/** Pedido novo de arte de agenda aberta (com a foto que ela mandou junto, se mandou). */
export async function iniciarAgendaAberta(pedido: PedidoAgendaAberta, canal: CanalAgendaAberta, fotoPropria?: string): Promise<void> {
  const livres = await livresParaArte(pedido).catch((err) => {
    console.error(`${canal.tag}: agenda aberta — falha ao ler os horários:`, err);
    return undefined;
  });
  if (livres === undefined) return canal.texto("Não consegui acessar a agenda agora 😕 Tente de novo em instantes.");
  if (!livres || !livres.dias.length) {
    console.log(`${canal.tag}: agenda aberta — sem horários livres (${JSON.stringify(pedido.periodo)})`);
    return canal.texto(textoSemVagas(pedido.periodo));
  }
  let foto: AgendaAbertaEstado["foto"] = fotoPropria ? { url: fotoPropria, propria: true } : null;
  if (!foto && pedido.fundo === "foto") {
    const recente = canal.conv.ultimaFoto && Date.now() - Date.parse(canal.conv.ultimaFoto.em) < 3600_000 ? canal.conv.ultimaFoto.url : null;
    const doEstudio = fotosDeFundo(await canal.marca())[0];
    foto = recente ? { url: recente, propria: true } : doEstudio ? { url: doEstudio, propria: false, indice: 0 } : null;
  }
  const estado: AgendaAbertaEstado = {
    em: new Date().toISOString(),
    formato: pedido.formato,
    tom: pedido.fundo === "escuro" ? "escuro" : "claro",
    foto,
    dias: livres.dias,
    versao: 1,
  };
  console.log(`${canal.tag}: AGENDA ABERTA — ${pedido.formato}, ${livres.dias.length} dia(s) com vaga (atendimento base ${livres.duracaoMin} min)`);
  await desenharEEnviar(estado, canal, livres.dias.length === 1 ? "Sua agenda aberta com os horários livres desse dia ✨" : "Sua agenda aberta com os horários livres dos próximos dias ✨");
}

/** Aprovação: texto definitivo (só agora) e fim do fluxo. */
async function aprovar(e: AgendaAbertaEstado, canal: CanalAgendaAberta): Promise<void> {
  canal.conv.agendaAberta = undefined;
  console.log(`${canal.tag}: agenda aberta v${e.versao} aprovada — enviando o texto`);
  const intro = e.formato === "story" ? "Arte aprovada ✅ Para o story:" : "Arte aprovada ✅ Legenda pronta para o feed:";
  await canal.texto(`${intro}\n\n${legendaAgendaAberta(e.dias, e.formato, e.versao - 1)}`);
}

/**
 * Mensagem com a arte de agenda aberta em aprovação. true = era deste fluxo (já respondido);
 * false = não é um ajuste desta arte (o pipeline segue o caminho normal).
 */
export async function tratarMensagemAgendaAberta(texto: string, fotoUrl: string | undefined, canal: CanalAgendaAberta, hoje: string): Promise<boolean> {
  const e = agendaAbertaAtiva(canal.conv);
  if (!e) return false;
  if (!fotoUrl && isApprovalCommand(texto)) {
    await aprovar(e, canal);
    return true;
  }
  const edicoes = texto ? lerEdicoesAgendaAberta(texto, hoje, e.dias.map((d) => d.dia)) : [];
  if (!edicoes.length && !fotoUrl) return false;

  let prox: AgendaAbertaEstado = { ...e, versao: e.versao + 1 };
  const mudou: string[] = [];
  if (fotoUrl) {
    prox.foto = { url: fotoUrl, propria: true };
    mudou.push("usei a sua foto no fundo");
  }
  for (const ed of edicoes) {
    if (ed.tipo === "tom") {
      prox.tom = ed.tom;
      mudou.push(ed.tom === "claro" ? "deixei mais claro" : "deixei mais escuro");
    } else if (ed.tipo === "formato") {
      prox.formato = ed.formato;
      prox.dias = montarGrade(prox.dias, ed.formato);
      mudou.push(ed.formato === "feed" ? "passei para o formato do feed (4:5)" : "passei para o formato de story (9:16)");
    } else if (ed.tipo === "foto" && !ed.ligar) {
      prox.foto = null;
      mudou.push("tirei a foto (fundo liso)");
    } else if ((ed.tipo === "foto" && ed.ligar) || ed.tipo === "trocarFoto") {
      if (fotoUrl) continue;
      const fotos = fotosDeFundo(await canal.marca());
      if (!fotos.length) {
        await canal.texto("Ainda não tem fotos do estúdio no painel 😕 Me manda uma foto aqui que eu coloco no fundo.");
        return true;
      }
      const atual = prox.foto?.indice ?? -1;
      const indice = ed.tipo === "trocarFoto" || prox.foto ? (atual + 1) % fotos.length : 0;
      prox.foto = { url: fotos[indice], propria: false, indice };
      mudou.push(ed.tipo === "trocarFoto" ? "troquei a foto de fundo" : "coloquei uma foto do estúdio no fundo");
    }
  }
  const tirar = edicoes.filter((ed) => ed.tipo === "tirarDia" || ed.tipo === "tirarHora");
  if (tirar.length) {
    const dias = aplicarEdicoesNaGrade(prox.dias, tirar);
    if (!dias.length) {
      await canal.texto(textoSemVagas({ tipo: "proximos" }, true));
      return true;
    }
    prox = { ...prox, dias };
    mudou.push("ajustei os horários");
  }
  console.log(`${canal.tag}: agenda aberta — ajuste: ${mudou.join(", ")}`);
  await desenharEEnviar(prox, canal, `Pronto: ${mudou.join(", ")} ✨`);
  return true;
}

/** Botões da arte de agenda aberta. */
export async function botaoAgendaAberta(id: string, canal: CanalAgendaAberta): Promise<void> {
  const e = agendaAbertaAtiva(canal.conv);
  if (!e) return canal.texto("Essa arte de agenda aberta já não está mais em aprovação. Se quiser, peça de novo: \"story de agenda aberta da semana\".");
  if (id === BOTAO_AA.aprovar.id) return aprovar(e, canal);
  return canal.texto(DICAS);
}
