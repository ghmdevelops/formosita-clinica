/**
 * Caixa e compromissos: quanto entrou e saiu (so o que ja foi pago), o que a empresa ja deve (contas em atraso e a vencer) e
 * o que ja foi decidido comprar. Serve ao Financeiro e a decisao dos pedidos de compra. Funcoes puras; valores em centavos.
 * (O caixa do dia da recepcao, com a gaveta de dinheiro, esta em `cash.ts`.)
 */
import { billOccurrences } from "./bills";
import { summarize } from "./finance";
import { shiftMonth } from "./format";
import type { Bill, BillPayment, Purchase, Transaction, WithId } from "./types";

export interface CashPosition {
  /** Entradas e saidas ja pagas (e as taxas de cartao) nos lancamentos considerados. */
  income: number;
  expense: number;
  fees: number;
  /** Entradas - saidas - taxas: o que deveria estar em caixa pelos lancamentos. */
  inCash: number;
  /** Contas da empresa em atraso e as que vencem nos proximos dias. */
  billsOverdue: number;
  billsUpcoming: number;
  /** Compras que o administrador ja aprovou e ainda nao chegaram (vao sair do caixa). */
  purchasesApproved: number;
  /** Pedidos de compra esperando resposta. */
  purchasesPending: number;
  pendingCount: number;
  /** Caixa menos o que ja esta comprometido (contas e compras aprovadas). */
  free: number;
  /** Se todos os pedidos pendentes fossem aprovados. */
  freeAfterPending: number;
}

export interface CashInput {
  transactions: Transaction[];
  bills: WithId<Bill>[];
  payments: WithId<BillPayment>[];
  purchases: Purchase[];
  today: string;
  /** Contas que vencem nesta janela entram como compromisso (padrao: 30 dias). */
  horizonDays?: number;
}

export function cashPosition({ transactions, bills, payments, purchases, today, horizonDays = 30 }: CashInput): CashPosition {
  const { income, expense, fees } = summarize(transactions);
  const inCash = income - expense - fees;

  const current = today.slice(0, 7);
  // Atrasadas dos ultimos 3 meses e as que vencem de hoje ate o fim da janela (que pode virar o mes seguinte).
  const months = [-3, -2, -1, 0, 1].map((delta) => shiftMonth(current, delta));
  const open = months.flatMap((month) => billOccurrences(bills, payments, month, today)).filter((item) => item.status !== "pago");
  const billsOverdue = open.filter((item) => item.status === "atrasado").reduce((sum, item) => sum + item.amount, 0);
  const billsUpcoming = open.filter((item) => item.status === "pendente" && -item.daysLate <= horizonDays).reduce((sum, item) => sum + item.amount, 0);

  const sum = (status: Purchase["status"]) => purchases.filter((purchase) => purchase.status === status).reduce((total, purchase) => total + purchase.total, 0);
  const purchasesApproved = sum("aprovada");
  const purchasesPending = sum("pendente");
  const pendingCount = purchases.filter((purchase) => purchase.status === "pendente").length;

  const free = inCash - billsOverdue - billsUpcoming - purchasesApproved;
  return { income, expense, fees, inCash, billsOverdue, billsUpcoming, purchasesApproved, purchasesPending, pendingCount, free, freeAfterPending: free - purchasesPending };
}
