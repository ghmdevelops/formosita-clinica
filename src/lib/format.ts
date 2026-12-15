import { addMonths, format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatMoney(cents: number): string {
  return brl.format(cents / 100);
}

/** "1.234,56" | "1234.56" | "R$ 12" -> centavos. Retorna 0 para entrada invalida. */
export function parseMoney(input: string): number {
  const cleaned = input.replace(/[^\d,.-]/g, "");
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
}

export function toISODate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function nowTime(): string {
  return format(new Date(), "HH:mm");
}

export function formatDate(iso: string, pattern = "dd/MM/yyyy"): string {
  return format(parseISO(iso), pattern, { locale: ptBR });
}

export function formatDateLong(iso: string): string {
  return format(parseISO(iso), "EEEE, d 'de' MMMM", { locale: ptBR });
}

export function formatDateTime(timestamp: number): string {
  return format(timestamp, "dd/MM/yyyy HH:mm", { locale: ptBR });
}

export function monthLabel(month: string, pattern = "MMMM 'de' yyyy"): string {
  return format(parseISO(`${month}-01`), pattern, { locale: ptBR });
}

/** Intervalo [inicio, fim] em "yyyy-MM-dd" cobrindo `count` meses terminando em `month` ("yyyy-MM"). */
export function monthRange(month: string, count = 1): { start: string; end: string; months: string[] } {
  const last = parseISO(`${month}-01`);
  const months = Array.from({ length: count }, (_, i) => format(addMonths(last, i - count + 1), "yyyy-MM"));
  return { start: `${months[0]}-01`, end: `${month}-31`, months };
}

export function shiftMonth(month: string, delta: number): string {
  return format(addMonths(parseISO(`${month}-01`), delta), "yyyy-MM");
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** "3x de R$ 60,00" quando houve parcelamento no cartao; null quando foi a vista. */
export function formatInstallments(count?: number, value?: number): string | null {
  return count && count > 1 && value ? `${count}x de ${formatMoney(value)}` : null;
}

/** Baixa um objeto como arquivo .json (copia de dados, backup). So no navegador. */
export function downloadJson(filename: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Baixa um texto como arquivo (ex.: calendario .ics). */
export function downloadFile(filename: string, mime: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Mascara de telefone brasileiro enquanto digita: "(11) 98183-5197" ou "(11) 3456-7890". Numeros com "+" ficam como estao. */
export function formatPhone(value: string): string {
  const raw = value.trim();
  if (raw.startsWith("+")) return raw;
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 11 && digits.startsWith("55")) digits = digits.slice(2);
  digits = digits.slice(0, 11);
  if (digits.length === 0) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}
