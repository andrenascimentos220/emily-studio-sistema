// Textos em PT-BR sem depender de Intl (funções puras, seguras no navegador e no servidor).
// Motivo: o navegador embutido de alguns apps (ex.: Instagram no Android) não traz os dados
// de locale pt-BR e o toLocaleDateString devolvia lixo ("Continuar · %?! às 09:00").

const SEMANA_CURTA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;
const SEMANA_LONGA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"] as const;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

function partes(dia: string): { a: number; m: number; d: number; dow: number } | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!r) return null;
  const [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  return { a, m, d, dow: new Date(Date.UTC(a, m - 1, d)).getUTCDay() };
}

const dd = (n: number) => String(n).padStart(2, "0");

/** "2026-11-26" → "qui, 26/11" */
export function diaCurtoPt(dia: string): string {
  const p = partes(dia);
  return p ? `${SEMANA_CURTA[p.dow]}, ${dd(p.d)}/${dd(p.m)}` : dia;
}

/** "2026-11-26" → "nov" */
export function mesCurtoPt(dia: string): string {
  const p = partes(dia);
  return p ? MESES[p.m - 1].slice(0, 3) : "";
}

/** "2026-11-26" → "Quinta-feira, 26 de novembro" */
export function diaLongoPt(dia: string): string {
  const p = partes(dia);
  if (!p) return dia;
  const s = `${SEMANA_LONGA[p.dow]}, ${p.d} de ${MESES[p.m - 1]}`;
  return s[0].toUpperCase() + s.slice(1);
}

const CONECTIVOS = new Set(["da", "de", "do", "das", "dos", "e"]);

/** "andre nascimento da silva" → "Andre Nascimento da Silva" (só quando veio tudo em minúscula). */
export function nomeBonito(nome: string): string {
  const t = nome.trim().replace(/\s+/g, " ");
  if (!t || t !== t.toLowerCase()) return t;
  return t
    .split(" ")
    .map((w, i) => (i > 0 && CONECTIVOS.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Máscara de WhatsApp brasileiro enquanto digita ou ao colar: "+55 73 99999-0000",
 * "5573999990000", "73999990000" → "(73) 99999-0000" (fixo de 8 dígitos: "(73) 3333-0000").
 */
export function mascaraWhatsApp(valor: string): string {
  let d = valor.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const n = d.slice(2);
  if (n.length <= 4) return `(${ddd}) ${n}`;
  const corte = n.length === 9 ? 5 : 4;
  return `(${ddd}) ${n.slice(0, corte)}-${n.slice(corte)}`;
}
