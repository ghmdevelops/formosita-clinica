import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/components/auth-provider";
import { ErrorReporter } from "@/components/error-reporter";
import { PwaRegister } from "@/components/pwa-register";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BRAND, SITE_URL } from "@/lib/brand";
import { businessSchema, jsonLd, WEBSITE_SCHEMA } from "@/lib/seo";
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
  appleWebApp: { capable: true, title: BRAND.short, statusBarStyle: "default" },
};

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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            <AuthProvider>{children}</AuthProvider>
          </TooltipProvider>
          <Toaster position="top-center" richColors />
        </ThemeProvider>
        <PwaRegister />
        <ErrorReporter />
      </body>
    </html>
  );
}
