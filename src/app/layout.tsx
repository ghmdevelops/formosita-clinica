import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/components/auth-provider";
import { BootSplash } from "@/components/boot-splash";
import { BootSplashGate } from "@/components/boot-splash-gate";
import { CookieBanner } from "@/components/cookie-consent";
import { ErrorReporter } from "@/components/error-reporter";
import { InstallPrompt } from "@/components/install-prompt";
import { PwaRegister } from "@/components/pwa-register";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BRAND, SITE_URL } from "@/lib/brand";
import { businessSchema, jsonLd, WEBSITE_SCHEMA } from "@/lib/seo";
import { SPLASH_SCREENS, splashFile, splashMedia } from "@/lib/splash-screens";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  // Poucas telas usam a fonte de codigo: so baixa quando a tela precisa (sem pre-carregar nas demais, que e o primeiro carregamento do app).
  preload: false,
});

const SHARE_TITLE = `${BRAND.name}: ${BRAND.tagline}`;
const SHARE_DESCRIPTION = "Agende online em minutos: escolha o procedimento, veja só os horários livres e confirme pelo celular. Sem ligação e sem fila.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: BRAND.title, template: `%s | ${BRAND.short}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  keywords: [...BRAND.keywords],
  authors: [{ name: BRAND.name, url: SITE_URL }],
  creator: BRAND.name,
  publisher: BRAND.name,
  category: "beauty",
  // Texto e imagem que aparecem ao compartilhar o link (WhatsApp, Instagram, Facebook, LinkedIn...). A imagem vem de opengraph-image.tsx.
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: BRAND.name,
    url: "/",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION, images: [{ url: "/opengraph-image", alt: SHARE_TITLE }] },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  // Codigo de verificacao do Google Search Console (opcional: NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION).
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : undefined,
  formatDetection: { telephone: false, email: false, address: false },
  // O Next so escreve "mobile-web-app-capable"; o Safari mais antigo do iPhone ainda procura esta.
  other: { "apple-mobile-web-app-capable": "yes" },
  // iPhone/iPad: a imagem de abertura do app instalado (uma para cada tamanho de tela e tema; so o aparelho certo baixa a dele).
  appleWebApp: {
    capable: true,
    title: BRAND.short,
    statusBarStyle: "default",
    startupImage: SPLASH_SCREENS.flatMap((screen) => (["light", "dark"] as const).map((theme) => ({ url: `/splash/${splashFile(screen, theme)}`, media: splashMedia(screen, theme) }))),
  },
};

/** Servidor do banco em tempo real (so o endereco, sem caminho): a conexao com ele abre enquanto a pagina ainda carrega. */
const DATABASE_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f9f6ec" },
    { media: "(prefers-color-scheme: dark)", color: "#101a16" },
  ],
};

/** Dados estruturados (schema.org) para os buscadores: o site e o negocio local, com a acao de "reservar" apontando para o agendamento online. */
const structuredData = { "@context": "https://schema.org", "@graph": [WEBSITE_SCHEMA, businessSchema()] };
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" data-scroll-behavior="smooth" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        {/* Abre as conexoes do login (Firebase) enquanto a pagina carrega: o primeiro acesso fica mais rapido. */}
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://securetoken.googleapis.com" crossOrigin="anonymous" />
        {DATABASE_ORIGIN && <link rel="preconnect" href={DATABASE_ORIGIN} crossOrigin="anonymous" />}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {/* Abertura do app instalado: no HTML, logo depois do script do tema (para ja nascer claro ou escuro). */}
          <BootSplash />
          {/* Aviso de cookies (LGPD): antes do conteudo, para quem navega pelo teclado ou por leitor de tela encontrar primeiro. */}
          <CookieBanner />
          <TooltipProvider>
            <AuthProvider>
              <BootSplashGate />
              {children}
            </AuthProvider>
          </TooltipProvider>
          {/* Convite para instalar o aplicativo: so no celular, para quem ainda nao instalou. */}
          <InstallPrompt />
          <Toaster position="top-center" richColors />
        </ThemeProvider>
        <PwaRegister />
        <ErrorReporter />
      </body>
    </html>
  );
}
