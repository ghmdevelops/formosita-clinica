import { ArrowLeft, CalendarCheck, Clock, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, CLINIC_ADDRESS, SITE_URL, whatsappUrl } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { getPublicClinic, parseServiceId, serviceSlug } from "@/lib/public-data";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const clinic = await getPublicClinic();
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));
  if (!service) return { title: "Procedimento", robots: { index: false, follow: false } };
  return pageMetadata({
    title: `${service.name} em ${CLINIC.city}`,
    description:
      service.description?.slice(0, 155) ??
      `${service.name} no ${BRAND.name}, em ${CLINIC.city}. Duração de ${service.durationMin} minutos. Agende online e escolha um horário livre.`,
    path: `/servicos/${serviceSlug(service)}`,
  });
}

async function ServiceContent({ params }: Props) {
  const { slug } = await params;
  const clinic = await getPublicClinic();
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));
  if (!clinic || !service) notFound();

  const url = `${SITE_URL}/servicos/${serviceSlug(service)}`;
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    serviceType: service.category ?? service.name,
    description: service.description ?? `${service.name} no ${BRAND.name}.`,
    url,
    areaServed: { "@type": "City", name: CLINIC.city },
    provider: { "@type": "BeautySalon", "@id": `${SITE_URL}/#negocio`, name: BRAND.name, telephone: `+${CLINIC.phoneDigits}`, address: CLINIC_ADDRESS },
    offers: { "@type": "Offer", price: (service.price / 100).toFixed(2), priceCurrency: "BRL", url: `${SITE_URL}/agendar?procedimento=${service.id}` },
  };
  const others = clinic.services.filter((item) => item.id !== service.id).slice(0, 6);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
      <Link href="/servicos" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Todos os procedimentos
      </Link>
      {service.category && <p className="text-sm font-medium text-primary">{service.category}</p>}
      <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{service.name}</h1>
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <Clock className="size-4" /> {service.durationMin} minutos
        </li>
        <li className="font-semibold text-foreground">{formatMoney(service.price)}</li>
        {clinic.depositPct > 0 && <li>Sinal de reserva de {clinic.depositPct}% (descontado no dia)</li>}
      </ul>
      <p className="mt-6 leading-relaxed text-muted-foreground">
        {service.description ?? `Fale com a ${BRAND.name} para saber mais sobre ${service.name}. Escolha um horário livre e a clínica confirma com você.`}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button size="lg" className="h-12 px-6 text-base" asChild>
          <Link href={`/agendar?procedimento=${service.id}`}>
            <CalendarCheck /> Agendar este procedimento
          </Link>
        </Button>
        <Button size="lg" variant="outline" className="h-12 px-6 text-base" asChild>
          <a href={whatsappUrl(`Olá! Quero saber mais sobre ${service.name}.`)} target="_blank" rel="noreferrer">
            <MessageCircle /> Tirar dúvidas no WhatsApp
          </a>
        </Button>
      </div>

      {others.length > 0 && (
        <section className="mt-12" aria-labelledby="outros">
          <h2 id="outros" className="font-heading text-xl font-semibold">
            Outros procedimentos
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {others.map((item) => (
              <li key={item.id}>
                <Link href={`/servicos/${serviceSlug(item)}`} className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm hover:bg-accent">
                  <span>{item.name}</span>
                  <span className="tabular-nums text-muted-foreground">{formatMoney(item.price)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

export default function ServicePage(props: Props) {
  return (
    <>
      <header className="border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5" aria-label={BRAND.name}>
            <Image src="/icons/icon-192.png" alt="" width={36} height={36} priority className="rounded-xl" />
            <span className="truncate font-heading font-semibold">{BRAND.name}</span>
          </Link>
          <Button asChild size="sm">
            <Link href="/agendar">Agendar consulta</Link>
          </Button>
        </div>
      </header>
      <Suspense fallback={<main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12" aria-busy="true" />}>
        <ServiceContent {...props} />
      </Suspense>
    </>
  );
}
