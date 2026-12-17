// Normalização de termos do nicho em textos do cliente (digitados ou transcritos pelo Whisper):
//   1) dicionário de erros comuns de transcrição/digitação ("sios" → "cílios")
//   2) aproximação com os serviços cadastrados no painel (1 letra de diferença, sem acento)

/** Fronteira de palavra que entende acentos (\b do JS não entende). */
const W = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, "giu");

const DICTIONARY: [RegExp, string][] = [
  [W("s[ií]os|s[ií]lios|scílios|c[eé]lios|c[ií]lius|s[ií]lius|c[ií]lhos|s[ií]lhos|c[ií]lio s"), "cílios"],
  [W("cilios"), "cílios"],
  [W("sombrancelhas|sobrancelias|sobranselhas|sobrançelhas|sombracelhas"), "sobrancelhas"],
  [W("sombrancelha|sobrancelia|sobranselha|sobrançelha|sombracelha"), "sobrancelha"],
  [W("lesh|lech|léxi|lexi lifting"), "lash"],
  [W("lash lift"), "lash lifting"],
  [W("micro pigmenta[çc][ãa]o|micropigmenta[çc]ao"), "micropigmentação"],
  [W("brou lamination|brow lamina[çc][ãa]o|brow laminei[sç]on"), "brow lamination"],
  [W("fio-a-fio|fio à fio"), "fio a fio"],
  [W("volume russu|volume rus[oó]"), "volume russo"],
  [W("extens[ãa]o de cilios"), "extensão de cílios"],
];

const deaccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Mantém a caixa da palavra original (Cílios / CÍLIOS / cílios). */
function withCase(original: string, word: string): string {
  if (original === original.toLocaleUpperCase("pt-BR")) return word.toLocaleUpperCase("pt-BR");
  if (original[0] === original[0].toLocaleUpperCase("pt-BR")) return word[0].toLocaleUpperCase("pt-BR") + word.slice(1);
  return word;
}

export function normalizeNicheTerms(text: string, servicos: readonly string[] = []): string {
  let out = text;
  for (const [re, fix] of DICTIONARY) out = out.replace(re, (m) => withCase(m, fix));

  // Palavras dos serviços da marca (≥ 5 letras): corrige variações com 1 letra de diferença.
  const vocab = new Map<string, string>();
  for (const s of servicos) {
    for (const w of s.toLocaleLowerCase("pt-BR").split(/[^\p{L}]+/u)) {
      if (w.length >= 5) vocab.set(deaccent(w), w);
    }
  }
  if (!vocab.size) return out;
  return out.replace(/\p{L}{5,}/gu, (m) => {
    const d = deaccent(m);
    if (vocab.has(d)) return withCase(m, vocab.get(d)!);
    for (const [k, w] of vocab) {
      if (d === `${k}s` || k === `${d}s`) continue; // singular/plural não é erro de grafia
      if (distance(d, k) === 1) return withCase(m, w);
    }
    return m;
  });
}
