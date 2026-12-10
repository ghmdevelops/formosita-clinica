import assert from "node:assert/strict";
import { test } from "node:test";
import { billAttention, billOccurrences, billPaymentKey, billTotals, dueDateIn } from "./bills.ts";
import type { Bill, BillPayment, WithId } from "./types.ts";

const bill = (id: string, over: Partial<Bill> = {}): WithId<Bill> => ({ id, name: id, category: "luz", amount: 10000, startDate: "2026-01-10", recurrence: "monthly", active: true, ...over });
const paid = (billId: string, month: string, amount = 10000): WithId<BillPayment> => ({ id: billPaymentKey(billId, month), billId, month, amount, paidAt: 1, paidBy: "u" });

test("dueDateIn: mensal repete no mesmo dia, respeita inicio, fim e meses curtos", () => {
  assert.equal(dueDateIn(bill("luz"), "2026-01"), "2026-01-10");
  assert.equal(dueDateIn(bill("luz"), "2026-07"), "2026-07-10");
  assert.equal(dueDateIn(bill("luz"), "2025-12"), null, "antes do inicio");
  assert.equal(dueDateIn(bill("luz", { endDate: "2026-03-31" }), "2026-04"), null, "depois do fim");
  assert.equal(dueDateIn(bill("aluguel", { startDate: "2026-01-31" }), "2026-02"), "2026-02-28", "dia 31 em fevereiro");
  assert.equal(dueDateIn(bill("iptu", { recurrence: "none", startDate: "2026-03-15" }), "2026-03"), "2026-03-15");
  assert.equal(dueDateIn(bill("iptu", { recurrence: "none", startDate: "2026-03-15" }), "2026-04"), null, "conta unica nao repete");
});

test("billOccurrences: status pago, pendente e atrasado; conta encerrada so com pagamento", () => {
  const bills = [bill("luz"), bill("agua", { startDate: "2026-01-20" }), bill("velha", { active: false })];
  const today = "2026-03-15";
  const march = billOccurrences(bills, [paid("luz", "2026-03", 12345)], "2026-03", today);
  assert.deepEqual(march.map((item) => [item.bill.id, item.status]), [["luz", "pago"], ["agua", "pendente"]]);
  assert.equal(march[0].amount, 12345, "mostra o valor pago");
  const feb = billOccurrences(bills, [], "2026-02", today);
  assert.deepEqual(feb.map((item) => [item.bill.id, item.status, item.daysLate > 0]), [["luz", "atrasado", true], ["agua", "atrasado", true]]);
  assert.equal(billOccurrences(bills, [paid("velha", "2026-03")], "2026-03", today).some((item) => item.bill.id === "velha"), true);
});

test("billTotals soma previsto, pago, em aberto e atrasado", () => {
  const items = billOccurrences([bill("luz"), bill("agua", { amount: 5000 }), bill("net", { amount: 7000, startDate: "2026-03-30" })], [paid("luz", "2026-03")], "2026-03", "2026-03-15");
  assert.deepEqual(billTotals(items), { expected: 22000, paid: 10000, open: 12000, overdue: 5000 });
});

test("billAttention separa atrasadas (ate 3 meses) e as que vencem em 3 dias", () => {
  const bills = [bill("luz", { startDate: "2026-01-10" }), bill("net", { startDate: "2026-01-18" })];
  const payments = [paid("luz", "2026-01"), paid("luz", "2026-02"), paid("net", "2026-01")];
  const { overdue, soon } = billAttention(bills, payments, "2026-03-16");
  assert.deepEqual(overdue.map((item) => `${item.bill.id} ${item.month}`).sort(), ["luz 2026-03", "net 2026-02"]);
  assert.deepEqual(soon.map((item) => `${item.bill.id} ${item.dueDate}`), ["net 2026-03-18"]);
});
