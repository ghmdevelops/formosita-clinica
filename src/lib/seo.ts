import type { Metadata } from "next";
import { BRAND } from "./brand";

const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${BRAND.name}: ${BRAND.tagline}` };

/**
 * Metadados de uma pagina publica: titulo, descricao, endereco canonico e o texto/imagem de compartilhamento.
 * `index: false` mantem a pagina fora dos buscadores (areas privadas, fichas e cadastros).
 */
export function pageMetadata({
  title,
  description,
  path,
  index = true,
  shareTitle: customShareTitle,
}: {
  title: string;
  description: string;
  path: string;
  index?: boolean;
  /** Titulo do cartao de compartilhamento (padrao: "titulo | Formosita"). */
  shareTitle?: string;
}): Metadata {
  const shareTitle = customShareTitle ?? `${title} | ${BRAND.short}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: index ? undefined : { index: false, follow: false },
    openGraph: { type: "website", locale: "pt_BR", siteName: BRAND.name, url: path, title: shareTitle, description, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title: shareTitle, description, images: [SHARE_IMAGE.url] },
  };
}
