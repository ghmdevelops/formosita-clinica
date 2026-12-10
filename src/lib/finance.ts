/** Calculos financeiros puros. Todos os valores sao inteiros em centavos. */
import type { Appointment, PaymentMethod, StockMovement, Transaction } from "./types";

export interface FinanceSummary {
  income: number;
  expense: number;
  /** Taxas de maquininha sobre as receitas recebidas no cartao (ja descontadas do lucro). */
  fees: number;
  profit: number;
  receivable: number;
  payable: number;
}

export function summarize(transactions: Transaction[]): FinanceSummary {
  const s: FinanceSummary = { income: 0, expense: 0, fees: 0, profit: 0, receivable: 0, payable: 0 };
  for (const t of transactions) {
    if (t.status === "estornado") continue;
    if (t.type === "receita") {
      if (t.status === "pago") {
        s.income += t.amount;
        s.fees += t.fee ?? 0;
      } else s.receivable += t.amount;
    } else if (t.status === "pago") s.expense += t.amount;
    else s.payable += t.amount;
  }
  s.profit = s.income - s.expense - s.fees;
  return s;
}

export interface MonthPoint {
  /** "yyyy-MM" */
  month: string;
  income: number;
  expense: number;
}

/** Receita x despesa (somente pagos) agrupadas por mes, na ordem de `months`. */
export function monthlySeries(transactions: Transaction[], months: string[]): MonthPoint[] {
  const points = new Map(months.map((month) => [month, { month, income: 0, expense: 0 }]));
  for (const t of transactions) {
    const point = points.get(t.date.slice(0, 7));
    if (!point || t.status !== "pago") continue;
    if (t.type === "receita") point.income += t.amount;
    else point.expense += t.amount;
  }
  return [...points.values()];
}

export function commissionFor(price: number, commissionPct: number): number {
  return Math.round((price * commissionPct) / 100);
}

export interface ProfessionalEarnings {
  professionalId: string;
  professionalName: string;
  count: number;
  revenue: number;
  commission: number;
}

export function earningsByProfessional(appointments: Appointment[]): ProfessionalEarnings[] {
  const map = new Map<string, ProfessionalEarnings>();
  for (const a of appointments) {
    if (a.status !== "concluido") continue;
    const row = map.get(a.professionalId) ?? {
      professionalId: a.professionalId,
      professionalName: a.professionalName,
      count: 0,
      revenue: 0,
      commission: 0,
    };
    row.count += 1;
    row.revenue += a.price;
    row.commission += a.commission ?? 0;
    map.set(a.professionalId, row);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

export interface ProcedureRank {
  name: string;
  count: number;
  revenue: number;
}

export function topProcedures(appointments: Appointment[], limit = 5): ProcedureRank[] {
  const map = new Map<string, ProcedureRank>();
  for (const a of appointments) {
    if (a.status !== "concluido") continue;
    const row = map.get(a.procedureId) ?? { name: a.procedureName, count: 0, revenue: 0 };
    row.count += 1;
    row.revenue += a.price;
    map.set(a.procedureId, row);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

/* ------------------------------ Pagamentos dos atendimentos ------------------------------ */

type Billable = Pick<Appointment, "price" | "deposit" | "depositPaid" | "packageId">;

/** Valor a cobrar no dia: preco menos o sinal ja recebido. */
export function amountDue(appointment: Billable): number {
  // Sessao de pacote ja foi paga na venda do pacote: nada a cobrar no dia.
  if (appointment.packageId) return 0;
  const credit = appointment.deposit && appointment.depositPaid ? Math.min(appointment.deposit, appointment.price) : 0;
  return appointment.price - credit;
}

/** Quanto ainda falta receber do atendimento. */
export function amountRemaining(appointment: Billable & Pick<Appointment, "paidAmount">): number {
  return Math.max(amountDue(appointment) - (appointment.paidAmount ?? 0), 0);
}

/** Concluido, marcado como pendente e com saldo: e o que entra na lista "A receber" e no alerta de inadimplencia. */
export function isUnpaid(appointment: Billable & Pick<Appointment, "status" | "paymentStatus" | "paidAmount">): boolean {
  return appointment.status === "concluido" && appointment.paymentStatus === "pendente" && amountRemaining(appointment) > 0;
}

/* --------------------------------- Periodos e comparacoes --------------------------------- */

const DAY_MS = 86_400_000;
const utc = (iso: string): number => {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
};

export const addDaysISO = (iso: string, days: number): string => new Date(utc(iso) + days * DAY_MS).toISOString().slice(0, 10);

/** Semana de segunda a domingo que contem `iso`, deslocada `offsetWeeks` semanas. */
export function weekRange(iso: string, offsetWeeks = 0): { start: string; end: string } {
  const sinceMonday = (new Date(utc(iso)).getUTCDay() + 6) % 7;
  const start = addDaysISO(iso, -sinceMonday + offsetWeeks * 7);
  return { start, end: addDaysISO(start, 6) };
}

/** Variacao percentual; null quando nao ha base de comparacao. */
export const pctChange = (current: number, previous: number): number | null =>
  previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;

const inRange = (date: string, start: string, end: string): boolean => date >= start && date <= end;

const paid = (transactions: Transaction[], type: Transaction["type"], start: string, end: string): number =>
  transactions.reduce((sum, t) => (t.type === type && t.status === "pago" && inRange(t.date, start, end) ? sum + t.amount : sum), 0);

export const incomeBetween = (transactions: Transaction[], start: string, end: string): number => paid(transactions, "receita", start, end);
export const expenseBetween = (transactions: Transaction[], start: string, end: string): number => paid(transactions, "despesa", start, end);

export interface LossSummary<T> {
  noShows: number;
  cancelled: number;
  count: number;
  /** Centavos em atendimentos que nao aconteceram (faltas + cancelamentos). */
  value: number;
  items: T[];
}

/** Perdas por faltas e cancelamentos no periodo (por data do atendimento), do mais recente ao mais antigo. */
export function lossSummary<T extends Appointment>(appointments: T[], start: string, end: string): LossSummary<T> {
  const items = appointments
    .filter((a) => (a.status === "faltou" || a.status === "cancelado") && inRange(a.date, start, end))
    .sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  return {
    noShows: items.filter((a) => a.status === "faltou").length,
    cancelled: items.filter((a) => a.status === "cancelado").length,
    count: items.length,
    value: items.reduce((sum, a) => sum + a.price, 0),
    items,
  };
}

/* ----------------------------------- Distribuicoes ----------------------------------- */

export function incomeByMethod(transactions: Transaction[]): { method: PaymentMethod | "outros"; value: number }[] {
  const map = new Map<PaymentMethod | "outros", number>();
  for (const t of transactions) {
    if (t.type !== "receita" || t.status !== "pago") continue;
    const key = t.method ?? "outros";
    map.set(key, (map.get(key) ?? 0) + t.amount);
  }
  return [...map].map(([method, value]) => ({ method, value })).sort((a, b) => b.value - a.value);
}

export function expensesByCategory(transactions: Transaction[]): { category: string; value: number }[] {
  const map = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "despesa" || t.status !== "pago") continue;
    map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
  }
  return [...map].map(([category, value]) => ({ category, value })).sort((a, b) => b.value - a.value);
}

/** Receita paga por dia do mes ("yyyy-MM"), com os dias sem movimento zerados. */
export function dailyIncome(transactions: Transaction[], month: string): { day: string; value: number }[] {
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const values = new Array<number>(days).fill(0);
  for (const t of transactions) {
    if (t.type === "receita" && t.status === "pago" && t.date.startsWith(month)) values[Number(t.date.slice(8, 10)) - 1] += t.amount;
  }
  return values.map((value, index) => ({ day: String(index + 1).padStart(2, "0"), value }));
}

/* ------------------------------------- Estoque ------------------------------------- */

/** Data (yyyy-MM-dd) de um instante no fuso de Sao Paulo. */
const dateSP = (timestamp: number): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(timestamp);

export interface StockLossRow {
  id: string;
  productName: string;
  quantity: number;
  /** Centavos, pelo custo atual do produto. */
  value: number;
  reason: string;
  userName: string;
  date: string;
}

export interface StockSummary {
  /** Custo dos materiais baixados pelos atendimentos. */
  consumptionValue: number;
  /** Custo das baixas manuais (perda, vencimento, uso avulso). */
  lossValue: number;
  lossCount: number;
  losses: StockLossRow[];
}

/** Resume as saidas de estoque no periodo: o que os atendimentos consumiram e o que foi baixado manualmente. */
export function stockSummary(
  movements: (StockMovement & { id: string })[],
  unitCost: (productId: string) => number,
  start: string,
  end: string,
): StockSummary {
  const summary: StockSummary = { consumptionValue: 0, lossValue: 0, lossCount: 0, losses: [] };
  for (const m of movements) {
    const date = dateSP(m.createdAt);
    if (m.type !== "saida" || !inRange(date, start, end)) continue;
    const value = Math.round(m.quantity * unitCost(m.productId));
    if (m.appointmentId) {
      summary.consumptionValue += value;
      continue;
    }
    summary.lossValue += value;
    summary.lossCount += 1;
    summary.losses.push({ id: m.id, productName: m.productName, quantity: m.quantity, value, reason: m.reason, userName: m.userName, date });
  }
  summary.losses.sort((a, b) => b.date.localeCompare(a.date));
  return summary;
}

/* ------------------------------------ Avisos ------------------------------------ */

export type InsightTone = "success" | "warning" | "danger" | "info";

export interface Insight {
  id: string;
  tone: InsightTone;
  title: string;
  text: string;
  href?: string;
}

const money = (cents: number): string => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const brDay = (iso: string): string => iso.split("-").reverse().slice(0, 2).join("/");
const TONE_ORDER: Record<InsightTone, number> = { danger: 0, warning: 1, success: 2, info: 3 };

export interface InsightInput {
  /** "yyyy-MM-dd" */
  today: string;
  /** Pelo menos os ultimos 12 meses. */
  transactions: Transaction[];
  /** Pelo menos a semana passada e a atual. */
  appointments: Appointment[];
  /** Atendimentos concluidos com pagamento pendente (ordenados do mais antigo). */
  unpaid: (Appointment & { id: string })[];
  stock: StockSummary;
}

/** Avisos de gestao: meses superados, ritmo da semana, perdas, inadimplencia e baixas de estoque. Mais urgentes primeiro. */
export function buildInsights({ today, transactions, appointments, unpaid, stock }: InsightInput): Insight[] {
  const out: Insight[] = [];
  const month = today.slice(0, 7);
  const monthStart = `${month}-01`;
  const prevEnd = addDaysISO(monthStart, -1);
  const prevMonth = prevEnd.slice(0, 7);

  const income = incomeBetween(transactions, monthStart, `${month}-31`);
  const prevIncome = incomeBetween(transactions, `${prevMonth}-01`, prevEnd);
  const expense = expenseBetween(transactions, monthStart, `${month}-31`);
  const prevExpense = expenseBetween(transactions, `${prevMonth}-01`, prevEnd);

  if (prevIncome > 0 && income > prevIncome) {
    out.push({
      id: "mes-superado",
      tone: "success",
      title: "Mês superado!",
      text: `${money(income)} recebidos neste mês, ${pctChange(income, prevIncome)}% acima do mês passado (${money(prevIncome)}).`,
    });
  } else if (prevIncome > 0) {
    out.push({
      id: "meta-do-mes",
      tone: "info",
      title: "Rumo ao mês passado",
      text: `Faltam ${money(prevIncome - income)} para superar o mês passado (${money(prevIncome)}). Neste mês já são ${money(income)}.`,
    });
  } else if (income > 0) {
    out.push({ id: "receita-do-mes", tone: "info", title: "Receita do mês", text: `${money(income)} recebidos neste mês.` });
  }

  const byMonth = new Map<string, number>();
  for (const t of transactions) {
    if (t.type === "receita" && t.status === "pago") byMonth.set(t.date.slice(0, 7), (byMonth.get(t.date.slice(0, 7)) ?? 0) + t.amount);
  }
  const record = Math.max(0, ...[...byMonth].filter(([key]) => key !== month).map(([, value]) => value));
  if (record > 0 && income > record) {
    out.push({
      id: "recorde",
      tone: "success",
      title: "Recorde de faturamento!",
      text: `Este é o melhor mês dos últimos 12: ${money(income)}, acima do recorde anterior de ${money(record)}.`,
    });
  }

  const week = weekRange(today);
  const lastWeek = weekRange(today, -1);
  const weekIncome = incomeBetween(transactions, week.start, today);
  const lastWeekIncome = incomeBetween(transactions, lastWeek.start, lastWeek.end);
  if (lastWeekIncome > 0) {
    const pct = pctChange(weekIncome, lastWeekIncome) ?? 0;
    out.push(
      weekIncome >= lastWeekIncome
        ? {
            id: "semana-acima",
            tone: "success",
            title: "Semana acima da anterior",
            text: `${money(weekIncome)} até agora, ${pct}% a mais que a semana passada (${money(lastWeekIncome)}).`,
          }
        : {
            id: "semana-abaixo",
            tone: "warning",
            title: "Semana abaixo da anterior",
            text: `${money(weekIncome)} até agora (${pct}%). Faltam ${money(lastWeekIncome - weekIncome)} para igualar a semana passada (${money(lastWeekIncome)}).`,
          },
    );
  }

  const lost = lossSummary(appointments, week.start, week.end);
  if (lost.count > 0) {
    out.push({
      id: "perdas-semana",
      tone: "warning",
      title: "Perdas da semana",
      text: `${lost.noShows} falta(s) e ${lost.cancelled} cancelamento(s) deixaram de render ${money(lost.value)} esta semana.`,
    });
  }

  if (unpaid.length > 0) {
    const total = unpaid.reduce((sum, a) => sum + amountRemaining(a), 0);
    const oldest = unpaid.reduce((min, a) => (a.date < min ? a.date : min), unpaid[0].date);
    out.push({
      id: "inadimplencia",
      tone: oldest < today ? "danger" : "warning",
      title: "Pagamentos em aberto",
      text: `${unpaid.length} atendimento(s) concluído(s) sem pagamento registrado (${money(total)}). O mais antigo é do dia ${brDay(oldest)}: verifique com a equipe.`,
      href: "/pagamentos",
    });
  }

  if (stock.consumptionValue > 0 || stock.lossCount > 0) {
    out.push({
      id: "estoque-mes",
      tone: stock.lossCount > 0 ? "warning" : "info",
      title: "Baixas de estoque do mês",
      text:
        `Materiais usados nos atendimentos: ${money(stock.consumptionValue)}.` +
        (stock.lossCount > 0 ? ` Baixas manuais (perdas, vencimento, uso avulso): ${stock.lossCount} lançamento(s), ${money(stock.lossValue)}.` : ""),
      href: "/estoque",
    });
  }

  if (prevExpense > 0 && expense > prevExpense * 1.2) {
    out.push({
      id: "despesas-altas",
      tone: "warning",
      title: "Despesas acima do mês passado",
      text: `${money(expense)} neste mês, ${pctChange(expense, prevExpense)}% a mais que o mês passado (${money(prevExpense)}).`,
    });
  }

  if (income > 0 || expense > 0) {
    const profit = income - expense;
    out.push({
      id: "resultado",
      tone: profit >= 0 ? "info" : "warning",
      title: "Resultado do mês",
      text: `${money(profit)} (receitas ${money(income)}, despesas ${money(expense)}).`,
    });
  }

  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

/* ------------------------------- Taxas da maquininha ------------------------------- */

/** Taxa (% sobre o valor) por forma de cartao, como a clinica combinou com a operadora. */
export interface CardFees {
  debito?: number;
  credito1?: number;
  credito2a6?: number;
  credito7a12?: number;
}

/** Em quantos dias o dinheiro cai na conta: debito (padrao D+1) e cada parcela do credito (padrao 30 em 30). */
export interface CardTerms {
  debitDays?: number;
  creditDays?: number;
}

export const DEFAULT_DEBIT_DAYS = 1;
export const DEFAULT_CREDIT_DAYS = 30;

/** Percentual de taxa aplicavel a um pagamento. Pix e dinheiro nao tem taxa. */
export function cardFeePct(method: PaymentMethod | undefined, installments: number | undefined, fees?: CardFees): number {
  if (method === "debito") return fees?.debito ?? 0;
  if (method !== "credito") return 0;
  const count = installments ?? 1;
  return (count <= 1 ? fees?.credito1 : count <= 6 ? fees?.credito2a6 : fees?.credito7a12) ?? 0;
}

/** Taxa em centavos sobre o valor do pagamento. */
export function cardFee(amount: number, method: PaymentMethod | undefined, installments: number | undefined, fees?: CardFees): number {
  return Math.round((amount * cardFeePct(method, installments, fees)) / 100);
}

/* ---------------------------------- Parcelamento ---------------------------------- */

export interface Installments {
  /** Numero de parcelas (2 ou mais). A vista = sem parcelamento. */
  count: number;
  /** Valor de cada parcela, em centavos (pode incluir juros da maquininha). */
  value: number;
}

export const MAX_INSTALLMENTS = 12;

/** Parcela sugerida: o valor dividido igualmente, arredondado para cima. */
export const suggestedInstallment = (amount: number, count: number): number => Math.ceil(amount / Math.max(count, 1));

/** Mensagem de erro (ou null) para um parcelamento informado sobre `amount` centavos. */
export function installmentsError(amount: number, installments: Installments | null): string | null {
  if (!installments) return null;
  const { count, value } = installments;
  if (!Number.isInteger(count) || count < 2 || count > MAX_INSTALLMENTS) return `Informe de 2 a ${MAX_INSTALLMENTS} parcelas.`;
  if (value <= 0) return "Informe o valor de cada parcela.";
  if (value * count < amount) return "O valor da parcela multiplicado pelas parcelas não pode ser menor que o valor recebido.";
  return null;
}

/* ---------------------------- Fluxo de caixa projetado ---------------------------- */

export interface CashFlowMonth {
  /** "yyyy-MM" */
  month: string;
  /** Valores da maquininha que ainda vao cair (parcelas do credito e debito recente), ja sem as taxas. */
  cardIn: number;
  /** Contas a receber (lancamentos pendentes + atendimentos concluidos sem pagamento). */
  receivable: number;
  /** Contas a pagar pendentes. */
  payable: number;
  /** cardIn + receivable - payable */
  net: number;
}

/**
 * Projecao dos proximos meses. Premissa (ajustavel em `terms`): o credito liquida a cada 30 dias por parcela (a vista = 1
 * parcela) e o debito em D+1, sempre sem a taxa da maquininha gravada em cada pagamento; pix e dinheiro ja entraram no caixa.
 * Pendentes vencidos entram no mes atual.
 */
export function projectCashFlow(
  transactions: Transaction[],
  unpaid: (Billable & Pick<Appointment, "paidAmount">)[],
  today: string,
  months = 6,
  terms: CardTerms = {},
): CashFlowMonth[] {
  const debitDays = terms.debitDays ?? DEFAULT_DEBIT_DAYS;
  const creditDays = terms.creditDays ?? DEFAULT_CREDIT_DAYS;
  const start = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1));
  const rows = new Map<string, CashFlowMonth>();
  for (let i = 0; i < months; i++) {
    const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
    rows.set(month, { month, cardIn: 0, receivable: 0, payable: 0, net: 0 });
  }
  const current = today.slice(0, 7);
  const bucket = (iso: string) => rows.get(iso.slice(0, 7) < current ? current : iso.slice(0, 7));

  for (const item of transactions) {
    if (item.type === "receita" && item.status === "pago" && item.method === "credito") {
      const parcels = Math.max(item.installments ?? 1, 1);
      const value = item.installmentValue ?? item.amount;
      const feeEach = Math.floor((item.fee ?? 0) / parcels);
      for (let k = 1; k <= parcels; k++) {
        const arrival = addDaysISO(item.date, creditDays * k);
        if (arrival > today) {
          const row = rows.get(arrival.slice(0, 7));
          // O resto da divisao da taxa fica na ultima parcela.
          if (row) row.cardIn += value - feeEach - (k === parcels ? (item.fee ?? 0) - feeEach * parcels : 0);
        }
      }
    }
    if (item.type === "receita" && item.status === "pago" && item.method === "debito") {
      const arrival = addDaysISO(item.date, debitDays);
      if (arrival > today) {
        const row = rows.get(arrival.slice(0, 7));
        if (row) row.cardIn += item.amount - (item.fee ?? 0);
      }
    }
    if (item.status === "pendente") {
      const row = bucket(item.date);
      if (row) {
        if (item.type === "receita") row.receivable += item.amount;
        else row.payable += item.amount;
      }
    }
  }
  const now = rows.get(current);
  if (now) now.receivable += unpaid.reduce((sum, item) => sum + amountRemaining(item), 0);
  return [...rows.values()].map((row) => ({ ...row, net: row.cardIn + row.receivable - row.payable }));
}

/* ------------------------------ Rentabilidade por procedimento ------------------------------ */

export interface ProcedureProfit {
  id: string;
  name: string;
  category: string;
  count: number;
  revenue: number;
  /** Custo dos materiais pelo custo atual de cada produto da ficha do procedimento. */
  material: number;
  commission: number;
  /** Taxas de cartao dos pagamentos desses atendimentos. */
  fees: number;
  profit: number;
  /** Lucro sobre a receita, em % (uma casa decimal; 0 quando nao ha receita). */
  marginPct: number;
  /** Lucro medio por atendimento. */
  perSession: number;
}

/** Lucro de cada procedimento nos atendimentos concluidos: receita - material - comissao - taxas de cartao. Do mais lucrativo ao menos. */
export function profitByProcedure(
  appointments: (Appointment & { id: string })[],
  procedures: { id: string; name: string; category?: string; materials?: Record<string, number> }[],
  productCosts: Map<string, number>,
  feeByAppointment: Map<string, number> = new Map(),
): ProcedureProfit[] {
  const byId = new Map(procedures.map((procedure) => [procedure.id, procedure]));
  const rows = new Map<string, ProcedureProfit>();
  for (const item of appointments) {
    if (item.status !== "concluido") continue;
    const procedure = byId.get(item.procedureId);
    const material = Object.entries(procedure?.materials ?? {}).reduce((sum, [productId, quantity]) => sum + Math.round((productCosts.get(productId) ?? 0) * quantity), 0);
    const row = rows.get(item.procedureId) ?? {
      id: item.procedureId,
      name: procedure?.name ?? item.procedureName,
      category: procedure?.category?.trim() || "Outros",
      count: 0,
      revenue: 0,
      material: 0,
      commission: 0,
      fees: 0,
      profit: 0,
      marginPct: 0,
      perSession: 0,
    };
    row.count += 1;
    row.revenue += item.price;
    row.material += material;
    row.commission += item.commission ?? 0;
    row.fees += feeByAppointment.get(item.id) ?? 0;
    rows.set(item.procedureId, row);
  }
  return [...rows.values()]
    .map((row) => {
      const profit = row.revenue - row.material - row.commission - row.fees;
      return { ...row, profit, marginPct: row.revenue > 0 ? Math.round((profit / row.revenue) * 1000) / 10 : 0, perSession: Math.round(profit / row.count) };
    })
    .sort((a, b) => b.profit - a.profit);
}
