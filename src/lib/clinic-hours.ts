/** Horario de funcionamento da clinica em texto e para os buscadores. Funcoes puras. */

const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const SCHEMA_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "segunda a sábado" / "terça a sábado" / "segunda, quarta e sexta". */
export function describeWorkDays(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  if (sorted.length === 7) return "todos os dias";
  const consecutive = sorted.every((day, index) => index === 0 || day === sorted[index - 1] + 1);
  if (consecutive && sorted.length >= 3) return `${DAYS[sorted[0]]} a ${DAYS[sorted[sorted.length - 1]]}`;
  const names = sorted.map((day) => DAYS[day]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** "segunda a sábado, das 08:00 às 19:00" (ou null se a clinica ainda nao publicou o horario). */
export function describeHours(hours: { openTime?: string; closeTime?: string; workDays?: number[] } | null | undefined): string | null {
  if (!hours?.openTime || !hours.closeTime || !hours.workDays?.length) return null;
  return `${describeWorkDays(hours.workDays)}, das ${hours.openTime} às ${hours.closeTime}`;
}

/** Horario no formato do schema.org (OpeningHoursSpecification). */
export function openingHoursSchema(hours: { openTime?: string; closeTime?: string; workDays?: number[] } | null | undefined) {
  if (!hours?.openTime || !hours.closeTime || !hours.workDays?.length) return undefined;
  return [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: [...new Set(hours.workDays)].sort((a, b) => a - b).map((day) => SCHEMA_DAYS[day]),
      opens: hours.openTime,
      closes: hours.closeTime,
    },
  ];
}
