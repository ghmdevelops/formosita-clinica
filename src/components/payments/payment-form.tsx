"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { CardInstallments } from "@/components/payments/card-installments";
import { ReceiptPicker } from "@/components/payments/receipt-picker";
import { Field, MoneyInput, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { registerPayment } from "@/lib/actions";
import { amountRemaining, installmentsError, type Installments } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, type Appointment, type PaymentMethod, type WithId } from "@/lib/types";

/**
 * Pagamento de um atendimento concluido (informe `appointment`) ou pagamento avulso (sem `appointment`).
 * A foto nitida do recibo, com o valor, e obrigatoria: sem ela o pagamento nao e registrado.
 */
export function PaymentForm({ appointment, onDone }: { appointment?: WithId<Appointment>; onDone: () => void }) {
  const session = useSession();
  const remaining = appointment ? amountRemaining(appointment) : 0;
  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [installments, setInstallments] = useState<Installments | null>(null);
  const [date, setDate] = useState(todayISO);
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (amount <= 0) return void toast.error("Informe o valor recebido.");
    if (appointment && amount > remaining) return void toast.error(`O valor é maior que o que falta receber (${formatMoney(remaining)}).`);
    if (!appointment && !description.trim()) return void toast.error("Descreva o pagamento (ex.: venda de produto, nome do cliente).");
    const installmentProblem = method === "credito" ? installmentsError(amount, installments) : null;
    if (installmentProblem) return void toast.error(installmentProblem);
    if (!receipt) return void toast.error("Tire a foto do recibo: ela é obrigatória e precisa estar nítida, com o valor visível.");
    setPending(true);
    try {
      await registerPayment(session, { amount, method, installments: method === "credito" ? installments : null, date, description, receipt, appointment });
      toast.success(appointment && amount < remaining ? "Pagamento parcial registrado. O restante continua em aberto." : "Pagamento registrado no financeiro.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {appointment && (
        <div className="rounded-lg border bg-muted/40 p-3 text-sm">
          <p className="font-medium">
            {appointment.clientName} · {appointment.procedureName}
          </p>
          <p className="text-muted-foreground">
            Atendido em {formatDate(appointment.date)} com {appointment.professionalName}. Falta receber <strong>{formatMoney(remaining)}</strong>
            {appointment.deposit && appointment.depositPaid ? ` (o sinal de ${formatMoney(appointment.deposit)} já foi descontado)` : ""}.
          </p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor recebido">{(id) => <MoneyInput id={id} value={amount} onChange={setAmount} required />}</Field>
        <Field label="Forma de pagamento">
          {(id) => (
            <Select
              value={method}
              onValueChange={(value) => {
                setMethod(value as PaymentMethod);
                // Parcelamento so existe no credito; ao trocar de forma, volta a "a vista".
                if (value !== "credito") setInstallments(null);
              }}
            >
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PAYMENT_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {method === "credito" && <CardInstallments amount={amount} value={installments} onChange={setInstallments} />}
      <Field label="Data do recebimento">
        {(id) => <Input id={id} type="date" max={todayISO()} required value={date} onChange={(event) => setDate(event.target.value)} />}
      </Field>
      <Field label={appointment ? "Observação (opcional)" : "Descrição"}>
        {(id) => (
          <Input
            id={id}
            maxLength={120}
            placeholder={appointment ? "Ex.: pago metade no Pix" : "Ex.: venda de protetor solar — Maria"}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        )}
      </Field>
      <ReceiptPicker value={receipt} onChange={setReceipt} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Registrar pagamento</SubmitButton>
      </DialogFooter>
    </form>
  );
}
