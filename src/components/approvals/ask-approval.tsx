"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo } from "react";
import { useSession } from "@/components/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useMembers } from "@/hooks/use-clinic";
import { requestApproval, type ApprovalRequest } from "@/lib/actions";
import { approvalNeeded } from "@/lib/approvals";
import { formatMoney } from "@/lib/format";

/** Mensagem padrao depois de enviar um pedido (quem chama mostra o aviso na tela). */
export const ASKED_MESSAGE = "Pedido enviado ao administrador. Você será avisado da resposta (ok ou o motivo) e conclui em Aprovações.";

/** Pedir a aprovacao do administrador: envia o pedido e avisa o(s) administrador(es). */
export function useAskApproval() {
  const session = useSession();
  const { approverIds } = useMembers();
  const approvers = useMemo(() => approverIds.filter((id) => id !== session.uid), [approverIds, session.uid]);
  const limit = session.clinic.approvalLimit;
  const ask = useCallback((input: ApprovalRequest) => requestApproval(session, input, approvers), [session, approvers]);
  return {
    /** Esta operacao (valor em centavos) precisa de aprovacao para quem esta logado? */
    needs: (amount: number) => approvalNeeded(limit, session.role, amount),
    limit,
    ask,
  };
}

/** Aviso dentro de formularios: a partir do limite, a operacao vira um pedido. */
export function ApprovalNotice({ amount, what = "esta operação" }: { amount: number; what?: string }) {
  const { limit, needs } = useAskApproval();
  if (!limit || !needs(amount)) return null;
  return (
    <Alert>
      <ShieldCheck />
      <AlertDescription>
        A partir de {formatMoney(limit)}, {what} precisa da aprovação do administrador. Ao confirmar, enviamos o pedido; ele responde (ok ou o motivo) e, aprovado, você conclui em{" "}
        <Link href="/aprovacoes" className="underline underline-offset-4">
          Aprovações
        </Link>
        .
      </AlertDescription>
    </Alert>
  );
}
