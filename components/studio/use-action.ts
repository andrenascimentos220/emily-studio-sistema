"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { Resultado } from "@/app/actions/studio";
import { avisar } from "@/components/studio/avisos";
import { SEM_CONEXAO } from "@/lib/studio/envio";

/**
 * Executa uma Server Action com estado de carregamento e mensagem de erro. Com `sucesso`, o painel
 * confirma o resultado num aviso fixo (e mostra a falha nele também: a lista pode ser longa e o erro
 * do topo ficar fora da tela).
 */
export function useStudioAction() {
  const [pending, start] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  function run<T>(acao: () => Promise<Resultado<T>>, onOk?: (data: T) => void, sucesso?: string) {
    setErro(null);
    start(async () => {
      let r: Resultado<T>;
      try {
        r = await acao();
      } catch (e) {
        unstable_rethrow(e); // sessão expirada: deixa o redirecionamento para o login acontecer
        console.error("[painel] a ação não chegou ao servidor:", e);
        r = { ok: false, message: navigator.onLine ? "Não foi possível falar com o servidor. Atualize a página e tente de novo." : SEM_CONEXAO };
      }
      if (r.ok) {
        onOk?.(r.data);
        if (sucesso) avisar("ok", sucesso);
        return;
      }
      setErro(r.message);
      // Dentro de um modal o erro já aparece ao lado do botão (e o aviso ficaria atrás dele).
      if (sucesso && !document.querySelector("dialog[open]")) avisar("erro", r.message);
    });
  }

  return { pending, erro, setErro, run };
}
