/**
 * Termo de consentimento livre e esclarecido: modelo padrao (em portugues), preenchimento das variaveis, CPF e a impressao digital
 * que prova que o termo assinado nao mudou. Funcoes puras.
 *
 * O modelo foi escrito a luz da legislacao brasileira (Codigo de Defesa do Consumidor, Codigo Civil, LGPD e Lei 14.063/2020 da
 * assinatura eletronica), sem clausulas abusivas: nao tira da clinica a responsabilidade por falha na prestacao do servico (art. 51, I,
 * do CDC) e nao promete nem exclui resultados. E um modelo de apoio: a clinica deve revisar com o advogado e com as normas do
 * conselho da profissao (CRBM, CRO, COREN, CFM...) e ajustar os riscos de cada procedimento.
 */
import type { Consent, ConsentFiles, ConsentSigner, WithId } from "./types";

/** Variaveis que o modelo aceita: {{nome}}. */
export const CONSENT_VARIABLES: [name: string, help: string][] = [
  ["clinica", "Nome da clínica"],
  ["cliente", "Nome do cliente"],
  ["procedimento", "Nome do procedimento"],
  ["profissional", "Profissional que fará o procedimento"],
  ["data", "Data do procedimento"],
  ["assinante", "Frase de identificação de quem assina (o cliente ou o responsável legal), com CPF e nascimento"],
  ["riscos", "Riscos, contraindicações e cuidados específicos (cadastrados em Procedimentos)"],
  ["retorno", "Frase sobre o retorno e o prazo, conforme a regra do procedimento"],
  ["contato", "Contato da clínica para pedidos sobre dados pessoais"],
];

export const DEFAULT_CONSENT_TEMPLATE = `TERMO DE CONSENTIMENTO LIVRE E ESCLARECIDO

Clínica: {{clinica}}
Procedimento: {{procedimento}}
Profissional responsável: {{profissional}}
Data: {{data}}

1. IDENTIFICAÇÃO
{{assinante}}

2. INFORMAÇÕES RECEBIDAS
Declaro que fui informado(a), de forma clara e em linguagem acessível, sobre o procedimento "{{procedimento}}": o que é, para que serve, como é realizado, a duração aproximada, a possível necessidade de mais de uma sessão e os cuidados necessários antes e depois. Tive a oportunidade de fazer perguntas e todas foram respondidas de forma satisfatória antes de eu assinar.

3. RESULTADOS ESPERADOS
Entendo que o resultado depende de fatores individuais (tipo de pele e de corpo, idade, metabolismo, genética, hábitos de vida, uso de medicamentos e cumprimento das orientações) e que pode variar de pessoa para pessoa e de sessão para sessão. Fui informado(a) de que fotografias e exemplos de outros clientes servem apenas como ilustração e não prometem resultado idêntico.

4. RISCOS E POSSÍVEIS INTERCORRÊNCIAS
Fui informado(a) de que todo procedimento, mesmo realizado com técnica adequada, envolve riscos. Podem ocorrer, entre outros: vermelhidão, inchaço, ardência, dor ou sensibilidade no local, coceira, hematomas, ressecamento, descamação, manchas ou alteração temporária da cor da pele, reação alérgica ou de sensibilidade a produtos, infecção, cicatrização diferente da esperada, assimetria e resultado aquém do esperado. Em casos raros, podem ocorrer reações mais graves que exijam atendimento médico.
Riscos, contraindicações e cuidados específicos deste procedimento:
{{riscos}}

5. ALTERNATIVAS
Fui informado(a) de que existem outras opções, inclusive a de não realizar o procedimento, e de que a decisão de realizá-lo é minha, livre e voluntária.

6. MINHA SAÚDE
Declaro que informei, com sinceridade, o meu histórico de saúde, inclusive alergias, doenças, gestação ou amamentação, uso de medicamentos, tratamentos e procedimentos anteriores. Entendo que omitir ou informar de forma incorreta pode aumentar os riscos e comprometer o resultado, e que devo avisar a clínica sobre qualquer mudança na minha saúde.

7. CUIDADOS E ACOMPANHAMENTO
Comprometo-me a seguir as orientações recebidas e a procurar a clínica imediatamente diante de qualquer reação ou dúvida. {{retorno}}

8. RESPONSABILIDADE
Este termo comprova que fui informado(a) sobre os riscos inerentes ao procedimento. Ele não afasta a responsabilidade da clínica e do profissional por eventual falha na prestação do serviço, nos termos do Código de Defesa do Consumidor e das demais leis, nem retira qualquer direito meu. Fui informado(a) de que serão utilizados produtos e equipamentos regularizados, conforme a legislação sanitária.

9. POSSO MUDAR DE IDEIA
Posso retirar este consentimento a qualquer momento antes do início do procedimento. Eventuais regras de cancelamento e remarcação seguem o que me foi informado previamente e a lei.

10. DADOS PESSOAIS (LGPD)
Autorizo a clínica a tratar os meus dados pessoais e de saúde (Lei nº 13.709/2018) para realizar o atendimento, manter o meu registro e histórico, agendar retornos, cumprir obrigações legais e proteger a minha saúde e segurança. Os dados ficam sob a guarda da clínica pelo prazo exigido em lei e não são compartilhados, exceto quando necessário para o atendimento ou exigido por lei. Posso pedir acesso, correção, portabilidade ou eliminação dos dados, quando cabível, pelo contato: {{contato}}.

11. ASSINATURA ELETRÔNICA
Reconheço como válida a minha assinatura eletrônica simples feita neste aparelho, registrada com data e hora (Lei nº 14.063/2020 e art. 107 do Código Civil), e concordo que este termo seja guardado em meio digital e possa ser impresso ou baixado em PDF.

12. DECLARAÇÃO FINAL
Li (ou foi lido para mim), entendi este termo e concordo com ele de forma livre e voluntária.`;

const br = (iso: string): string => iso.split("-").reverse().join("/");

/** Troca {{variavel}} pelo valor; variavel desconhecida some. Sobras de linhas em branco sao enxugadas. */
export function renderConsent(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (_, key: string) => vars[key.toLowerCase()] ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------------------------ CPF ------------------------------------------------ */

export const cpfDigits = (text: string): string => text.replace(/\D/g, "").slice(0, 11);

export function isValidCpf(text: string): boolean {
  const digits = cpfDigits(text);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = (length: number) => {
    const sum = digits
      .slice(0, length)
      .split("")
      .reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0);
    return ((sum * 10) % 11) % 10;
  };
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10]);
}

export function formatCpf(text: string): string {
  const digits = cpfDigits(text);
  return digits.replace(/^(\d{3})(\d{0,3})(\d{0,3})(\d{0,2}).*/, (_, a: string, b: string, c: string, d: string) => [a, b && `.${b}`, c && `.${c}`, d && `-${d}`].join(""));
}

/* ------------------------------------------- Preenchimento ------------------------------------------- */

/** Frase de identificacao: o cliente, ou o responsavel legal quando o cliente e menor ou nao pode assinar. */
export function signerSentence(input: { role: ConsentSigner; signerName: string; signerDocument?: string; clientName: string; clientBirthDate?: string; clinicName: string }): string {
  const doc = input.signerDocument ? `, CPF nº ${formatCpf(input.signerDocument)}` : "";
  if (input.role === "responsavel") {
    return `Eu, ${input.signerName}${doc}, na qualidade de responsável legal de ${input.clientName}${input.clientBirthDate ? `, nascido(a) em ${br(input.clientBirthDate)}` : ""}, autorizo a realização do procedimento descrito neste termo nessa pessoa, que está sob a minha responsabilidade, e declaro ter poderes para decidir por ela.`;
  }
  return `Eu, ${input.signerName}${doc}${input.clientBirthDate ? `, nascido(a) em ${br(input.clientBirthDate)}` : ""}, cliente da ${input.clinicName}, declaro que sou maior de 18 anos e capaz de decidir por mim e autorizo a realização do procedimento descrito neste termo em mim.`;
}

/** Frase do item 7 sobre o retorno, conforme a regra do procedimento (datas ja calculadas, "yyyy-MM-dd"). */
export function returnSentence(plan: { dueDate: string; limitDate: string; note?: string } | null): string {
  if (!plan) return "Não há retorno de rotina previsto para este procedimento, mas devo procurar a clínica sempre que houver dúvida ou intercorrência.";
  return `Foi combinado um retorno de acompanhamento a partir de ${br(plan.dueDate)}, com prazo limite até ${br(plan.limitDate)}. Se eu não puder comparecer, devo avisar a clínica para remarcar dentro desse prazo; a remarcação e o motivo ficam registrados no sistema.${plan.note ? ` ${plan.note}` : ""}`;
}

export interface ConsentContext {
  clinicName: string;
  clinicContact: string;
  clientName: string;
  clientBirthDate?: string;
  procedureName: string;
  professionalName: string;
  /** Data do procedimento ("yyyy-MM-dd"). */
  date: string;
  risks?: string;
  returnPlan: { dueDate: string; limitDate: string; note?: string } | null;
  signerRole: ConsentSigner;
  signerName: string;
  signerDocument?: string;
  /** Autoriza usar a imagem para divulgacao. */
  imageConsent: boolean;
}

/** Texto final do termo (o que fica gravado e o que a pessoa le antes de assinar). */
export function consentText(template: string, context: ConsentContext): string {
  const rendered = renderConsent(template, {
    clinica: context.clinicName,
    cliente: context.clientName,
    procedimento: context.procedureName,
    profissional: context.professionalName || "—",
    data: br(context.date),
    assinante: signerSentence({ role: context.signerRole, signerName: context.signerName, signerDocument: context.signerDocument, clientName: context.clientName, clientBirthDate: context.clientBirthDate, clinicName: context.clinicName }),
    riscos: context.risks?.trim() || "Nenhum risco específico foi cadastrado para este procedimento além dos descritos acima; as dúvidas devem ser tiradas com o profissional antes de assinar.",
    retorno: returnSentence(context.returnPlan),
    contato: context.clinicContact || context.clinicName,
  });
  return `${rendered}\n\nUso da minha imagem (fotos de antes e depois) para divulgação: ${context.imageConsent ? "AUTORIZO" : "NÃO AUTORIZO"}.`;
}

/* -------------------------------------------- Integridade -------------------------------------------- */

/**
 * Impressao digital do termo: SHA-256 do texto, dos dados de quem assinou e das imagens. Se qualquer parte mudar depois, o resultado
 * muda. `hash` e a funcao SHA-256 (hex) injetada (assim este modulo nao depende de outros).
 */
export async function consentDigest(
  consent: Pick<Consent, "clientId" | "clientName" | "procedureName" | "appointmentId" | "text" | "signerRole" | "signerName" | "signerDocument" | "imageConsent" | "clientTime">,
  files: ConsentFiles,
  hash: (text: string) => Promise<string>,
): Promise<string> {
  const parts = [
    "fmrt-consent-v1",
    consent.clientId,
    consent.clientName,
    consent.procedureName,
    consent.appointmentId ?? "",
    consent.signerRole,
    consent.signerName,
    consent.signerDocument ?? "",
    String(consent.imageConsent),
    String(consent.clientTime),
    await hash(consent.text),
    await hash(files.signature),
    files.photo ? await hash(files.photo) : "",
  ];
  return hash(parts.join("\u001f"));
}

/** Um termo vale para o mesmo procedimento do mesmo cliente por este tempo (sessoes seguidas de um tratamento). */
export const CONSENT_VALID_DAYS = 365;
const DAY_MS = 86_400_000;

/** Termo vigente para este cliente e procedimento: o do proprio atendimento, ou um do mesmo procedimento assinado ate 1 ano antes. Revogado nao vale. */
export function validConsent(list: WithId<Consent>[], query: { clientId: string; procedureId: string; appointmentId?: string; now: number }): WithId<Consent> | undefined {
  return list
    .filter((item) => !item.revoked && item.clientId === query.clientId && ((!!query.appointmentId && item.appointmentId === query.appointmentId) || (item.procedureId === query.procedureId && query.now - item.signedAt <= CONSENT_VALID_DAYS * DAY_MS)))
    .sort((a, b) => b.signedAt - a.signedAt)[0];
}

/** Ate quando o termo vale para outros atendimentos do mesmo procedimento (ms). */
export const consentValidUntil = (consent: Pick<Consent, "signedAt">): number => consent.signedAt + CONSENT_VALID_DAYS * DAY_MS;

/** Resumo curto do aparelho que colheu a assinatura (vai no registro e no PDF). */
export function deviceSummary(userAgent: string, timeZone: string): string {
  const browser = /Edg\/(\d+)/.exec(userAgent)?.[0].replace("Edg/", "Edge ") ?? /OPR\/(\d+)/.exec(userAgent)?.[0].replace("OPR/", "Opera ") ?? /Chrome\/(\d+)/.exec(userAgent)?.[0].replace("Chrome/", "Chrome ") ?? /Firefox\/(\d+)/.exec(userAgent)?.[0].replace("Firefox/", "Firefox ") ?? (/Safari\//.test(userAgent) ? "Safari" : "navegador");
  const system = /Windows/.test(userAgent) ? "Windows" : /Android/.test(userAgent) ? "Android" : /iPhone|iPad|iOS/.test(userAgent) ? "iOS" : /Mac OS X/.test(userAgent) ? "macOS" : /Linux/.test(userAgent) ? "Linux" : "";
  return `${browser}${system ? ` · ${system}` : ""}${timeZone ? ` · ${timeZone}` : ""}`.slice(0, 120);
}
