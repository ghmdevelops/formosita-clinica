"use client";

import { useMemo } from "react";
import { useSession } from "@/components/auth-provider";
import { useClock } from "@/hooks/use-clock";
import { useList } from "@/hooks/use-realtime";
import { groupApprovals, openApprovalFor, openBillApproval, openPurchaseApproval } from "@/lib/approvals";
import type { Approval, ApprovalType } from "@/lib/types";

/**
 * Pedidos de aprovacao da pessoa logada: o administrador (que decide) ve todos; os demais veem so os proprios e a resposta
 * do administrador (as regras do banco impoem isso).
 * O acesso "apoio" nao usa aprovacoes.
 */
export function useApprovals() {
  const { base, uid, canRelease, role } = useSession();
  const now = useClock().getTime();
  const list = useList<Approval>(role === "apoio" ? null : `${base}/approvals`, canRelease ? { limitToLast: 200 } : { orderBy: "requestedBy", equalTo: uid, limitToLast: 100 });
  return useMemo(
    () => ({
      loading: list.loading,
      all: list.data,
      groups: groupApprovals(list.data, uid, canRelease, now),
      /** Pedido em aberto (pendente ou aprovado e valido) para este alvo, de qualquer pessoa que eu possa ver. */
      openFor: (type: ApprovalType, targetId: string) => openApprovalFor(list.data, type, targetId, now),
      openForBill: (billId: string, month: string) => openBillApproval(list.data, billId, month, now),
      openForPurchase: (purchaseId: string) => openPurchaseApproval(list.data, purchaseId, now),
      now,
    }),
    [list.data, list.loading, uid, canRelease, now],
  );
}
