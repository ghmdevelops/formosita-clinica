import assert from "node:assert/strict";
import { test } from "node:test";
import { cashDifference, cashMovementTotals, expectedCash } from "./cash.ts";
import type { CashDay } from "./types.ts";

const move = (type: "sangria" | "suprimento", amount: number) => ({ type, amount, reason: "teste", at: 1, by: "u" });
const day = (movements?: CashDay["movements"]): Pick<CashDay, "openingFloat" | "movements"> => ({ openingFloat: 10_000, movements });

test("expectedCash: troco + dinheiro recebido + suprimentos - sangrias", () => {
  assert.equal(expectedCash(day(), 25_000), 35_000);
  assert.equal(expectedCash(day({ a: move("sangria", 20_000), b: move("suprimento", 5_000) }), 25_000), 20_000);
  assert.deepEqual(cashMovementTotals(day({ a: move("sangria", 1), b: move("sangria", 2), c: move("suprimento", 4) })), { out: 3, in: 4 });
  assert.deepEqual(cashMovementTotals(null), { out: 0, in: 0 });
});

test("cashDifference: falta, sobra e confere", () => {
  assert.equal(cashDifference(9_000, 10_000), -1_000);
  assert.equal(cashDifference(11_000, 10_000), 1_000);
  assert.equal(cashDifference(10_000, 10_000), 0);
});
