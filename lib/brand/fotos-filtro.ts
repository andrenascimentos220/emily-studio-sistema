// Filtro rápido da aba "Fotos do estúdio" (puro, testável).
import { TAG_CURSOS, TAG_GERAL, TAG_RETRATO, type FotoEstudio } from "@/lib/design/studio-photos";

export const FILTROS_FOTOS = [
  { id: "todas", rotulo: "Todas" },
  { id: "retrato", rotulo: "Profissional / Retrato" },
  { id: "cursos", rotulo: "Cursos / Formação" },
  { id: "procedimentos", rotulo: "Procedimentos" },
  { id: "semfundo", rotulo: "Sem fundo" },
] as const;

export type FiltroFotos = (typeof FILTROS_FOTOS)[number]["id"];

const ESPECIAIS = new Set([TAG_CURSOS, TAG_GERAL, TAG_RETRATO]);

export function passaNoFiltro(f: Pick<FotoEstudio, "tags" | "semFundo">, filtro: FiltroFotos): boolean {
  switch (filtro) {
    case "retrato":
      return f.tags.includes(TAG_RETRATO);
    case "cursos":
      return f.tags.includes(TAG_CURSOS);
    case "procedimentos":
      // Etiqueta de serviço (qualquer uma que não seja Cursos, Geral ou Retrato).
      return f.tags.some((t) => !ESPECIAIS.has(t));
    case "semfundo":
      return f.semFundo === true;
    default:
      return true;
  }
}

export function contarPorFiltro(fotos: readonly Pick<FotoEstudio, "tags" | "semFundo">[]): Record<FiltroFotos, number> {
  return Object.fromEntries(FILTROS_FOTOS.map(({ id }) => [id, fotos.filter((f) => passaNoFiltro(f, id)).length])) as Record<FiltroFotos, number>;
}
