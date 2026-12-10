"use client";

import { CalendarClock, CreditCard } from "lucide-react";
import { useSession } from "@/components/auth-provider";
import { useMemo } from "react";
import { LoadingBlock } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useFinanceData } from "@/hooks/use-finance";
import { DEFAULT_CREDIT_DAYS, DEFAULT_DEBIT_DAYS, projectCashFlow } from "@/lib/finance";
import { formatMoney, monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Fluxo de caixa projetado: parcelas do cartao que ainda vao cair + contas a receber - contas a pagar, mes a mes. */
export function CashFlowProjection() {
  const finance = useFinanceData();
  const { clinic } = useSession();
  const debitDays = clinic.cardDebitDays ?? DEFAULT_DEBIT_DAYS;
  const creditDays = clinic.cardCreditDays ?? DEFAULT_CREDIT_DAYS;
  const rows = useMemo(
    () => projectCashFlow(finance.transactions, finance.unpaid, finance.today, 6, { debitDays, creditDays }),
    [finance.transactions, finance.unpaid, finance.today, debitDays, creditDays],
  );
  const hasFees = Object.values(clinic.cardFees ?? {}).some((value) => (value ?? 0) > 0);
  if (finance.loading) return <LoadingBlock />;
  const peak = Math.max(...rows.flatMap((row) => [row.cardIn + row.receivable, row.payable]), 1);
  const cardTotal = rows.reduce((sum, row) => sum + row.cardIn, 0);

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="size-5" /> A cair da maquininha
          </CardTitle>
          <CardDescription>
            Cada parcela do crédito cai a cada {creditDays} dia(s) e o débito em D+{debitDays}; pix e dinheiro já entraram no caixa.{" "}
            {hasFees ? "Valores líquidos, já sem a taxa da maquininha." : "Sem taxas cadastradas: valores brutos (informe as taxas em Configurações)."} Prazos e taxas
            ficam em Configurações.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(cardTotal)}</p>
          <p className="text-sm text-muted-foreground">previstos nos próximos 6 meses</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="size-5" /> Projeção dos próximos meses
          </CardTitle>
          <CardDescription>Entradas previstas (cartão + a receber) contra saídas previstas (contas a pagar pendentes).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {rows.map((row) => (
            <div key={row.month} className="grid gap-1.5 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium first-letter:uppercase">{monthLabel(row.month)}</span>
                <span className={cn("font-semibold tabular-nums", row.net < 0 ? "text-destructive" : "text-success")}>
                  Saldo previsto {formatMoney(row.net)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-success" style={{ width: `${((row.cardIn + row.receivable) / peak) * 100}%` }} />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-destructive" style={{ width: `${(row.payable / peak) * 100}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                Cartão {formatMoney(row.cardIn)} · A receber {formatMoney(row.receivable)} · A pagar {formatMoney(row.payable)}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
