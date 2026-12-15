import { ArrowRight, CalendarCheck, Clock, MessageCircle, ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FlowerWatermark } from "@/components/brand-mark";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, SITE_URL, whatsappUrl } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { getPublicClinic, parseServiceId, serviceSlug } from "@/lib/public-data";
import { breadcrumbSchema, BUSINESS_ID, jsonLd, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

/** Descricao para o Google: a do procedimento quando e boa; senao uma frase montada com o nome, a cidade e a duracao. */
function describe(service: { name: string; durationMin: number; description?: string }): string {
  const own = service.description?.trim();
  if (own && own.length >= 70) return own.slice(0, 155);
  return `${service.name} em ${CLINIC.city}${own ? `: ${own}` : ""}. Duração de ${service.durationMin} min. Agende online e escolha um horário livre no ${BRAND.short}.`.slice(0, 160);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const clinic = await getPublicClinic();
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));
  if (!service) return { title: "Procedimento", robots: { index: false, follow: false } };
  const canonical = serviceSlug(service);
  return pageMetadata({
    title: `${service.name} em ${CLINIC.city}`,
    description: describe(service),
    path: `/servicos/${canonical}`,
    image: { url: `/servicos/${canonical}/opengraph-image`, alt: `${service.name} no ${BRAND.name}` },
  });
}

const HOW = [
  { title: "Escolha o horário", text: "Veja só os horários livres e selecione o melhor para você." },
  { title: "Envie o pedido", text: "Informe nome e celular. Leva menos de um minuto." },
  { title: "A clínica confirma", text: "Entramos em contato para confirmar e combinar os detalhes." },
];

async function ServiceContent({ params }: Props) {
  const { slug } = await params;
  const clinic = await getPublicClinic();
  const service = clinic?.services.find((item) => item.id === parseServiceId(slug));
  if (!clinic || !service) notFound();

  const path = `/servicos/${serviceSlug(service)}`;
  const url = `${SITE_URL}${path}`;
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    serviceType: service.category ?? service.name,
    description: service.description ?? `${service.name} no ${BRAND.name}.`,
    url,
    image: `${url}/opengraph-image`,
    areaServed: { "@type": "City", name: CLINIC.city },
    provider: { "@type": "BeautySalon", "@id": BUSINESS_ID, name: BRAND.name, telephone: `+${CLINIC.phoneDigits}` },
    offers: { "@type": "Offer", price: (service.price / 100).toFixed(2), priceCurrency: "BRL", url: `${SITE_URL}/agendar?procedimento=${service.id}` },
  };
  const breadcrumbs = breadcrumbSchema([
    { name: "Início", path: "/" },
    { name: "Procedimentos", path: "/servicos" },
    { name: service.name, path },
  ]);
  const others = clinic.services.filter((item) => item.id !== service.id).slice(0, 6);

  return (
    <main className="flex-1">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />

      <section className="relative overflow-hidden border-b bg-linear-to-b from-accent/60 to-transparent">
        <FlowerWatermark className="-top-24 -right-24 size-96 text-leaf opacity-[0.1] dark:opacity-[0.08]" />
        <div className="relative mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
          <nav aria-label="Você está em" className="text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground">
              Início
            </Link>
            <span aria-hidden> / </span>
            <Link href="/servicos" className="hover:text-foreground">
              Procedimentos
            </Link>
          </nav>
          {service.category && <p className="mt-5 text-sm font-semibold break-words text-primary">{service.category}</p>}
          <h1 className="mt-1 font-heading text-4xl font-semibold tracking-tight break-words text-balance sm:text-5xl">{service.name}</h1>
          <ul className="mt-5 flex flex-wrap gap-2.5 text-sm">
            <li className="flex items-center gap-1.5 rounded-full border bg-card px-3.5 py-1.5">
              <Clock className="size-4 text-primary" /> {service.durationMin} minutos
            </li>
            <li className="rounded-full border bg-card px-3.5 py-1.5 font-semibold tabular-nums">{service.price > 0 ? formatMoney(service.price) : "Sem custo"}</li>
            {clinic.depositPct > 0 && (
              <li className="flex items-center gap-1.5 rounded-full border bg-card px-3.5 py-1.5">
                <Wallet className="size-4 text-primary" /> Sinal de {clinic.depositPct}% (descontado no dia)
              </li>
            )}
          </ul>
          <p className="mt-6 text-lg leading-relaxed break-words text-muted-foreground">
            {service.description ?? `Fale com a ${BRAND.name} para saber mais sobre ${service.name}. Escolha um horário livre e a clínica confirma com você.`}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" className="h-auto min-h-12 max-w-full rounded-full px-6 py-2 text-center text-base whitespace-normal" asChild>
              <Link href={`/agendar?procedimento=${service.id}`}>
                <CalendarCheck /> Agendar este procedimento
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="h-auto min-h-12 max-w-full rounded-full px-5 py-2 text-center text-base whitespace-normal" asChild>
              <a href={whatsappUrl(`Olá! Quero saber mais sobre ${service.name}.`)} target="_blank" rel="noreferrer">
                <MessageCircle /> Tirar dúvidas no WhatsApp
              </a>
            </Button>
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0" /> Sem ligação e sem fila. A clínica confirma o horário com você.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <section aria-labelledby="como-agendar">
          <h2 id="como-agendar" className="font-heading text-2xl font-semibold tracking-tight">
            Como agendar
          </h2>
          <ol className="mt-5 grid gap-3 sm:grid-cols-3">
            {HOW.map((step, index) => (
              <li key={step.title} className="rounded-2xl border bg-card p-5">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{index + 1}</span>
                <h3 className="mt-3 font-heading font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {others.length > 0 && (
          <section className="mt-12" aria-labelledby="outros">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="outros" className="font-heading text-2xl font-semibold tracking-tight">
                Outros procedimentos
              </h2>
              <Link href="/servicos" className="flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                Ver todos <ArrowRight className="size-4" />
              </Link>
            </div>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {others.map((item) => (
                <li key={item.id}>
                  <Link href={`/servicos/${serviceSlug(item)}`} className="flex items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm transition-colors hover:bg-accent">
                    <span className="min-w-0 font-medium break-words">{item.name}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">{item.price > 0 ? formatMoney(item.price) : "Sem custo"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

export default function ServicePage(props: Props) {
  return (
    <>
      <SiteHeader />
      <Suspense fallback={<main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12" aria-busy="true" />}>
        <ServiceContent {...props} />
      </Suspense>
      <SiteFooter />
    </>
  );
}
