import { CookiePreferencesButton } from "@/components/cookie-consent";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { BRAND, CLINIC, CLINIC_ADDRESS, POLICY_VERSION, whatsappUrl } from "@/lib/brand";
import { CONSENT_MONTHS, COOKIE_GROUPS } from "@/lib/cookie-consent";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Política de Privacidade",
  description: `Como a ${BRAND.name} coleta, usa e protege os seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (LGPD), e como você exerce os seus direitos.`,
  path: "/privacidade",
});

const SECTIONS: { id?: string; title: string; body?: string[]; items?: string[] }[] = [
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
      "Criar e proteger a sua conta: confirmar que o e-mail informado é seu (enviamos um link de confirmação) e manter o seu acesso seguro.",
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
    id: "cookies",
    title: "11. Cookies e armazenamento no aparelho",
    body: [
      "Cookies são pequenos arquivos que o site guarda no seu aparelho. Usamos também recursos parecidos do navegador (armazenamento local e o cache do aplicativo). Seguimos a LGPD e o Guia Orientativo de Cookies da ANPD.",
      "Necessários: fazem o site funcionar (login, segurança, agendamento e o registro da sua escolha sobre cookies). Não dependem de consentimento: a base legal é a prestação do serviço que você pediu e o legítimo interesse em manter o site seguro e funcionando.",
      "Preferências (opcionais): lembram escolhas suas neste aparelho. Vêm desligados e só são usados se você aceitar. A base legal é o seu consentimento, que você pode dar, recusar ou retirar a qualquer momento, com a mesma facilidade, em “Preferências de cookies”. O site funciona igual sem eles.",
      "Não usamos cookies de publicidade, de estatística nem de terceiros para rastrear você, e não vendemos dados de navegação. Se você escolher “Continuar com Google”, a janela de login é do próprio Google, que usa os cookies dele conforme a política de privacidade do Google.",
      `A sua escolha vale por ${CONSENT_MONTHS} meses neste aparelho; depois perguntamos de novo. Você também pode apagar ou bloquear cookies nas configurações do navegador, mas, sem os necessários, o login e o agendamento podem não funcionar.`,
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

/** O que o site guarda no aparelho, item por item (a mesma lista da janela "Preferências de cookies"), e o botao para mudar a escolha. */
function CookieDetails() {
  return (
    <div className="mt-2 grid gap-4">
      {COOKIE_GROUPS.map((group) => (
        <div key={group.id} className="overflow-hidden rounded-xl border">
          <p className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2 text-sm font-medium">
            {group.title}
            <span className="text-xs font-normal text-muted-foreground">{group.id === "necessary" ? "Sempre ativos" : "Opcionais: só com a sua permissão"}</span>
          </p>
          <ul className="divide-y text-sm">
            {group.items.map((item) => (
              <li key={item.name} className="grid gap-0.5 px-3 py-2.5 sm:grid-cols-[minmax(0,13rem)_1fr] sm:gap-4">
                <span className="font-mono text-xs break-all">{item.name}</span>
                <span className="text-muted-foreground">
                  {item.purpose} <span className="whitespace-nowrap">Duração: {item.duration.toLowerCase()}.</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <CookiePreferencesButton className="w-fit rounded-full border px-4 py-2 text-sm font-medium hover:bg-foreground/5 hover:no-underline">Abrir preferências de cookies</CookiePreferencesButton>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />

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
            <section key={section.title} id={section.id} className="grid scroll-mt-24 gap-2">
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
              {section.id === "cookies" && <CookieDetails />}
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

      <p className="mx-auto w-full max-w-3xl px-4 pb-10 text-xs text-muted-foreground sm:px-6">
        Este texto é um modelo de boas práticas e deve ser revisado por um profissional jurídico antes do uso comercial.
      </p>

      <SiteFooter />
    </>
  );
}
