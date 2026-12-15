import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { OgCard } from "@/lib/og";
import { getPublicClinic, parseServiceId } from "@/lib/public-data";

/** Cartao de compartilhamento de um procedimento: nome, duracao e valor, para o link enviado no WhatsApp chamar atencao. */
export const alt = `Procedimento no ${BRAND.name}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ServiceImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const clinic = await getPublicClinic();
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));

  if (!service) {
    return new ImageResponse(
      <OgCard eyebrow="PROCEDIMENTOS" title={BRAND.tagline} subtitle="Veja os procedimentos e agende online." tags={["Sem ligação", "Sem fila"]} cta="Agende em minutos" />,
      { ...size },
    );
  }

  return new ImageResponse(
    (
      <OgCard
        eyebrow={(service.category ?? "Procedimento").toUpperCase().slice(0, 30)}
        title={service.name}
        titleSize={service.name.length > 34 ? 64 : service.name.length > 22 ? 76 : 90}
        subtitle={service.description ? `${service.description.slice(0, 110).trim()}${service.description.length > 110 ? "..." : ""}` : "Escolha um horário livre e agende online."}
        tags={[`${service.durationMin} min`, formatMoney(service.price), "Horário online"]}
        cta="Agende este procedimento"
      />
    ),
    { ...size },
  );
}
