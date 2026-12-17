import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Proxy (o antigo "middleware" do Next 16): checagem OTIMISTA do login + renovação da
// sessão do Supabase. A verificação de verdade (usuário válido + papel de administrador)
// acontece no servidor, em lib/auth/session.ts → requireStudio(), em toda página/action.
//
// Protegido: /dashboard/*, /api/brand/*, /api/preview, /api/studio/*, /api/push/*.
// Público:   /studio (vitrine), /login, /api/whatsapp (webhook da Meta), estáticos.

const PRIVADO_API = /^\/api\/(brand|preview|studio|push)(\/|$)/;

export default async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  let response = NextResponse.next({ request });

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of lista) response.cookies.set(name, value, options);
      },
    },
  });

  // Renova o token quando preciso (sem isso a sessão expiraria em 1h nas páginas).
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const logado = Boolean(claims?.sub);
  const admin = (claims?.app_metadata as { role?: string } | undefined)?.role === "studio_admin";

  if (!logado && PRIVADO_API.test(pathname)) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  if (!logado && pathname.startsWith("/dashboard")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
  // Só pula o login quem já é administrador (evita laço login ↔ painel para quem não é).
  if (admin && pathname === "/login" && !request.nextUrl.searchParams.has("erro")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/api/brand/:path*", "/api/preview", "/api/studio/:path*", "/api/push/:path*"],
};
