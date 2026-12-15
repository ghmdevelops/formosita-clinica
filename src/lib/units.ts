/**
 * Medidas e embalagens do estoque. O produto e contado na MEDIDA DE USO (ml, g, un, par...), que e como ele e gasto no
 * atendimento, e pode vir numa EMBALAGEM (vidro de 10 ml, pote de 250 g, seringa de 1 ml). O saldo fica sempre na medida de uso;
 * a embalagem serve para cadastrar, dar entrada e ler o saldo ("40 ml = 4 vidros de 10 ml"). Funcoes puras.
 */
import type { Product } from "./types";

/** Medidas de uso mais comuns (a ficha tambem aceita digitar outra). */
export const USE_UNITS: { value: string; label: string }[] = [
  { value: "ml", label: "ml (mililitro)" },
  { value: "g", label: "g (grama)" },
  { value: "un", label: "un (unidade)" },
  { value: "par", label: "par" },
  { value: "U", label: "U (unidades, ex.: toxina)" },
  { value: "dose", label: "dose" },
  { value: "folha", label: "folha" },
  { value: "m", label: "m (metro)" },
  { value: "litro", label: "litro" },
  { value: "kg", label: "kg (quilo)" },
];

/** Embalagens mais comuns (a ficha tambem aceita digitar outra). */
export const PACK_LABELS = ["frasco", "vidro", "pote", "seringa", "ampola", "tubo", "bisnaga", "caixa", "pacote", "galão", "rolo", "kit", "sachê", "lata"];

const round3 = (value: number) => Math.round(value * 1000) / 1000;
const decimal = (value: number) => String(round3(value)).replace(".", ",");

/** Abreviacoes nao vao para o plural ("10 ml", "3 un"). */
const INVARIANT = new Set(["ml", "l", "g", "kg", "mg", "un", "u", "ui", "cx", "pct", "m", "cm", "mm"]);

/** Medida ou embalagem no plural quando a quantidade pede (acima de 1 ou zero): "4 seringas", "1,5 frascos", "0,5 seringa", "10 ml". */
export function pluralUnit(unit: string, quantity: number): string {
  const text = unit.trim();
  const singular = Math.abs(quantity) > 0 && Math.abs(quantity) <= 1;
  if (!text || singular || INVARIANT.has(text.toLowerCase())) return text;
  const [first, ...rest] = text.split(" ");
  const lower = first.toLowerCase();
  let plural = `${first}s`;
  if (lower.endsWith("ão")) plural = `${first.slice(0, -2)}ões`;
  else if (lower.endsWith("r") || lower.endsWith("z")) plural = `${first}es`;
  else if (lower.endsWith("m")) plural = `${first.slice(0, -1)}ns`;
  else if (lower.endsWith("l")) plural = `${first.slice(0, -1)}is`;
  else if (lower.endsWith("s") || lower.endsWith("x")) plural = first;
  return [plural, ...rest].join(" ");
}

/** Quantidade com a medida: "4 seringas", "1,5 ml". */
export const formatQty = (quantity: number, unit: string): string => `${decimal(quantity)} ${pluralUnit(unit, quantity)}`;

export type Packed = Pick<Product, "unit" | "packLabel" | "packSize">;

/** O produto tem embalagem definida (nome e quanto vem em cada uma)? */
export function hasPack(product: Packed): product is Packed & { packLabel: string; packSize: number } {
  return !!product.packLabel?.trim() && (product.packSize ?? 0) > 0;
}

/** "vidro de 10 ml" (null se o produto nao tem embalagem). */
export function packName(product: Packed): string | null {
  return hasPack(product) ? `${product.packLabel.trim()} de ${decimal(product.packSize)} ${product.unit}` : null;
}

/** Embalagens -> medida de uso (4 vidros de 10 ml = 40 ml). Sem embalagem, devolve o proprio numero. */
export const fromPacks = (packs: number, product: Packed): number => round3(packs * (hasPack(product) ? product.packSize : 1));

/** Medida de uso -> embalagens (40 ml = 4 vidros de 10 ml). Sem embalagem, devolve o proprio numero. */
export const toPacks = (quantity: number, product: Packed): number => round3(quantity / (hasPack(product) ? product.packSize : 1));

/** Saldo lido em embalagens: "4 vidros de 10 ml", "3 vidros de 10 ml + 5 ml". null se o produto nao tem embalagem. */
export function packsText(quantity: number, product: Packed): string | null {
  if (!hasPack(product)) return null;
  const label = product.packLabel.trim();
  const each = `de ${decimal(product.packSize)} ${product.unit}`;
  if (quantity <= 0) return `0 ${pluralUnit(label, 0)} ${each}`;
  const whole = Math.floor(quantity / product.packSize + 1e-9);
  const rest = round3(quantity - whole * product.packSize);
  if (rest < 0.001) return `${whole} ${pluralUnit(label, whole)} ${each}`;
  if (whole === 0) return `menos de 1 ${label} ${each}`;
  return `${whole} ${pluralUnit(label, whole)} ${each} + ${decimal(rest)} ${product.unit}`;
}

/** Custo por embalagem em centavos (o cadastro guarda o custo por medida de uso). */
export const packCost = (product: Packed & Pick<Product, "cost">): number => Math.round(product.cost * (hasPack(product) ? product.packSize : 1));
