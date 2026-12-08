import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { BRAND, CLINIC, CLINIC_ADDRESS, POLICY_VERSION, whatsappUrl } from "@/lib/brand";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Política de Privacidade",
  description: `Como a ${BRAND.name} coleta, usa e protege os seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (LGPD), e como você exerce os seus direitos.`,
  path: "/privacidade",
});

const SECTIONS: { title: string; body?: string[]; items?: string[] }[] = [
  {
    title: "1. Quem somos (controlador dos dados)",
    body: [
      `${BRAND.name} é a responsável pelo tratamento dos seus dados pessoais neste site e no aplicativo. Endereço: ${CLINIC_ADDRESS}. Telefone: ${CLINIC.phone}.`,
      "Este documento explica, em linguagem simples, quais dados coletamos, para que usamos, com quem compartilhamos e como você pode exercer os seus direitos previstos na Lei nº 13.709/2018 (LGPD).",
    ],
  },
  {
    title: "2. Quais dados coletamos",
    items: [
      "Dados de cadastro: nome, celular, e-mail, data de nascimento e, quando você usa o login com Google, o nome, o e-mail e a foto da sua conta Google.",
      "Dados do atendimento: procedimentos, datas e horários, profissional, histórico, observações que você informar (como alergias e restrições de saúde), valores, forma de pagamento e recibos.",
      "Mensagens trocadas com a clínica pelo chat e avisos enviados a você.",
      "Dados de uso e técnicos: informações do aparelho e do navegador necessárias para o funcionamento e a segurança do sistema.",
      "Da nossa equipe: nome, cargo, contato e data de nascimento, usados na gestão interna da clínica.",
    ],
  },
  {
    title: "3. Para que usamos os seus dados",
    items: [
      "Agendar, confirmar, remarcar e realizar os seus atendimentos.",
      "Entrar em contato por telefone, WhatsApp, SMS ou e-mail sobre os seus agendamentos, lembretes, pagamentos e avisos da clínica.",
      "Registrar pagamentos e emitir comprovantes (o recibo, em foto, fica guardado para conferência financeira).",
      "Cuidar da sua saúde e segurança durante os procedimentos (por isso pedimos alergias e restrições).",
      "Cumprir obrigações legais e regulatórias e exercer direitos em processos, quando necessário.",
      "Melhorar o atendimento (por exemplo, saber como você nos conheceu e avaliar a qualidade do serviço, apenas com a sua participação).",
    ],
  },
  {
    title: "4. Bases legais (por que a lei permite)",
    items: [
      "Execução de contrato e procedimentos preliminares: para agendar e prestar o serviço que você pediu.",
      "Consentimento: para o cadastro, para o contato por mensagens e para o uso opcional de depoimentos. Você pode retirar o consentimento quando quiser.",
      "Tutela da saúde, em procedimentos realizados por profissionais: para dados de saúde necessários ao seu atendimento.",
      "Obrigação legal e regulatória: para guarda de documentos fiscais e financeiros.",
      "Legítimo interesse: para segurança do sistema e prevenção de fraudes, sempre respeitando os seus direitos.",
    ],
  },
  {
    title: "5. Dados de saúde e dados sensíveis",
    body: [
      "Informações como alergias, restrições e observações de saúde são dados sensíveis. Elas são acessadas apenas pela equipe que precisa delas para o seu atendimento, não são usadas para publicidade e não são vendidas.",
    ],
  },
  {
    title: "6. Com quem compartilhamos",
    body: ["Não vendemos os seus dados. Compartilhamos apenas o necessário com prestadores que nos ajudam a operar o serviço (operadores), sob obrigações de confidencialidade e segurança:"],
    items: [
      "Google Firebase (autenticação e banco de dados em nuvem) e a hospedagem do site.",
      "Provedor de SMS, para enviar lembretes e avisos ao seu celular.",
      "Autoridades públicas, quando houver obrigação legal ou ordem judicial.",
    ],
  },
  {
    title: "7. Por quanto tempo guardamos",
    body: [
      "Guardamos os dados enquanto você for cliente e pelo tempo necessário para cumprir obrigações legais, fiscais e de defesa em processos. Depois disso, eliminamos ou anonimizamos os dados, salvo quando a lei exigir a guarda.",
    ],
  },
  {
    title: "8. Seus direitos",
    body: ["Você pode, a qualquer momento e gratuitamente, pedir:"],
    items: [
      "Confirmação de que tratamos seus dados e acesso a eles (no seu painel, em “Meus dados”, você baixa uma cópia).",
      "Correção de dados incompletos, inexatos ou desatualizados (você mesma(o) edita em “Meus dados”).",
      "Anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei.",
      "Portabilidade dos dados.",
      "Informação sobre com quem compartilhamos os seus dados.",
      "Revogação do consentimento e eliminação dos dados tratados com base nele.",
      "Revisão de decisões e oposição ao tratamento, quando cabível.",
    ],
  },
  {
    title: "9. Como exercer os seus direitos",
    body: [
      `Pelo seu painel (Meus dados → Solicitar exclusão dos meus dados) ou falando direto com a clínica pelo telefone/WhatsApp ${CLINIC.phone}. Respondemos no prazo previsto em lei. Também é possível reclamar à Autoridade Nacional de Proteção de Dados (ANPD).`,
    ],
  },
  {
    title: "10. Como protegemos os seus dados",
    items: [
      "Conexão segura (HTTPS) e login protegido; cada cliente enxerga somente as próprias informações.",
      "Acesso da equipe por níveis: quem não precisa de um dado não o enxerga.",
      "Registro de alterações importantes (auditoria) e cópias de segurança.",
      "Fotos de recibo e dados financeiros acessíveis apenas à equipe autorizada.",
    ],
  },
  {
    title: "11. Cookies e armazenamento no aparelho",
    body: [
      "Usamos apenas armazenamento essencial no seu aparelho (para manter você conectado, lembrar o e-mail se você pedir e guardar preferências como o tema). Não usamos cookies de publicidade nem rastreamento de terceiros.",
    ],
  },
  {
    title: "12. Crianças e adolescentes",
    body: ["Atendimentos de menores de 18 anos exigem o consentimento e o acompanhamento de um responsável legal, que responde pelo cadastro."],
  },
  {
    title: "13. Mudanças nesta política",
    body: [`Podemos atualizar esta política. A versão em vigor é a ${POLICY_VERSION}. Quando houver mudança relevante, avisaremos pelo site ou pelo seu painel.`],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <header className="border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 flex-1 items-center gap-2.5" aria-label={BRAND.name}>
            <Image src="/icons/icon-192.png" alt="" width={36} height={36} priority className="rounded-xl" />
            <span className="truncate font-heading font-semibold">{BRAND.name}</span>
          </Link>
          <Link href="/" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Voltar
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Política de Privacidade</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Versão {POLICY_VERSION} · {BRAND.name} · LGPD (Lei nº 13.709/2018)
        </p>
        <p className="mt-4 text-muted-foreground">
          Sua privacidade importa. Aqui explicamos, de forma clara, como cuidamos dos seus dados quando você agenda, cria uma conta ou conversa com a clínica.
        </p>

        <div className="mt-8 grid gap-8">
          {SECTIONS.map((section) => (
            <section key={section.title} className="grid gap-2">
              <h2 className="font-heading text-xl font-semibold">{section.title}</h2>
              {section.body?.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-relaxed text-muted-foreground">
                  {paragraph}
                </p>
              ))}
              {section.items && (
                <ul className="grid list-disc gap-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border bg-card p-5 text-sm">
          <p className="font-medium">Fale sobre privacidade</p>
          <p className="mt-1 text-muted-foreground">
            {CLINIC_ADDRESS} ·{" "}
            <a href={whatsappUrl("Olá! Tenho uma dúvida sobre privacidade e meus dados.")} className="underline underline-offset-4 hover:text-foreground">
              WhatsApp {CLINIC.phone}
            </a>
          </p>
        </div>
      </main>

      <footer className="border-t">
        <p className="mx-auto max-w-3xl px-4 py-6 text-xs text-muted-foreground sm:px-6">
          Este texto é um modelo de boas práticas e deve ser revisado por um profissional jurídico antes do uso comercial.
        </p>
      </footer>
    </>
  );
}
