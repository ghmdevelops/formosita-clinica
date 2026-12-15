import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { OgCard } from "@/lib/og";

/** Imagem que aparece ao compartilhar o link do site (WhatsApp, Instagram, Facebook, LinkedIn, Telegram...). */
export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <OgCard
        eyebrow="AGENDAMENTO ONLINE"
        title={BRAND.tagline}
        subtitle="Escolha o procedimento, veja só os horários livres e agende em minutos."
        tags={["Sem ligação", "Sem fila", "Horários em tempo real"]}
        cta="Agende em minutos"
      />
    ),
    { ...size },
  );
}
