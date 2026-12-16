import { Clock, MapPin, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { CookiePreferencesButton } from "@/components/cookie-consent";
import { HeaderAccount } from "@/components/site-account";
import { ThemeToggle } from "@/components/theme-toggle";
import { BRAND, CLINIC, CLINIC_ADDRESS, MAPS_URL, whatsappUrl } from "@/lib/brand";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/servicos", label: "Procedimentos" },
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/#duvidas", label: "Dúvidas" },
  { href: "/#contato", label: "Contato" },
];

/** Topo das paginas publicas (inicio e procedimentos): marca, atalhos, aparencia e a conta (entrar, criar conta ou "Meu painel"). */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-none" aria-label={`${BRAND.name}: página inicial`}>
          <BrandMark />
          <span className="hidden truncate font-heading font-semibold min-[26rem]:block">{BRAND.name}</span>
        </Link>
        <nav aria-label="Principal" className="mx-auto hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1 sm:gap-1.5">
          <ThemeToggle />
          <HeaderAccount />
        </div>
      </div>
    </header>
  );
}

function Column({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title} className="grid content-start gap-2.5 text-sm">
      <p className="font-heading font-semibold">{title}</p>
      {links.map((link) => (
        <Link key={link.href + link.label} href={link.href} className="text-muted-foreground transition-colors hover:text-foreground">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

/** Rodape das paginas publicas. `sticky`: deixa espaco embaixo para a barra de agendar do celular. */
export function SiteFooter({ sticky = false }: { sticky?: boolean }) {
  return (
    <footer className="border-t bg-muted/40">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div className="grid content-start gap-3">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-heading font-semibold">{BRAND.name}</span>
          </div>
          <p className="max-w-xs text-sm text-muted-foreground">{BRAND.description}</p>
        </div>
        <Column
          title="Explore"
          links={[
            { href: "/servicos", label: "Procedimentos" },
            { href: "/#como-funciona", label: "Como funciona" },
            { href: "/#duvidas", label: "Dúvidas frequentes" },
          ]}
        />
        <Column
          title="Sua conta"
          links={[
            { href: "/agendar", label: "Agendar consulta" },
            { href: "/conta", label: "Criar conta" },
            { href: "/login", label: "Entrar" },
            { href: "/login", label: "Área da equipe" },
          ]}
        />
        <div className="grid content-start gap-2.5 text-sm">
          <p className="font-heading font-semibold">Contato</p>
          <a href={MAPS_URL} target="_blank" rel="noreferrer" className="flex items-start gap-2 text-muted-foreground transition-colors hover:text-foreground">
            <MapPin className="mt-0.5 size-4 shrink-0" /> {CLINIC_ADDRESS}
          </a>
          <a href={`tel:+${CLINIC.phoneDigits}`} className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground">
            <Phone className="size-4 shrink-0" /> {CLINIC.phone}
          </a>
          <a href={whatsappUrl("Olá! Gostaria de agendar um horário.")} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground">
            <MessageCircle className="size-4 shrink-0" /> Chamar no WhatsApp
          </a>
          <span className="flex items-center gap-2 text-muted-foreground">
            <Clock className="size-4 shrink-0" /> Horários livres no agendamento online
          </span>
        </div>
      </div>
      <div className="border-t">
        <div className={cn("mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 text-xs text-muted-foreground sm:px-6", sticky && "pb-24 md:pb-5")}>
          <p>Os agendamentos enviados pelo site dependem de confirmação da clínica.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/privacidade" className="underline-offset-4 hover:text-foreground hover:underline">
              Política de Privacidade (LGPD)
            </Link>
            <CookiePreferencesButton className="hover:text-foreground" />
          </div>
        </div>
      </div>
    </footer>
  );
}
