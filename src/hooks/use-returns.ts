"use client";

import { useMemo } from "react";
import { useSession } from "@/components/auth-provider";
import { useList } from "@/hooks/use-realtime";
import type { ClientReturn } from "@/lib/types";

/** So os retornos que ainda faltam marcar (leve: serve ao selo do menu). O acesso "apoio" nao usa. */
export function usePendingReturns(enabled = true) {
  const { base, role } = useSession();
  return useList<ClientReturn>(role === "apoio" || !enabled ? null : `${base}/returns`, { orderBy: "status", equalTo: "pendente" });
}

/** Retornos da clinica: os que faltam marcar, os ja marcados e os encerrados mais recentes. O acesso "apoio" nao usa. */
export function useReturns() {
  const { base, role } = useSession();
  const path = role === "apoio" ? null : `${base}/returns`;
  const pending = usePendingReturns();
  const booked = useList<ClientReturn>(path, { orderBy: "status", equalTo: "agendado" });
  const recent = useList<ClientReturn>(path, { orderBy: "dueDate", limitToLast: 80 });
  return useMemo(
    () => ({
      loading: pending.loading || booked.loading || recent.loading,
      error: pending.error ?? booked.error,
      pending: pending.data,
      booked: booked.data,
      closed: recent.data.filter((item) => item.status === "realizado" || item.status === "cancelado"),
    }),
    [pending.data, pending.loading, pending.error, booked.data, booked.loading, booked.error, recent.data, recent.loading],
  );
}

/** Retornos de um cliente (ficha do cliente). */
export function useClientReturns(clientId: string | null) {
  const { base, role } = useSession();
  const list = useList<ClientReturn>(clientId && role !== "apoio" ? `${base}/returns` : null, { orderBy: "clientId", equalTo: clientId ?? "" });
  return useMemo(() => ({ ...list, data: [...list.data].sort((a, b) => b.originDate.localeCompare(a.originDate)) }), [list]);
}

/** Retorno gerado por um atendimento (o procedimento pediu que a pessoa volte). */
export function useAppointmentReturn(appointmentId: string | null) {
  const { base, role } = useSession();
  const list = useList<ClientReturn>(appointmentId && role !== "apoio" ? `${base}/returns` : null, { orderBy: "appointmentId", equalTo: appointmentId ?? "" });
  return list.data[0] ?? null;
}
