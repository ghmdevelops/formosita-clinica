import { CalendarCheck, Clock, History, Megaphone, MessageCircle, ShieldCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Brand } from "@/components/app-shell";
import { InstallAppButton } from "@/components/install-app-button";
import { BRAND } from "@/lib/brand";

// Esta tela e vista por clientes e pela equipe: o texto fala com quem vai agendar e so promete o que o sistema faz.
const HIGHLIGHTS = [
  { icon: CalendarCheck, title: "Agende online, 24 horas por dia", text: "Escolha o procedimento, o dia e um horário livre quando for melhor para você." },
  { icon: Clock, title: "Só horários livres, em tempo real", text: "Você vê apenas o que está disponível: nada de ir e voltar por mensagem." },
  { icon: History, title: "Seu histórico sempre à mão", text: "Veja seus agendamentos e o que já fez, direto no seu painel." },
  { icon: MessageCircle, title: "Fale com a clínica pelo chat", text: "Tire dúvidas e combine detalhes com a recepção, sem ligar." },
  { icon: Megaphone, title: "Avisos e novidades da clínica", text: "Receba os comunicados importantes no seu painel." },
];

const PROMISES = ["Sem fila", "Sem ligação", "Dados protegidos"];

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid flex-1 lg:grid-cols-[5fr_6fr]">
      <aside className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-linear-to-br from-[oklch(0.5_0.18_355)] to-[oklch(0.27_0.09_345)] p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-40 -right-32 size-[28rem] rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-48 -left-32 size-[30rem] rounded-full bg-[oklch(0.7_0.16_355)]/25 blur-3xl" />

        <Link href="/" className="relative flex w-fit items-center gap-3" aria-label={`${BRAND.name}: página inicial`}>
          <Image src="/icons/icon-192.png" alt="" width={44} height={44} priority className="rounded-xl shadow-lg shadow-black/20" />
          <span className="font-heading text-xl font-semibold">{BRAND.name}</span>
        </Link>

        <div className="relative grid gap-8">
          <div className="grid gap-3">
            <h2 className="max-w-md font-heading text-4xl leading-tight font-semibold tracking-tight">{BRAND.tagline}</h2>
            <p className="max-w-md text-white/75">Agende seu procedimento em minutos e acompanhe tudo pelo celular, no seu ritmo.</p>
          </div>
          <ul className="grid gap-4">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
                  <Icon className="size-5" />
                </span>
                <span className="leading-snug">
                  <span className="block font-medium">{title}</span>
                  <span className="text-sm text-white/70">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-2">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium ring-1 ring-white/20">
                <ShieldCheck className="size-3.5" /> {promise}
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

      <main className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">
          {/* No celular o painel lateral some: a marca e a promessa vao para o topo. */}
          <div className="mb-8 grid gap-1.5 lg:hidden">
            <Brand />
            <p className="text-sm text-muted-foreground">{BRAND.tagline} Agende online em minutos, sem ligação e sem fila.</p>
          </div>
          {children}
          <div className="mt-6 grid justify-items-center gap-2">
            <InstallAppButton variant="ghost" />
            <Link href="/privacidade" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
              Política de Privacidade (LGPD)
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
