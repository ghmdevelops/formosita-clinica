"use client";

import { useValue } from "@/hooks/use-realtime";
import { describeHours } from "@/lib/clinic-hours";
import { useClinic } from "@/lib/clinic-context";
import type { PublicBooking } from "@/lib/types";

/** Horario de funcionamento lido do que a clinica configurou (publico, sem login). A pagina inicial usa a versao do servidor (`describeHours`). */
export function ClinicHours({ className }: { className?: string }) {
  const { clinicId } = useClinic();
  const pub = useValue<PublicBooking>(clinicId ? `publicBooking/${clinicId}` : null);
  const text = pub.data?.enabled ? describeHours(pub.data) : null;
  return <span className={className}>{text ?? "Veja os horários livres no agendamento online."}</span>;
}
