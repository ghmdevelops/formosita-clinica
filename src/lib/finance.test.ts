import assert from "node:assert/strict";
import { test } from "node:test";
import { commissionFor, earningsByProfessional, monthlySeries, summarize, topProcedures } from "./finance.ts";
import type { Appointment, Transaction } from "./types.ts";

const tx = (over: Partial<Transaction>): Transaction => ({
  type: "receita",
  category: "Procedimentos",
  description: "",
  amount: 10000,
  date: "2026-12-05",
  status: "pago",
  createdBy: "u1",
  createdAt: 0,
  ...over,
});

const appt = (over: Partial<Appointment>): Appointment => ({
  date: "2026-12-05",
  start: "09:00",
  end: "10:00",
  clientId: "c1",
  clientName: "Ana",
  procedureId: "p1",
  procedureName: "Limpeza de pele",
  professionalId: "u1",
  professionalName: "Bia",
  price: 20000,
  status: "concluido",
  commission: 8000,
  createdBy: "u1",
  createdAt: 0,
  ...over,
});

test("summarize separa pagos de pendentes", () => {
  const summary = summarize([
    tx({ amount: 30000 }),
    tx({ amount: 5000, status: "pendente" }),
    tx({ type: "despesa", amount: 12000 }),
    tx({ type: "despesa", amount: 7000, status: "pendente" }),
  ]);
  assert.deepEqual(summary, { income: 30000, expense: 12000, profit: 18000, receivable: 5000, payable: 7000 });
});

test("monthlySeries agrupa por mes e ignora pendentes e meses fora da janela", () => {
  const series = monthlySeries(
    [
      tx({ date: "2026-11-10", amount: 100 }),
      tx({ date: "2026-12-01", amount: 200 }),
      tx({ date: "2026-12-20", type: "despesa", amount: 50 }),
      tx({ date: "2026-12-21", amount: 999, status: "pendente" }),
      tx({ date: "2026-09-01", amount: 999 }),
    ],
    ["2026-11", "2026-12"],
  );
  assert.deepEqual(series, [
    { month: "2026-11", income: 100, expense: 0 },
    { month: "2026-12", income: 200, expense: 50 },
  ]);
});

test("commissionFor arredonda para centavos inteiros", () => {
  assert.equal(commissionFor(20000, 40), 8000);
  assert.equal(commissionFor(9999, 33), 3300);
});

test("earningsByProfessional considera apenas atendimentos concluidos", () => {
  const rows = earningsByProfessional([
    appt({}),
    appt({ price: 10000, commission: 4000 }),
    appt({ status: "cancelado" }),
    appt({ professionalId: "u2", professionalName: "Caio", price: 50000, commission: 10000 }),
  ]);
  assert.deepEqual(rows, [
    { professionalId: "u2", professionalName: "Caio", count: 1, revenue: 50000, commission: 10000 },
    { professionalId: "u1", professionalName: "Bia", count: 2, revenue: 30000, commission: 12000 },
  ]);
});

test("topProcedures ordena por faturamento e limita", () => {
  const rows = topProcedures(
    [appt({}), appt({}), appt({ procedureId: "p2", procedureName: "Botox", price: 90000 }), appt({ status: "faltou" })],
    1,
  );
  assert.deepEqual(rows, [{ name: "Botox", count: 1, revenue: 90000 }]);
});
