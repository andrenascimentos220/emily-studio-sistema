import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cliente Supabase com a sessão do usuário nos cookies (login do painel).
// Usa a anon key: só serve para autenticar. Os dados do estúdio são lidos pelo
// backend com a service_role (lib/supabase/client.ts), DEPOIS de requireStudio().

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY precisam estar configuradas");
  return { url, anon };
}

export async function createAuthClient() {
  const { url, anon } = env();
  const store = await cookies();
  return createServerClient(url, anon, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) store.set(name, value, options);
        } catch {
          // Server Components não gravam cookies: a renovação da sessão acontece no proxy.ts.
        }
      },
    },
  });
}
