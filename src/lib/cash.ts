/** Caixa do dia: quanto dinheiro deveria haver na gaveta. Valores em centavos. Funcoes puras. */
import type { CashDay } from "./types";

/** Soma das sangrias (tiradas da gaveta) e dos suprimentos (colocados nela). */
export function cashMovementTotals(day: Pick<CashDay, "movements"> | null | undefined): { out: number; in: number } {
  const movements = Object.values(day?.movements ?? {});
  const sum = (type: "sangria" | "suprimento") => movements.filter((item) => item.type === type).reduce((total, item) => total + item.amount, 0);
  return { out: sum("sangria"), in: sum("suprimento") };
}

/** Dinheiro esperado na gaveta: troco inicial + dinheiro recebido + suprimentos - sangrias. */
export function expectedCash(day: Pick<CashDay, "openingFloat" | "movements">, cashReceived: number): number {
  const moves = cashMovementTotals(day);
  return day.openingFloat + cashReceived + moves.in - moves.out;
}

/** Contado menos esperado: negativo = falta, positivo = sobra, zero = confere. */
export const cashDifference = (counted: number, expected: number): number => counted - expected;
