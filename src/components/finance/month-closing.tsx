"use client";

import { Lock, LockOpen, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, Spinner } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useClosedMonths } from "@/hooks/use-clinic";
import { closeMonth, monthClosingChecks, reopenMonth, syncClosedDays, verifyClosedMonth } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatMoney, monthLabel, todayISO } from "@/lib/format";

type Checks = Awaited<ReturnType<typeof monthClosingChecks>>;

/**
 * Fechamento do mes no Financeiro. Fechado: ninguem lanca nem estorna com data do mes (as regras do banco recusam) e o resumo
 * fica guardado com uma impressao digital, que a gestao pode conferir depois. So o administrador fecha e reabre.
 */
export function MonthClosing({ month }: { month: string }) {
  const session = useSession();
  const { months } = useClosedMonths();
  const closed = months[month];
  const closedKeys = Object.keys(months).sort().join(",");
  const past = month < todayISO().slice(0, 7);
  const [dialog, setDialog] = useState<"close" | "reopen" | null>(null);
  const [checks, setChecks] = useState<Checks | null>(null);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  // Meses fechados antes dos marcadores por dia existirem: o administrador completa sozinho.
  const canSync = session.canRelease;
  useEffect(() => {
    if (canSync && closedKeys) void syncClosedDays(session, closedKeys.split(",")).catch(() => undefined);
  }, [canSync, closedKeys, session]);

  async function openClose() {
    setDialog("close");
    setChecks(null);
    setNote("");
    try {
      setChecks(await monthClosingChecks(session, month));
    } catch (error) {
      toast.error(errorMessage(error));
      setDialog(null);
    }
  }

  async function run(action: () => Promise<void>, message: string) {
    setPending(true);
    try {
      await action();
      toast.success(message);
      setDialog(null);
      setNote("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  async function verify() {
    if (!closed) return;
    setPending(true);
    try {
      const result = await verifyClosedMonth(session, month, closed);
      if (result.ok) toast.success(`Conferido: os ${result.count} lançamentos continuam iguais aos do fechamento.`);
      else toast.error(`Atenção: o livro-caixa deste mês não bate com o do fechamento (${result.count} lançamentos agora, ${result.expectedCount} no fechamento).`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const issues = checks ? checks.openCashDays.length + checks.pending : 0;

  if (!closed && !(past && session.canRelease)) return null;
  return (
    <>
      {closed ? (
        <Alert>
          <Lock />
          <AlertTitle>{monthLabel(month)} está fechado</AlertTitle>
          <AlertDescription className="grid gap-2">
            <span>
              Fechado por {closed.byName} em {formatDateTime(closed.at)}: receitas {formatMoney(closed.summary.income)}, despesas {formatMoney(closed.summary.expense)}, resultado{" "}
              {formatMoney(closed.summary.profit)} ({closed.summary.count} lançamentos). Ninguém lança nem estorna com data deste mês.
              <Hint>
                No fechamento guardamos uma “impressão digital” do livro-caixa do mês. “Conferir” recalcula e avisa se algum lançamento mudou. Para corrigir algo, o administrador reabre o mês (fica na
                auditoria), faz o estorno ou o lançamento e fecha de novo.
              </Hint>
              {closed.note ? ` Observação: ${closed.note}` : ""}
            </span>
            <span className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={verify} disabled={pending}>
                {pending ? <Spinner /> : <ShieldCheck />} Conferir
              </Button>
              {session.canRelease && (
                <Button size="sm" variant="outline" onClick={() => setDialog("reopen")}>
                  <LockOpen /> Reabrir mês
                </Button>
              )}
            </span>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm">
          <Lock className="size-4 text-muted-foreground" />
          <span className="flex-1">
            {monthLabel(month)} ainda está aberto.
            <Hint>Fechar o mês trava os lançamentos dele: ninguém lança nem estorna com data desse mês, e o resumo fica guardado para o contador.</Hint>
          </span>
          <Button size="sm" onClick={openClose}>
            <Lock /> Fechar o mês
          </Button>
        </div>
      )}

      <Dialog open={dialog === "close"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fechar {monthLabel(month)}?</DialogTitle>
            <DialogDescription>Depois de fechado, ninguém lança nem estorna com data deste mês até você reabrir.</DialogDescription>
          </DialogHeader>
          {!checks ? (
            <div className="flex justify-center py-6">
              <Spinner className="text-primary" />
            </div>
          ) : (
            <div className="grid gap-3 text-sm">
              <div className="grid gap-1 rounded-lg bg-muted/60 p-3">
                <p className="flex justify-between">
                  <span>Receitas recebidas</span>
                  <strong className="tabular-nums">{formatMoney(checks.summary.income)}</strong>
                </p>
                <p className="flex justify-between">
                  <span>Despesas pagas</span>
                  <strong className="tabular-nums">{formatMoney(checks.summary.expense)}</strong>
                </p>
                <p className="flex justify-between">
                  <span>Resultado</span>
                  <strong className="tabular-nums">{formatMoney(checks.summary.profit)}</strong>
                </p>
                <p className="text-xs text-muted-foreground">{checks.count} lançamento(s) no mês.</p>
              </div>
              {issues > 0 ? (
                <Alert variant="destructive">
                  <TriangleAlert />
                  <AlertTitle>Ainda há coisa solta</AlertTitle>
                  <AlertDescription>
                    {checks.openCashDays.length > 0 && <span className="block">Caixa aberto e não fechado em: {checks.openCashDays.map((day) => formatDate(day, "dd/MM")).join(", ")}.</span>}
                    {checks.pending > 0 && <span className="block">{checks.pending} lançamento(s) pendente(s) (a receber/a pagar). Pendente não entra no resultado e não poderá ser quitado depois.</span>}
                  </AlertDescription>
                </Alert>
              ) : (
                <p className="text-success">Tudo em ordem: sem caixa aberto e sem lançamentos pendentes.</p>
              )}
              <Field label={issues > 0 ? "Por que fechar mesmo assim? (obrigatório)" : "Observação (opcional)"}>
                {(id) => <Textarea id={id} rows={2} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />}
              </Field>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Voltar
            </Button>
            <Button disabled={!checks || pending || (issues > 0 && note.trim().length < 5)} onClick={() => run(() => closeMonth(session, month, note), `${monthLabel(month)} fechado.`)}>
              {pending && <Spinner />} Fechar o mês
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reopen"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reabrir {monthLabel(month)}?</DialogTitle>
            <DialogDescription>O mês volta a aceitar lançamentos e estornos. A reabertura fica na auditoria com o seu nome e o motivo.</DialogDescription>
          </DialogHeader>
          <Field label="Motivo (obrigatório)">{(id) => <Textarea id={id} rows={3} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Voltar
            </Button>
            <Button variant="destructive" disabled={pending || note.trim().length < 5} onClick={() => run(() => reopenMonth(session, month, note), `${monthLabel(month)} reaberto.`)}>
              {pending && <Spinner />} Reabrir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
