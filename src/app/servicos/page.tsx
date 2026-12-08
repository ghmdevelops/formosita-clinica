import { Clock } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC } from "@/lib/brand";
import { formatMoney } from "@/lib/format";
import { getPublicClinic, serviceSlug } from "@/lib/public-data";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: `Procedimentos de estética em ${CLINIC.city}`,
  description: `Veja os procedimentos do ${BRAND.name}, com duração e valores. Escolha um e agende online em um horário livre.`,
  path: "/servicos",
});

async function ServicesList() {
  const clinic = await getPublicClinic();
  if (!clinic || clinic.services.length === 0) {
    return <p className="mt-6 text-muted-foreground">Os procedimentos aparecem aqui assim que a clínica ativar o agendamento online. Fale com a recepção pelo WhatsApp.</p>;
  }
  return (
    <ul className="mt-6 grid gap-3 sm:grid-cols-2">
      {clinic.services.map((service) => (
        <li key={service.id}>
          <Link href={`/servicos/${serviceSlug(service)}`} className="grid h-full gap-1 rounded-2xl border bg-card p-5 hover:bg-accent/50">
            {service.category && <span className="text-xs font-medium text-primary">{service.category}</span>}
            <span className="font-medium">{service.name}</span>
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Clock className="size-4" /> {service.durationMin} min · <strong className="text-foreground">{formatMoney(service.price)}</strong>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ServicesPage() {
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
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Procedimentos</h1>
        <p className="mt-2 text-muted-foreground">Escolha um procedimento para ver os detalhes e agendar um horário livre.</p>
        <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Carregando...</p>}>
          <ServicesList />
        </Suspense>
      </main>
    </>
  );
}
