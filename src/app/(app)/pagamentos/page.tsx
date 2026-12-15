"use client";

import { CreditCard, Plus, Receipt } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/auth-provider";
import { ReverseButton } from "@/components/finance/reverse-button";
import { CashDesk } from "@/components/payments/cash-desk";
import { PaymentForm } from "@/components/payments/payment-form";
import { ReceiptButton } from "@/components/payments/receipt-picker";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUnpaidAppointments } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { amountRemaining } from "@/lib/finance";
import { formatDate, formatInstallments, formatMoney, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, type Appointment, type Transaction, type WithId } from "@/lib/types";

export default function PaymentsPage() {
  const { base, uid, isAdmin } = useSession();
  const { unpaid, overdue, loading, today } = useUnpaidAppointments();
  const [target, setTarget] = useState<WithId<Appointment> | "manual" | null>(null);
  const [month] = useState(() => todayISO().slice(0, 7));

  // Gestao ve todos os recebimentos do mes; a recepcao ve os que ela mesma registrou (as regras do banco impoem isso).
  const received = useList<Transaction>(
    `${base}/transactions`,
    isAdmin ? { orderBy: "date", startAt: `${month}-01`, endAt: `${month}-31` } : { orderBy: "createdBy", equalTo: uid, limitToLast: 60 },
  );
  const receipts = received.data.filter((item) => item.type === "receita" && item.status === "pago").sort((a, b) => b.createdAt - a.createdAt);
  const receivedTotal = receipts.reduce((sum, item) => sum + item.amount, 0);
  const owed = unpaid.reduce((sum, item) => sum + amountRemaining(item), 0);
  const daysLate = (date: string) => Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);

  return (
    <>
      <PageHeader
        title="Pagamentos"
        description="Registre os pagamentos recebidos, sempre com a foto nítida do recibo. Atendimentos concluídos sem pagamento ficam em “A receber” e o administrador é alertado."
      >
        <Button onClick={() => setTarget("manual")}>
          <Plus /> Pagamento manual
        </Button>
      </PageHeader>

      {overdue.length > 0 && (
        <Alert variant="destructive">
          <CreditCard />
          <AlertTitle>Pagamentos em atraso</AlertTitle>
          <AlertDescription>
            {overdue.length} atendimento(s) concluído(s) em dias anteriores ainda sem pagamento registrado. Confira com a equipe e registre abaixo.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="receber">
        <TabsList className="h-auto! flex-wrap justify-start">
          <TabsTrigger value="receber">A receber{unpaid.length > 0 && ` (${unpaid.length})`}</TabsTrigger>
          <TabsTrigger value="recebidos">{isAdmin ? "Recebidos no mês" : "Recebidos por mim"}</TabsTrigger>
          <TabsTrigger value="caixa">Caixa do dia</TabsTrigger>
        </TabsList>

        <TabsContent value="caixa">
          <CashDesk received={received.data} />
        </TabsContent>

        <TabsContent value="receber" className="grid gap-3">
          {loading ? (
            <LoadingBlock />
          ) : unpaid.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="Nenhum pagamento em aberto"
              description="Todos os atendimentos concluídos nos últimos 90 dias estão com o pagamento registrado."
            />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {unpaid.length} atendimento(s) · <strong className="text-foreground">{formatMoney(owed)}</strong> a receber
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {unpaid.map((item) => {
                  const late = daysLate(item.date);
                  return (
                    <Card key={item.id} className={late > 0 ? "ring-destructive/40" : undefined}>
                      <CardHeader>
                        <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                          {item.clientName}
                          {late > 0 ? <Badge variant="destructive">Em atraso há {late} dia(s)</Badge> : <Badge variant="secondary">Hoje</Badge>}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="grid gap-1 text-sm">
                        <p>
                          {item.procedureName} · {formatDate(item.date)} às {item.start}
                        </p>
                        <p className="text-muted-foreground">Atendido por {item.professionalName}</p>
                        <p>
                          Falta receber <strong>{formatMoney(amountRemaining(item))}</strong>
                          {item.paidAmount ? <span className="text-muted-foreground"> (já pagou {formatMoney(item.paidAmount)})</span> : null}
                        </p>
                      </CardContent>
                      <CardFooter className="justify-end">
                        <Button size="sm" onClick={() => setTarget(item)}>
                          <Receipt /> Registrar pagamento
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="recebidos" className="grid gap-2">
          {received.loading ? (
            <LoadingBlock />
          ) : receipts.length === 0 ? (
            <EmptyState icon={Receipt} title="Nenhum recebimento ainda" description="Os pagamentos registrados aparecem aqui, com a foto do recibo." />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {receipts.length} recebimento(s) · <strong className="text-foreground">{formatMoney(receivedTotal)}</strong>
              </p>
              {receipts.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                  <span className="w-20 shrink-0 text-muted-foreground tabular-nums">{formatDate(item.date)}</span>
                  <span className="min-w-32 flex-1 break-words sm:min-w-0 sm:truncate">{item.description}</span>
                  {item.method && (
                    <Badge variant="secondary" className="max-w-full">
                      {PAYMENT_LABEL[item.method]}
                      {formatInstallments(item.installments, item.installmentValue) ? ` · ${formatInstallments(item.installments, item.installmentValue)}` : ""}
                    </Badge>
                  )}
                  <span className="font-semibold tabular-nums">{formatMoney(item.amount)}</span>
                  {item.receipt && <ReceiptButton transactionId={item.id} />}
                  {!isAdmin && <ReverseButton transaction={item} />}
                </div>
              ))}
            </>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{target === "manual" ? "Pagamento manual" : "Registrar pagamento"}</DialogTitle>
            <DialogDescription>
              {target === "manual"
                ? "Para valores recebidos sem atendimento na agenda (venda de produto, pagamento antecipado etc.)."
                : "Informe quanto foi recebido. Se for menos do que falta, o restante continua em aberto."}
            </DialogDescription>
          </DialogHeader>
          {target && <PaymentForm key={target === "manual" ? "manual" : target.id} appointment={target === "manual" ? undefined : target} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
