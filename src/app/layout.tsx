import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/components/auth-provider";
import { PwaRegister } from "@/components/pwa-register";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BRAND, CLINIC, MAPS_URL, SITE_URL } from "@/lib/brand";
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
const SHARE_DESCRIPTION = "Escolha o procedimento, o dia e um horário livre. Agende online em minutos, acompanhe seus atendimentos e converse direto com a clínica.";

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
  alternates: { canonical: "/" },
  // Texto e imagem que aparecem ao compartilhar o link (WhatsApp, Instagram, Facebook, LinkedIn...). A imagem vem de opengraph-image.tsx.
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: BRAND.name,
    url: "/",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: { capable: true, title: BRAND.short, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fdfbfc" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1418" },
  ],
};

/** Dados estruturados (schema.org) para os buscadores: negocio de beleza com acao de "reservar" apontando para o agendamento online. */
const structuredData = {
  "@context": "https://schema.org",
  "@type": "BeautySalon",
  "@id": `${SITE_URL}/#negocio`,
  name: BRAND.name,
  url: SITE_URL,
  description: BRAND.description,
  image: `${SITE_URL}/opengraph-image`,
  logo: `${SITE_URL}/icons/icon-512.png`,
  inLanguage: "pt-BR",
  telephone: `+${CLINIC.phoneDigits}`,
  address: {
    "@type": "PostalAddress",
    streetAddress: CLINIC.street,
    addressLocality: CLINIC.city,
    addressRegion: CLINIC.state,
    postalCode: CLINIC.zip,
    addressCountry: "BR",
  },
  hasMap: MAPS_URL,
  potentialAction: {
    "@type": "ReserveAction",
    target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/agendar`, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
    result: { "@type": "Reservation", name: "Agendamento de procedimento de estética" },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        {/* Abre as conexoes do login (Firebase) enquanto a pagina carrega: o primeiro acesso fica mais rapido. */}
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://securetoken.googleapis.com" crossOrigin="anonymous" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            <AuthProvider>{children}</AuthProvider>
          </TooltipProvider>
          <Toaster position="top-center" richColors />
        </ThemeProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
