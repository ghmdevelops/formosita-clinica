import assert from "node:assert/strict";
import { test } from "node:test";
import { cardFee, commissionFor, earningsByProfessional, monthlySeries, profitByProcedure, projectCashFlow, summarize, topProcedures } from "./finance.ts";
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
  assert.deepEqual(summary, { income: 30000, expense: 12000, fees: 0, profit: 18000, receivable: 5000, payable: 7000 });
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

test("cardFee usa a faixa certa de parcelas e nao cobra pix", () => {
  const fees = { debito: 1.5, credito1: 3, credito2a6: 4, credito7a12: 6 };
  assert.equal(cardFee(10000, "debito", undefined, fees), 150);
  assert.equal(cardFee(10000, "credito", 1, fees), 300);
  assert.equal(cardFee(10000, "credito", 6, fees), 400);
  assert.equal(cardFee(10000, "credito", 10, fees), 600);
  assert.equal(cardFee(10000, "pix", undefined, fees), 0);
  assert.equal(cardFee(10000, "credito", 3, undefined), 0);
});

test("summarize desconta as taxas de cartao do lucro", () => {
  const summary = summarize([tx({ amount: 10000, method: "credito", fee: 400 }), tx({ type: "despesa", amount: 2000 })]);
  assert.equal(summary.fees, 400);
  assert.equal(summary.profit, 7600);
});

test("projectCashFlow traz parcelas e debito liquidos, nos prazos da clinica", () => {
  const rows = projectCashFlow(
    [
      tx({ date: "2026-12-05", amount: 30000, method: "credito", installments: 3, installmentValue: 10000, fee: 1201 }),
      tx({ date: "2026-12-08", amount: 5000, method: "debito", fee: 75 }),
    ],
    [],
    "2026-12-08",
    4,
    { debitDays: 1, creditDays: 30 },
  );
  const byMonth = Object.fromEntries(rows.map((row) => [row.month, row.cardIn]));
  // Debito de 08/12 cai em 09/12 (dezembro); parcelas em 04/01, 03/02 e 05/03 (a ultima leva o resto da taxa).
  assert.equal(byMonth["2026-12"], 4925);
  assert.equal(byMonth["2027-01"], 9600);
  assert.equal(byMonth["2027-02"], 9600);
  assert.equal(byMonth["2027-03"], 9599);
});

test("profitByProcedure soma material, comissao e taxa e ordena pelo lucro", () => {
  const base = { start: "10:00", end: "11:00", clientId: "c", clientName: "C", professionalId: "p", professionalName: "P", status: "concluido" as const, createdBy: "u", createdAt: 0 };
  const rows = profitByProcedure(
    [
      { ...base, id: "a1", date: "2026-12-01", procedureId: "limpeza", procedureName: "Limpeza", price: 18000, commission: 3600 },
      { ...base, id: "a2", date: "2026-12-02", procedureId: "limpeza", procedureName: "Limpeza", price: 18000, commission: 3600 },
      { ...base, id: "a3", date: "2026-12-03", procedureId: "avaliacao", procedureName: "Avaliação", price: 0, commission: 0 },
    ] as unknown as (Appointment & { id: string })[],
    [
      { id: "limpeza", name: "Limpeza", category: "Facial", materials: { mascara: 1, luva: 2 } },
      { id: "avaliacao", name: "Avaliação", materials: { luva: 1 } },
    ],
    new Map([
      ["mascara", 900],
      ["luva", 60],
    ]),
    new Map([["a1", 540]]),
  );
  assert.equal(rows[0].id, "limpeza");
  assert.equal(rows[0].material, 2 * (900 + 120));
  assert.equal(rows[0].profit, 36000 - 2040 - 7200 - 540);
  assert.equal(rows[0].marginPct, 72.8);
  assert.equal(rows[1].profit, -60);
  assert.equal(rows[1].marginPct, 0);
});
