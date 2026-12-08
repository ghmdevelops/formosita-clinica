"use client";

import { useValue } from "@/hooks/use-realtime";
import { useClinic } from "@/lib/clinic-context";
import type { PublicBooking } from "@/lib/types";

const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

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

/** Horario de funcionamento lido do que a clinica configurou (publico, sem login). */
export function ClinicHours({ className }: { className?: string }) {
  const { clinicId } = useClinic();
  const pub = useValue<PublicBooking>(clinicId ? `publicBooking/${clinicId}` : null);
  const info = pub.data;
  if (!info?.enabled || !info.openTime || !info.closeTime || !info.workDays?.length) {
    return <span className={className}>Veja os horários livres no agendamento online.</span>;
  }
  return (
    <span className={className}>
      {describeWorkDays(info.workDays)}, das {info.openTime} às {info.closeTime}
    </span>
  );
}
