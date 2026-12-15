import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { OG_SIZE, OgCard, OgServicePanel, OgSlotsPanel, ogFonts } from "@/lib/og";
import { getPublicClinic, parseServiceId, serviceSlug } from "@/lib/public-data";

/** Cartao de compartilhamento de um procedimento: nome, valor e duracao, para o link enviado no WhatsApp chamar atencao. */
export const alt = `Procedimento no ${BRAND.name}`;
export const size = OG_SIZE;
export const contentType = "image/png";

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trim()}…` : text);
/** Quanto menor o texto, maior a letra: o nome do procedimento ocupa no maximo tres linhas. */
const titleSize = (name: string) => (name.length <= 24 ? 82 : name.length <= 30 ? 72 : name.length <= 44 ? 62 : 54);
/** O valor e o dado que vende o procedimento; as imagens ficam em cache por 1 hora (o preco pode mudar) e atualizam sozinhas. */
const headers = { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" };

/** As imagens dos procedimentos que ja existem ficam prontas na hora de compilar: o WhatsApp recebe na hora, sem esperar o desenho. */
export async function generateStaticParams() {
  const clinic = await getPublicClinic();
  return (clinic?.services ?? []).map((service) => ({ slug: serviceSlug(service) }));
}

export default async function ServiceImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [clinic, fonts] = await Promise.all([getPublicClinic(), ogFonts()]);
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));

  if (!service) {
    return new ImageResponse(<OgCard title={BRAND.tagline} titleSize={74} subtitle="Veja os procedimentos e agende online." panel={<OgSlotsPanel />} />, { ...size, fonts, headers });
  }

  const name = cut(service.name, 58);
  return new ImageResponse(
    (
      <OgCard
        title={name}
        titleSize={titleSize(name)}
        subtitle={service.description ? cut(service.description.trim(), 100) : "Escolha um horário livre e agende."}
        note="Horário online"
        panel={<OgServicePanel category={cut(service.category ?? "Procedimento", 22)} price={service.price > 0 ? formatMoney(service.price) : "Grátis"} duration={`${service.durationMin} min`} />}
      />
    ),
    { ...size, fonts, headers },
  );
}
