"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ApprovalNotice, ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { useSession } from "@/components/auth-provider";
import { Field, MoneyInput, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApprovals } from "@/hooks/use-approvals";
import { useSalaryDiscounts } from "@/hooks/use-clinic";
import { billTitle, payBill } from "@/lib/actions";
import type { BillOccurrence } from "@/lib/bills";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney, monthLabel, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, type PaymentMethod } from "@/lib/types";

/**
 * Marcar uma conta como paga (a despesa entra no Financeiro). Serve para qualquer conta e para o salario: no salario mostra os
 * descontos do mes e os dados para pagar a pessoa. Acima do limite de aprovacao vira pedido ao administrador.
 * `suggestions` sao valores prontos para um clique (ex.: o liquido da folha, com as comissoes).
 */
export function PayDialog({ occurrence, onClose, suggestions = [] }: { occurrence: BillOccurrence | null; onClose: () => void; suggestions?: { label: string; amount: number }[] }) {
  const session = useSession();
  const [amount, setAmount] = useState(occurrence?.amount ?? 0);
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>(occurrence?.bill.payMethod ?? "pix");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  const mustAsk = needs(amount);
  const existing = occurrence ? approvals.openForBill(occurrence.bill.id, occurrence.month) : undefined;
  // Salario: descontos lancados para a pessoa neste mes (produtos sem autorizacao etc.) para pagar o valor liquido.
  const { discounts } = useSalaryDiscounts();
  const salaryDiscounts =
    occurrence && occurrence.bill.category === "salario" && occurrence.bill.memberId
      ? discounts.filter((item) => item.memberId === occurrence.bill.memberId && item.month === occurrence.month && item.status === "ativo")
      : [];
  const discountTotal = salaryDiscounts.reduce((sum, item) => sum + item.amount, 0);
  const payInfo = occurrence?.bill.payInfo;

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!occurrence) return;
    setPending(true);
    try {
      if (mustAsk) {
        await ask({
          type: "despesa",
          amount,
          title: billTitle(occurrence.bill, occurrence.month),
          payload: { kind: "conta", billId: occurrence.bill.id, month: occurrence.month, dueDate: occurrence.dueDate, paidDate: date, method, note: note.trim() },
        });
        toast.success(ASKED_MESSAGE);
      } else {
        await payBill(session, occurrence, { amount, paidDate: date, method, note });
        toast.success("Conta marcada como paga. A despesa entrou no Financeiro.");
      }
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Dialog open={!!occurrence} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Marcar como paga</DialogTitle>
          <DialogDescription>
            {occurrence?.bill.name} · vence em {occurrence ? formatDate(occurrence.dueDate) : ""}
          </DialogDescription>
        </DialogHeader>
        {occurrence && (
          <form onSubmit={confirm} className="grid gap-4">
            {payInfo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                <span className="min-w-0 break-words">
                  <span className="text-xs text-muted-foreground">Dados para pagar</span>
                  <span className="block font-medium">{payInfo}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    navigator.clipboard.writeText(payInfo).then(
                      () => toast.success("Copiado."),
                      () => toast.error("Não foi possível copiar."),
                    )
                  }
                >
                  <Copy /> Copiar
                </Button>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Valor pago" hint={`Previsto: ${formatMoney(occurrence.bill.amount)}`}>
                {(id) => <MoneyInput id={id} value={amount} onChange={setAmount} />}
              </Field>
              <Field label="Data do pagamento">{(id) => <Input id={id} type="date" max={todayISO()} required value={date} onChange={(event) => setDate(event.target.value)} />}</Field>
            </div>
            <Field label="Forma de pagamento">
              {(id) => (
                <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {PAYMENT_LABEL[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label="Observação (opcional)">{(id) => <Input id={id} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {suggestions.map((item) => (
                  <Button key={item.label} type="button" size="sm" variant="outline" onClick={() => setAmount(item.amount)}>
                    {item.label}: {formatMoney(item.amount)}
                  </Button>
                ))}
              </div>
            )}
            {discountTotal > 0 && (
              <div className="grid gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <p className="font-medium">
                  Descontos lançados para {occurrence.bill.memberName ?? "esta pessoa"} em {monthLabel(occurrence.month)}: − {formatMoney(discountTotal)}
                </p>
                <ul className="grid gap-0.5 text-xs">
                  {salaryDiscounts.map((item) => (
                    <li key={item.id} className="break-words">
                      {item.reason} ({formatMoney(item.amount)})
                    </li>
                  ))}
                </ul>
                <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => setAmount(Math.max(0, occurrence.amount - discountTotal))}>
                  Pagar o líquido: {formatMoney(Math.max(0, occurrence.amount - discountTotal))}
                </Button>
              </div>
            )}
            <ApprovalNotice amount={amount} what="o pagamento" />
            {existing && (
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
                Já existe um pedido para pagar esta conta ({existing.status === "pendente" ? "aguardando o administrador" : "aprovado, falta concluir"}). Veja em Aprovações.
              </p>
            )}
            <DialogFooter>
              <Button type="submit" disabled={pending || !!existing}>
                {pending && <Spinner />} {mustAsk ? "Pedir aprovação" : "Confirmar pagamento"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
