import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Montserrat, Playfair_Display } from "next/font/google";
import { urlPublica } from "@/lib/site-url";
import { TEMA_INFO } from "@/lib/studio/temas";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Identidade do estúdio (painel, login e vitrine): títulos em Playfair, texto em Montserrat.
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], display: "swap" });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], display: "swap" });

// URL pública (NEXT_PUBLIC_SITE_URL etc.): resolve links absolutos das prévias (OpenGraph).
const base = urlPublica(null);

export const metadata: Metadata = {
  ...(base ? { metadataBase: new URL(base) } : {}),
  title: "Insta-Premium",
  description: "Posts profissionais para Instagram direto do seu WhatsApp.",
  // App instalável (PWA): o manifesto vem de app/manifest.ts e o ícone, da logo do Kit da marca.
  appleWebApp: { capable: true, statusBarStyle: "black" },
  icons: { apple: [{ url: "/app-icon?s=180", sizes: "180x180", type: "image/png" }] },
  // O Next emite "mobile-web-app-capable"; iPhones mais antigos ainda leem o nome com "apple-".
  other: { "apple-mobile-web-app-capable": "yes" },
};

// Cor da barra do navegador/app: fundo do tema padrão da vitrine (o manifesto usa o tema escolhido).
export const viewport: Viewport = {
  themeColor: TEMA_INFO["grafite-rosa"].fundo,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} ${playfair.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
