"use server";

import { refresh, updateTag } from "next/cache";
import { requireStudio } from "@/lib/auth/session";
import { VITRINE_TAG } from "@/lib/data/public/vitrine";
import { saveBrandProfile } from "@/lib/data/brand-profile";
import { limparMemoria } from "@/lib/data/brand-memory";
import {
  brandProfileSchema,
  type BrandProfileInput,
} from "@/lib/validations/brand-settings";

export type SaveBrandProfileResult =
  | { ok: true; id: string }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<keyof BrandProfileInput, string[]>>;
    };

// Exige a sessão de administrador do estúdio (lib/auth/session.ts) antes de tocar o banco.
export async function saveBrandSettings(input: BrandProfileInput): Promise<SaveBrandProfileResult> {
  const { brandId } = await requireStudio();
  // Nunca confiar no client: revalida tudo no servidor.
  const parsed = brandProfileSchema.safeParse(input);
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return { ok: false, message: "Revise os campos destacados.", fieldErrors };
  }
  try {
    const id = await saveBrandProfile({ ...parsed.data, id: brandId }); // a marca é a da sessão, nunca a do formulário
    updateTag(VITRINE_TAG); // nome, logo, cidade e paleta aparecem na vitrine pública
    refresh();
    return { ok: true, id };
  } catch (error) {
    console.error("[settings] falha ao salvar:", error);
    return { ok: false, message: "Não foi possível salvar. Tente novamente." };
  }
}

/** Limpa a Memória de Aprovações da marca (a cliente mudou de fase e quer recomeçar o aprendizado). */
export async function limparMemoriaAprovacoes(): Promise<{ ok: boolean; message?: string }> {
  await requireStudio();
  try {
    await limparMemoria();
    refresh();
    return { ok: true };
  } catch (error) {
    console.error("[settings] falha ao limpar a memória de aprovações:", error);
    return { ok: false, message: "Não foi possível limpar a memória. Tente novamente." };
  }
}
