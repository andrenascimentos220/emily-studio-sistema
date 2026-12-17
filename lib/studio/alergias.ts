const SEM_ALERGIA = /^(nenhuma?( alergia)?|n[aã]o( tenho| possuo)?( nenhuma)?( alergias?)?|sem alergias?|nada|n\/a|-+)?[ .!]*$/i;

/** Alergias no aviso ao ESTÚDIO: quando o que a cliente digitou difere da ficha, mostra as duas. */
export function alergiasParaAviso(informada: string | null | undefined, ficha: string | null | undefined): string {
  const i = (informada ?? "").trim();
  const f = (ficha ?? "").trim();
  if (SEM_ALERGIA.test(f)) return SEM_ALERGIA.test(i) ? "" : i;
  if (!i || i.toLowerCase() === f.toLowerCase()) return f;
  return `Ficha: ${f} · Informou agora: ${i}`;
}
