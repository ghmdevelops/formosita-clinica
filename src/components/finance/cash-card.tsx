"use client";

import { Landmark, Wallet } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/components/auth-provider";
import { LoadingBlock } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCashPosition } from "@/hooks/use-finance";
import type { CashPosition } from "@/lib/cash-position";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

function Line({ label, value, href, tone, strong }: { label: string; value: number; href?: string; tone?: "bad"; strong?: boolean }) {
  const text = href ? (
    <Link href={href} className="underline-offset-4 hover:underline">
      {label}
    </Link>
  ) : (
    label
  );
  return (
    <li className={cn("flex items-baseline justify-between gap-3", strong && "border-t pt-2 font-semibold")}>
      <span className={cn("min-w-0", !strong && "text-muted-foreground")}>{text}</span>
      <span className={cn("shrink-0 tabular-nums", (tone === "bad" && value > 0) || (strong && value < 0) ? "text-destructive" : undefined)}>{formatMoney(value)}</span>
    </li>
  );
}

/**
 * Caixa e compromissos no Financeiro: o que entrou e saiu (so o ja pago, ultimos 12 meses), o que a clinica ja deve e o que ja
 * decidiu comprar, e quanto sobra livre. Liga o dinheiro as contas da empresa e aos pedidos de compra.
 */
export function CashCard() {
  const { can } = useSession();
  const { loading, position: p } = useCashPosition();
  if (loading) return <LoadingBlock />;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-5" /> Caixa e compromissos
        </CardTitle>
        <CardDescription>Entradas e saídas já pagas nos últimos 12 meses e o que a clínica já se comprometeu a pagar ou comprar.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid content-start gap-1">
          <p className="text-xs text-muted-foreground">Em caixa</p>
          <p className={cn("font-heading text-3xl font-semibold tracking-tight tabular-nums", p.inCash < 0 && "text-destructive")}>{formatMoney(p.inCash)}</p>
          <p className="text-xs text-muted-foreground">
            Entradas {formatMoney(p.income)} − saídas {formatMoney(p.expense)}
            {p.fees > 0 && ` − taxas de cartão ${formatMoney(p.fees)}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Não conta o dinheiro que já existia antes do primeiro lançamento.</p>
        </div>
        <ul className="grid gap-2 text-sm">
          <Line label="Contas da empresa em atraso" value={p.billsOverdue} href={can("contas") ? "/contas" : undefined} tone="bad" />
          <Line label="Contas a vencer (próximos 30 dias)" value={p.billsUpcoming} href={can("contas") ? "/contas" : undefined} />
          <Line label="Compras aprovadas, a receber" value={p.purchasesApproved} href={can("compras") ? "/compras" : undefined} />
          <Line label="Livre depois dos compromissos" value={p.free} strong />
          <Line label={`Pedidos de compra esperando resposta (${p.pendingCount})`} value={p.purchasesPending} href={can("compras") ? "/compras" : undefined} />
          {p.pendingCount > 0 && <Line label="Se todos fossem aprovados, sobraria" value={p.freeAfterPending} strong />}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Faixa curta do caixa para quem decide um pedido de compra: em caixa, o que ja esta comprometido e o que sobra. */
export function CashStrip({ position: p }: { position: CashPosition }) {
  const committed = p.billsOverdue + p.billsUpcoming + p.purchasesApproved;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-2xl border bg-card px-4 py-3 text-sm">
      <span className="flex items-center gap-1.5 font-medium">
        <Wallet className="size-4 text-primary" /> Caixa
      </span>
      <span className="text-muted-foreground">
        Em caixa <strong className="text-foreground tabular-nums">{formatMoney(p.inCash)}</strong>
      </span>
      <span className="text-muted-foreground">
        Já comprometido <strong className="text-foreground tabular-nums">{formatMoney(committed)}</strong>
        <span className="text-xs"> (contas e compras aprovadas)</span>
      </span>
      <span className="text-muted-foreground">
        Livre <strong className={cn("tabular-nums", p.free < 0 ? "text-destructive" : "text-foreground")}>{formatMoney(p.free)}</strong>
      </span>
    </div>
  );
}
