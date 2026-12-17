import { contornoFio, faixaRaiz, gerarFios, larguraOlho, type LinhaOlho, type Pt } from "./geometria";
import { TECNICAS, type Escolha } from "./presets";

// Desenho das miniaturas dos botões de técnica/mapping (viewBox 0 -4 100 72): o MESMO gerador de
// fios do canvas num olho aberto desenhado, com a faixa aveludada da raiz. Puro (sem DOM/React):
// o botão e a prancha de QA (scripts/prancha-fios.mts) usam este mesmo resultado.

export const OLHO_MINIATURA: LinhaOlho = Array.from({ length: 9 }, (_, i) => {
  const s = i / 8;
  return { x: 14 + 72 * s, y: 50 - Math.sin(Math.PI * Math.pow(s, 0.85)) * 17 };
});

const caminho = (pts: Pt[]) => `M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}Z`;

/** Caminhos SVG: `faixa` (raiz aveludada) e `fios` (um path com todos os fios). */
export function desenhoMiniatura(e: Escolha): { faixa: string; fios: string } {
  const w = larguraOlho(OLHO_MINIATURA);
  const tec = TECNICAS[e.tecnica];
  return {
    // engrossada para continuar legível em ~60 px de largura no celular
    faixa: caminho(faixaRaiz(OLHO_MINIATURA, w * (0.02 + 0.02 * tec.raiz))),
    fios: gerarFios(OLHO_MINIATURA, e, 7)
      .map((f) => caminho(contornoFio({ ...f, raiz: f.raiz * 1.7 })))
      .join(""),
  };
}
