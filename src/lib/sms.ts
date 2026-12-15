/** Telefones, textos e mensagens de SMS. Funcoes puras (sem React nem Firebase). */

const MAX_TEXT = 440;

const GSM_7_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ ÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?" +
  "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";

const GSM_7_EXTENDED = new Set(["^", "{", "}", "\\", "[", "~", "]", "|", "€"]);

const ACCENT_MAP: Record<string, string> = {
  á: "a", à: "a", â: "a", ã: "a", ä: "a", å: "a",
  Á: "A", À: "A", Â: "A", Ã: "A", Ä: "A", Å: "A",
  é: "e", è: "e", ê: "e", ë: "e",
  É: "E", È: "E", Ê: "E", Ë: "E",
  í: "i", ì: "i", î: "i", ï: "i",
  Í: "I", Î: "I", Ï: "I",
  ó: "o", ò: "o", ô: "o", õ: "o", ö: "o", ø: "o",
  Ó: "O", Ò: "O", Ô: "O", Õ: "O", Ö: "O", Ø: "O",
  ú: "u", ù: "u", û: "u", ü: "u",
  Ú: "U", Ù: "U", Û: "U", Ü: "U",
  ç: "c", Ç: "C",
  ñ: "n", Ñ: "N",
  ý: "y", ÿ: "y", Ý: "Y",
};

/** Converte texto para caracteres suportados em GSM-7 (SMS padrao), removendo acentos e simbolos incompativeis. */
export function toGsmText(input: string): string {
  const normalized = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\n\r]/g, (ch) => ACCENT_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  let out = "";
  for (const ch of normalized) {
    if (GSM_7_BASIC.includes(ch) || GSM_7_EXTENDED.has(ch)) {
      out += ch;
    }
  }
  return out;
}

export const digitsOnly = (value: string): string => value.replace(/\D/g, "");

/** Converte um telefone brasileiro (ou internacional com +) para E.164. Retorna null se nao parecer valido. */
export function toE164BR(input: string): string | null {
  const raw = input.trim();
  const digits = digitsOnly(raw);
  if (raw.startsWith("+")) return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) return `+${digits}`;
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  return null;
}

export const isValidPhone = (input: string): boolean => toE164BR(input) !== null;

/** Mesmo numero, ignorando DDD/codigo do pais e formatacao (compara os 8 ultimos digitos). */
export function samePhone(a: string, b: string): boolean {
  const x = digitsOnly(a);
  const y = digitsOnly(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8);
}

const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";
const brDate = (iso: string): string => iso.split("-").reverse().slice(0, 2).join("/");
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text);

/** Data (yyyy-MM-dd) de um instante no fuso de Sao Paulo, independente do fuso do servidor. */
export function dateInSaoPaulo(timestamp: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(timestamp);
}

/* ---------------------------------- Links ---------------------------------- */

export const intakeUrl = (origin: string, clinicId: string, token: string): string =>
  `${origin}/ficha?c=${clinicId}&t=${token}`;

export const bookingUrl = (origin: string, clinicId: string): string => `${origin}/agendar?c=${clinicId}`;

export function inviteUrl(origin: string, code: string, prefill: { name?: string; email?: string; phone?: string } = {}): string {
  const query = new URLSearchParams({ convite: code });
  if (prefill.name) query.set("nome", prefill.name);
  if (prefill.email) query.set("email", prefill.email);
  if (prefill.phone) query.set("celular", prefill.phone);
  return `${origin}/cadastro?${query}`;
}

/* -------------------------------- Mensagens -------------------------------- */

export function intakeMessage(clinic: string, name: string, link: string): string {
  return `Ola ${firstName(name)}! A ${clinic} pediu para voce completar seu cadastro rapido: ${link}`;
}

export function inviteMessage(clinic: string, name: string, link: string, jobTitle?: string): string {
  const role = jobTitle ? ` como ${jobTitle}` : "";
  return `Ola ${firstName(name)}! A ${clinic} convida voce para a equipe${role}. Crie seu acesso: ${link}`;
}

/** Resposta ao cliente que pediu horario: confirma o pedido e explica o sinal. */
export function bookingReplyMessage(
  clinic: string,
  request: { name: string; procedureName: string; date: string; start: string },
  deposit?: string,
): string {
  const base = `Ola ${firstName(request.name)}! Aqui e da ${clinic}. Recebemos seu pedido de ${request.procedureName} para ${brDate(request.date)} as ${request.start}.`;
  const sinal = deposit
    ? ` Para reservar o horario pedimos um sinal de ${deposit}, que sera descontado do pagamento no dia do procedimento.`
    : "";
  return `${base}${sinal} Podemos confirmar?`;
}

/** Agenda do dia de UM profissional, ordenada por horario e limitada ao tamanho de um SMS curto. */
export function agendaMessage(
  clinic: string,
  date: string,
  items: { start: string; clientName: string; procedureName: string }[],
): string {
  const day = brDate(date);
  if (items.length === 0) return `${clinic}: voce nao tem atendimentos em ${day}.`;
  const header = `${clinic} - sua agenda de ${day}:`;
  const lines: string[] = [];
  let length = header.length;
  for (const item of [...items].sort((a, b) => a.start.localeCompare(b.start))) {
    const line = `${item.start} ${firstName(item.clientName)} - ${item.procedureName}`;
    if (length + line.length + 1 > MAX_TEXT - 14) {
      lines.push(`+${items.length - lines.length} mais`);
      break;
    }
    lines.push(line);
    length += line.length + 1;
  }
  return [header, ...lines].join("\n");
}

export function noticesMessage(
  clinic: string,
  notices: { title: string; body: string; priority: string }[],
  heading = "avisos de hoje",
): string {
  const header = `${clinic} - ${heading}:`;
  const many = notices.length > 1;
  const lines = notices.map((notice, index) => {
    const tag = notice.priority === "urgente" ? "URGENTE: " : "";
    return `${many ? `${index + 1}) ` : ""}${tag}${notice.title}: ${clip(notice.body.replace(/\s+/g, " "), 110)}`;
  });
  return clip([header, ...lines].join("\n"), MAX_TEXT);
}

/* ------------------------------- Inadimplencia ------------------------------- */

export interface OverdueItem {
  /** id do atendimento. */
  id: string;
  clientName: string;
  procedureName: string;
  /** "yyyy-MM-dd" do atendimento. */
  date: string;
  /** Centavos que ainda faltam receber. */
  remaining: number;
  professionalId: string;
}

const reais = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;

/** SMS para a equipe: falta o pagamento do dia tal (um item) ou resumo (varios). */
export function delinquencyMessage(clinic: string, items: OverdueItem[]): string {
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  if (!first) return `${clinic}: nenhum pagamento em aberto.`;
  if (sorted.length === 1) {
    return clip(
      `${clinic}: falta o pagamento do dia ${brDate(first.date)} - ${firstName(first.clientName)} (${first.procedureName}, ${reais(first.remaining)}). Verifique com a equipe.`,
      MAX_TEXT,
    );
  }
  const total = sorted.reduce((sum, item) => sum + item.remaining, 0);
  return clip(
    `${clinic}: ${sorted.length} pagamentos em aberto (${reais(total)}). O mais antigo e do dia ${brDate(first.date)} - ${firstName(first.clientName)}. Verifique com a equipe.`,
    MAX_TEXT,
  );
}

/** Mensagem de cobranca para o CLIENTE com o pagamento em aberto. */
export function collectionMessage(clinic: string, name: string, procedure: string, date: string, remaining: number): string {
  return clip(
    `Ola ${firstName(name)}! Aqui e da ${clinic}. Identificamos que o pagamento de ${procedure} (${brDate(date)}), ${reais(remaining)}, esta em aberto. Pode nos ajudar a regularizar?`,
    MAX_TEXT,
  );
}

/**
- Quem recebe o aviso de pagamento em aberto: administracao, gerencia e recepcao veem todos os itens;
- cada profissional recebe so os atendimentos dele. Retorna um SMS por pessoa com celular cadastrado.
 */
export function delinquencyPlan(
  members: { id: string; phone?: string; role: string; active: boolean }[],
  items: OverdueItem[],
): { memberId: string; to: string; items: OverdueItem[] }[] {
  return members.flatMap((member) => {
    if (!member.active || !member.phone) return [];
    const watchesAll = member.role === "admin" || member.role === "gerente" || member.role === "recepcao";
    const mine = watchesAll ? items : items.filter((item) => item.professionalId === member.id);
    return mine.length ? [{ memberId: member.id, to: member.phone, items: mine }] : [];
  });
}

/* ------------------------- Lembrete e confirmacao do cliente ------------------------- */

export const confirmUrl = (origin: string, clinicId: string, token: string): string => `${origin}/confirmar?c=${clinicId}&t=${token}`;

/** Lembrete do atendimento com o link de 1 toque para confirmar, remarcar ou cancelar. */
export function reminderMessage(clinic: string, name: string, procedure: string, date: string, start: string, link: string): string {
  return clip(`Ola ${firstName(name)}! Lembrete da ${clinic}: ${procedure} em ${brDate(date)} as ${start}. Confirme, remarque ou cancele em 1 toque: ${link}`, MAX_TEXT);
}

/** Orcamento com validade: o cliente ve os itens e aprova pelo link. */
export const quoteUrl = (origin: string, clinicId: string, token: string): string => `${origin}/orcamento?c=${clinicId}&t=${token}`;

export function quoteMessage(clinic: string, name: string, total: number, validUntil: number, link: string): string {
  const until = new Date(validUntil).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const value = (total / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return clip(`Ola ${firstName(name)}! Segue o seu orcamento da ${clinic}: ${value}, valido ate ${until}. Veja e aprove aqui: ${link}`, MAX_TEXT);
}

/** Aviso de vaga aberta para quem esta na lista de espera. */
export function waitlistMessage(clinic: string, name: string, procedure: string, link: string): string {
  return clip(`Ola ${firstName(name)}! Abriu uma vaga de ${procedure} na ${clinic}. Quer garantir? Agende aqui: ${link}`, MAX_TEXT);
}

/* ------------------------------- Relacionamento ------------------------------- */

export function birthdayMessage(clinic: string, name: string): string {
  return clip(`Feliz aniversario, ${firstName(name)}! A equipe da ${clinic} deseja um dia lindo para voce. Passe aqui para comemorar com a gente!`, MAX_TEXT);
}

export function comebackMessage(clinic: string, name: string, link: string): string {
  return clip(`Ola ${firstName(name)}! Sentimos sua falta na ${clinic}. Que tal agendar seu proximo cuidado? ${link}`, MAX_TEXT);
}

/** Lembrete de retorno: a pessoa ja pode marcar (da data recomendada ate o prazo limite). `link` e a pagina publica de agendamento, se houver. */
export function returnMessage(clinic: string, name: string, procedure: string, dueDate: string, limitDate: string, link?: string): string {
  const short = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
  return clip(`Ola ${firstName(name)}! Seu retorno de ${procedure} na ${clinic} pode ser marcado de ${short(dueDate)} ate ${short(limitDate)}. ${link ? `Agende em ${link}` : "Responda esta mensagem para escolher o horario."}`, MAX_TEXT);
}

export function reviewMessage(clinic: string, name: string, link: string): string {
  return clip(`Ola ${firstName(name)}! Como foi seu atendimento na ${clinic}? Avalie em 20 segundos: ${link}`, MAX_TEXT);
}