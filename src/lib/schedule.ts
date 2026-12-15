/**
 * Regras puras da agenda (sem Firebase, sem React) para serem testaveis isoladamente.
 * Horarios sao strings "HH:mm"; datas sao "yyyy-MM-dd".
 */

/** Granularidade das travas de horario gravadas em /slots. Todo horario e multiplo disso. */
export const LOCK_MINUTES = 15;

export interface TimeRange {
  start: string;
  end: string;
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function addMinutes(time: string, minutes: number): string {
  return fromMinutes(toMinutes(time) + minutes);
}

/** Cancelados e faltas nao ocupam a agenda. */
export function isBlocking(status: string): boolean {
  return status !== "cancelado" && status !== "faltou";
}

/** Intervalos ocupados de um profissional em uma lista de atendimentos do dia. */
export function busyRanges<T extends TimeRange & { professionalId: string; status: string }>(
  appointments: T[],
  professionalId: string,
): TimeRange[] {
  return appointments
    .filter((a) => a.professionalId === professionalId && isBlocking(a.status))
    .map(({ start, end }) => ({ start, end }));
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);
}

/** Chaves ("0900", "0915"...) que um atendimento ocupa na grade de travas. */
export function lockKeys({ start, end }: TimeRange): string[] {
  const keys: string[] = [];
  for (let t = toMinutes(start); t < toMinutes(end); t += LOCK_MINUTES) {
    keys.push(fromMinutes(t).replace(":", ""));
  }
  return keys;
}

/** Linhas da grade exibida na agenda. */
export function gridTimes(open: string, close: string, slotMinutes: number): string[] {
  const times: string[] = [];
  for (let t = toMinutes(open); t < toMinutes(close); t += slotMinutes) times.push(fromMinutes(t));
  return times;
}

export interface AvailabilityInput {
  open: string;
  close: string;
  slotMinutes: number;
  durationMin: number;
  busy: TimeRange[];
  /** Descarta inicios anteriores a este horario (ex.: "agora" quando a data e hoje). */
  notBefore?: string;
}

/** Horarios de inicio em que um atendimento de `durationMin` cabe sem conflito. */
export function availableStarts(input: AvailabilityInput): string[] {
  const { open, close, slotMinutes, durationMin, busy, notBefore } = input;
  const min = notBefore ? toMinutes(notBefore) : -1;
  return gridTimes(open, close, slotMinutes).filter((start) => {
    const range = { start, end: addMinutes(start, durationMin) };
    if (toMinutes(start) < min) return false;
    if (toMinutes(range.end) > toMinutes(close)) return false;
    return !busy.some((b) => overlaps(range, b));
  });
}

/**
 * Todos os inicios livres de 15 em 15 minutos (a granularidade das travas da agenda), alem dos da grade: permite escolher "outro
 * horario" (ex.: 10:15 numa grade de 30 min). Fica de fora o que nao e multiplo de 15, porque as travas nao enxergariam o conflito.
 */
export function availableStartsFine(input: Omit<AvailabilityInput, "slotMinutes">): string[] {
  const { open, close, durationMin, busy, notBefore } = input;
  const min = notBefore ? toMinutes(notBefore) : -1;
  const starts: string[] = [];
  for (let t = Math.ceil(toMinutes(open) / LOCK_MINUTES) * LOCK_MINUTES; t < toMinutes(close); t += LOCK_MINUTES) {
    const start = fromMinutes(t);
    const range = { start, end: addMinutes(start, durationMin) };
    if (t < min || toMinutes(range.end) > toMinutes(close) || busy.some((b) => overlaps(range, b))) continue;
    starts.push(start);
  }
  return starts;
}

/** Os horarios livres mais proximos do digitado (para sugerir quando o escolhido nao serve). */
export function nearestStarts(wanted: string, starts: string[], count = 3): string[] {
  if (!/^\d{2}:\d{2}$/.test(wanted)) return [];
  const target = toMinutes(wanted);
  return [...starts]
    .sort((a, b) => Math.abs(toMinutes(a) - target) - Math.abs(toMinutes(b) - target) || a.localeCompare(b))
    .slice(0, count)
    .sort();
}

/** Inverso de `lockKeys`: junta as travas de 15 min ("0900", "0915"...) em intervalos ocupados. */
export function rangesFromLockKeys(keys: string[]): TimeRange[] {
  return mergeRanges(
    keys.map((key) => {
      const start = `${key.slice(0, 2)}:${key.slice(2)}`;
      return { start, end: addMinutes(start, LOCK_MINUTES) };
    }),
  );
}

/** Une intervalos ocupados que se encostam ou se sobrepoem, em ordem cronologica. */
export function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && toMinutes(range.start) <= toMinutes(last.end)) {
      if (toMinutes(range.end) > toMinutes(last.end)) last.end = range.end;
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}
