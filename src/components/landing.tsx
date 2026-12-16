import { ArrowRight, CalendarCheck, Check, Clock, MessageCircle, Star } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SITE_URL, whatsappUrl } from "@/lib/brand";
import { openingHoursSchema } from "@/lib/clinic-hours";
import { formatMoney, initials } from "@/lib/format";
import { getPublicClinic, getPublicTestimonials, serviceSlug } from "@/lib/public-data";
import { BUSINESS_ID, jsonLd } from "@/lib/seo";
import { cn } from "@/lib/utils";

const PREVIEW_DAYS = ["Hoje", "Amanhã", "Qui", "Sex", "Sáb"];
const PREVIEW_TIMES = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];

/** Ilustracao do agendamento online para a primeira dobra (so enfeite: nao e clicavel nem lido por leitores de tela). */
export function BookingPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-sm select-none">
      <div className="absolute -inset-5 rounded-[2.5rem] bg-white/10 blur-2xl" />
      <div className="relative rotate-1 rounded-3xl border border-white/30 bg-[oklch(0.99_0.006_95)] p-5 text-[oklch(0.25_0.025_160)] shadow-2xl shadow-black/30">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[oklch(0.925_0.035_150)] text-[oklch(0.43_0.075_158)]">
            <CalendarCheck className="size-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">Agende em minutos</p>
            <p className="text-xs text-[oklch(0.5_0.02_160)]">Só horários livres</p>
          </div>
        </div>
        <div className="mt-4 rounded-xl bg-[oklch(0.965_0.014_90)] px-3 py-2.5 text-sm font-medium">Limpeza de pele · 60 min</div>
        <div className="mt-3 grid grid-cols-5 gap-1.5 text-center text-xs font-medium">
          {PREVIEW_DAYS.map((day, index) => (
            <span key={day} className={cn("rounded-lg py-2", index === 1 ? "bg-[oklch(0.43_0.075_158)] text-white" : "bg-[oklch(0.965_0.014_90)]")}>
              {day}
            </span>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-sm">
          {PREVIEW_TIMES.map((time, index) => (
            <span key={time} className={cn("rounded-lg border py-2", index === 2 ? "border-[oklch(0.43_0.075_158)] bg-[oklch(0.925_0.035_150)] font-semibold text-[oklch(0.33_0.07_158)]" : "border-[oklch(0.9_0.015_95)]")}>
              {time}
            </span>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-[oklch(0.43_0.075_158)] py-3 text-sm font-semibold text-white">
          <Check className="size-4" /> Pedido enviado
        </div>
      </div>
    </div>
  );
}

/** Barra fixa de agendar no celular (so aparece em telas pequenas): o botao principal e o WhatsApp sempre a um toque. */
export function MobileCta() {
  return (
    <div className="fm-mobile-cta fixed inset-x-3 bottom-3 z-40 flex gap-2 rounded-2xl border bg-background/90 p-2 shadow-xl backdrop-blur-md md:hidden" style={{ paddingBottom: "calc(0.5rem + env(safe-area-inset-bottom))" }}>
      <Button className="h-11 flex-1 rounded-xl text-base" asChild>
        <Link href="/agendar">
          <CalendarCheck /> Agendar consulta
        </Link>
      </Button>
      <Button variant="outline" className="size-11 rounded-xl" aria-label="Chamar no WhatsApp" asChild>
        <a href={whatsappUrl("Olá! Gostaria de agendar um horário.")} target="_blank" rel="noreferrer">
          <MessageCircle />
        </a>
      </Button>
    </div>
  );
}

export function SectionTitle({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">{eyebrow}</p>
        <h2 id={id} className="mt-1 font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}

/** Espaco reservado enquanto os procedimentos carregam: a pagina nao "pula" quando eles aparecem. */
export function ServicesSkeleton() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-hidden>
      <div className="h-14 w-72 max-w-full animate-pulse rounded-xl bg-muted" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="h-36 animate-pulse rounded-2xl border bg-card" />
        ))}
      </div>
    </section>
  );
}

/** Procedimentos em destaque (lidos do agendamento online): leva direto para a pagina de cada um. Some se a clinica ainda nao publicou nenhum. */
export async function FeaturedServices() {
  const clinic = await getPublicClinic();
  const services = [...(clinic?.services ?? [])]
    .sort((a, b) => Number(!!b.description) - Number(!!a.description) || Number(b.price > 0) - Number(a.price > 0))
    .slice(0, 6);
  if (services.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6" aria-labelledby="procedimentos">
      <SectionTitle id="procedimentos" eyebrow="Procedimentos" title="Escolha o seu cuidado">
        <Button variant="ghost" asChild>
          <Link href="/servicos">
            Ver todos <ArrowRight />
          </Link>
        </Button>
      </SectionTitle>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((service) => (
          <li key={service.id}>
            <Link
              href={`/servicos/${serviceSlug(service)}`}
              className="group grid h-full content-between gap-5 rounded-2xl border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
            >
              <div>
                {service.category && <span className="text-xs font-semibold break-words text-primary">{service.category}</span>}
                <h3 className="mt-1 font-heading text-lg font-semibold break-words">{service.name}</h3>
                {service.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{service.description}</p>}
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <Clock className="size-4" /> {service.durationMin} min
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
  );
}

/** Profissionais que atendem pelo agendamento online. Some se a clinica nao cadastrou ninguem. */
export async function TeamSection() {
  const clinic = await getPublicClinic();
  const team = (clinic?.team ?? []).slice(0, 4);
  if (team.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 sm:px-6" aria-labelledby="equipe">
      <SectionTitle id="equipe" eyebrow="Nossa equipe" title="Quem cuida de você" />
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {team.map((member) => (
          <li key={member.id} className="grid content-start gap-3 rounded-2xl border bg-card p-5">
            <span className="flex size-12 items-center justify-center rounded-full bg-accent font-heading font-semibold text-accent-foreground">{initials(member.name)}</span>
            <div>
              <h3 className="font-heading font-semibold break-words">{member.name}</h3>
              {member.jobTitle && <p className="text-sm text-primary">{member.jobTitle}</p>}
            </div>
            {member.bio && <p className="line-clamp-4 text-sm text-muted-foreground">{member.bio}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Depoimentos reais, autorizados pelos clientes. Vem no HTML da pagina (os buscadores leem). Some enquanto nao houver nenhum. */
export async function ReviewsSection() {
  const reviews = await getPublicTestimonials();
  if (reviews.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 sm:px-6" aria-labelledby="depoimentos">
      <SectionTitle id="depoimentos" eyebrow="Depoimentos" title="Quem já passou por aqui" />
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reviews.map((review) => (
          <li key={review.id} className="grid content-start gap-2.5 rounded-2xl border bg-card p-5">
            <span className="flex" role="img" aria-label={`${review.rating} de 5 estrelas`}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star key={star} className={cn("size-4", star <= review.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
              ))}
            </span>
            {review.comment && <p className="text-sm break-words">“{review.comment}”</p>}
            <p className="text-xs break-words text-muted-foreground">
              {review.name} · {review.procedureName}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Dados estruturados da pagina inicial que dependem do que a clinica publicou: horario de funcionamento, faixa de preco e a lista
 * de procedimentos com valor. Usa o mesmo @id do negocio (layout), entao o Google junta tudo numa ficha so.
 */
export async function HomeStructuredData() {
  const clinic = await getPublicClinic();
  if (!clinic) return null;
  const prices = clinic.services.map((service) => service.price).filter((price) => price > 0);
  const business = {
    "@type": "BeautySalon",
    "@id": BUSINESS_ID,
    openingHoursSpecification: openingHoursSchema(clinic),
    priceRange: prices.length ? (Math.min(...prices) === Math.max(...prices) ? formatMoney(prices[0]) : `${formatMoney(Math.min(...prices))} - ${formatMoney(Math.max(...prices))}`) : undefined,
    hasOfferCatalog: clinic.services.length
      ? {
          "@type": "OfferCatalog",
          name: "Procedimentos",
          itemListElement: clinic.services.slice(0, 30).map((service) => ({
            "@type": "Offer",
            url: `${SITE_URL}/servicos/${serviceSlug(service)}`,
            price: (service.price / 100).toFixed(2),
            priceCurrency: "BRL",
            itemOffered: { "@type": "Service", name: service.name, ...(service.category ? { serviceType: service.category } : {}) },
          })),
        }
      : undefined,
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ "@context": "https://schema.org", "@graph": [business] }) }} />;
}
