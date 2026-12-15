/**
 * Mensagens automaticas da clinica para o cliente (na conversa do portal) e texto de confirmacao para o WhatsApp.
 * Funcoes puras: so formatam o que aconteceu com o atendimento.
 */
export interface ApptInfo {
  procedureName: string;
  date: string;
  start: string;
  professionalName: string;
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** "sexta, 12/12 às 14:00" */
export function whenText(info: Pick<ApptInfo, "date" | "start">): string {
  const [, month, day] = info.date.split("-");
  const weekday = WEEKDAYS[new Date(`${info.date}T12:00:00Z`).getUTCDay()];
  return `${weekday}, ${day}/${month} às ${info.start}`;
}

export const bookedMessage = (name: string, info: ApptInfo): string =>
  `Olá, ${first(name)}! Seu horário está agendado: ${info.procedureName}, ${whenText(info)}, com ${info.professionalName}. Se tiver qualquer dúvida, é só responder por aqui.`;

export const confirmedMessage = (info: ApptInfo): string => `Seu horário de ${info.procedureName} (${whenText(info)}, com ${info.professionalName}) está confirmado. Até lá!`;

export const cancelledMessage = (info: ApptInfo): string =>
  `Seu horário de ${info.procedureName} (${whenText(info)}) foi cancelado. Se quiser marcar outro, é só responder por aqui ou pedir um novo horário.`;

export const rescheduledMessage = (info: ApptInfo, before: Pick<ApptInfo, "date" | "start">): string =>
  `Seu horário de ${info.procedureName} foi remarcado: era ${whenText(before)} e agora é ${whenText(info)}, com ${info.professionalName}. Qualquer dúvida, responda por aqui.`;

export const requestDeclinedMessage = (info: Pick<ApptInfo, "procedureName" | "date" | "start">): string =>
  `Não conseguimos atender o seu pedido de ${info.procedureName} (${whenText(info)}). Responda por aqui e combinamos outro horário.`;

/** Texto para mandar por WhatsApp a quem ainda nao tem conta no portal (inclui o convite para criar a conta). */
export function whatsappConfirmation(clinic: string, name: string, info: ApptInfo, signupLink: string): string {
  return `Olá, ${first(name)}! Seu horário na ${clinic} está agendado: ${info.procedureName}, ${whenText(info)}, com ${info.professionalName}. Para acompanhar seus horários e tirar dúvidas, crie sua conta: ${signupLink}`;
}
