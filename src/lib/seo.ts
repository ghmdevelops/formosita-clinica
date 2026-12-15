import type { Metadata } from "next";
import { BRAND, CLINIC, MAPS_URL, SITE_URL } from "./brand";

const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` };

/**
 * Metadados de uma pagina publica: titulo, descricao, endereco canonico e o texto/imagem de compartilhamento.
 * `index: false` mantem a pagina fora dos buscadores (areas privadas, fichas e cadastros).
 * `image` troca a imagem do cartao de compartilhamento (ex.: a do procedimento).
 */
export function pageMetadata({
  title,
  description,
  path,
  index = true,
  shareTitle: customShareTitle,
  image,
}: {
  title: string;
  description: string;
  path: string;
  index?: boolean;
  /** Titulo do cartao de compartilhamento (padrao: "titulo | Formosita"). */
  shareTitle?: string;
  image?: { url: string; alt?: string };
}): Metadata {
  const shareTitle = customShareTitle ?? `${title} | ${BRAND.short}`;
  const picture = { ...SHARE_IMAGE, url: image?.url ?? SHARE_IMAGE.url, alt: image?.alt ?? SHARE_IMAGE.alt };
  return {
    title,
    description,
    alternates: { canonical: path, languages: { "pt-BR": path } },
    robots: index ? undefined : { index: false, follow: false },
    openGraph: { type: "website", locale: "pt_BR", siteName: BRAND.name, url: path, title: shareTitle, description, images: [picture] },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [{ url: picture.url, alt: picture.alt }] },
  };
}

/** Texto seguro para dentro de um <script type="application/ld+json">. */
export const jsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");

/** Migalhas de pao para o Google ("Inicio > Procedimentos > Limpeza de pele"). `path` vazio = pagina inicial. */
export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: `${SITE_URL}${item.path}` })),
  };
}

/** A clinica como negocio local (mesmo @id em todas as paginas: o Google junta as informacoes). */
export const BUSINESS_ID = `${SITE_URL}/#negocio`;
export const SITE_ID = `${SITE_URL}/#site`;

export function businessSchema() {
  return {
    "@type": "BeautySalon",
    "@id": BUSINESS_ID,
    name: BRAND.name,
    alternateName: BRAND.short,
    url: SITE_URL,
    description: BRAND.description,
    slogan: BRAND.tagline,
    image: [`${SITE_URL}/opengraph-image`, `${SITE_URL}/icons/icon-512.png`],
    logo: { "@type": "ImageObject", url: `${SITE_URL}/icons/icon-512.png`, width: 512, height: 512 },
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
    areaServed: { "@type": "City", name: CLINIC.city },
    currenciesAccepted: "BRL",
    knowsLanguage: "pt-BR",
    potentialAction: {
      "@type": "ReserveAction",
      target: { "@type": "EntryPoint", urlTemplate: `${SITE_URL}/agendar`, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
      result: { "@type": "Reservation", name: "Agendamento de procedimento de estética" },
    },
  };
}

export const WEBSITE_SCHEMA = {
  "@type": "WebSite",
  "@id": SITE_ID,
  url: SITE_URL,
  name: BRAND.name,
  inLanguage: "pt-BR",
  publisher: { "@id": BUSINESS_ID },
};
