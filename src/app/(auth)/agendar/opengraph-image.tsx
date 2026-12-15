import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { OG_SIZE, OgCard, OgSlotsPanel, ogFonts } from "@/lib/og";

/** Imagem do link de agendamento (/agendar), o que a clinica mais envia pelo WhatsApp: pede para escolher o horario. */
export const alt = `Agende seu horário online no ${BRAND.name}`;
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function BookingImage() {
  return new ImageResponse(
    <OgCard title="Agende seu horário online" subtitle="Escolha o procedimento, veja os horários livres e confirme pelo celular." panel={<OgSlotsPanel />} />,
    { ...size, fonts: await ogFonts() },
  );
}
