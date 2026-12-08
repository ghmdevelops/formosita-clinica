import { CalendarCheck, Clock, History, MapPin, Megaphone, MessageCircle, Phone, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ClinicHours } from "@/components/clinic-hours";
import { InstallAppButton } from "@/components/install-app-button";
import { SignedInRedirect } from "@/components/signed-in-redirect";
import { Testimonials } from "@/components/testimonials";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, CLINIC_ADDRESS, MAPS_URL, SITE_URL, whatsappUrl } from "@/lib/brand";
import { pageMetadata } from "@/lib/seo";

export const metadata = {
  ...pageMetadata({
    title: BRAND.title,
    description: BRAND.description,
    path: "/",
    shareTitle: `${BRAND.name}: ${BRAND.tagline}`,
  }),
  // A pagina inicial usa o titulo completo, sem o sufixo do modelo.
  title: { absolute: BRAND.title },
};

const BENEFITS = [
  { icon: CalendarCheck, title: "Agende 24 horas por dia", text: "Escolha o procedimento e o dia quando for mais conveniente para você, sem esperar o horário comercial." },
  { icon: Clock, title: "Só horários livres", text: "Você vê apenas o que está disponível, atualizado em tempo real. Nada de ir e voltar por mensagem." },
  { icon: Wallet, title: "Reserva simples", text: "Quando a clínica pede um sinal para reservar o horário, ele é descontado do pagamento no dia do procedimento." },
  { icon: History, title: "Seu histórico sempre à mão", text: "Crie sua conta e acompanhe seus agendamentos e os procedimentos que já fez, direto no celular." },
  { icon: MessageCircle, title: "Fale com a clínica pelo chat", text: "Tire dúvidas e combine detalhes com a recepção sem precisar ligar." },
  { icon: Megaphone, title: "Avisos e novidades", text: "Receba no seu painel os comunicados e novidades da clínica." },
];

const STEPS = [
  { title: "Escolha", text: "Selecione o procedimento, o dia e um horário livre." },
  { title: "Envie o pedido", text: "Informe seu nome e celular. Leva menos de um minuto." },
  { title: "A clínica confirma", text: "Entramos em contato para confirmar o horário e combinar os detalhes." },
];

const FAQ = [
  {
    question: "Preciso criar conta para agendar?",
    answer:
      "Não. Você pode enviar o pedido de agendamento sem conta. Ao criar uma conta gratuita (com Google ou e-mail), você acompanha seus agendamentos, vê seu histórico e conversa com a clínica pelo chat.",
  },
  {
    question: "O horário já fica confirmado quando eu envio o pedido?",
    answer: "O pedido reserva a sua preferência e a clínica entra em contato para confirmar. Você só considera o horário garantido depois dessa confirmação.",
  },
  {
    question: "Como funciona o sinal de reserva?",
    answer: "Dependendo do procedimento, a clínica pode pedir um valor antecipado para reservar o horário. Esse valor é descontado do pagamento no dia do procedimento.",
  },
  {
    question: "Posso instalar no celular?",
    answer: "Sim. O site funciona como aplicativo: no Android, use “Instalar aplicativo”; no iPhone, toque em Compartilhar e depois em “Adicionar à Tela de Início”.",
  },
  {
    question: "Meus dados estão protegidos?",
    answer: "Seus dados são usados apenas para o seu atendimento. O acesso é protegido por login seguro e cada cliente enxerga somente as próprias informações.",
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
};

export default function Home() {
  return (
    <>
      <SignedInRedirect />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c") }} />

      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5" aria-label={BRAND.name}>
            <Image src="/icons/icon-192.png" alt="" width={36} height={36} priority className="rounded-xl" />
            <span className="truncate font-heading font-semibold">{BRAND.name}</span>
          </Link>
          <Button variant="ghost" asChild>
            <Link href="/login">Entrar</Link>
          </Button>
          <Button asChild>
            <Link href="/agendar">Agendar consulta</Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden bg-linear-to-br from-[oklch(0.5_0.18_355)] to-[oklch(0.27_0.09_345)] text-white">
          <div className="pointer-events-none absolute -top-40 -right-32 size-[30rem] rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-48 -left-32 size-[32rem] rounded-full bg-[oklch(0.7_0.16_355)]/25 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 sm:py-24">
            <p className="w-fit rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold tracking-[0.18em] uppercase ring-1 ring-white/25">Agendamento online</p>
            <h1 className="max-w-3xl font-heading text-4xl leading-[1.05] font-semibold tracking-tight sm:text-6xl">{BRAND.tagline}</h1>
            <p className="max-w-2xl text-lg text-white/85 sm:text-xl">
              Escolha o procedimento, o dia e um horário livre no {BRAND.name}. Agende em minutos, sem ligação e sem fila, e acompanhe tudo pelo celular.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" className="h-12 bg-white px-6 text-base text-[oklch(0.35_0.12_350)] hover:bg-white/90" asChild>
                <Link href="/agendar">Agendar minha consulta</Link>
              </Button>
              <Button size="lg" variant="outline" className="h-12 border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white" asChild>
                <Link href="/conta">Criar minha conta</Link>
              </Button>
              <InstallAppButton variant="ghost" className="text-white hover:bg-white/10 hover:text-white" />
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
              <li className="flex items-center gap-2">
                <Clock className="size-4" /> Horários em tempo real
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="size-4" /> Dados usados só para o seu atendimento
              </li>
              <li className="flex items-center gap-2">
                <Smartphone className="size-4" /> Funciona como aplicativo no celular
              </li>
            </ul>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6" aria-labelledby="beneficios">
          <h2 id="beneficios" className="font-heading text-3xl font-semibold tracking-tight">
            Cuidar de você ficou mais simples
          </h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">Tudo o que você precisa para marcar, acompanhar e conversar com a clínica em um só lugar.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-2xl border bg-card p-5 shadow-xs">
                <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-medium">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-muted/50 py-16" aria-labelledby="como-funciona">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 id="como-funciona" className="font-heading text-3xl font-semibold tracking-tight">
              Como funciona
            </h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-2xl border bg-card p-5">
                  <span className="flex size-9 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">{index + 1}</span>
                  <h3 className="mt-3 font-medium">{step.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="pt-16">
          <Testimonials />
        </div>

        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6" aria-labelledby="duvidas">
          <h2 id="duvidas" className="font-heading text-3xl font-semibold tracking-tight">
            Dúvidas frequentes
          </h2>
          <div className="mt-6 grid gap-3">
            {FAQ.map((item) => (
              <details key={item.question} className="group rounded-xl border bg-card px-4 py-3 open:shadow-xs">
                <summary className="cursor-pointer list-none font-medium marker:hidden after:float-right after:text-muted-foreground after:content-['+'] group-open:after:content-['–']">
                  {item.question}
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6" aria-labelledby="onde-estamos">
          <h2 id="onde-estamos" className="font-heading text-3xl font-semibold tracking-tight">
            Onde estamos
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <MapPin className="size-5" />
              </span>
              <h3 className="mt-3 font-medium">Endereço</h3>
              <p className="mt-1 text-sm text-muted-foreground">{CLINIC_ADDRESS}</p>
              <a href={MAPS_URL} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
                Como chegar
              </a>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <Phone className="size-5" />
              </span>
              <h3 className="mt-3 font-medium">Telefone</h3>
              <a href={`tel:+${CLINIC.phoneDigits}`} className="mt-1 block text-sm text-muted-foreground hover:text-foreground">
                {CLINIC.phone}
              </a>
              <a
                href={whatsappUrl("Olá! Gostaria de agendar um horário.")}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Chamar no WhatsApp
              </a>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <Clock className="size-5" />
              </span>
              <h3 className="mt-3 font-medium">Horário de funcionamento</h3>
              <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
                <ClinicHours />
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="grid items-center gap-5 rounded-3xl bg-linear-to-br from-[oklch(0.5_0.18_355)] to-[oklch(0.3_0.1_345)] p-8 text-white sm:grid-cols-[1fr_auto] sm:p-12">
            <div>
              <h2 className="font-heading text-3xl font-semibold tracking-tight">Pronta para marcar o seu momento?</h2>
              <p className="mt-2 text-white/85">Leva menos de um minuto. A clínica confirma o horário com você.</p>
            </div>
            <Button size="lg" className="h-12 bg-white px-6 text-base text-[oklch(0.35_0.12_350)] hover:bg-white/90" asChild>
              <Link href="/agendar">Agendar agora</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-8 text-sm text-muted-foreground sm:px-6">
          <span className="mr-auto font-medium text-foreground">{BRAND.name}</span>
          <Link href="/agendar" className="hover:text-foreground">
            Agendar consulta
          </Link>
          <Link href="/servicos" className="hover:text-foreground">
            Procedimentos
          </Link>
          <Link href="/conta" className="hover:text-foreground">
            Criar conta
          </Link>
          <Link href="/login" className="hover:text-foreground">
            Entrar
          </Link>
          <Link href="/privacidade" className="hover:text-foreground">
            Política de Privacidade
          </Link>
          <Link href="/login" className="hover:text-foreground">
            Área da equipe
          </Link>
        </div>
        <p className="mx-auto max-w-6xl px-4 pb-8 text-xs text-muted-foreground sm:px-6">
          Os agendamentos enviados pelo site dependem de confirmação da clínica. <a href={SITE_URL} className="underline-offset-4 hover:underline">{SITE_URL.replace(/^https?:\/\//, "")}</a>
        </p>
      </footer>
    </>
  );
}
