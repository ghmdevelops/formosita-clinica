/**
 * Marcacao na hora pelo site, so fora do expediente. A clinica liga e desliga em Configuracoes e escolhe a faixa do dia (padrao: das
 * 20:00 ate a abertura). Dentro da faixa, quem agenda pelo site ja fica com o horario marcado, nos dias e horarios livres da agenda;
 * fora dela o site continua recebendo pedidos que a recepcao confirma. Funcoes puras: a pagina publica e a rota /api/book usam as
 * mesmas regras, e a rota e quem decide de verdade (o relogio do visitante nao manda).
 */
import { nameKey } from "./duplicates";
import { addDaysISO } from "./finance";
import { addMinutes, toMinutes } from "./schedule";
import type { Clinic } from "./types";

/** Hora em que a marcacao na hora comeca a valer, se a clinica nao escolher outra. */
export const INSTANT_DEFAULT_START = "20:00";
/** Datas mais distantes que isso viram pedido (a recepcao confirma). */
export const INSTANT_MAX_DAYS = 90;
/** Quantos horarios futuros marcados pelo site a mesma pessoa pode ter ao mesmo tempo. */
export const INSTANT_MAX_ACTIVE = 3;
/** Antecedencia minima, em minutos, para marcar um horario de hoje. */
export const MIN_NOTICE_MINUTES = 60;

export interface InstantWindow {
  /** "HH:mm". Quando `start` e maior que `end`, a faixa cruza a meia-noite (20:00 as 08:00). */
  start: string;
  end: string;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (value: unknown): value is string => typeof value === "string" && TIME.test(value);

/** A faixa configurada, ou null quando a marcacao na hora esta desligada ou a faixa nao faz sentido (inicio igual ao fim). */
export function instantWindow(settings: Pick<Clinic, "onlineInstant" | "onlineInstantStart" | "onlineInstantEnd">, openTime: string): InstantWindow | null {
  if (settings.onlineInstant !== true) return null;
  const start = isTime(settings.onlineInstantStart) ? settings.onlineInstantStart : INSTANT_DEFAULT_START;
  const end = isTime(settings.onlineInstantEnd) ? settings.onlineInstantEnd : isTime(openTime) ? openTime : "08:00";
  return start === end ? null : { start, end };
}

/** A hora `time` ("HH:mm") esta dentro da faixa? */
export function inWindow(window: InstantWindow, time: string): boolean {
  const now = toMinutes(time);
  const start = toMinutes(window.start);
  const end = toMinutes(window.end);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

export const describeWindow = (window: InstantWindow): string => `das ${window.start} às ${window.end}`;

/** Data e hora de agora em Sao Paulo (o fuso da clinica), de qualquer lugar do mundo e independente do relogio do servidor. */
export function spNow(ms: number): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(ms)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Data e hora de AGORA em Sao Paulo (para decidir na hora do envio, nao na hora em que a tela abriu). */
export const spClock = (): { date: string; time: string } => spNow(Date.now());

/** Por que este pedido NAO sera marcado na hora (a pagina e a rota usam para explicar e cair no pedido normal). */
export type InstantReason = "desligado" | "horario" | "procedimento" | "prazo";

export type InstantMode = { instant: true } | { instant: false; reason: InstantReason };

/**
 * Este agendamento sai marcado na hora? Sim quando: a marcacao esta ligada, agora (Sao Paulo) esta dentro da faixa, o procedimento
 * nao e "so por pedido" e a data nao passa do prazo. `date` vazio (ainda nao escolhida) pula so a checagem do prazo.
 */
export function instantMode(input: { window: InstantWindow | null | undefined; requestOnly?: boolean; date?: string; now: { date: string; time: string } }): InstantMode {
  if (!input.window) return { instant: false, reason: "desligado" };
  if (!inWindow(input.window, input.now.time)) return { instant: false, reason: "horario" };
  if (input.requestOnly) return { instant: false, reason: "procedimento" };
  if (input.date && input.date > addDaysISO(input.now.date, INSTANT_MAX_DAYS)) return { instant: false, reason: "prazo" };
  return { instant: true };
}

/** Primeiro horario que ainda pode ser marcado hoje (agora + antecedencia minima); undefined para outros dias. */
export const notBeforeFor = (date: string, now: { date: string; time: string }): string | undefined => (date === now.date ? addMinutes(now.time, MIN_NOTICE_MINUTES) : undefined);

/** Mesmo primeiro nome (sem acento e sem diferenca de maiuscula): barreira simples contra marcar no nome de outra pessoa pelo celular dela. */
export const sameFirstName = (a: string, b: string): boolean => {
  const first = (name: string) => nameKey(name).split(" ")[0] ?? "";
  return first(a) !== "" && first(a) === first(b);
};

/** Sinal do agendamento: o geral e, para quem ja faltou, o maior entre o geral e o de quem faltou. Centavos. */
export function onlineDeposit(price: number, input: { depositPct?: number; noShowDepositPct?: number; hadNoShow: boolean }): { pct: number; amount: number } {
  const pct = Math.min(100, Math.max(input.depositPct ?? 0, input.hadNoShow ? (input.noShowDepositPct ?? 0) : 0));
  return { pct, amount: pct > 0 ? Math.round((price * pct) / 100) : 0 };
}
