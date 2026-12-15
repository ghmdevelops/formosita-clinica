/** Fornecedores: contatos, compras de cada um e historico de precos pagos. Funcoes puras; valores em centavos. */
import { catalogKey } from "./catalog";
import { formatMoney } from "./format";
import type { Purchase, Supplier, SupplierPrice, WithId } from "./types";

/** Texto para a busca: nome, contato, o que fornece e cidade (sem acento e sem maiusculas). */
export const supplierSearchKey = (supplier: Supplier): string => catalogKey([supplier.name, supplier.contact, supplier.supplies, supplier.city, supplier.email].filter(Boolean).join(" "));

/** CPF ("000.000.000-00") ou CNPJ ("00.000.000/0000-00") a partir dos numeros; qualquer outro tamanho volta como esta. */
export function formatDocument(digits: string): string {
  const only = digits.replace(/\D/g, "");
  if (only.length === 14) return `${only.slice(0, 2)}.${only.slice(2, 5)}.${only.slice(5, 8)}/${only.slice(8, 12)}-${only.slice(12)}`;
  if (only.length === 11) return `${only.slice(0, 3)}.${only.slice(3, 6)}.${only.slice(6, 9)}-${only.slice(9)}`;
  return digits;
}

/** Compras recebidas ou aprovadas de um fornecedor, da mais nova para a mais antiga. */
export function purchasesOf(purchases: WithId<Purchase>[], supplierId: string): WithId<Purchase>[] {
  return purchases
    .filter((purchase) => purchase.supplierId === supplierId && (purchase.status === "recebida" || purchase.status === "aprovada"))
    .sort((a, b) => (b.receivedAt ?? b.createdAt) - (a.receivedAt ?? a.createdAt));
}

export interface SupplierTotals {
  /** Compras recebidas. */
  count: number;
  /** Soma das compras recebidas. */
  total: number;
  /** Quando chegou a ultima (milissegundos). */
  lastAt?: number;
}

export function supplierTotals(purchases: WithId<Purchase>[], supplierId: string): SupplierTotals {
  const received = purchasesOf(purchases, supplierId).filter((purchase) => purchase.status === "recebida");
  return { count: received.length, total: received.reduce((sum, purchase) => sum + purchase.total, 0), lastAt: received[0]?.receivedAt ?? received[0]?.createdAt };
}

export interface PriceRow {
  key: string;
  productId?: string;
  productName: string;
  /** Do mais antigo para o mais novo. */
  entries: WithId<SupplierPrice>[];
  last: WithId<SupplierPrice>;
  previous?: WithId<SupplierPrice>;
  /** Variacao do ultimo preco sobre o anterior, em %. Nulo quando so ha uma compra. */
  change: number | null;
  /** Preco por medida de uso (centavos): menor, maior e media das compras. */
  min: number;
  max: number;
  average: number;
}

const byTime = (a: SupplierPrice, b: SupplierPrice) => a.date.localeCompare(b.date) || a.at - b.at;

/** Agrupa os precos pagos por produto: ultimo, anterior, variacao, menor, maior e media. Os produtos mais recentes primeiro. */
export function priceHistory(prices: WithId<SupplierPrice>[]): PriceRow[] {
  const groups = new Map<string, WithId<SupplierPrice>[]>();
  for (const price of prices) {
    const key = price.productId ?? catalogKey(price.productName);
    groups.set(key, [...(groups.get(key) ?? []), price]);
  }
  return [...groups.entries()]
    .map(([key, list]): PriceRow => {
      const entries = [...list].sort(byTime);
      const last = entries[entries.length - 1];
      const previous = entries.length > 1 ? entries[entries.length - 2] : undefined;
      const costs = entries.map((entry) => entry.unitCost);
      return {
        key,
        productId: last.productId,
        productName: last.productName,
        entries,
        last,
        previous,
        change: previous && previous.unitCost > 0 ? Math.round(((last.unitCost - previous.unitCost) / previous.unitCost) * 1000) / 10 : null,
        min: Math.min(...costs),
        max: Math.max(...costs),
        average: costs.reduce((sum, cost) => sum + cost, 0) / costs.length,
      };
    })
    .sort((a, b) => byTime(b.last, a.last));
}

/** "R$ 380,00 por seringa" (se o produto tem embalagem) ou "R$ 6,50 por U". `unitCost` e por medida de uso. */
export function formatPrice(unitCost: number, packaging?: { unit?: string; packLabel?: string; packSize?: number }): string {
  if (packaging?.packLabel && packaging.packSize && packaging.packSize > 0) return `${formatMoney(Math.round(unitCost * packaging.packSize))} por ${packaging.packLabel}`;
  return `${formatMoney(Math.round(unitCost))}${packaging?.unit ? ` por ${packaging.unit}` : ""}`;
}

/** Pontos de um grafico de linha minimo (viewBox `width` x `height`): do mais antigo ao mais novo. Vazio com menos de 2 valores. */
export function sparklinePoints(values: number[], width = 72, height = 22, padding = 2): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  return values.map((value, index) => `${(padding + (index / (values.length - 1)) * (width - padding * 2)).toFixed(1)},${(height - padding - ((value - min) / span) * (height - padding * 2)).toFixed(1)}`).join(" ");
}
