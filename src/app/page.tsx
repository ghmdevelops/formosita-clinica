import { CalendarCheck, Clock, History, MapPin, Megaphone, MessageCircle, Phone, ShieldCheck, Smartphone, Wallet, Zap } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { FlowerWatermark } from "@/components/brand-mark";
import { InstallAppButton } from "@/components/install-app-button";
import { BookingPreview, FeaturedServices, HomeStructuredData, MobileCta, ReviewsSection, SectionTitle, ServicesSkeleton, TeamSection } from "@/components/landing";
import { SignedInRedirect } from "@/components/signed-in-redirect";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Button } from "@/components/ui/button";
import { BRAND, CLINIC, CLINIC_ADDRESS, MAPS_URL, whatsappUrl } from "@/lib/brand";
import { describeHours } from "@/lib/clinic-hours";
import { getPublicClinic } from "@/lib/public-data";
import { jsonLd, pageMetadata } from "@/lib/seo";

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

const PROOF = [
  { icon: Zap, title: "24 horas", text: "Agende a qualquer hora, sem esperar o horário comercial" },
  { icon: Clock, title: "Tempo real", text: "Você vê só os horários que estão livres" },
  { icon: CalendarCheck, title: "1 minuto", text: "É o tempo de enviar o seu pedido" },
  { icon: ShieldCheck, title: "LGPD", text: "Seus dados usados só para o seu atendimento" },
];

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
    question: "Como confirmo, remarco ou cancelo?",
    answer:
      "Pelo link do lembrete que você recebe (confirmar ou cancelar), pelo chat do seu painel ou pelo WhatsApp da clínica. Avise com antecedência para o horário ser liberado para outra pessoa.",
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

const WHATSAPP_TEXT = "Olá! Gostaria de agendar um horário.";

function ContactCards({ hours }: { hours: string | null }) {
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-3">
      <div className="rounded-2xl border bg-card p-5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <MapPin className="size-5" />
        </span>
        <h3 className="mt-3 font-heading font-semibold">Endereço</h3>
        <p className="mt-1 text-sm text-muted-foreground">{CLINIC_ADDRESS}</p>
        <a href={MAPS_URL} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Como chegar
        </a>
      </div>
      <div className="rounded-2xl border bg-card p-5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Phone className="size-5" />
        </span>
        <h3 className="mt-3 font-heading font-semibold">Telefone e WhatsApp</h3>
        <a href={`tel:+${CLINIC.phoneDigits}`} className="mt-1 block text-sm text-muted-foreground hover:text-foreground">
          {CLINIC.phone}
        </a>
        <a href={whatsappUrl(WHATSAPP_TEXT)} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Chamar no WhatsApp
        </a>
      </div>
      <div className="rounded-2xl border bg-card p-5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Clock className="size-5" />
        </span>
        <h3 className="mt-3 font-heading font-semibold">Horário de funcionamento</h3>
        <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">{hours ?? "Veja os horários livres no agendamento online."}</p>
      </div>
    </div>
  );
}

async function Contact() {
  const clinic = await getPublicClinic();
  return <ContactCards hours={describeHours(clinic)} />;
}

export default function Home() {
  return (
    <>
      <SignedInRedirect />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema) }} />
      <a
        href="#conteudo"
        className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Ir para o conteúdo
      </a>

      <SiteHeader />

      <main id="conteudo" className="flex-1">
        <section className="relative overflow-hidden bg-linear-to-br from-[oklch(0.46_0.085_158)] via-[oklch(0.36_0.07_160)] to-[oklch(0.25_0.045_165)] text-white">
          <div className="pointer-events-none absolute -top-40 -right-32 size-[30rem] rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-48 -left-32 size-[32rem] rounded-full bg-[oklch(0.8_0.09_150)]/25 blur-3xl" />
          <FlowerWatermark className="-right-24 -bottom-28 size-[26rem] text-white opacity-[0.07] sm:-right-28 sm:-bottom-36 sm:size-[36rem]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="grid gap-7">
              <h1 className="grid gap-5 font-heading font-semibold tracking-tight text-balance">
                <span className="w-fit rounded-full bg-white/15 px-4 py-1.5 font-sans text-xs font-semibold tracking-[0.18em] uppercase ring-1 ring-white/25">
                  Centro de estética em {CLINIC.city}
                </span>
                <span className="max-w-3xl text-4xl leading-[1.05] sm:text-6xl">{BRAND.tagline}</span>
              </h1>
              <p className="max-w-xl text-lg text-white/85 sm:text-xl">
                Escolha o procedimento, veja só os horários livres e agende em minutos. Sem ligação, sem fila, e você acompanha tudo pelo celular.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="lg" className="h-12 rounded-full bg-white px-7 text-base text-[oklch(0.3_0.06_160)] shadow-lg shadow-black/20 hover:bg-white/90" asChild>
                  <Link href="/agendar">
                    <CalendarCheck /> Agendar minha consulta
                  </Link>
                </Button>
                <Button size="lg" variant="outline" className="h-12 rounded-full border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white" asChild>
                  <a href={whatsappUrl(WHATSAPP_TEXT)} target="_blank" rel="noreferrer">
                    <MessageCircle /> Chamar no WhatsApp
                  </a>
                </Button>
              </div>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
                <li className="flex items-center gap-2">
                  <Clock className="size-4 shrink-0" /> Horários em tempo real
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0" /> Dados usados só para o seu atendimento
                </li>
                <li className="flex items-center gap-2">
                  <Smartphone className="size-4 shrink-0" /> Funciona como aplicativo no celular
                </li>
              </ul>
              <div>
                <InstallAppButton variant="ghost" className="-ml-3 text-white hover:bg-white/10 hover:text-white" />
              </div>
            </div>
            <div className="hidden lg:block">
              <BookingPreview />
            </div>
          </div>
        </section>

        <section className="border-b bg-card" aria-label="Por que agendar aqui">
          <ul className="mx-auto grid max-w-6xl gap-px px-4 py-6 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {PROOF.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3 py-2.5 sm:px-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="size-5" />
                </span>
                <div>
                  <p className="font-heading font-semibold">{title}</p>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <Suspense fallback={<ServicesSkeleton />}>
          <FeaturedServices />
        </Suspense>

        <section className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6" aria-labelledby="beneficios">
          <SectionTitle id="beneficios" eyebrow="Vantagens" title="Cuidar de você ficou mais simples" />
          <p className="mt-3 max-w-2xl text-muted-foreground">Tudo o que você precisa para marcar, acompanhar e conversar com a clínica em um só lugar.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-2xl border bg-card p-5 transition-shadow hover:shadow-md">
                <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-heading font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="scroll-mt-20 bg-muted/50 py-16" aria-labelledby="como-funciona-titulo" id="como-funciona">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle id="como-funciona-titulo" eyebrow="Passo a passo" title="Como funciona" />
            <ol className="mt-8 grid gap-4 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative rounded-2xl border bg-card p-6">
                  <span className="flex size-10 items-center justify-center rounded-full bg-primary font-heading font-semibold text-primary-foreground">{index + 1}</span>
                  <h3 className="mt-4 font-heading text-lg font-semibold">{step.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-8">
              <Button size="lg" className="h-12 rounded-full px-7 text-base" asChild>
                <Link href="/agendar">Quero agendar agora</Link>
              </Button>
            </div>
          </div>
        </section>

        <div className="pt-16">
          <Suspense fallback={null}>
            <TeamSection />
          </Suspense>
          <Suspense fallback={null}>
            <ReviewsSection />
          </Suspense>
        </div>

        <section className="mx-auto max-w-3xl scroll-mt-20 px-4 pb-16 sm:px-6" aria-labelledby="duvidas-titulo" id="duvidas">
          <SectionTitle id="duvidas-titulo" eyebrow="Dúvidas" title="Perguntas frequentes" />
          <div className="mt-8 grid gap-3">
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

        <section className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 sm:px-6" aria-labelledby="onde-estamos" id="contato">
          <SectionTitle id="onde-estamos" eyebrow="Contato" title="Venha nos visitar" />
          <Suspense fallback={<ContactCards hours={null} />}>
            <Contact />
          </Suspense>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="relative grid items-center gap-6 overflow-hidden rounded-3xl bg-linear-to-br from-[oklch(0.46_0.085_158)] to-[oklch(0.28_0.05_165)] p-8 text-white sm:grid-cols-[1fr_auto] sm:p-12">
            <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-white/10 blur-3xl" />
            <FlowerWatermark className="-right-12 -bottom-24 size-80 text-white opacity-[0.08]" />
            <div className="relative">
              <h2 className="font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Pronta para marcar o seu momento?</h2>
              <p className="mt-2 max-w-xl text-white/85">Leva menos de um minuto. A clínica confirma o horário com você.</p>
            </div>
            <div className="relative flex flex-wrap gap-3">
              <Button size="lg" className="h-12 rounded-full bg-white px-7 text-base text-[oklch(0.3_0.06_160)] hover:bg-white/90" asChild>
                <Link href="/agendar">Agendar agora</Link>
              </Button>
              <Button size="lg" variant="outline" className="h-12 rounded-full border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white" asChild>
                <a href={whatsappUrl(WHATSAPP_TEXT)} target="_blank" rel="noreferrer">
                  <MessageCircle /> WhatsApp
                </a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter sticky />
      <MobileCta />
      <Suspense fallback={null}>
        <HomeStructuredData />
      </Suspense>
    </>
  );
}
