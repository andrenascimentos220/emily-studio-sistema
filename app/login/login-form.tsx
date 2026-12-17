"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Lock, LogIn, TriangleAlert } from "lucide-react";
import { entrar, type LoginState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const INICIAL: LoginState = { erro: null, email: "" };

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState(entrar, INICIAL);
  const semPermissao = params.get("erro") === "sem-permissao";
  const erro = state.erro ?? (semPermissao ? "Esta conta não tem acesso ao painel do estúdio." : null);

  return (
    <form action={action} className="toque flex flex-col gap-5 rounded-2xl border bg-card/90 p-6 shadow-2xl shadow-black/40 backdrop-blur-md">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary">
        <Lock className="size-5" />
      </div>
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <Field>
        <FieldLabel htmlFor="email">E-mail</FieldLabel>
        <Input id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required defaultValue={state.email} />
      </Field>
      <Field>
        <FieldLabel htmlFor="senha">Senha</FieldLabel>
        <Input id="senha" name="senha" type="password" autoComplete="current-password" required minLength={6} />
      </Field>
      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" /> {erro}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="h-10 gap-2">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
        Entrar no painel
      </Button>
    </form>
  );
}
