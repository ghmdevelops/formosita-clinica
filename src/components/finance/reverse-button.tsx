"use client";

import { Hourglass, Lock, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ApprovalNotice, ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { Hint } from "@/components/hint";
import { Field, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useApprovals } from "@/hooks/use-approvals";
import { useClosedMonths } from "@/hooks/use-clinic";
import { reverseTransaction } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney } from "@/lib/format";
import type { Transaction, WithId } from "@/lib/types";

/**
 * Estornar um lancamento (no lugar de apagar): ele continua no historico com o motivo, mas deixa de contar. Se era o
 * pagamento de um atendimento, o valor volta para "a receber". Quem nao e da gestao, e a gestao acima do limite de
 * aprovacao (exceto o administrador), nao estorna sozinha: o botao vira "Pedir estorno" e outra pessoa aprova.
 */
export function ReverseButton({ transaction }: { transaction: WithId<Transaction> }) {
  const session = useSession();
  const { isClosed } = useClosedMonths();
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const income = transaction.type === "receita";
  const locked = isClosed(transaction.date);
  const mustAsk = !session.isAdmin || needs(transaction.amount);
  const existing = approvals.openFor("estorno", transaction.id);
  const title = transaction.description || transaction.category;

  async function confirm() {
    setPending(true);
    try {
      if (mustAsk) {
        await ask({ type: "estorno", amount: transaction.amount, title, reason, targetId: transaction.id });
        toast.success(ASKED_MESSAGE);
      } else {
        await reverseTransaction(session, transaction, reason);
        toast.success(income ? "Pagamento estornado. O valor saiu dos totais." : "Despesa cancelada.");
      }
      setOpen(false);
      setReason("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  if (locked) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label="Mês fechado" title="Mês fechado: o administrador precisa reabri-lo para estornar">
        <Lock />
      </Button>
    );
  }
  // Pacote vendido nao se estorna direto (a acao pede para cancelar as sessoes antes): quem so pede nao deve ver o botao.
  if (mustAsk && !session.isAdmin && transaction.category === "Pacotes") return null;
  if (existing) {
    return (
      <Button variant="ghost" size="icon-sm" asChild>
        <Link href="/aprovacoes" aria-label="Pedido de estorno em andamento" title="Pedido de estorno em andamento: ver em Aprovações">
          <Hourglass />
        </Link>
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={mustAsk ? "Pedir estorno" : income ? "Estornar pagamento" : "Cancelar despesa"}
        title={mustAsk ? "Pedir estorno (precisa da aprovação da gestão)" : income ? "Estornar" : "Cancelar despesa"}
        onClick={() => setOpen(true)}
      >
        <Undo2 />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mustAsk ? "Pedir o estorno?" : income ? "Estornar pagamento?" : "Cancelar esta despesa?"}</DialogTitle>
            <DialogDescription className="break-words">
              {title} · {formatMoney(transaction.amount)} · {formatDate(transaction.date)}
              <Hint>
                O lançamento não é apagado: fica no histórico com o seu nome e o motivo, e deixa de contar nos totais. Estoque e agenda não são alterados.
                {income && transaction.appointmentId ? " Como é o pagamento de um atendimento, o valor volta para “a receber” em Pagamentos." : ""}
              </Hint>
            </DialogDescription>
          </DialogHeader>
          {mustAsk && !session.isAdmin && (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
              {session.role === "recepcao" || session.role === "profissional"
                ? "O estorno é feito pela gestão: seu pedido será analisado e, se aprovado, quem aprovou conclui o estorno."
                : "Este valor precisa da aprovação do administrador antes do estorno."}
            </p>
          )}
          {!mustAsk && <ApprovalNotice amount={transaction.amount} what="o estorno" />}
          <Field label="Motivo (obrigatório)" hint="Ex.: valor lançado errado, cliente desistiu e o dinheiro foi devolvido.">
            {(id) => <Textarea id={id} rows={3} maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Voltar
            </Button>
            <Button type="button" variant="destructive" disabled={pending || reason.trim().length < 5} onClick={confirm}>
              {pending && <Spinner />} {mustAsk ? "Enviar pedido" : income ? "Estornar" : "Cancelar despesa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
