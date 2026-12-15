import { ArrowRight, Clock, MessageCircle } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { FlowerWatermark } from "@/components/brand-mark";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, SITE_URL, whatsappUrl } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { getPublicClinic, serviceSlug, type PublicService } from "@/lib/public-data";
import { breadcrumbSchema, jsonLd, pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: `Procedimentos de estética em ${CLINIC.city}`,
  description: `Veja os procedimentos do ${BRAND.name} em ${CLINIC.city}, com duração e valores. Escolha um e agende online em um horário livre.`,
  path: "/servicos",
});

const OTHERS = "Outros procedimentos";

async function ServicesList() {
  const clinic = await getPublicClinic();
  if (!clinic || clinic.services.length === 0) {
    return (
      <p className="rounded-2xl border bg-card p-6 text-muted-foreground">
        Os procedimentos aparecem aqui assim que a clínica ativar o agendamento online. Enquanto isso, fale com a recepção pelo WhatsApp.
      </p>
    );
  }

  const groups = new Map<string, PublicService[]>();
  for (const service of clinic.services) {
    const key = service.category?.trim() || OTHERS;
    groups.set(key, [...(groups.get(key) ?? []), service]);
  }
  const sections = [...groups.entries()].sort(([a], [b]) => (a === OTHERS ? 1 : b === OTHERS ? -1 : a.localeCompare(b, "pt-BR")));

  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Procedimentos do ${BRAND.name}`,
    itemListElement: clinic.services.map((service, index) => ({ "@type": "ListItem", position: index + 1, name: service.name, url: `${SITE_URL}/servicos/${serviceSlug(service)}` })),
  };

  return (
    <div className="grid gap-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(list) }} />
      {sections.map(([category, items], index) => (
        <section key={category} aria-labelledby={`categoria-${index}`}>
          <h2 id={`categoria-${index}`} className="font-heading text-2xl font-semibold tracking-tight break-words">
            {category}
          </h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((service) => (
              <li key={service.id}>
                <Link
                  href={`/servicos/${serviceSlug(service)}`}
                  className="group grid h-full content-between gap-5 rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
                >
                  <div>
                    <h3 className="font-heading text-lg font-semibold break-words">{service.name}</h3>
                    {service.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock className="size-4 shrink-0" /> {service.durationMin} min
                    </span>
                    <span className="flex items-center gap-1.5 font-semibold tabular-nums">
                      {service.price > 0 ? formatMoney(service.price) : "Sem custo"}
                      <ArrowRight className="size-4 text-primary transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function ServicesPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd(
            breadcrumbSchema([
              { name: "Início", path: "/" },
              { name: "Procedimentos", path: "/servicos" },
            ]),
          ),
        }}
      />
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden border-b bg-linear-to-b from-accent/60 to-transparent">
          <FlowerWatermark className="-top-28 -right-20 size-96 text-leaf opacity-[0.1] dark:opacity-[0.08]" />
          <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <nav aria-label="Você está em" className="text-sm text-muted-foreground">
              <Link href="/" className="hover:text-foreground">
                Início
              </Link>
              <span aria-hidden> / </span>
              <span aria-current="page" className="text-foreground">
                Procedimentos
              </span>
            </nav>
            <h1 className="mt-4 max-w-3xl font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Procedimentos de estética em {CLINIC.city}</h1>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">Escolha um procedimento para ver os detalhes e agendar um horário livre, sem ligação e sem fila.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button className="rounded-full px-6" asChild>
                <Link href="/agendar">Agendar consulta</Link>
              </Button>
              <Button variant="outline" className="rounded-full px-5" asChild>
                <a href={whatsappUrl("Olá! Gostaria de saber mais sobre os procedimentos.")} target="_blank" rel="noreferrer">
                  <MessageCircle /> Tirar dúvidas
                </a>
              </Button>
            </div>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando procedimentos...</p>}>
            <ServicesList />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
