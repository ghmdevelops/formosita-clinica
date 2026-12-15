"use client";

import { addDays } from "date-fns";
import { useMemo, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { useList, useValue } from "@/hooks/use-realtime";
import { isUnpaid } from "@/lib/finance";
import { toISODate, todayISO } from "@/lib/format";
import { hasManagement } from "@/lib/permissions";
import { attends } from "@/lib/types";
import type { Resource, TimeOff } from "@/lib/agenda-rules";
import type { Appointment, ClosedMonth, Client, Member, Procedure, Product, SalaryDiscount, Supplier } from "@/lib/types";

const byName = <T extends { name: string }>(items: T[]) =>
  [...items].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

export function useMembers() {
  const { base, permissions } = useSession();
  const { data, loading } = useList<Member>(`${base}/members`);
  return useMemo(() => {
    const members = byName(data);
    const active = members.filter((member) => member.active);
    return {
      members,
      loading,
      /** Quem atende clientes (aparece na agenda): membros ativos marcados como "atende". */
      professionals: active.filter(attends),
      // Quem recebe alertas de gestao (compras, estoque, pagamentos): o administrador e as funcoes em que ele ligou a "Gestao".
      adminIds: active.filter((member) => hasManagement(permissions, member.role)).map((member) => member.id),
      // Quem aprova ou recusa pedidos (estorno, pagamento, sangria): so o administrador.
      approverIds: active.filter((member) => member.role === "admin").map((member) => member.id),
      activeIds: active.map((member) => member.id),
    };
  }, [data, loading, permissions]);
}

export function useClients() {
  const { base } = useSession();
  const { data, loading } = useList<Client>(`${base}/clients`);
  return { clients: useMemo(() => byName(data), [data]), loading };
}

export function useProcedures() {
  const { base } = useSession();
  const { data, loading } = useList<Procedure>(`${base}/procedures`);
  return { procedures: useMemo(() => byName(data), [data]), loading };
}

export function useProducts() {
  const { base } = useSession();
  const { data, loading } = useList<Product>(`${base}/products`);
  return { products: useMemo(() => byName(data), [data]), loading };
}

/** Fornecedores (ativos e arquivados), em ordem de nome. Quem tem o acesso "apoio" nao le (as regras do banco impedem). */
export function useSuppliers(enabled = true) {
  const { base } = useSession();
  const { data, loading } = useList<Supplier>(enabled ? `${base}/suppliers` : null);
  return { suppliers: useMemo(() => byName(data), [data]), loading };
}

/** Atendimentos de um dia, em ordem de horario. A consulta usa o indice `date` definido nas regras. */
export function useDayAppointments(date: string | null) {
  const { base } = useSession();
  const { data, loading } = useList<Appointment>(date && `${base}/appointments`, { orderBy: "date", equalTo: date ?? "" });
  return { appointments: useMemo(() => [...data].sort((a, b) => a.start.localeCompare(b.start)), [data]), loading };
}

/** Atendimentos entre duas datas (inclusive), "yyyy-MM-dd". */
export function useAppointmentsBetween(start: string, end: string, enabled = true) {
  const { base } = useSession();
  return useList<Appointment>(enabled ? `${base}/appointments` : null, { orderBy: "date", startAt: start, endAt: end });
}

/**
 * Atendimentos concluidos que ainda tem valor a receber (ultimos 90 dias), do mais antigo ao mais novo.
 * `overdue` sao os de dias anteriores a hoje: o pagamento devia ter sido registrado e nao foi.
 */
export function useUnpaidAppointments(enabled = true) {
  const { base } = useSession();
  const [range] = useState(() => ({ start: toISODate(addDays(new Date(), -90)), today: todayISO() }));
  const { data, loading } = useList<Appointment>(enabled ? `${base}/appointments` : null, {
    orderBy: "date",
    startAt: range.start,
    endAt: range.today,
  });
  return useMemo(() => {
    const unpaid = data.filter(isUnpaid).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
    return { unpaid, overdue: unpaid.filter((item) => item.date < range.today), loading, today: range.today };
  }, [data, loading, range.today]);
}

/** Bloqueios de agenda (folgas, almoco, ferias, bloqueios pontuais). */
export function useTimeOff() {
  const { base } = useSession();
  const { data, loading } = useList<TimeOff>(`${base}/timeOff`);
  return { timeOff: data, loading };
}

/** Salas e equipamentos. */
export function useResources() {
  const { base } = useSession();
  const { data, loading } = useList<Resource>(`${base}/resources`);
  return { resources: useMemo(() => byName(data), [data]), loading };
}

/** Meses fechados no Financeiro (ninguem lanca nem estorna neles). `isClosed("2026-11-05")` diz se a data cai num mes fechado. */
export function useClosedMonths() {
  const { base } = useSession();
  const { data, loading } = useValue<Record<string, ClosedMonth>>(`${base}/closedMonths`);
  return useMemo(() => {
    const months = data ?? {};
    return { months, loading, isClosed: (date: string) => !!months[date.slice(0, 7)] };
  }, [data, loading]);
}

/** Descontos no salario: a gestao ve os de todos; cada pessoa ve so os proprios (as regras do banco impoem). */
export function useSalaryDiscounts() {
  const { base, uid, isAdmin } = useSession();
  const { data, loading } = useList<SalaryDiscount>(`${base}/salaryDiscounts`, isAdmin ? { limitToLast: 500 } : { orderBy: "memberId", equalTo: uid });
  return { discounts: data, loading };
}
