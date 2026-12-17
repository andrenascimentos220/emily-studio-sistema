// Textos enviados ao cliente no WhatsApp ao longo do fluxo. As mensagens operacionais têm
// variações (sorteadas) para a conversa não soar robótica; as instruções longas são fixas.

import type { ArtFormat } from "@/lib/design/layouts";

// O feed sai em 4:5 (1080×1350), o retrato que mais ocupa a tela no Instagram.
const FORMATO: Record<ArtFormat, string> = { feed: "feed (4:5)", story: "story (9:16)" };

/** Sorteia uma variação (injetável nos testes). */
let aleatorio: () => number = Math.random;
export function setMessageRandom(fn: () => number): void {
  aleatorio = fn;
}
const pick = <T,>(opcoes: readonly T[]): T => opcoes[Math.floor(aleatorio() * opcoes.length) % opcoes.length];

/** "Oi, Maria!" ou só "Oi!" quando o nome não é conhecido. */
const ola = (nome: string | null, saudacao = "Oi") => (nome ? `${saudacao}, ${nome}!` : `${saudacao}!`);
/** ", Maria" ou "" (para encaixar o nome no meio da frase). */
const vocativo = (nome: string | null) => (nome ? `, ${nome}` : "");

export const MSG = {
  // Confirmações de andamento: só saem quando o trabalho demora (ver ACK_DELAY_MS no pipeline),
  // então soam como "quase lá", nunca como um "recebi" atrasado.

  /** Pedido novo demorando um pouco mais. */
  recebido: (nome: string | null) =>
    pick([
      `Tô caprichando na sua arte${vocativo(nome)}, já te mando ✨`,
      "Quase pronta, finalizando os detalhes da arte 🎨",
      `Só mais um instante${vocativo(nome)}, a arte já está saindo ✨`,
    ]),

  /** Ajuste demorando um pouco mais. */
  ajustandoAgora: (nome: string | null) =>
    pick([
      "Ajustando aqui, já te mando 🎨",
      `Quase lá${vocativo(nome)}, finalizando o ajuste ✨`,
      "Só mais um instante, a nova versão já está saindo 🎨",
    ]),

  /** Ajuste só na legenda (a arte continua igual). */
  reescrevendoLegenda: (nome: string | null) =>
    pick([
      `Pode deixar${vocativo(nome)}! ✍️ Vou reescrever a legenda com outra abordagem.`,
      `Boa ideia${vocativo(nome)}! ✍️ Escrevendo uma legenda nova, mais envolvente.`,
      `${ola(nome, "Combinado")} ✍️ Já estou criando outra legenda pra você.`,
    ]),

  /** Cliente insatisfeito: pede desculpas e promete uma versão realmente diferente. */
  desculpasRefazendo: (nome: string | null) =>
    `Desculpa${vocativo(nome)} 🙏 Tô fazendo uma versão bem diferente, já te mando.`,

  /** Dúvida respondida pelo GPT, com fallback. */
  duvida: (resposta: string) =>
    resposta.trim() ||
    "Funciona assim: você me conta por texto ou áudio a promoção que quer divulgar (pode mandar uma foto real também), " +
      "eu crio a arte e a legenda em instantes, você pede os ajustes que quiser e aprova com *APROVAR*. 😉",

  nadaParaCancelar: "Não tem nenhuma arte aguardando aprovação para cancelar. Quando quiser, é só me mandar um novo pedido. 😉",

  /**
   * Resposta a uma saudação. Na primeira conversa explica como funciona; depois é curta,
   * citando de leve a arte pendente (se houver). `jaConversando`: o bot falou há pouco, então
   * não repete "Oi" (evita a saudação duplicada quando a Meta reenvia ou a cliente manda "oi" de novo).
   */
  saudacao: (nome: string | null, artePendente: string | null, primeiraVez: boolean, jaConversando = false) => {
    if (primeiraVez) {
      return (
        `${ola(nome)} 😊 Que bom ter você por aqui!\n\n` +
        "Vamos criar seu próximo post? Você pode começar de dois jeitos:\n\n" +
        "📸 *Com uma foto real*: me envie uma foto do seu procedimento ou produto e eu monto a arte com ela.\n\n" +
        "🎙️ *Só descrevendo*: me diga por áudio ou texto o que quer divulgar (ex: \"extensão de cílios por R$ 120 neste sábado\") e eu uso nosso banco de fotos profissionais."
      );
    }
    if (artePendente) {
      return jaConversando
        ? `Tô por aqui 😊 A arte de *${artePendente}* segue esperando: aprova ou ajusto algo?`
        : pick([
            `${ola(nome)} 😊 Sua arte de *${artePendente}* continua aqui te esperando. Quer aprovar ou ajustar alguma coisa?`,
            `${ola(nome, "Olá")} A arte de *${artePendente}* está prontinha: aprova ou quer mudar algo? ✨`,
          ]);
    }
    if (jaConversando) return pick(["Tô por aqui 😊 O que vamos divulgar?", "Pode mandar 😉 Qual é o próximo post?"]);
    return pick([
      `${ola(nome)} 😊 Que bom te ver! O que vamos divulgar hoje?`,
      `${ola(nome, "Olá")} ✨ Bora criar o próximo post? Me conta a novidade.`,
      `${ola(nome, "E aí")} 😊 Qual promoção vamos colocar no ar hoje?`,
    ]);
  },

  /** Reclamação com um pedido específico: desculpa e ajusta só o que foi pedido. */
  desculpasAjustando: (nome: string | null) =>
    pick([`Foi mal${vocativo(nome)} 🙏 Já corrijo isso.`, "Entendi, desculpa 🙏 Corrigindo agora."]),

  /** O pedido não mudaria nada na arte: pede um detalhe em vez de inventar outra arte. */
  /** Pedido de cor sem dizer onde: pergunta o elemento (a resposta curta completa o pedido). */
  qualElementoCor: (daMarca: boolean) =>
    daMarca
      ? pick([
          "Claro! 🎨 Onde você quer as cores da logo: no título, nos textos menores ou no destaque (selo e botão)?",
          "Bora usar as cores da marca 💕 Em qual parte: título, subtítulo/textos ou destaque (selo e botão)?",
        ])
      : pick([
          "Qual cor você quer mudar? 🎨 O fundo, o título, os textos menores ou o destaque (selo e botão)?",
          "Me diz em qual parte fica a cor nova: fundo, título, textos ou destaque (selo e botão)? 😉",
        ]),

  /** A foto já foi até a borda daquele lado: diz isso e mostra o caminho (afastar abre o quadro). */
  /**
   * Foto sem sobra para o lado pedido. `jaAberta` = a foto já está no enquadramento mais aberto (zoom
   * mínimo): NUNCA sugerir "afasta" (seria um loop contraditório) — só o que dá para fazer de verdade.
   */
  fotoNoLimite: (lados: string[], semSobra = false, jaAberta = false) => {
    const lado = lados.join(" e ");
    if (jaAberta) {
      return `📸 A foto já aparece inteira ${/direito|esquerdo/.test(lado) ? "na largura" : "na altura"}, sem sobra para mover. ` +
        'Posso *aproximar o rosto*, *girar a foto*, trocar para um *estilo com a foto maior* ou usar outra foto que você me mandar.';
    }
    const porque = semSobra
      ? `Nesta disposição a foto já aparece de ponta a ponta ${/direito|esquerdo/.test(lado) ? "na largura" : "na altura"}, então não sobra imagem para mover ${lado.replace(/^do lado /, "para o lado ").replace(/^de cima/, "para cima").replace(/^de baixo/, "para baixo")}.`
      : `A foto já chegou no limite ${lado}: ali não sobra mais imagem para mostrar.`;
    return `📸 ${porque} Se quiser ver mais, me pede *"afasta a foto"* que eu abro o enquadramento 😉`;
  },

  /** "Usa outra foto" com a foto da cliente na arte e nenhuma outra dela no post. */
  semOutraFoto: '📸 Essa é a única foto sua que tenho neste post. Me manda a outra foto aqui que eu coloco na arte (ou diz *"usa foto do banco"*).',

  /** "Coloque os benefícios" e não deu para escrever benefícios confiáveis agora. */
  semBeneficios: "Não consegui escrever os benefícios agora 😕 Me manda 3 ou 4 em tópicos (um por linha) que eu coloco na arte.",

  fotoJaCentralizada:
    "📸 A foto já está centralizada no assunto (olho/rosto). Se quiser, posso puxar um pouco para um lado, aproximar ou afastar 😉",

  naoEntendiAjuste: () =>
    pick([
      "Não entendi bem o que mudar 🤔 Me diz o quê: o título, uma cor, a foto, o estilo…?",
      "Hmm, o que você quer mudar exatamente? Pode ser o texto, a cor, a foto ou a disposição 😉",
    ]),

  /**
   * Imagem usada só como referência de estilo: diz o que foi aproveitado e, sem prometer, o que o
   * motor não copia (ilustrações, enfeites) — a imagem nunca é colada dentro da arte.
   */
  referenciaUsada: (aproveitado: string[], fora: string[]) => {
    const lista = aproveitado.length > 1 ? `${aproveitado.slice(0, -1).join(", ")} e ${aproveitado[aproveitado.length - 1]}` : aproveitado[0] ?? "o clima";
    const semCopiar = fora.length ? ` Elementos desenhados (${fora.join(", ").toLowerCase()}) eu não copio: o clima vem das cores, da disposição e do texto.` : "";
    return `🎨 Usei a sua imagem só como referência, sem colar ela na arte: peguei ${lista}.${semCopiar}`;
  },

  /** Pediu "nesse estilo", mas não há imagem de referência recente. */
  referenciaSemImagem: "🎨 Me manda a imagem de referência aqui (print ou post) que eu sigo o estilo e as cores dela.",

  /** A cliente quer a foto dela, mas nenhuma foto recente foi encontrada. */
  pedirFoto: "📸 Me manda a foto aqui que eu coloco na arte.",

  /** Pediu "troca a foto" com a foto dela na arte: não troca pelo banco sem pedido explícito. */
  trocarFotoPropria: '📸 Mantive a sua foto. Para trocar, me manda a nova aqui (ou diz "usa uma foto do banco").',

  artePronta: (formato: ArtFormat) =>
    pick([
      `✨ Sua arte para o ${FORMATO[formato]} está pronta!`,
      `Prontinho! Olha a arte para o ${FORMATO[formato]} 👆`,
      `✨ Olha só como ficou (${FORMATO[formato]}).`,
    ]),

  /** Legenda de cada imagem quando a primeira arte vem em 2 opções de estilo. */
  opcaoArte: (n: 1 | 2, estilo: string) => `*Opção ${n}* · estilo ${estilo}`,

  /** Depois das 2 opções: escolher já aprova a arte; ajuste sem escolher vale para a opção 1. */
  escolhaOpcoes: (primeiraVez: boolean) =>
    primeiraVez
      ? "Fiz 2 opções de estilo para você escolher 👀\n\n" +
        "✅ Toque na que preferir (ou responda *1* ou *2*) e eu já escrevo a legenda.\n" +
        "✏️ Quer mudar algo? Diga o que e em qual: \"a 2, mas com fundo claro\". Sem dizer qual, ajusto a opção 1."
      : pick([
          "Qual das duas você prefere? Responda *1* ou *2* 😊",
          "Fiz 2 estilos: fico com a 1 ou com a 2? ✨",
          "Escolhe a sua: *1* ou *2*? Se quiser, já diga o ajuste junto (\"a 2, com o título maior\").",
        ]),

  /** A cliente escolheu uma opção e pediu um ajuste junto. */
  opcaoEscolhida: (n: 1 | 2) => `👍 Fico com a opção ${n} e já ajusto.`,

  versaoAjustada: (versao: number, formato: ArtFormat, resumo: string, estilo: string) =>
    `✏️ Versão ${versao} (${FORMATO[formato]} · estilo ${estilo})` + (resumo ? `: ${resumo.replace(/\.$/, "")}.` : "."),

  /**
   * Convite depois de cada versão da arte (a legenda só vem depois da aprovação). Completo, com
   * exemplos, só na primeira vez; depois, curto e variado.
   */
  pedidoAprovacaoArte: (primeiraVez: boolean, versao: number) => {
    if (primeiraVez) {
      return (
        "Gostou da arte? 👀\n\n" +
        "✅ Toque em *Aprovar arte* (ou responda *APROVAR*) e eu escrevo a legenda final.\n" +
        "✏️ Ou me diga o que mudar, por texto ou áudio — pode pedir várias coisas juntas. Exemplos:\n" +
        "• \"mude o preço para 40 reais\" ou \"troca o título\"\n" +
        "• \"tira o marrom do fundo\" ou \"título em dourado\"\n" +
        "• \"tira um pouco o zoom\", \"gira a foto\" ou \"clareia a foto\"\n" +
        "• \"faz em story\", \"troca a foto\" ou \"desfaz\""
      );
    }
    const curtas = [
      "E aí, o que achou? 😊 Aprova a arte ou me diz o que ajustar.",
      "Ficou do jeito que você queria? Se sim, é só aprovar ✨",
      "Me conta: aprovamos a arte ou mexo em mais alguma coisa? 💬",
      "Curtiu? Aprovando a arte, eu já escrevo a legenda 😉",
      "Tudo certo com a arte? Se quiser voltar à anterior, é só dizer \"desfaz\".",
    ];
    return curtas[(versao + Math.floor(aleatorio() * 2)) % curtas.length];
  },

  /** Story aprovado: no lugar da legenda vai o kit rápido (story não leva legenda nem hashtags). */
  kitStoryIntro: (nome: string | null) =>
    `Story aprovado${vocativo(nome)}! ✅ Story não leva legenda nem hashtags, então aqui vai um kit rápido para os adesivos 👇`,
  /** "Outra legenda" num story: outra frase do kit. */
  kitStoryNovo: "✍️ Outra sugestão para os adesivos do story 👇",

  /**
   * Briefing relâmpago (pedido de campanha curto): UMA mensagem leve com só o que faltou. A cliente
   * responde por texto ou áudio, ou toca em "⚡ Gerar direto".
   */
  briefingRelampago: (b: { faltam: string[]; cursos: string[] }, endereco?: string | null) => {
    const PERGUNTAS: Record<string, string> = {
      curso: b.cursos.length ? `Qual curso entra na arte? (ex.: ${b.cursos.join(", ")})` : "Qual curso entra na arte?",
      oferta: "Desconto ou valor?",
      modalidade: "VIP ou turma?",
      data: "Data ou horário?",
      urgencia: "Até quando vale?",
      bonus: "Tem bônus ou diferencial (certificado, apostila…)?",
      endereco: `Incluo o endereço${endereco ? ` (${endereco})` : ""} na arte?`,
    };
    const itens = b.faltam.map((k) => PERGUNTAS[k]).filter(Boolean);
    return `⚡ Pra o pôster da campanha sair completo, me conta rapidinho (pode ser áudio):\n${itens.map((i) => `• ${i}`).join("\n")}\n\nResponda só o que quiser. Ou toque em *⚡ Gerar direto* que eu faço com o que você já mandou.`;
  },

  /** Etapa da legenda: o assunto do post foi corrigido (a arte aprovada fica). */
  assuntoCorrigido: (servicos: string[]) =>
    `📝 Corrigi o assunto do post para *${servicos.join(", ")}*: a legenda e as hashtags agora falam disso. A arte aprovada continua como estava.`,

  /** Post com perfil de campanha de impacto: a opção 1 sai no Campanha Pro. */
  campanhaPro: (composicoes: readonly [string, string] | null, comOpcao2: boolean) =>
    composicoes
      ? `🔥 As 2 opções vieram no estilo *Campanha Pro* (pôster de campanha), em disposições diferentes: a opção 1 em *${composicoes[0]}* e a opção 2 em *${composicoes[1]}*. Se preferir algo mais editorial/claro, é só pedir outro estilo.`
      : `🔥 Fiz a ${comOpcao2 ? "opção 1" : "arte"} no estilo *Campanha Pro* (pôster de campanha)${comOpcao2 ? "; a opção 2 segue o seu estilo de sempre" : ""}.`,

  /** Antes da legenda final (enviada logo depois). */
  legendaFinalIntro: (nome: string | null) =>
    pick([
      `Arte aprovada${vocativo(nome)}! ✅ Agora a legenda final 👇`,
      "✅ Arte aprovada! Escrevi a legenda para acompanhar 👇",
      `Perfeito${vocativo(nome)}! ✅ Aqui vai a legenda do post 👇`,
    ]),

  /** Depois da legenda (nova ou ajustada): pede a aprovação final. */
  pedidoAprovacaoFinal: (publicaNoInstagram: boolean, primeiraVez: boolean) =>
    (primeiraVez
      ? "Quer mudar algo na legenda? Pode pedir: mais curta, mais divertida, outro foco, incluir uma informação…\n\n"
      : pick(["Gostou da legenda? ", "Legenda ok? ", "Que tal? "])) +
    (publicaNoInstagram ? "Aprovando, eu publico no Instagram. 🚀" : "Aprovando, arte e legenda ficam prontas para postar. ✅"),

  /** Ajuste só na legenda (etapa da legenda). */
  legendaAjustada: (resumo: string) =>
    `✍️ Legenda ajustada${resumo ? ` (${resumo.replace(/\.$/, "")})` : ""} 👇`,

  /** Pedido de legenda durante a etapa da arte: fica anotado para a legenda final. */
  legendaAnotada: (resumo: string, mudouArte: boolean) =>
    `✍️ Anotado para a legenda: ${resumo.replace(/^legenda: /, "")}.` +
    (mudouArte ? "" : " Eu aplico assim que você aprovar a arte."),

  /** Avisa com transparência o que não foi possível aplicar. */
  naoSuportado: (itens: string[], aplicouAlgo: boolean) =>
    (aplicouAlgo ? "ℹ️ Só não consegui: " : "Isso eu ainda não consigo fazer: ") +
    itens.map((i) => i.replace(/\.$/, "")).join("; ") +
    "." +
    (aplicouAlgo ? "" : " Posso mudar cores, textos, botão, estilo e disposição, formato, logo e a foto (trocar, zoom, posição, girar, luz, contraste e cor)."),

  /** Retoque DENTRO da foto (cílios mais cheios, olheira, cor do olho): aviso honesto + o que dá para fazer. */
  retoqueNaFoto: (itens: string[]) =>
    `📸 Retocar detalhes dentro da foto eu não consigo (${itens.join("; ")}): eu não edito a pessoa na imagem. ` +
    'Posso trocar por outra foto do banco (é só dizer *"troca a foto"*) ou usar uma foto sua com o resultado: me manda aqui no WhatsApp que eu coloco na arte.',
  /** "Volta a imagem que tava" sem uma foto diferente no histórico. */
  semFotoAnterior:
    '📸 Esta arte sempre teve essa mesma foto, então não tem uma anterior para voltar. Se quiser outra, diga *"troca a foto"* ou me mande uma foto sua.',

  /** Valores que não puderam ser aplicados (no limite, inválidos). */
  avisos: (itens: string[]) => `ℹ️ Não deu para aplicar: ${itens.join("; ")}.`,
  /** Zoom pedido para afastar com a foto já inteira na janela (Kit Editorial): nada de versão falsa. */
  fotoJaAberta:
    "📸 A foto já aparece inteira, no enquadramento mais aberto. Posso *girar a foto*, trocar para um *estilo com a foto maior* ou usar outra foto que você me mandar.",

  desfeito: (versao: number) => `↩️ Voltei para a versão anterior (agora é a versão ${versao}).`,
  nadaParaDesfazer: "Essa já é a primeira versão da arte, não tem alteração para desfazer 😉",

  /** Toque em "Ajustar". */
  comoAjustar:
    "Claro! Me diz o que mudar, por texto ou áudio 🎨 Exemplos:\n" +
    "• Estilo: \"estilo revista off-white\", \"estilo tipográfico\", \"bloco de cor\" ou \"troca o estilo\"\n" +
    "• Cores e textos: \"fundo mais claro\", \"título em rosa\", \"outra frase mais chamativa\", \"muda o preço para 40\"\n" +
    "• Selo, botão e tamanho: \"tira o selo\", \"sem o botão\", \"aumenta o texto\"\n" +
    "• Foto: \"usa a minha foto\", \"troca a foto\", \"tira o zoom\"\n" +
    "• Versões: \"volta pra anterior\", \"pega a versão 2\" — ou responda (citando) a arte que você gostou\n" +
    "• Formato: \"faz em story\"",

  /** A versão pedida ("pega a versão 9") não existe mais no histórico do post. */
  versaoNaoEncontrada: (n: number, atual: number) =>
    `Não encontrei a versão ${n} 🤔 Este post está na versão ${atual} — me diz qual você quer (ou responda citando a arte).`,

  /** Pediu uma versão que é igual à arte atual. */
  jaEhEssaVersao: (n: number) => `A arte atual já está igual à versão ${n} 😉 Quer mudar mais alguma coisa nela?`,

  /** A cor pedida precisou ficar mais fechada para dar leitura (a mensagem informa a cor real). */
  corAjustadaLeitura: "ℹ️ Fechei um pouco o tom pedido para o texto ficar legível sobre esse fundo (é a cor que está na arte).",

  arteJaAprovada: "A arte já foi aprovada 😉 Confira a legenda acima: aprova ou me diz o que mudar nela.",

  reativado: (versao: number) => `🔁 Voltei com esta arte (versão ${versao}).`,

  usandoFoto: (nome: string | null) =>
    pick([`📸 Montando com a sua foto${vocativo(nome)}, já te mando.`, "📸 Foto ótima! A arte com ela já está saindo."]),

  fotoDeitada: "🔄 A sua foto chegou deitada? Toque em *Girar a foto* (ou responda *gira a foto*) que eu coloco em pé.",
  /** Nas 2 opções os 3 botões já estão ocupados: o lembrete de girar vai no texto. */
  fotoDeitadaOpcoes: "🔄 A foto chegou deitada? Diga *a 1 e gira a foto* (ou *a 2 e gira a foto*) que eu coloco em pé.",
  /** "Usa essa foto" chegando depois de a arte já ter saído com ela. */
  fotoJaAplicada: (versao: number) => `✅ Essa foto já está aplicada na versão ${versao} aí em cima. Quer mudar mais alguma coisa?`,
  /** "usa a foto da opção 2 na opção 1" com a mesma foto nas duas. */
  mesmaFotoNasOpcoes: (de: 1 | 2) =>
    `As duas opções já usam a mesma foto — só o recorte muda com o estilo. Mantive a sua foto e trouxe o enquadramento da opção ${de}.`,
  /** Campanha sazonal aplicada (criação ou edição). */
  campanhaSazonal: (nome: string, nomePaleta: string, comOpcao2: boolean) =>
    `🎁 Usei as cores de ${nome} (${nomePaleta}) só neste post${comOpcao2 ? " — a opção 2 equilibra o tema com as cores da marca" : ""}. ` +
    "Para voltar, diga *volta para as cores da marca*.",
  comoVoltarCoresDaMarca: "As cores da data valem só para este post. Para voltar, diga *volta para as cores da marca*.",
  mesmaFotoSemMudanca:
    "As duas opções já usam a mesma foto — só o recorte muda com o estilo de cada uma. Mantive a sua foto; se quiser, peça *aproxima a foto* ou *mostra mais o rosto*.",

  fotoGuardada:
    "📸 Foto recebida! Agora me diga (texto ou áudio) o que você quer divulgar e eu uso essa foto na arte.",

  limiteVersoes: (max: number) =>
    `Chegamos a ${max} versões desta arte. Aprove a última ou mande um novo pedido descrevendo o post do zero.`,

  aprovadaSemInstagram:
    "✅ Tudo aprovado!\n\nA publicação automática no Instagram ainda não está ativada nesta conta, " +
    "então a arte e a legenda acima já estão prontas para você postar.",

  publicando: "✅ Aprovado! Publicando no Instagram…",

  publicado: (formato: ArtFormat, permalink: string | null) =>
    `🎉 Publicado no ${formato === "story" ? "story" : "feed"} do Instagram!` +
    (permalink ? `\n${permalink}` : ""),

  falhaPublicacao:
    "⚠️ A arte foi aprovada, mas a publicação automática no Instagram falhou. " +
    "A arte e a legenda acima estão prontas para postar manualmente.",

  cancelado: "Tudo bem, cancelei essa arte. Quando quiser, é só me mandar um novo pedido. 😉",

  nadaPendente:
    "Não encontrei nenhuma arte aguardando aprovação. Me mande (texto ou áudio) o que você quer divulgar!",

  falhaGeracao:
    "😕 Não consegui gerar a arte agora. Pode tentar de novo em alguns minutos?",

  falhaAjuste:
    "😕 Não consegui refazer a arte agora. A versão anterior continua valendo: aprove ou tente o ajuste de novo.",
} as const;
