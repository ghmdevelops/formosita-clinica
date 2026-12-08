"use client";

import { MoneyInput } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { installmentsError, MAX_INSTALLMENTS, suggestedInstallment, type Installments } from "@/lib/finance";
import { formatMoney } from "@/lib/format";

/**
 * Cartao de credito: foi a vista ou parcelado? Se parcelado, em quantas vezes e qual o valor de cada parcela
 * (a parcela pode ser editada, por exemplo quando a maquininha cobra juros). `value = null` significa a vista.
 */
export function CardInstallments({
  amount,
  value,
  onChange,
}: {
  /** Valor recebido no cartao, em centavos. */
  amount: number;
  value: Installments | null;
  onChange: (value: Installments | null) => void;
}) {
  const error = installmentsError(amount, value);
  const total = value ? value.count * value.value : 0;

  return (
    <div className="grid gap-3 rounded-lg border bg-muted/40 p-3">
      <div className="grid gap-1.5">
        <p className="text-sm font-medium">O cartão foi parcelado?</p>
        <div className="flex gap-2" role="group" aria-label="Forma de cobrança no cartão de crédito">
          <Button type="button" size="sm" variant={value ? "outline" : "default"} aria-pressed={!value} onClick={() => onChange(null)}>
            À vista
          </Button>
          <Button
            type="button"
            size="sm"
            variant={value ? "default" : "outline"}
            aria-pressed={!!value}
            onClick={() => onChange(value ?? { count: 2, value: suggestedInstallment(amount, 2) })}
          >
            Parcelado
          </Button>
        </div>
      </div>

      {value && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="installment-count">Em quantas vezes?</Label>
              <Select value={String(value.count)} onValueChange={(count) => onChange({ count: Number(count), value: suggestedInstallment(amount, Number(count)) })}>
                <SelectTrigger id="installment-count" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, index) => index + 2).map((count) => (
                    <SelectItem key={count} value={String(count)}>
                      {count}x de {formatMoney(suggestedInstallment(amount, count))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="installment-value">Valor de cada parcela</Label>
              <MoneyInput key={value.count} id="installment-value" value={value.value} onChange={(cents) => onChange({ count: value.count, value: cents })} required />
            </div>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {value.count}x de {formatMoney(value.value)} = {formatMoney(total)}
              {total > amount ? ` (${formatMoney(total - amount)} acima do valor recebido: juros ou taxas do cartão)` : ""}
            </p>
          )}
        </>
      )}
    </div>
  );
}
