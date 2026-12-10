/**
 * Regras extras da agenda, puras (navegador, rotas /api e testes):
 * - bloqueios por profissional ou da clinica toda (folga, almoco/intervalo, ferias, bloqueio pontual), com repeticao por dia da semana;
 * - salas e equipamentos: um procedimento pode exigir recursos que nao podem ser usados por dois atendimentos ao mesmo tempo;
 * - sessoes em serie (mesmo horario a cada N semanas).
 */
import type { TimeRange } from "./schedule";

// Copias locais (mesma regra de schedule.ts) para este modulo nao depender de imports de valor e rodar direto nos testes.
const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const overlaps = (a: TimeRange, b: TimeRange): boolean => minutes(a.start) < minutes(b.end) && minutes(b.start) < minutes(a.end);
const isBlocking = (status: string): boolean => status !== "cancelado" && status !== "faltou";

export type TimeOffKind = "folga" | "almoco" | "ferias" | "bloqueio";

export const TIME_OFF_LABEL: Record<TimeOffKind, string> = {
  folga: "Folga",
  almoco: "Almoço / intervalo",
  ferias: "Férias",
  bloqueio: "Bloqueio",
};

/** Quando vale para todos os profissionais (ex.: feriado, reforma). */
export const WHOLE_CLINIC = "*";

export interface TimeOff {
  /** Id do profissional ou WHOLE_CLINIC. */
  professionalId: string;
  kind: TimeOffKind;
  reason?: string;
  /** Primeiro dia ("yyyy-MM-dd"). */
  startDate: string;
  /** Ultimo dia (inclusivo). Ausente = sem fim (ex.: almoco de todo dia). */
  endDate?: string;
  /** Faixa do dia ("HH:mm"). Ausente = o dia inteiro. */
  start?: string;
  end?: string;
  /** So nestes dias da semana (0 = domingo). Ausente = todos os dias do periodo. */
  weekdays?: number[];
  createdBy?: string;
  createdAt?: number;
}

export const weekdayOf = (date: string): number => new Date(`${date}T12:00:00`).getDay();

export function timeOffApplies(item: TimeOff, date: string): boolean {
  return date >= item.startDate && (!item.endDate || date <= item.endDate) && (!item.weekdays?.length || item.weekdays.includes(weekdayOf(date)));
}

/** Faixas bloqueadas de um profissional num dia (inclui os bloqueios da clinica toda). */
export function timeOffRanges(items: TimeOff[], professionalId: string, date: string): (TimeRange & { label: string })[] {
  return items
    .filter((item) => (item.professionalId === professionalId || item.professionalId === WHOLE_CLINIC) && timeOffApplies(item, date))
    .map((item) => ({
      start: item.start ?? "00:00",
      end: item.end ?? "23:59",
      label: item.reason?.trim() || TIME_OFF_LABEL[item.kind],
    }));
}

/** Primeiro bloqueio que impede o horario, ou null. */
export function timeOffConflict(items: TimeOff[], professionalId: string, date: string, range: TimeRange): string | null {
  return timeOffRanges(items, professionalId, date).find((item) => overlaps(item, range))?.label ?? null;
}

/* ---------------------------------- Salas e equipamentos ---------------------------------- */

export interface Resource {
  name: string;
  kind: "sala" | "equipamento";
  active: boolean;
  createdAt?: number;
}

/** Faixas em que algum dos recursos ja esta em uso por outro atendimento ativo do dia. */
export function resourceBusy(
  appointments: (TimeRange & { status: string; resourceIds?: string[]; id?: string })[],
  resourceIds: string[] | undefined,
  exceptId?: string,
): TimeRange[] {
  if (!resourceIds?.length) return [];
  return appointments
    .filter((item) => item.id !== exceptId && isBlocking(item.status) && item.resourceIds?.some((id) => resourceIds.includes(id)))
    .map(({ start, end }) => ({ start, end }));
}

/* ------------------------------------- Sessoes em serie ------------------------------------- */

/** Datas das proximas sessoes (sem a primeira): a cada `everyWeeks` semanas, `count` sessoes no total. */
export function seriesDates(first: string, everyWeeks: number, count: number): string[] {
  const base = new Date(`${first}T12:00:00Z`).getTime();
  return Array.from({ length: Math.max(count - 1, 0) }, (_, i) => new Date(base + (i + 1) * everyWeeks * 7 * 86_400_000).toISOString().slice(0, 10));
}
