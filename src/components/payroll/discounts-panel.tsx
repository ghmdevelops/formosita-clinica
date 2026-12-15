"use client";

import { Check, HandCoins } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Spinner } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { acknowledgeSalaryDiscount } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney, monthLabel } from "@/lib/format";
import { DISCOUNT_KIND_LABEL, type SalaryDiscount, type WithId } from "@/lib/types";

/** Linha de um desconto: tipo, motivo, valor, quem lancou e se a pessoa ja marcou "estou ciente". */
export function DiscountRow({ discount, children }: { discount: WithId<SalaryDiscount>; children?: React.ReactNode }) {
  return (
    <div className="grid gap-1 rounded-lg border bg-card px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={discount.status === "cancelado" ? "outline" : "destructive"}>{DISCOUNT_KIND_LABEL[discount.kind]}</Badge>
        <span className="text-xs text-muted-foreground">{monthLabel(discount.month)}</span>
        <span className={discount.status === "cancelado" ? "ml-auto font-semibold tabular-nums line-through" : "ml-auto font-semibold tabular-nums"}>− {formatMoney(discount.amount)}</span>
      </div>
      <p className="break-words">{discount.reason}</p>
      <p className="text-xs text-muted-foreground">
        Lançado por {discount.createdByName} em {formatDateTime(discount.createdAt)}
        {discount.status === "cancelado" ? ` · cancelado por ${discount.cancelledByName ?? ""}: ${discount.cancelReason ?? ""}` : discount.ackAt ? ` · ciente em ${formatDateTime(discount.ackAt)}` : " · ainda sem “estou ciente”"}
      </p>
      {children}
    </div>
  );
}

/**
 * Descontos no salario de uma pessoa (no extrato dela). Quem recebeu o desconto marca "estou ciente"; assim fica registrado que
 * viu o motivo e o valor.
 */
export function DiscountsPanel({ discounts, ownerId }: { discounts: WithId<SalaryDiscount>[]; ownerId: string }) {
  const session = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const active = discounts.filter((item) => item.status === "ativo");
  const mine = session.uid === ownerId;
  const unseen = mine ? discounts.filter((item) => item.status === "ativo" && !item.ackAt) : [];

  async function acknowledge(discount: WithId<SalaryDiscount>) {
    setBusy(discount.id);
    try {
      await acknowledgeSalaryDiscount(session, discount);
      toast.success("Registrado: você está ciente deste desconto.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  if (discounts.length === 0) return null;
  return (
    <section className="grid gap-2">
      <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
        <HandCoins className="size-5" /> Descontos no salário
        {active.length > 0 && <Badge variant="destructive">− {formatMoney(active.reduce((sum, item) => sum + item.amount, 0))}</Badge>}
      </h2>
      {unseen.length > 0 && (
        <Alert variant="destructive">
          <HandCoins />
          <AlertTitle>{unseen.length === 1 ? "Há um desconto que você ainda não viu" : `Há ${unseen.length} descontos que você ainda não viu`}</AlertTitle>
          <AlertDescription>Leia o motivo abaixo e marque “estou ciente”. Se discordar, fale com a administração.</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-2">
        {discounts.map((discount) => (
          <DiscountRow key={discount.id} discount={discount}>
            {mine && discount.status === "ativo" && !discount.ackAt && (
              <Button size="sm" variant="outline" className="justify-self-start" disabled={busy === discount.id} onClick={() => acknowledge(discount)}>
                {busy === discount.id ? <Spinner /> : <Check />} Estou ciente
              </Button>
            )}
          </DiscountRow>
        ))}
      </div>
    </section>
  );
}
