// Micro-elementos vetoriais do Kit Editorial (SVG como imagem, traço fino e limpo): seta curva,
// brilho ✦ (desenhado — nenhuma fonte do kit tem o glifo), ramo botânico e ícones lineares.
// Cada função devolve um data URI pronto para <img src>.

const svg = (w: number, h: number, corpo: string) =>
  `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${corpo}</svg>`).toString("base64")}`;

/** Brilho de 4 pontas (✦) cheio. */
export function brilho(cor: string, tam = 24): string {
  const s = tam / 24;
  return svg(tam, tam, `<path transform="scale(${s})" d="M12 0C12.9 7.2 16.8 11.1 24 12C16.8 12.9 12.9 16.8 12 24C11.1 16.8 7.2 12.9 0 12C7.2 11.1 11.1 7.2 12 0Z" fill="${cor}"/>`);
}

/** Ramo botânico de linha (haste + folhas), discreto, para cantos e divisórias. */
export function ramo(cor: string, w = 220, h = 90): string {
  const folha = (x: number, y: number, r: number) =>
    `<path transform="translate(${x} ${y}) rotate(${r})" d="M0 0C6 -9 18 -11 26 -6C18 0 7 2 0 0Z" fill="none" stroke="${cor}" stroke-width="1.6"/>`;
  return svg(w, h,
    `<path d="M6 ${h - 10}C${w * 0.3} ${h - 40} ${w * 0.6} ${h - 52} ${w - 8} 14" fill="none" stroke="${cor}" stroke-width="1.6" stroke-linecap="round"/>` +
      folha(w * 0.22, h - 30, -40) + folha(w * 0.36, h - 44, 150) + folha(w * 0.5, h - 52, -55) +
      folha(w * 0.64, h - 62, 140) + folha(w * 0.78, 40, -70),
  );
}

const icone = (cor: string, tam: number, corpo: string) =>
  svg(tam, tam, `<g transform="scale(${tam / 24})" fill="none" stroke="${cor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${corpo}</g>`);

export const iconeCalendario = (cor: string, tam = 32) =>
  icone(cor, tam, `<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h2M12 14h2M16 14h0.5M8 17.5h2M12 17.5h2"/>`);

export const iconeWhatsapp = (cor: string, tam = 32) =>
  icone(cor, tam, `<path d="M20.4 12a8.4 8.4 0 0 1-12.5 7.3L3.6 20.4l1.2-4.1A8.4 8.4 0 1 1 20.4 12Z"/><path d="M9 8.6c.3-.6.8-.6 1.1-.1l.8 1.5c.2.4.1.8-.2 1l-.5.5c.5 1.1 1.4 2 2.5 2.5l.5-.5c.3-.3.7-.4 1-.2l1.5.8c.5.3.5.8-.1 1.1-.9.5-1.9.6-2.8.2a7.6 7.6 0 0 1-3.9-3.9c-.4-.9-.3-1.9.1-2.9Z"/>`);

export const iconeCheck = (cor: string, tam = 28) =>
  icone(cor, tam, `<circle cx="12" cy="12" r="9.5"/><path d="M7.8 12.3l2.7 2.6 5.7-5.8"/>`);
