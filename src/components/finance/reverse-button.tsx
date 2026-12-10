"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { reverseTransaction } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney } from "@/lib/format";
import type { Transaction, WithId } from "@/lib/types";

/**
 * Estornar um lancamento (no lugar de apagar): ele continua no historico com o motivo, mas deixa de contar. Se era o
 * pagamento de um atendimento, o valor volta para "a receber".
 */
export function ReverseButton({ transaction }: { transaction: WithId<Transaction> }) {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const income = transaction.type === "receita";

  async function confirm() {
    setPending(true);
    try {
      await reverseTransaction(session, transaction, reason);
      toast.success(income ? "Pagamento estornado. O valor saiu dos totais." : "Despesa cancelada.");
      setOpen(false);
      setReason("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label={income ? "Estornar pagamento" : "Cancelar despesa"} title={income ? "Estornar" : "Cancelar despesa"} onClick={() => setOpen(true)}>
        <Undo2 />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{income ? "Estornar pagamento?" : "Cancelar esta despesa?"}</DialogTitle>
            <DialogDescription>
              {transaction.description || transaction.category} · {formatMoney(transaction.amount)} · {formatDate(transaction.date)}
              <Hint>
                O lançamento não é apagado: fica no histórico com o seu nome e o motivo, e deixa de contar nos totais. Estoque e agenda não são alterados.
                {income && transaction.appointmentId ? " Como é o pagamento de um atendimento, o valor volta para “a receber” em Pagamentos." : ""}
              </Hint>
            </DialogDescription>
          </DialogHeader>
          <Field label="Motivo (obrigatório)" hint="Ex.: valor lançado errado, cliente desistiu e o dinheiro foi devolvido.">
            {(id) => <Textarea id={id} rows={3} maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Voltar
            </Button>
            <Button type="button" variant="destructive" disabled={pending || reason.trim().length < 5} onClick={confirm}>
              {pending && <Spinner />} {income ? "Estornar" : "Cancelar despesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
