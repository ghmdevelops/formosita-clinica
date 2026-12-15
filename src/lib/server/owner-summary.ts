/** Leitura dos dados e montagem do resumo mensal do dono, no servidor. O acesso (`ServerDb`) vem de quem chama. */
import { BRAND } from "../brand";
import { monthRange, shiftMonth } from "../format";
import { buildMonthlySummary, type MonthlySummary } from "../owner-summary";
import { dateInSaoPaulo } from "../sms";
import type { Appointment, Clinic, Product, Transaction } from "../types";
import type { ServerDb } from "./clinic-access";

/** Mes que acabou de fechar ("yyyy-MM"), pelo relogio de Sao Paulo: o que o resumo mensal conta. */
export const lastClosedMonth = (now = Date.now()): string => shiftMonth(dateInSaoPaulo(now).slice(0, 7), -1);

const byDate = (month: string) => {
  const { start, end } = monthRange(month, 1);
  return { orderBy: '"date"', startAt: JSON.stringify(start), endAt: JSON.stringify(end) };
};
const values = <T>(record: Record<string, T> | null): T[] => Object.values(record ?? {});

export async function loadMonthlySummary(db: ServerDb, clinicId: string, month: string): Promise<MonthlySummary> {
  const base = `clinics/${clinicId}`;
  const [info, transactions, previous, appointments, products] = await Promise.all([
    db.get<Partial<Clinic>>(`${base}/info`),
    db.get<Record<string, Transaction>>(`${base}/transactions`, byDate(month)),
    db.get<Record<string, Transaction>>(`${base}/transactions`, byDate(shiftMonth(month, -1))),
    db.get<Record<string, Appointment>>(`${base}/appointments`, byDate(month)),
    db.get<Record<string, Product>>(`${base}/products`),
  ]);
  return buildMonthlySummary({
    month,
    clinicName: info?.name ?? BRAND.name,
    transactions: values(transactions),
    previousTransactions: values(previous),
    appointments: values(appointments),
    products: values(products),
  });
}
