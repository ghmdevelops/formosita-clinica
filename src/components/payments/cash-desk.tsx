"use client";

import { Landmark, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Field, LoadingBlock, MoneyInput, SubmitButton } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useValue } from "@/hooks/use-realtime";
import { cashDayKey, closeCashDay, openCashDay } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, type CashDay, type PaymentMethod, type Transaction, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Caixa do dia: abre com o troco, mostra o recebido por forma de pagamento e fecha conferindo o dinheiro da gaveta. */
export function CashDesk({ received }: { received: WithId<Transaction>[] }) {
  const session = useSession();
  const [today] = useState(todayISO);
  const day = useValue<CashDay>(`${session.base}/cashDays/${cashDayKey(today, session.uid)}`);
  const [floatValue, setFloatValue] = useState(0);
  const [counted, setCounted] = useState(0);
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);

  const todays = received.filter((item) => item.type === "receita" && item.status === "pago" && item.date === today);
  const byMethod = (method: PaymentMethod) => todays.filter((item) => item.method === method).reduce((sum, item) => sum + item.amount, 0);
  const total = todays.reduce((sum, item) => sum + item.amount, 0);
  const cash = day.data?.openingFloat ?? 0;
  const expectedCash = cash + byMethod("dinheiro");

  async function run(action: () => Promise<void>, message: string) {
    setPending(true);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  if (day.loading) return <LoadingBlock />;
  const closed = !!day.data?.closedAt;
  const difference = (day.data?.countedCash ?? 0) - (day.data?.expectedCash ?? 0);

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-5" /> Caixa de hoje
        </CardTitle>
        <CardDescription>
          {session.isAdmin ? "Soma de todos os recebimentos de hoje." : "Soma dos pagamentos que você registrou hoje."} O fechamento confere o dinheiro da gaveta.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!day.data ? (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => openCashDay(session, today, floatValue), "Caixa aberto.");
            }}
          >
            <Field label="Troco inicial na gaveta" hint="Dinheiro que já estava no caixa ao abrir (pode ser R$ 0,00).">
              {(id) => <MoneyInput id={id} value={floatValue} onChange={setFloatValue} />}
            </Field>
            <SubmitButton pending={pending} className="justify-self-start">
              <LockOpen /> Abrir caixa
            </SubmitButton>
          </form>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Aberto por {day.data.openedByName} em {formatDateTime(day.data.openedAt)} com troco de {formatMoney(cash)}.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((method) => (
                <div key={method} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                  <span>{PAYMENT_LABEL[method]}</span>
                  <span className="font-semibold tabular-nums">{formatMoney(byMethod(method))}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <span>Total recebido hoje</span>
              <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <span>Dinheiro esperado na gaveta (troco + dinheiro recebido)</span>
              <span className="font-semibold tabular-nums">{formatMoney(closed ? (day.data.expectedCash ?? 0) : expectedCash)}</span>
            </div>

            {closed ? (
              <div className="grid gap-1 rounded-lg border p-3 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <Lock className="size-4" /> Caixa fechado por {day.data.closedByName} em {formatDateTime(day.data.closedAt ?? 0)}
                </p>
                <p>Contado: {formatMoney(day.data.countedCash ?? 0)}</p>
                <p className={cn("font-semibold", difference === 0 ? "text-success" : "text-destructive")}>
                  {difference === 0 ? "Caixa conferido: sem diferença." : `${difference > 0 ? "Sobra" : "Falta"} de ${formatMoney(Math.abs(difference))}.`}
                </p>
                {day.data.notes && <p className="text-muted-foreground">Observação: {day.data.notes}</p>}
              </div>
            ) : (
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(() => closeCashDay(session, today, { expectedCash, countedCash: counted, notes }), "Caixa fechado.");
                }}
              >
                <Field label="Dinheiro contado na gaveta">{(id) => <MoneyInput id={id} value={counted} onChange={setCounted} />}</Field>
                <Field label="Observação (opcional)">{(id) => <Input id={id} maxLength={200} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field>
                <SubmitButton pending={pending} className="justify-self-start">
                  <Lock /> Fechar caixa
                </SubmitButton>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
