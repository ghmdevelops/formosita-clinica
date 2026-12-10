/** Contas da empresa: quando vence cada uma em cada mes e o que ja foi pago. Funcoes puras. Valores em centavos. */
import type { Bill, BillPayment, WithId } from "./types";

const pad = (value: number) => String(value).padStart(2, "0");
const lastDayOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Chave do pagamento de uma conta em um mes. */
export const billPaymentKey = (billId: string, month: string): string => `${billId}_${month}`;

/**
 * Vencimento da conta no mes ("yyyy-MM"), ou null se nao vence nele. Mensal: todo mes no dia do primeiro vencimento
 * (dia 31 vira o ultimo dia dos meses curtos), a partir do mes de `startDate` e ate `endDate`. Unica: so no mes de `startDate`.
 */
export function dueDateIn(bill: Bill, month: string): string | null {
  const [year, number] = month.split("-").map(Number);
  if (month < bill.startDate.slice(0, 7)) return null;
  if (bill.recurrence !== "monthly") return month === bill.startDate.slice(0, 7) ? bill.startDate : null;
  const day = bill.dueDay ?? Number(bill.startDate.slice(8, 10));
  const due = `${month}-${pad(Math.min(day, lastDayOf(year, number)))}`;
  return bill.endDate && due > bill.endDate ? null : due;
}

export type BillStatus = "pago" | "pendente" | "atrasado";

export interface BillOccurrence {
  bill: WithId<Bill>;
  month: string;
  dueDate: string;
  /** Previsto (ou, se ja foi paga, o valor pago). */
  amount: number;
  payment?: WithId<BillPayment>;
  status: BillStatus;
  /** Dias de atraso (positivo) ou ate vencer (negativo). Zero = vence hoje. */
  daysLate: number;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Contas de um mes, em ordem de vencimento. Conta encerrada so aparece se tem pagamento no mes. */
export function billOccurrences(bills: WithId<Bill>[], payments: WithId<BillPayment>[], month: string, today: string): BillOccurrence[] {
  const paid = new Map(payments.map((payment) => [payment.id, payment]));
  return bills
    .flatMap((bill) => {
      const payment = paid.get(billPaymentKey(bill.id, month));
      const due = bill.active || payment ? dueDateIn(bill, month) : null;
      if (!due && !payment) return [];
      const dueDate = due ?? payment?.dueDate ?? `${month}-01`;
      const daysLate = daysBetween(dueDate, today);
      const status: BillStatus = payment ? "pago" : daysLate > 0 ? "atrasado" : "pendente";
      return [{ bill, month, dueDate, amount: payment?.amount ?? bill.amount, payment, status, daysLate }];
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.bill.name.localeCompare(b.bill.name, "pt-BR"));
}

export interface BillTotals {
  expected: number;
  paid: number;
  open: number;
  overdue: number;
}

export function billTotals(occurrences: BillOccurrence[]): BillTotals {
  const sum = (items: BillOccurrence[]) => items.reduce((total, item) => total + item.amount, 0);
  return {
    expected: sum(occurrences),
    paid: sum(occurrences.filter((item) => item.status === "pago")),
    open: sum(occurrences.filter((item) => item.status !== "pago")),
    overdue: sum(occurrences.filter((item) => item.status === "atrasado")),
  };
}

/** "yyyy-MM" de `months` meses antes de `month`. */
const monthsBack = (month: string, count: number): string => {
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + (number - 1) - count;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
};

/**
 * O que pede atencao agora: contas em atraso (ate 3 meses atras) e as que vencem em ate `soonDays` dias. Alimenta o selo do
 * menu e os avisos.
 */
export function billAttention(bills: WithId<Bill>[], payments: WithId<BillPayment>[], today: string, soonDays = 3): { overdue: BillOccurrence[]; soon: BillOccurrence[] } {
  const current = today.slice(0, 7);
  const months = [monthsBack(current, 3), monthsBack(current, 2), monthsBack(current, 1), current, monthsBack(current, -1)];
  const open = months.flatMap((month) => billOccurrences(bills, payments, month, today)).filter((item) => item.status !== "pago");
  return {
    overdue: open.filter((item) => item.status === "atrasado"),
    soon: open.filter((item) => item.status === "pendente" && -item.daysLate <= soonDays),
  };
}
