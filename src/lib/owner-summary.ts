/**
 * Resumo do mes para o dono: faturamento, atendimentos, ticket medio, faltas e estoque baixo. Funcoes puras (servem a tela do
 * Financeiro, ao e-mail mensal automatico e ao texto do WhatsApp). Valores em centavos.
 */
import { pctChange, summarize, topProcedures, type ProcedureRank } from "./finance";
import { formatMoney, monthLabel, shiftMonth } from "./format";
import type { Appointment, Product, Transaction } from "./types";

export interface LowStockItem {
  name: string;
  quantity: number;
  minQuantity: number;
  unit: string;
}

export interface MonthlySummary {
  /** "yyyy-MM" */
  month: string;
  clinicName: string;
  /** Receitas recebidas no mes, a mesma conta do Financeiro. */
  revenue: number;
  previousRevenue: number;
  /** Variacao do faturamento sobre o mes anterior, em %. Nulo quando o mes anterior nao teve receita. */
  revenueChange: number | null;
  expense: number;
  /** Receitas - despesas - taxas de cartao. */
  profit: number;
  /** Atendimentos concluidos. */
  completed: number;
  noShows: number;
  /** Faltas sobre (concluidos + faltas), em %. Nulo sem atendimentos. */
  noShowRate: number | null;
  cancelled: number;
  /** Valor medio dos atendimentos pagos no dia (sem sessoes de pacote e retornos, que nao cobram na hora). */
  averageTicket: number;
  topProcedures: ProcedureRank[];
  lowStockCount: number;
  /** Os que estao mais perto de acabar, no maximo 8. */
  lowStock: LowStockItem[];
}

export interface SummaryInput {
  month: string;
  clinicName: string;
  /** Lancamentos do mes (por data) e do mes anterior. */
  transactions: Transaction[];
  previousTransactions: Transaction[];
  /** Atendimentos do mes (por data). */
  appointments: Appointment[];
  products: Pick<Product, "name" | "quantity" | "minQuantity" | "unit">[];
}

export function buildMonthlySummary(input: SummaryInput): MonthlySummary {
  const inMonth = (list: Transaction[], month: string) => list.filter((item) => item.date.startsWith(month));
  const current = summarize(inMonth(input.transactions, input.month));
  const previous = summarize(inMonth(input.previousTransactions, shiftMonth(input.month, -1)));

  const appointments = input.appointments.filter((item) => item.date.startsWith(input.month));
  const done = appointments.filter((item) => item.status === "concluido");
  const noShows = appointments.filter((item) => item.status === "faltou").length;
  const billable = done.filter((item) => !item.packageId && !item.returnId);
  const billed = billable.reduce((sum, item) => sum + Math.max(0, item.price - (item.discount ?? 0)), 0);

  const low = input.products
    .filter((product) => product.quantity <= product.minQuantity || product.quantity <= 0)
    .map((product) => ({ name: product.name, quantity: product.quantity, minQuantity: product.minQuantity, unit: product.unit }))
    .sort((a, b) => a.quantity / (a.minQuantity || 1) - b.quantity / (b.minQuantity || 1) || a.name.localeCompare(b.name, "pt-BR"));

  return {
    month: input.month,
    clinicName: input.clinicName,
    revenue: current.income,
    previousRevenue: previous.income,
    revenueChange: pctChange(current.income, previous.income),
    expense: current.expense,
    profit: current.profit,
    completed: done.length,
    noShows,
    noShowRate: done.length + noShows > 0 ? Math.round((noShows / (done.length + noShows)) * 1000) / 10 : null,
    cancelled: appointments.filter((item) => item.status === "cancelado").length,
    averageTicket: billable.length > 0 ? Math.round(billed / billable.length) : 0,
    topProcedures: topProcedures(done, 3),
    lowStockCount: low.length,
    lowStock: low.slice(0, 8),
  };
}

/** "a@x.com, b@y.com" -> lista de e-mails validos (sem repetidos), no maximo 5. */
export function parseEmails(text: string | undefined | null): string[] {
  const list = (text ?? "")
    .split(/[,;\s]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^\S+@\S+\.\S+$/.test(item));
  return [...new Set(list)].slice(0, 5);
}

/** Enderecos digitados que nao parecem e-mail (para avisar antes de salvar). */
export function invalidEmails(text: string): string[] {
  return text
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter((item) => item && !/^\S+@\S+\.\S+$/.test(item));
}

const percent = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const monthName = (month: string) => monthLabel(month);

export function summarySubject(summary: MonthlySummary): string {
  return `Resumo de ${monthName(summary.month)}: faturamento de ${formatMoney(summary.revenue)}`;
}

/** Texto do resumo. `bold`: negrito do WhatsApp (*assim*); sem ele, texto simples (e-mail, copiar). */
export function summaryText(summary: MonthlySummary, options: { bold?: boolean } = {}): string {
  const b = (text: string) => (options.bold ? `*${text}*` : text);
  const lines: string[] = [b(`Resumo de ${monthName(summary.month)} - ${summary.clinicName}`), ""];
  lines.push(`${b("Faturamento")}: ${formatMoney(summary.revenue)}${summary.revenueChange !== null ? ` (${signed(summary.revenueChange)} sobre o mês anterior)` : ""}`);
  lines.push(`${b("Despesas")}: ${formatMoney(summary.expense)} · ${b("Resultado")}: ${formatMoney(summary.profit)}`);
  lines.push(`${b("Atendimentos concluídos")}: ${summary.completed}`);
  lines.push(`${b("Ticket médio")}: ${summary.averageTicket > 0 ? formatMoney(summary.averageTicket) : "—"}`);
  lines.push(`${b("Faltas")}: ${summary.noShows}${summary.noShowRate !== null ? ` (${percent(summary.noShowRate)})` : ""}${summary.cancelled > 0 ? ` · ${summary.cancelled} cancelado(s)` : ""}`);
  if (summary.topProcedures.length > 0) lines.push(`${b("Mais feitos")}: ${summary.topProcedures.map((item) => `${item.name} (${item.count})`).join(", ")}`);
  lines.push(
    summary.lowStockCount > 0
      ? `${b(`Estoque baixo (${summary.lowStockCount})`)}: ${summary.lowStock.map((item) => item.name).join(", ")}${summary.lowStockCount > summary.lowStock.length ? "..." : ""}`
      : `${b("Estoque")}: nada abaixo do mínimo.`,
  );
  return lines.join("\n");
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** E-mail do resumo em HTML simples (estilos na propria tag, como os programas de e-mail exigem), nas cores verde e creme da marca. */
export function summaryHtml(summary: MonthlySummary): string {
  const tile = (label: string, value: string, hint?: string) =>
    `<td style="width:50%;padding:6px"><div style="background:#fff;border:1px solid #dedccf;border-radius:12px;padding:12px 14px"><div style="font-size:12px;color:#4e5c51">${esc(label)}</div><div style="font-size:22px;font-weight:600;color:#1f3a2c;margin-top:2px">${esc(value)}</div>${hint ? `<div style="font-size:12px;color:#4e5c51;margin-top:2px">${esc(hint)}</div>` : ""}</div></td>`;
  const change = summary.revenueChange === null ? undefined : `${signed(summary.revenueChange)} sobre o mês anterior`;
  const low =
    summary.lowStockCount > 0
      ? `<ul style="margin:6px 0 0;padding-left:18px;color:#1f3a2c;font-size:14px">${summary.lowStock.map((item) => `<li>${esc(item.name)}: ${item.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${esc(item.unit)} (mínimo ${item.minQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 3 })})</li>`).join("")}</ul>${summary.lowStockCount > summary.lowStock.length ? `<p style="margin:4px 0 0;font-size:13px;color:#4e5c51">e mais ${summary.lowStockCount - summary.lowStock.length}.</p>` : ""}`
      : `<p style="margin:6px 0 0;font-size:14px;color:#1f3a2c">Nada abaixo do mínimo.</p>`;
  const top =
    summary.topProcedures.length > 0
      ? `<p style="margin:14px 0 0;font-size:14px;color:#1f3a2c"><strong>Mais feitos:</strong> ${summary.topProcedures.map((item) => `${esc(item.name)} (${item.count})`).join(", ")}</p>`
      : "";
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f9f6ec;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="background:#265c40;border-radius:16px 16px 0 0;padding:22px 24px;color:#fdfaf1"><div style="font-size:13px;letter-spacing:.14em;text-transform:uppercase;opacity:.8">${esc(summary.clinicName)}</div><div style="font-size:24px;font-weight:600;margin-top:4px">Resumo de ${esc(monthName(summary.month))}</div></td></tr>
<tr><td style="background:#fefdf8;border:1px solid #dedccf;border-top:0;border-radius:0 0 16px 16px;padding:14px 12px 22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>${tile("Faturamento", formatMoney(summary.revenue), change)}${tile("Resultado", formatMoney(summary.profit), `Despesas: ${formatMoney(summary.expense)}`)}</tr>
<tr>${tile("Atendimentos concluídos", String(summary.completed))}${tile("Ticket médio", summary.averageTicket > 0 ? formatMoney(summary.averageTicket) : "—")}</tr>
<tr>${tile("Faltas", String(summary.noShows), summary.noShowRate !== null ? `${percent(summary.noShowRate)} dos agendados${summary.cancelled > 0 ? ` · ${summary.cancelled} cancelado(s)` : ""}` : undefined)}${tile("Estoque baixo", String(summary.lowStockCount))}</tr>
</table>
<div style="padding:0 18px">${top}<p style="margin:14px 0 0;font-size:14px;color:#1f3a2c"><strong>Estoque para repor</strong></p>${low}</div>
</td></tr>
<tr><td style="padding:14px 6px;font-size:12px;color:#4e5c51;text-align:center">Resumo automático do sistema. Para mudar quem recebe, abra Configurações.</td></tr>
</table></td></tr></table></body></html>`;
}
