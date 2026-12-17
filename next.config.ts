import type { NextConfig } from "next";

// Túnel (ngrok) e IP da rede local só existem no desenvolvimento: em produção, Server Action só
// aceita chamada do próprio domínio.
const DEV = process.env.NODE_ENV === "development";

// Vale para todas as respostas. O CSP aqui é o subconjunto que não depende dos scripts da página:
// ninguém embute o site em iframe, troca a base dos links ou carrega plugins.
const CABECALHOS_DE_SEGURANCA = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    agentFeedback: true,
    // Server Actions (agendar, horários livres) chamadas pelo domínio do túnel.
    ...(DEV ? { serverActions: { allowedOrigins: ["*.ngrok-free.dev", "*.ngrok-free.app", "*.ngrok.app"] } } : {}),
  },
  cacheComponents: true,
  // Renderização de logos em PDF no servidor (pdf.js + canvas nativo): fora do bundle.
  // Motor Takumi (prova de conceito, RENDER_ENGINE=takumi): binário nativo carregado em runtime.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "takumi-js", "@takumi-rs/core"],
  // Fontes do Kit Editorial lidas em runtime (process.cwd()/assets/fonts): garante que entram no
  // bundle de toda função que renderiza arte (webhook, prévia do painel, diagnóstico).
  outputFileTracingIncludes: {
    "/api/**": ["./assets/fonts/**/*"],
    "/dashboard/**": ["./assets/fonts/**/*"],
  },
  // Em dev, o Next bloqueia JS/HMR pedidos de outra origem: sem isto, no celular (IP da
  // rede local ou ngrok) a página aparece mas não hidrata e os botões não respondem.
  allowedDevOrigins: ["192.168.*.*", "*.ngrok-free.dev", "*.ngrok-free.app", "*.ngrok.app"],
  // Fotos do portfólio enviadas pelo painel (bucket público "vitrine" do Supabase).
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/vitrine/**" },
      // Galeria "Me conheça" da vitrine: fotos reais do estúdio (bucket público, aba Fotos do estúdio).
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/fotos-estudio/**" },
    ],
  },
  partialPrefetching: true,
  // Service worker dos avisos push: sempre a versão mais nova, nunca do cache.
  async headers() {
    return [
      { source: "/:path*", headers: CABECALHOS_DE_SEGURANCA },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
