"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Field, MoneyInput, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { chargeTotal, createSalaryDiscount } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, monthLabel, shiftMonth, todayISO } from "@/lib/format";
import type { StockMovement, WithId } from "@/lib/types";

const brDay = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const decimal = (value: number) => String(value).replace(".", ",");

/**
 * Cobrar no salario as retiradas "sem autorizacao" de uma pessoa (so o administrador). O desconto entra na folha do mes escolhido,
 * a pessoa e avisada e ve o motivo e os produtos no extrato dela.
 */
export function ChargeDialog({ member, movements, costs, onClose }: { member: { id: string; name: string }; movements: WithId<StockMovement>[]; costs: Map<string, number>; onClose: () => void }) {
  const session = useSession();
  const thisMonth = todayISO().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [amount, setAmount] = useState(() => chargeTotal(movements, costs));
  const [reason, setReason] = useState(() => `Produtos retirados sem autorização: ${movements.map((item) => `${decimal(item.quantity)} de ${item.productName} (${brDay(item.createdAt)})`).join("; ")}`.slice(0, 300));
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await createSalaryDiscount(session, { member, month, amount, kind: "produto", reason, movements });
      toast.success(`Desconto lançado no salário de ${member.name.split(" ")[0]}.`);
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cobrar no salário de {member.name}</DialogTitle>
          <DialogDescription>
            {movements.length} retirada(s) sem autorização. Sugerimos o valor pelo custo dos produtos; você pode ajustar. A pessoa é avisada e vê o motivo no extrato dela.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Valor do desconto" hint={`Custo dos produtos: ${formatMoney(chargeTotal(movements, costs))}`}>
              {(id) => <MoneyInput id={id} required value={amount} onChange={setAmount} />}
            </Field>
            <Field label="Descontar na folha de">
              {(id) => (
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[shiftMonth(thisMonth, -1), thisMonth, shiftMonth(thisMonth, 1)].map((value) => (
                      <SelectItem key={value} value={value}>
                        {monthLabel(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <Field label="Motivo (a pessoa vê)">{(id) => <Textarea id={id} rows={4} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />}</Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Voltar
            </Button>
            <Button type="submit" variant="destructive" disabled={pending || amount <= 0 || reason.trim().length < 3}>
              {pending && <Spinner />} Lançar desconto
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
