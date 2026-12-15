"use client";

import { AlertTriangle, Minus, Plus, Trash2 } from "lucide-react";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatQty } from "@/lib/units";
import { overStandardItems, parseQuantity, QTY_EPSILON, round3, usedFromDraft, type UsageDraft } from "@/lib/stock-control";
import type { Product, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const decimal = (value: number) => String(value).replace(".", ",");

/** Unidades que se usam fracionadas (meia seringa, 1,5 ml...): o passo dos botoes e 0,5; as demais andam de 1 em 1. */
const FRACTIONAL_UNIT = /^(ml|cc|seringas?|ampolas?|frascos?|tubos?|doses?|g|mg|l|u|ui)$/i;
/** Consumo grande (ex.: 50 U de toxina): os botoes andam de 5 em 5; senao, 0,5 nas medidas fracionadas e 1 nas demais. */
const stepFor = (unit: string, expected: number) => (expected >= 20 ? 5 : FRACTIONAL_UNIT.test(unit.trim()) ? 0.5 : 1);
const offsetsFor = (step: number) => (step === 5 ? [0, 5, 10, 20] : step === 0.5 ? [0, 0.5, 1, 2] : [0, 1, 2, 3]);

/**
 * Produtos usados no atendimento, na hora de concluir. Vem preenchido com o consumo padrao do procedimento; quem usou diferente
 * ajusta. Acima do padrao (ou produto fora da ficha) a pessoa explica e a gestao confere depois.
 */
export function UsageEditor({
  standard,
  products,
  draft,
  onChange,
  isManager,
  planning = false,
}: {
  standard: Record<string, number>;
  products: WithId<Product>[];
  draft: UsageDraft;
  onChange: (draft: UsageDraft) => void;
  isManager: boolean;
  /** Ao agendar (ainda nao usou): os textos falam do que vai ser usado, nao do que foi. */
  planning?: boolean;
}) {
  const byId = new Map(products.map((product) => [product.id, product]));
  const used = usedFromDraft(draft);
  const over = new Map(overStandardItems(standard, used).map((item) => [item.productId, item]));
  const standardEntries = Object.entries(standard).filter(([productId]) => byId.has(productId));
  const taken = new Set([...Object.keys(standard), ...draft.extras.map((extra) => extra.productId)]);
  const explain = (productId: string, text: string) => onChange({ ...draft, justifications: { ...draft.justifications, [productId]: text } });
  const setQuantity = (productId: string, text: string) => onChange({ ...draft, quantities: { ...draft.quantities, [productId]: text } });
  const bump = (productId: string, delta: number) => {
    const current = parseQuantity(draft.quantities[productId] ?? "");
    setQuantity(productId, decimal(Math.max(0, round3((Number.isFinite(current) ? current : 0) + delta))));
  };

  const justification = (productId: string) => (
    <Input
      aria-label="Explique o uso acima do padrão"
      className="mt-1"
      maxLength={300}
      placeholder={isManager ? "Explicação (opcional)" : planning ? "Explique por que vai usar mais (obrigatório)" : "Explique por que usou mais (obrigatório)"}
      value={draft.justifications[productId] ?? ""}
      onChange={(event) => explain(productId, event.target.value)}
    />
  );

  return (
    <div className="grid gap-2 text-sm">
      <p className="font-medium">
        {planning ? "Produtos previstos para este atendimento" : "Produtos usados (baixa no estoque)"}
        <Hint>
          Já vem o consumo padrão do procedimento. Se usou diferente, ajuste a quantidade. Usar mais do que o padrão (ou outro produto) exige explicação e fica para a gestão conferir; o que for
          retirado sem autorização pode ser cobrado no salário.
        </Hint>
      </p>
      {standardEntries.length === 0 && draft.extras.length === 0 && <p className="text-muted-foreground">Este procedimento não tem consumo padrão. Se usou algum produto, adicione abaixo.</p>}
      <ul className="grid gap-2">
        {standardEntries.map(([productId, expected]) => {
          const product = byId.get(productId)!;
          const quantity = parseQuantity(draft.quantities[productId] ?? "");
          const excess = over.get(productId);
          const missing = Number.isFinite(quantity) && product.quantity < quantity;
          const blank = (draft.quantities[productId] ?? "").trim() === "";
          const step = stepFor(product.unit, expected);
          return (
            <li key={productId} className={cn("rounded-lg border p-2", excess && "border-warning/50 bg-warning/10")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">{product.name}</span>
                <div className="flex items-center gap-1.5">
                  <Button type="button" variant="outline" size="icon-sm" aria-label={`Diminuir ${decimal(step)} ${product.unit} de ${product.name}`} onClick={() => bump(productId, -step)}>
                    <Minus />
                  </Button>
                  <Input
                    inputMode="decimal"
                    aria-label={`Quantidade usada de ${product.name}`}
                    className="w-20 text-right"
                    value={draft.quantities[productId] ?? ""}
                    onChange={(event) => setQuantity(productId, event.target.value)}
                  />
                  <Button type="button" variant="outline" size="icon-sm" aria-label={`Aumentar ${decimal(step)} ${product.unit} de ${product.name}`} onClick={() => bump(productId, step)}>
                    <Plus />
                  </Button>
                  <span className="min-w-14 text-xs whitespace-nowrap text-muted-foreground">{product.unit}</span>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Usar:</span>
                {offsetsFor(step).map((extra) => {
                  const value = round3(expected + extra);
                  const selected = Number.isFinite(quantity) && Math.abs(quantity - value) < QTY_EPSILON;
                  return (
                    <Button key={value} type="button" size="xs" variant={selected ? "default" : "outline"} aria-pressed={selected} onClick={() => setQuantity(productId, decimal(value))}>
                      {value === expected ? `padrão (${decimal(value)})` : formatQty(value, product.unit)}
                    </Button>
                  );
                })}
              </div>
              <p className={cn("mt-1 text-xs text-muted-foreground", missing && "font-medium text-destructive")}>
                padrão {formatQty(expected, product.unit)} · em estoque: {formatQty(product.quantity, product.unit)}
                {blank && " · em branco = não usou"}
                {missing && (
                  <>
                    {" "}
                    <AlertTriangle className="inline size-3.5" /> falta
                  </>
                )}
                {excess && ` · +${formatQty(excess.excess, product.unit)} acima do padrão`}
              </p>
              {excess && justification(productId)}
            </li>
          );
        })}
        {draft.extras.map((extra, index) => {
          const product = byId.get(extra.productId);
          const quantity = parseQuantity(extra.quantity);
          return (
            <li key={index} className="rounded-lg border border-warning/50 bg-warning/10 p-2">
              <div className="grid grid-cols-[1fr_5rem_auto] items-center gap-2">
                <Select value={extra.productId} onValueChange={(value) => onChange({ ...draft, extras: draft.extras.map((item, at) => (at === index ? { ...item, productId: value } : item)) })}>
                  <SelectTrigger className="w-full" aria-label="Produto extra">
                    <SelectValue placeholder="Outro produto" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((item) => (
                      <SelectItem key={item.id} value={item.id} disabled={taken.has(item.id) && item.id !== extra.productId}>
                        {item.name} ({item.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  inputMode="decimal"
                  aria-label="Quantidade usada do produto extra"
                  className="text-right"
                  placeholder={product?.unit ?? "qtd"}
                  value={extra.quantity}
                  onChange={(event) => onChange({ ...draft, extras: draft.extras.map((item, at) => (at === index ? { ...item, quantity: event.target.value } : item)) })}
                />
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remover produto extra" onClick={() => onChange({ ...draft, extras: draft.extras.filter((_, at) => at !== index) })}>
                  <Trash2 />
                </Button>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Fora do padrão deste procedimento{product && Number.isFinite(quantity) && product.quantity < quantity ? " · estoque insuficiente" : ""}.</p>
              {extra.productId && quantity > QTY_EPSILON && justification(extra.productId)}
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => onChange({ ...draft, extras: [...draft.extras, { productId: "", quantity: "" }] })}>
        <Plus /> {planning ? "Vou usar outro produto" : "Usei outro produto"}
      </Button>
    </div>
  );
}
