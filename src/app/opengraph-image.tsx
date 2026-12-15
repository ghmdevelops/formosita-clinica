import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { OG_SIZE, OgCard, OgSlotsPanel, ogFonts } from "@/lib/og";

/** Imagem que aparece ao compartilhar o link do site (WhatsApp, Instagram, Facebook, LinkedIn, Telegram...). */
export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function OpengraphImage() {
  return new ImageResponse(<OgCard title={BRAND.tagline} titleSize={74} subtitle="Agende online em minutos, escolhendo só os horários livres." panel={<OgSlotsPanel />} />, { ...size, fonts: await ogFonts() });
}
