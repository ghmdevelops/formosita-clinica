/**
 * Previsao de estoque a partir da agenda: cada procedimento consome materiais (ficha de materiais) e cada
 * atendimento ABERTO (agendado/confirmado) vai baixar esses itens ao ser concluido. Funcoes puras.
 */
import type { Appointment, Procedure, Product, WithId } from "./types";

export interface StockUse {
  procedureId: string;
  procedureName: string;
  /** Quanto UM atendimento deste procedimento consome do produto. */
  quantity: number;
}

export type StockLevel = "falta" | "baixo" | "ok";

export interface StockForecastRow {
  product: WithId<Product>;
  /** Procedimentos que consomem este produto. */
  usedBy: StockUse[];
  /** Quanto os atendimentos abertos do periodo vao consumir. */
  needed: number;
  /** Quanto falta para cobrir esses atendimentos (0 quando o saldo cobre). */
  shortfall: number;
  /** Saldo previsto depois de todos eles. */
  after: number;
  /** "falta": saldo nao cobre; "baixo": cobre mas fica no minimo ou abaixo; "ok". */
  level: StockLevel;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

export function stockForecast(
  products: WithId<Product>[],
  procedures: WithId<Procedure>[],
  appointments: Pick<Appointment, "procedureId" | "status">[],
): StockForecastRow[] {
  const usedBy = new Map<string, StockUse[]>();
  for (const procedure of procedures) {
    for (const [productId, quantity] of Object.entries(procedure.materials ?? {})) {
      usedBy.set(productId, [...(usedBy.get(productId) ?? []), { procedureId: procedure.id, procedureName: procedure.name, quantity }]);
    }
  }

  const sessions = new Map<string, number>();
  for (const appointment of appointments) {
    if (appointment.status !== "agendado" && appointment.status !== "confirmado") continue;
    sessions.set(appointment.procedureId, (sessions.get(appointment.procedureId) ?? 0) + 1);
  }

  return products.map((product) => {
    const uses = usedBy.get(product.id) ?? [];
    const needed = round(uses.reduce((sum, use) => sum + use.quantity * (sessions.get(use.procedureId) ?? 0), 0));
    const after = round(product.quantity - needed);
    const shortfall = round(Math.max(needed - product.quantity, 0));
    const level: StockLevel = shortfall > 0 ? "falta" : after <= product.minQuantity && uses.length > 0 ? "baixo" : "ok";
    return { product, usedBy: uses, needed, shortfall, after, level };
  });
}

/** Dias ate o vencimento (negativo = vencido). `today` e "yyyy-MM-dd". */
export function daysToExpiry(expiryDate: string | undefined, today: string): number | null {
  if (!expiryDate) return null;
  return Math.round((Date.parse(expiryDate) - Date.parse(today)) / 86_400_000);
}

export const EXPIRY_WARNING_DAYS = 30;
