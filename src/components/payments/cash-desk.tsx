"use client";

import { ArrowDownToLine, ArrowUpFromLine, Landmark, Lock, LockOpen, RotateCcw, ScanSearch } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ApprovalNotice, ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, LoadingBlock, MoneyInput, Spinner, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApprovals } from "@/hooks/use-approvals";
import { useValue } from "@/hooks/use-realtime";
import { addCashMovement, cashDayKey, closeCashDay, executeApproval, openCashDay } from "@/lib/actions";
import { approvalStatusText } from "@/lib/approvals";
import { cashDifference, cashMovementTotals, expectedCash as computeExpected } from "@/lib/cash";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney, todayISO } from "@/lib/format";
import { PAYMENT_LABEL, type CashDay, type PaymentMethod, type Transaction, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Caixa do dia. Abre com o troco; durante o dia registra sangrias (dinheiro tirado da gaveta) e suprimentos (colocado) com
 * motivo; fecha com CONTAGEM CEGA: primeiro conta o dinheiro, so depois ve o esperado e a diferenca (que exige justificativa).
 */
export function CashDesk({ received }: { received: WithId<Transaction>[] }) {
  const session = useSession();
  const [today] = useState(todayISO);
  const day = useValue<CashDay>(`${session.base}/cashDays/${cashDayKey(today, session.uid)}`);
  const [floatValue, setFloatValue] = useState(0);
  const [counted, setCounted] = useState(0);
  const [checked, setChecked] = useState(false);
  const [recounts, setRecounts] = useState(0);
  const [justification, setJustification] = useState("");
  const [notes, setNotes] = useState("");
  const [move, setMove] = useState<{ type: "sangria" | "suprimento"; amount: number; reason: string }>({ type: "sangria", amount: 0, reason: "" });
  const [pending, setPending] = useState(false);
  // Sangria acima do limite de aprovacao: vira pedido; depois de aprovado, quem pediu registra aqui mesmo.
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  const sangrias = [...approvals.groups.toRun, ...approvals.groups.mine].filter((item) => item.type === "sangria" && item.payload?.date === today);
  const mustAsk = move.type === "sangria" && needs(move.amount);

  const todays = received.filter((item) => item.type === "receita" && item.status === "pago" && item.date === today);
  const byMethod = (method: PaymentMethod) => todays.filter((item) => item.method === method).reduce((sum, item) => sum + item.amount, 0);
  const total = todays.reduce((sum, item) => sum + item.amount, 0);
  const current = day.data;
  const expected = current ? computeExpected(current, byMethod("dinheiro")) : 0;

  async function run(action: () => Promise<void>, message: string) {
    setPending(true);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  if (day.loading) return <LoadingBlock />;
  const closed = !!current?.closedAt;
  const movements = Object.entries(current?.movements ?? {})
    .map(([id, item]) => ({ id, ...item }))
    .sort((a, b) => a.at - b.at);
  const totals = cashMovementTotals(current);
  const difference = checked ? cashDifference(counted, expected) : 0;
  const closedDifference = current?.difference ?? (current?.countedCash ?? 0) - (current?.expectedCash ?? 0);

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-5" /> Caixa de hoje
        </CardTitle>
        <CardDescription>
          {session.isAdmin ? "Soma de todos os recebimentos de hoje." : "Soma dos pagamentos que você registrou hoje."} O fechamento confere o dinheiro da gaveta.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!current ? (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => openCashDay(session, today, floatValue), "Caixa aberto.");
            }}
          >
            <Field label="Troco inicial na gaveta" hint="Dinheiro que já estava no caixa ao abrir (pode ser R$ 0,00).">
              {(id) => <MoneyInput id={id} value={floatValue} onChange={setFloatValue} />}
            </Field>
            <SubmitButton pending={pending} className="justify-self-start">
              <LockOpen /> Abrir caixa
            </SubmitButton>
          </form>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Aberto por {current.openedByName} em {formatDateTime(current.openedAt)} com troco de {formatMoney(current.openingFloat)}.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((method) => (
                <div key={method} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span>{PAYMENT_LABEL[method]}</span>
                  <span className="font-semibold tabular-nums">{formatMoney(byMethod(method))}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
              <span>Total recebido hoje</span>
              <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
            </div>

            <div className="grid gap-2 rounded-lg border p-3">
              <p className="flex items-center gap-2 text-sm font-medium">
                Sangrias e suprimentos
                <Hint>
                  Sangria: dinheiro que você tirou da gaveta (levou ao cofre, pagou um fornecedor). Suprimento: dinheiro que colocou na gaveta (mais troco). Sempre com o motivo,
                  para o fechamento bater.
                </Hint>
              </p>
              {movements.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum movimento hoje.</p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {movements.map((item) => (
                    <li key={item.id} className="flex items-center gap-2">
                      {item.type === "sangria" ? <ArrowUpFromLine className="size-4 text-destructive" /> : <ArrowDownToLine className="size-4 text-success" />}
                      <span className="min-w-0 flex-1 break-words sm:truncate">
                        {item.type === "sangria" ? "Sangria" : "Suprimento"}: {item.reason}
                        <span className="text-xs text-muted-foreground"> · {item.byName ?? ""} {formatDateTime(item.at).slice(-5)}</span>
                      </span>
                      <span className={cn("font-medium tabular-nums", item.type === "sangria" ? "text-destructive" : "text-success")}>
                        {item.type === "sangria" ? "−" : "+"} {formatMoney(item.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {!closed && (
                <form
                  className="grid gap-2 sm:grid-cols-[8.5rem_9rem_1fr_auto] sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(
                      async () => {
                        if (mustAsk) await ask({ type: "sangria", amount: move.amount, title: `Sangria: ${move.reason.trim()}`, reason: move.reason, payload: { date: today } });
                        else await addCashMovement(session, today, move);
                        setMove((prev) => ({ ...prev, amount: 0, reason: "" }));
                      },
                      mustAsk ? ASKED_MESSAGE : move.type === "sangria" ? "Sangria registrada." : "Suprimento registrado.",
                    );
                  }}
                >
                  <Field label="Tipo">
                    {(id) => (
                      <Select value={move.type} onValueChange={(type) => setMove((prev) => ({ ...prev, type: type as "sangria" | "suprimento" }))}>
                        <SelectTrigger id={id} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sangria">Sangria (tirei)</SelectItem>
                          <SelectItem value="suprimento">Suprimento (coloquei)</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </Field>
                  <Field label="Valor">{(id) => <MoneyInput id={id} value={move.amount} onChange={(amount) => setMove((prev) => ({ ...prev, amount }))} />}</Field>
                  <Field label="Motivo">
                    {(id) => <Input id={id} maxLength={200} placeholder="Ex.: levado ao cofre" value={move.reason} onChange={(event) => setMove((prev) => ({ ...prev, reason: event.target.value }))} />}
                  </Field>
                  <Button type="submit" variant="outline" disabled={pending || move.amount <= 0 || move.reason.trim().length < 3}>
                    {mustAsk ? "Pedir aprovação" : "Registrar"}
                  </Button>
                </form>
              )}
              {!closed && move.type === "sangria" && <ApprovalNotice amount={move.amount} what="esta sangria" />}
              {sangrias.length > 0 && (
                <ul className="grid gap-1.5 text-sm">
                  {sangrias.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3 py-2">
                      <span className="min-w-0 flex-1 break-words">
                        {item.title} · {formatMoney(item.amount)} <span className="text-xs text-muted-foreground">· {approvalStatusText(item, approvals.now)}</span>
                      </span>
                      {item.status === "aprovado" && !closed && (
                        <Button type="button" size="sm" disabled={pending} onClick={() => void run(() => executeApproval(session, item), "Sangria registrada.")}>
                          Registrar sangria aprovada
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {closed ? (
              <div className="grid gap-1 rounded-lg border p-3 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <Lock className="size-4" /> Caixa fechado por {current.closedByName} em {formatDateTime(current.closedAt ?? 0)}
                </p>
                <p>
                  Esperado na gaveta: {formatMoney(current.expectedCash ?? 0)} (troco {formatMoney(current.openingFloat)} + dinheiro recebido
                  {totals.in > 0 ? ` + suprimentos ${formatMoney(totals.in)}` : ""}
                  {totals.out > 0 ? ` − sangrias ${formatMoney(totals.out)}` : ""})
                </p>
                <p>Contado: {formatMoney(current.countedCash ?? 0)}</p>
                <p className={cn("font-semibold", closedDifference === 0 ? "text-success" : "text-destructive")}>
                  {closedDifference === 0 ? "Caixa conferido: sem diferença." : `${closedDifference > 0 ? "Sobra" : "Falta"} de ${formatMoney(Math.abs(closedDifference))}.`}
                </p>
                {current.justification && <p className="break-words text-muted-foreground">Justificativa: {current.justification}</p>}
                {!!current.recounts && <p className="text-xs text-muted-foreground">Recontou {current.recounts} vez(es) depois de ver a diferença.</p>}
                {current.notes && <p className="break-words text-muted-foreground">Observação: {current.notes}</p>}
              </div>
            ) : (
              <form
                className="grid gap-3 rounded-lg border p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!checked) return setChecked(true);
                  void run(() => closeCashDay(session, today, { expectedCash: expected, countedCash: counted, justification, notes, recounts }), "Caixa fechado.");
                }}
              >
                <p className="flex items-center gap-2 text-sm font-medium">
                  Fechar o caixa
                  <Hint>Conte o dinheiro da gaveta primeiro. Só depois de conferir o sistema mostra o valor esperado e a diferença. Se houver diferença, explique o motivo.</Hint>
                </p>
                <Field label="Dinheiro contado na gaveta" hint={checked ? "Contagem conferida. Para mudar, use “Recontar”." : "Conte as notas e moedas antes de ver o esperado."}>
                  {(id) => <MoneyInput id={id} value={counted} onChange={setCounted} />}
                </Field>
                {checked && (
                  <div className="grid gap-1 rounded-lg bg-muted/60 p-3 text-sm">
                    <p className="flex justify-between gap-3">
                      <span>Esperado (troco + dinheiro{totals.in > 0 ? " + suprimentos" : ""}{totals.out > 0 ? " − sangrias" : ""})</span>
                      <span className="font-semibold tabular-nums">{formatMoney(expected)}</span>
                    </p>
                    <p className="flex justify-between gap-3">
                      <span>Contado</span>
                      <span className="font-semibold tabular-nums">{formatMoney(counted)}</span>
                    </p>
                    <p className={cn("flex justify-between gap-3 font-semibold", difference === 0 ? "text-success" : "text-destructive")}>
                      <span>{difference === 0 ? "Sem diferença" : difference > 0 ? "Sobra" : "Falta"}</span>
                      <span className="tabular-nums">{difference === 0 ? "—" : formatMoney(Math.abs(difference))}</span>
                    </p>
                  </div>
                )}
                {checked && difference !== 0 && (
                  <Field label="Justificativa da diferença (obrigatória)" hint="Ex.: troco devolvido a mais, sangria sem registro, pagamento em dinheiro esquecido.">
                    {(id) => <Input id={id} maxLength={300} value={justification} onChange={(event) => setJustification(event.target.value)} />}
                  </Field>
                )}
                {checked && <Field label="Observação (opcional)">{(id) => <Input id={id} maxLength={200} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field>}
                <div className="flex flex-wrap gap-2">
                  {!checked ? (
                    <Button type="submit" variant="outline">
                      <ScanSearch /> Conferir contagem
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setChecked(false);
                          setRecounts((value) => value + 1);
                        }}
                      >
                        <RotateCcw /> Recontar
                      </Button>
                      <Button type="submit" disabled={pending || (difference !== 0 && justification.trim().length < 5)}>
                        {pending ? <Spinner /> : <Lock />} Fechar caixa
                      </Button>
                    </>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
