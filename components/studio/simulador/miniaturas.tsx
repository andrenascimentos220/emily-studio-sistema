import { desenhoMiniatura, OLHO_MINIATURA } from "@/lib/simulador/miniatura";
import { CORES, type CorId, type CurvaturaId, type Escolha } from "@/lib/simulador/presets";

// Miniaturas dos seletores. Técnica e mapping usam o MESMO gerador de fios do canvas num olho
// aberto desenhado (o que a cliente vê na miniatura é o que aparece na foto); curvatura é o perfil do fio.

export function MiniaturaOlho({ escolha, className }: { escolha: Escolha; className?: string }) {
  const { faixa, fios } = desenhoMiniatura(escolha);
  return (
    <svg viewBox="0 -4 100 72" className={className} aria-hidden>
      {/* contorno do olho */}
      <path d="M14 50 Q 50 66 86 50" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} strokeLinecap="round" />
      <path d={`M${OLHO_MINIATURA.map((p) => `${p.x} ${p.y}`).join("L")}`} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.4} strokeLinecap="round" />
      <circle cx={50} cy={47} r={7.5} fill="currentColor" fillOpacity={0.18} />
      <path d={faixa} fill="currentColor" fillOpacity={0.55} />
      <path d={fios} fill="currentColor" />
    </svg>
  );
}

const PERFIS: Record<CurvaturaId, string> = {
  // perfil lateral do fio (raiz embaixo à esquerda, olho à direita)
  C: "M14 56 C 26 50, 40 38, 48 22",
  D: "M14 56 C 30 52, 44 34, 40 10",
  M: "M14 56 L 30 54 C 38 52, 42 40, 42 14",
  L: "M14 56 L 36 53 Q 40 52 41 46 L 46 12",
};

export function MiniaturaCurvatura({ curvatura, className }: { curvatura: CurvaturaId; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <line x1={8} y1={56} x2={56} y2={56} stroke="currentColor" strokeOpacity={0.3} strokeWidth={1.5} strokeLinecap="round" />
      <path d={PERFIS[curvatura]} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AmostraCor({ cor, className }: { cor: CorId; className?: string }) {
  const [r, g, b] = CORES[cor].rgb;
  return (
    <span
      className={className}
      aria-hidden
      style={{ background: `radial-gradient(circle at 35% 30%, rgb(${r + 60},${g + 52},${b + 48}), rgb(${r},${g},${b}) 70%)` }}
    />
  );
}
