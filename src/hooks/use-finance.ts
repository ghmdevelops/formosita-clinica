"use client";

import { addDays } from "date-fns";
import { useMemo, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { useProducts, useUnpaidAppointments } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { buildInsights, stockSummary } from "@/lib/finance";
import { monthRange, toISODate, todayISO } from "@/lib/format";
import type { Appointment, StockMovement, Transaction } from "@/lib/types";

/**
 * Dados para os avisos de gestao e o painel financeiro (so para quem tem acesso total):
 * lancamentos dos ultimos 12 meses, atendimentos dos ultimos 90 dias (+ a semana que vem), baixas de estoque e
 * pagamentos em aberto. Tudo em tempo real; os avisos sao recalculados a cada mudanca.
 */
export function useFinanceData() {
  const { base } = useSession();
  const [range] = useState(() => {
    const today = todayISO();
    const year = monthRange(today.slice(0, 7), 12);
    return { today, txStart: year.start, txEnd: year.end, apptStart: toISODate(addDays(new Date(), -90)), apptEnd: toISODate(addDays(new Date(), 7)) };
  });

  const transactions = useList<Transaction>(`${base}/transactions`, { orderBy: "date", startAt: range.txStart, endAt: range.txEnd });
  const appointments = useList<Appointment>(`${base}/appointments`, { orderBy: "date", startAt: range.apptStart, endAt: range.apptEnd });
  const movements = useList<StockMovement>(`${base}/stockMovements`, { limitToLast: 500 });
  const { products } = useProducts();
  const { unpaid, overdue } = useUnpaidAppointments();

  return useMemo(() => {
    const costs = new Map(products.map((product) => [product.id, product.cost]));
    const month = range.today.slice(0, 7);
    const stock = stockSummary(movements.data, (productId) => costs.get(productId) ?? 0, `${month}-01`, `${month}-31`);
    const insights = buildInsights({ today: range.today, transactions: transactions.data, appointments: appointments.data, unpaid, stock });
    return {
      today: range.today,
      transactions: transactions.data,
      appointments: appointments.data,
      movements: movements.data,
      costs,
      unpaid,
      overdue,
      stock,
      insights,
      loading: transactions.loading || appointments.loading,
    };
  }, [range.today, transactions, appointments, movements.data, products, unpaid, overdue]);
}
