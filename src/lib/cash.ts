/** Caixa do dia (gaveta de dinheiro da recepcao): o que deveria estar nela e a diferenca na contagem. Funcoes puras; valores em centavos. */
import type { CashDay } from "./types";

/** Sangrias (dinheiro tirado da gaveta) e suprimentos (dinheiro colocado) do caixa do dia. */
export function cashMovementTotals(day: Pick<CashDay, "movements"> | null | undefined): { out: number; in: number } {
  let out = 0;
  let incoming = 0;
  for (const movement of Object.values(day?.movements ?? {})) {
    if (movement.type === "sangria") out += movement.amount;
    else incoming += movement.amount;
  }
  return { out, in: incoming };
}

/** O que deveria estar na gaveta: troco inicial + dinheiro recebido + suprimentos - sangrias. */
export function expectedCash(day: Pick<CashDay, "openingFloat" | "movements">, cashReceived: number): number {
  const totals = cashMovementTotals(day);
  return day.openingFloat + cashReceived + totals.in - totals.out;
}

/** Contado menos esperado: negativo = falta, positivo = sobra. */
export const cashDifference = (counted: number, expected: number): number => counted - expected;
