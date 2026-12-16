import { ArrowLeft, CalendarCheck, Clock, History } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/app-shell";
import { BrandMark, FlowerWatermark } from "@/components/brand-mark";
import { CookiePreferencesButton } from "@/components/cookie-consent";
import { InstallAppButton } from "@/components/install-app-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { BRAND } from "@/lib/brand";

// Esta tela e vista por clientes e pela equipe: o texto fala com quem vai agendar e so promete o que o sistema faz.
// Poucas linhas, so o titulo de cada vantagem: o detalhe fica na pagina inicial.
const HIGHLIGHTS = [
  { icon: CalendarCheck, title: "Agende online, 24 horas por dia" },
  { icon: Clock, title: "Só horários livres, em tempo real" },
  { icon: History, title: "Histórico e chat com a clínica no seu painel" },
];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid flex-1 lg:grid-cols-[5fr_6fr]">
      <aside className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-linear-to-br from-[oklch(0.46_0.085_158)] via-[oklch(0.36_0.07_160)] to-[oklch(0.25_0.045_165)] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-40 -right-32 size-[28rem] rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 -left-32 size-[30rem] rounded-full bg-[oklch(0.8_0.09_150)]/20 blur-3xl" />
        <FlowerWatermark className="-right-32 -bottom-32 size-[36rem] text-white opacity-[0.07]" />

        <Link href="/" className="relative flex w-fit items-center gap-3" aria-label={`${BRAND.name}: página inicial`}>
          <BrandMark glass className="size-11" />
          <span className="font-heading text-xl font-semibold">{BRAND.name}</span>
        </Link>

        <div className="relative grid gap-9">
          <div className="grid gap-4">
            <h2 className="max-w-sm font-heading text-5xl leading-[1.05] font-semibold tracking-tight text-balance">{BRAND.tagline}</h2>
            <p className="max-w-sm text-lg text-white/70">Agende em minutos e acompanhe tudo pelo celular.</p>
          </div>
          <ul className="grid gap-3.5">
            {HIGHLIGHTS.map(({ icon: Icon, title }) => (
              <li key={title} className="flex items-center gap-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/12 ring-1 ring-white/20">
                  <Icon className="size-4" />
                </span>
                <span className="font-medium text-white/95">{title}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-sm text-white/60">
          Seus dados são usados apenas para o seu atendimento.{" "}
          <Link href="/privacidade" className="underline underline-offset-4 hover:text-white">
            Política de Privacidade
          </Link>
        </p>
      </aside>

      <main className="flex flex-col px-6 py-5 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 rounded-full py-1.5 pr-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-4" /> Voltar ao site
          </Link>
          <ThemeToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          {/* No celular o painel lateral some: a marca e a promessa vao para o topo. */}
          <div className="mb-8 grid gap-1.5 lg:hidden">
            <Brand />
            <p className="text-sm text-muted-foreground">{BRAND.tagline} Agende online em minutos, sem ligação e sem fila.</p>
          </div>
          {children}
          <div className="mt-8 grid justify-items-center gap-2">
            <InstallAppButton variant="ghost" />
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <Link href="/privacidade" className="underline-offset-4 hover:underline">
                Política de Privacidade (LGPD)
              </Link>
              <CookiePreferencesButton />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
