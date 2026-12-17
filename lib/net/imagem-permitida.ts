// Endereços de imagem que o servidor pode baixar a pedido do navegador (logo da prévia e da extração
// de cores). Sem esta lista, uma URL qualquer faria o servidor acessar redes internas (SSRF).

/** A URL é de um arquivo público do Storage deste projeto? Foto de cliente (bucket privado) nunca é. */
export function imagemDoNossoStorage(url: string | null | undefined, baseSupabase: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL): url is string {
  if (!url || !baseSupabase) return false;
  try {
    const u = new URL(url);
    return u.origin === new URL(baseSupabase).origin && !u.username && !u.password && u.pathname.startsWith("/storage/v1/object/public/") && !decodeURIComponent(u.pathname).includes("/fotos-clientes/");
  } catch {
    return false;
  }
}
