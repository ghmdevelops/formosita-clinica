/** Lista de espera: quem avisar quando um horario e liberado. Funcoes puras, usadas pelo navegador e pelas rotas /api. */
import type { WaitlistEntry } from "./types";

/** Quantas pessoas avisar por vaga aberta: as primeiras da fila (quem pediu antes tem prioridade). */
export const WAITLIST_NOTIFY_LIMIT = 3;

/**
 * Pessoas aguardando o mesmo procedimento do horario liberado. Primeiro quem queria exatamente aquele dia, depois quem
 * nao escolheu dia ou queria um dia anterior (ainda serve), sempre por ordem de chegada. Quem queria um dia depois fica de fora.
 */
export function waitlistMatches<T extends WaitlistEntry & { id: string }>(
  entries: T[],
  freed: { procedureId: string; date: string },
  limit = WAITLIST_NOTIFY_LIMIT,
): T[] {
  return entries
    .filter((item) => item.status === "aguardando" && item.procedureId === freed.procedureId && (!item.desiredDate || item.desiredDate <= freed.date))
    .sort((a, b) => Number(b.desiredDate === freed.date) - Number(a.desiredDate === freed.date) || a.createdAt - b.createdAt)
    .slice(0, limit);
}

/** Link da pagina de agendamento ja no procedimento certo. */
export const waitlistBookingLink = (origin: string, clinicId: string, procedureId: string): string =>
  `${origin.replace(/\/$/, "")}/agendar?c=${clinicId}&procedimento=${procedureId}`;
