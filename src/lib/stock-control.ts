/**
 * Controle de uso dos produtos: o que cada procedimento deveria consumir (ficha padrao) contra o que foi realmente retirado do
 * estoque, quem retirou sem agendamento e o que ainda precisa de conferencia da gestao. Funcoes puras.
 */
import type { Appointment, Procedure, Product, StockMovement, WithId } from "./types";

/** Tolerancia de ponto flutuante nas quantidades (0,5 ml, 0,25 un...). */
export const QTY_EPSILON = 0.0005;

export const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/** Saida de atendimento acima do que a ficha padrao previa. */
export function isOverStandard(movement: Pick<StockMovement, "type" | "quantity" | "expected">): boolean {
  return movement.type === "saida" && movement.expected !== undefined && movement.quantity > movement.expected + QTY_EPSILON;
}

/** Saida manual: sem atendimento ligado. */
export const isManualWithdrawal = (movement: Pick<StockMovement, "type" | "appointmentId" | "purchaseId">): boolean => movement.type === "saida" && !movement.appointmentId && !movement.purchaseId;

/** Quanto vale a saida, em centavos (custo unitario do produto x quantidade). */
export function movementValue(movement: Pick<StockMovement, "productId" | "quantity" | "type">, costs: Map<string, number>): number {
  return Math.round((costs.get(movement.productId) ?? 0) * movement.quantity);
}

/** Parte da saida que passou do padrao (so ela e "a mais"). */
export function excessQuantity(movement: Pick<StockMovement, "type" | "quantity" | "expected">): number {
  return isOverStandard(movement) ? round3(movement.quantity - (movement.expected ?? 0)) : 0;
}

export interface UsageRow {
  productId: string;
  name: string;
  unit: string;
  /** Quanto os atendimentos CONCLUIDOS do periodo deveriam ter usado (ficha padrao). */
  expected: number;
  /** Quanto foi retirado nos atendimentos. */
  used: number;
  /** Retiradas manuais (sem atendimento) do periodo. */
  manual: number;
  /** Diferencas de contagem do periodo (negativo = faltou). */
  counted: number;
  /** used - expected (positivo = usou a mais). */
  over: number;
}

export function usageReport(params: {
  products: WithId<Product>[];
  procedures: WithId<Procedure>[];
  /** Atendimentos concluidos no periodo. */
  appointments: Pick<Appointment, "procedureId" | "status">[];
  /** Movimentacoes do periodo. */
  movements: Pick<StockMovement, "productId" | "type" | "quantity" | "delta" | "appointmentId" | "purchaseId">[];
}): UsageRow[] {
  const sessions = new Map<string, number>();
  for (const appointment of params.appointments) if (appointment.status === "concluido") sessions.set(appointment.procedureId, (sessions.get(appointment.procedureId) ?? 0) + 1);
  const expected = new Map<string, number>();
  for (const procedure of params.procedures) {
    const count = sessions.get(procedure.id) ?? 0;
    if (count) for (const [productId, quantity] of Object.entries(procedure.materials ?? {})) expected.set(productId, (expected.get(productId) ?? 0) + quantity * count);
  }
  return params.products
    .map((product) => {
      const own = params.movements.filter((movement) => movement.productId === product.id);
      const used = own.filter((movement) => movement.type === "saida" && movement.appointmentId).reduce((sum, movement) => sum + movement.quantity, 0);
      const manual = own.filter((movement) => isManualWithdrawal(movement)).reduce((sum, movement) => sum + movement.quantity, 0);
      const counted = own.filter((movement) => movement.type === "ajuste").reduce((sum, movement) => sum + (movement.delta ?? 0), 0);
      const wanted = expected.get(product.id) ?? 0;
      return { productId: product.id, name: product.name, unit: product.unit, expected: round3(wanted), used: round3(used), manual: round3(manual), counted: round3(counted), over: round3(used - wanted) };
    })
    .filter((row) => row.expected || row.used || row.manual || row.counted);
}

export interface EmployeeUsage {
  userId: string;
  userName: string;
  /** Retiradas manuais feitas pela pessoa. */
  withdrawals: number;
  /** Valor (centavos) das retiradas manuais. */
  withdrawalValue: number;
  /** Saidas de atendimento acima do padrao: quantas vezes e o valor do que passou. */
  overCount: number;
  overValue: number;
  /** Aguardando conferencia da gestao. */
  pending: number;
  /** Marcadas "sem autorizacao" (valor em centavos), cobradas ou nao. */
  unauthorizedValue: number;
}

export function employeeUsage(movements: WithId<StockMovement>[], costs: Map<string, number>): EmployeeUsage[] {
  const byUser = new Map<string, EmployeeUsage>();
  const row = (movement: StockMovement) => {
    const found = byUser.get(movement.userId);
    if (found) return found;
    const created: EmployeeUsage = { userId: movement.userId, userName: movement.userName, withdrawals: 0, withdrawalValue: 0, overCount: 0, overValue: 0, pending: 0, unauthorizedValue: 0 };
    byUser.set(movement.userId, created);
    return created;
  };
  for (const movement of movements) {
    if (movement.type !== "saida") continue;
    const manual = isManualWithdrawal(movement);
    const over = isOverStandard(movement);
    if (!manual && !over) continue;
    const entry = row(movement);
    const value = movementValue({ ...movement, quantity: manual ? movement.quantity : excessQuantity(movement) }, costs);
    if (manual) {
      entry.withdrawals += 1;
      entry.withdrawalValue += value;
    } else {
      entry.overCount += 1;
      entry.overValue += value;
    }
    if (movement.review === "pendente") entry.pending += 1;
    if (movement.review === "sem_autorizacao") entry.unauthorizedValue += value;
  }
  return [...byUser.values()].sort((a, b) => b.unauthorizedValue + b.withdrawalValue + b.overValue - (a.unauthorizedValue + a.withdrawalValue + a.overValue));
}

/** Fila da gestao: saidas esperando conferencia, mais antigas primeiro. */
export function reviewQueue(movements: WithId<StockMovement>[]): WithId<StockMovement>[] {
  return movements.filter((movement) => movement.type === "saida" && movement.review === "pendente").sort((a, b) => a.createdAt - b.createdAt);
}

/** Valor (centavos) que a gestao pode cobrar de uma saida: a retirada manual inteira ou so o que passou do padrao. */
export function chargeableValue(movement: WithId<StockMovement>, costs: Map<string, number>): number {
  return movementValue({ ...movement, quantity: isManualWithdrawal(movement) ? movement.quantity : excessQuantity(movement) }, costs);
}

export interface CountLine {
  productId: string;
  name: string;
  unit: string;
  /** O que o sistema dizia (so aparece depois de contar). */
  system: number;
  counted: number;
  /** contado - sistema (negativo = faltou). */
  difference: number;
  /** Valor da diferenca em centavos (negativo = prejuizo). */
  value: number;
}

/** Contagem cega: compara o que foi contado com o saldo do sistema. So devolve as linhas contadas. */
export function countLines(products: WithId<Product>[], counted: Record<string, number | undefined>): CountLine[] {
  return products.flatMap((product) => {
    const value = counted[product.id];
    if (value === undefined || Number.isNaN(value)) return [];
    const difference = round3(value - product.quantity);
    return [{ productId: product.id, name: product.name, unit: product.unit, system: product.quantity, counted: value, difference, value: Math.round(difference * product.cost) }];
  });
}

/* ------------------------------ Uso ao concluir o atendimento ------------------------------ */

/** "0,5" -> 0.5 (ate 3 casas). Texto vazio ou invalido vira NaN. */
export function parseQuantity(text: string): number {
  const clean = text.trim().replace(",", ".");
  return clean === "" ? Number.NaN : round3(Number(clean));
}

export interface UsageDraft {
  /** Quantidade digitada de cada produto da ficha padrao. */
  quantities: Record<string, string>;
  /** Produtos fora da ficha usados neste atendimento. */
  extras: { productId: string; quantity: string }[];
  /** Explicacao por produto (obrigatoria acima do padrao, para quem nao e da gestao). */
  justifications: Record<string, string>;
}

/**
 * Comeca com o padrao do procedimento ou, se ao agendar ja foi combinado um consumo diferente (`planned`, com as explicacoes
 * `notes`), com ele: quem conclui so mexe se usou diferente do combinado.
 */
export function initialUsage(standard: Record<string, number>, planned?: Record<string, number>, notes?: Record<string, string>): UsageDraft {
  const text = (quantity: number) => String(quantity).replace(".", ",");
  if (!planned) return { quantities: Object.fromEntries(Object.entries(standard).map(([productId, quantity]) => [productId, text(quantity)])), extras: [], justifications: {} };
  return {
    quantities: Object.fromEntries(Object.keys(standard).map((productId) => [productId, text(planned[productId] ?? 0)])),
    extras: Object.entries(planned)
      .filter(([productId]) => !(productId in standard))
      .map(([productId, quantity]) => ({ productId, quantity: text(quantity) })),
    justifications: { ...(notes ?? {}) },
  };
}

/** O consumo combinado difere do padrao (a mais, a menos ou com outro produto)? */
export function usageDiffers(standard: Record<string, number>, used: Record<string, number>): boolean {
  return [...new Set([...Object.keys(standard), ...Object.keys(used)])].some((productId) => Math.abs((used[productId] ?? 0) - (standard[productId] ?? 0)) > QTY_EPSILON);
}

/** O que foi usado de cada produto (padrao ajustado + extras), em numeros. Produto sem quantidade valida fica de fora. */
export function usedFromDraft(draft: UsageDraft): Record<string, number> {
  const used: Record<string, number> = {};
  for (const [productId, text] of Object.entries(draft.quantities)) {
    const quantity = parseQuantity(text);
    if (quantity > 0) used[productId] = quantity;
  }
  for (const extra of draft.extras) {
    const quantity = parseQuantity(extra.quantity);
    if (extra.productId && quantity > 0) used[extra.productId] = round3((used[extra.productId] ?? 0) + quantity);
  }
  return used;
}

/** Produtos usados acima do padrao (ou fora da ficha) e quanto passou. */
export function overStandardItems(standard: Record<string, number>, used: Record<string, number>): { productId: string; expected: number; quantity: number; excess: number }[] {
  return Object.entries(used)
    .map(([productId, quantity]) => ({ productId, expected: standard[productId] ?? 0, quantity }))
    .filter((item) => item.quantity > item.expected + QTY_EPSILON)
    .map((item) => ({ ...item, excess: round3(item.quantity - item.expected) }));
}

/** O que falta para concluir: quem nao e da gestao explica cada uso acima do padrao. `null` = pode concluir. */
export function usageProblem(draft: UsageDraft, standard: Record<string, number>, isManager: boolean, nameOf: (productId: string) => string): string | null {
  for (const [productId, text] of Object.entries(draft.quantities)) if (text.trim() !== "" && !(parseQuantity(text) >= 0)) return `Quantidade inválida de ${nameOf(productId)}.`;
  for (const extra of draft.extras) if (extra.quantity.trim() !== "" && !(parseQuantity(extra.quantity) > 0)) return "Quantidade inválida em um produto extra.";
  if (isManager) return null;
  for (const item of overStandardItems(standard, usedFromDraft(draft))) {
    if ((draft.justifications[item.productId] ?? "").trim().length < 5) return `Explique o uso de ${nameOf(item.productId)} acima do padrão.`;
  }
  return null;
}
