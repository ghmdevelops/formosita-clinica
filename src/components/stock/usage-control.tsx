"use client";

import { Check, ChevronLeft, ChevronRight, ClipboardList, ShieldAlert, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { ChargeDialog } from "@/components/stock/charge-dialog";
import { CountDialog } from "@/components/stock/count-dialog";
import { EmptyState, Field, LoadingBlock, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAppointmentsBetween, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { reviewMovement } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney, monthLabel, shiftMonth, todayISO } from "@/lib/format";
import { chargeableValue, employeeUsage, excessQuantity, isManualWithdrawal, isOverStandard, QTY_EPSILON, reviewQueue, usageReport } from "@/lib/stock-control";
import { MOVEMENT_CATEGORY_LABEL, type StockMovement, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatQty } from "@/lib/units";

const decimal = (value: number) => String(Math.round(value * 1000) / 1000).replace(".", ",");

function MovementCard({ movement, unit, value, children }: { movement: WithId<StockMovement>; unit: string; value: number; children?: React.ReactNode }) {
  const manual = isManualWithdrawal(movement);
  const over = isOverStandard(movement);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          {movement.productName}
          <span className="tabular-nums">
            {decimal(movement.quantity)} {unit}
          </span>
          <Badge variant={manual ? "destructive" : "secondary"}>{manual ? "Retirada manual" : "Acima do padrão"}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm">
        <p>
          {movement.userName} · {formatDateTime(movement.createdAt)}
          {value > 0 ? ` · ${formatMoney(value)} em custo` : ""}
        </p>
        {over && (
          <p className="text-muted-foreground">
            {movement.reason}. O padrão é {decimal(movement.expected ?? 0)} {unit}; passou {decimal(excessQuantity(movement))} {unit}.
          </p>
        )}
        {manual && movement.category && <p className="text-muted-foreground">{MOVEMENT_CATEGORY_LABEL[movement.category]}</p>}
        {movement.justification && <p className="break-words">“{movement.justification}”</p>}
        {movement.reviewNote && <p className="text-xs text-muted-foreground">Conferência: {movement.reviewNote}</p>}
      </CardContent>
      {children && <CardFooter className="flex-wrap justify-end gap-2">{children}</CardFooter>}
    </Card>
  );
}

/**
 * Controle de uso dos produtos (gestao): o que esta esperando conferencia, o que foi retirado sem autorizacao (e pode ser cobrado no
 * salario), quem mais retira e o previsto x usado de cada produto no mes, alem da contagem cega do estoque.
 */
export function UsageControl() {
  const session = useSession();
  const { base, uid, canRelease } = session;
  const { products } = useProducts();
  const { procedures } = useProcedures();
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [counting, setCounting] = useState(false);
  const [declining, setDeclining] = useState<WithId<StockMovement> | null>(null);
  const [note, setNote] = useState("");
  const [charging, setCharging] = useState<{ member: { id: string; name: string }; movements: WithId<StockMovement>[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const start = `${month}-01`;
  const startMs = new Date(`${start}T00:00:00`).getTime();
  const endMs = new Date(`${shiftMonth(month, 1)}-01T00:00:00`).getTime() - 1;
  const monthMovements = useList<StockMovement>(`${base}/stockMovements`, { orderBy: "createdAt", startAt: startMs, endAt: endMs });
  const pendingList = useList<StockMovement>(`${base}/stockMovements`, { orderBy: "review", equalTo: "pendente" });
  const unauthorizedList = useList<StockMovement>(`${base}/stockMovements`, { orderBy: "review", equalTo: "sem_autorizacao" });
  const appointments = useAppointmentsBetween(start, `${month}-31`);

  const costs = useMemo(() => new Map(products.map((product) => [product.id, product.cost])), [products]);
  const units = useMemo(() => new Map(products.map((product) => [product.id, product.unit])), [products]);
  const queue = reviewQueue(pendingList.data);
  const toCharge = unauthorizedList.data.filter((movement) => !movement.discountId).sort((a, b) => a.createdAt - b.createdAt);
  const chargeByPerson = [...new Set(toCharge.map((movement) => movement.userId))].map((userId) => {
    const items = toCharge.filter((movement) => movement.userId === userId);
    return { member: { id: userId, name: items[0].userName }, movements: items, total: items.reduce((sum, movement) => sum + chargeableValue(movement, costs), 0) };
  });
  const people = employeeUsage(monthMovements.data, costs);
  const rows = usageReport({ products, procedures, appointments: appointments.data.filter((item) => item.status === "concluido"), movements: monthMovements.data });
  const loading = monthMovements.loading || pendingList.loading || unauthorizedList.loading;

  async function decide(movement: WithId<StockMovement>, decision: "autorizada" | "sem_autorizacao", why?: string) {
    setBusy(movement.id);
    try {
      await reviewMovement(session, movement, decision, why);
      toast.success(decision === "autorizada" ? "Retirada autorizada." : "Marcada como sem autorização.");
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior">
            <ChevronLeft />
          </Button>
          <p className="min-w-40 text-center font-medium first-letter:uppercase">{monthLabel(month)}</p>
          <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês">
            <ChevronRight />
          </Button>
        </div>
        <Button variant="outline" onClick={() => setCounting(true)}>
          <ClipboardList /> Contar o estoque
        </Button>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          {queue.length === 0 && chargeByPerson.length === 0 && (
            <Alert>
              <ShieldAlert />
              <AlertDescription>Nada esperando conferência. Retiradas manuais e usos acima do padrão aparecem aqui assim que alguém registrar.</AlertDescription>
            </Alert>
          )}

          {queue.length > 0 && (
            <section className="grid gap-3">
              <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
                Retiradas para conferir <Badge variant="secondary">{queue.length}</Badge>
                <Hint>Quem não é da gestão só retira com motivo e explicação, e a retirada fica aqui. Autorize o que faz sentido; o que não tinha autorização pode ser cobrado no salário.</Hint>
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {queue.map((movement) => (
                  <MovementCard key={movement.id} movement={movement} unit={units.get(movement.productId) ?? ""} value={chargeableValue(movement, costs)}>
                    {movement.userId === uid ? (
                      <span className="text-xs text-muted-foreground">Outra pessoa da gestão precisa conferir a sua retirada.</span>
                    ) : (
                      <>
                        <Button variant="outline" size="sm" disabled={busy === movement.id} onClick={() => setDeclining(movement)}>
                          <X /> Sem autorização
                        </Button>
                        <Button size="sm" disabled={busy === movement.id} onClick={() => decide(movement, "autorizada")}>
                          {busy === movement.id ? <Spinner /> : <Check />} Autorizar
                        </Button>
                      </>
                    )}
                  </MovementCard>
                ))}
              </div>
            </section>
          )}

          {chargeByPerson.length > 0 && (
            <section className="grid gap-3">
              <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
                Sem autorização, ainda não cobradas <Badge variant="destructive">{toCharge.length}</Badge>
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {chargeByPerson.map((person) => (
                  <Card key={person.member.id}>
                    <CardHeader>
                      <CardTitle className="flex flex-wrap items-center gap-2">
                        {person.member.name} <span className="tabular-nums text-destructive">{formatMoney(person.total)}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-1 text-sm">
                      {person.movements.map((movement) => (
                        <p key={movement.id} className="break-words">
                          {decimal(movement.quantity)} {units.get(movement.productId)} de {movement.productName} · {formatDateTime(movement.createdAt)}
                          {movement.reviewNote ? <span className="text-muted-foreground"> · {movement.reviewNote}</span> : ""}
                        </p>
                      ))}
                    </CardContent>
                    <CardFooter className="justify-end">
                      {canRelease ? (
                        <Button size="sm" variant="destructive" onClick={() => setCharging({ member: person.member, movements: person.movements })}>
                          Cobrar no salário
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Só o administrador lança desconto no salário.</span>
                      )}
                    </CardFooter>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section className="grid gap-3">
            <h2 className="font-heading text-lg font-semibold">Uso por funcionário em {monthLabel(month)}</h2>
            {people.length === 0 ? (
              <EmptyState icon={ClipboardList} title="Ninguém retirou fora do padrão neste mês" description="Aparecem aqui as retiradas manuais e os usos acima do padrão de cada pessoa." />
            ) : (
              <div className="rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pessoa</TableHead>
                      <TableHead className="text-right">Retiradas manuais</TableHead>
                      <TableHead className="text-right">Acima do padrão</TableHead>
                      <TableHead className="text-right">Para conferir</TableHead>
                      <TableHead className="text-right">Sem autorização</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {people.map((person) => (
                      <TableRow key={person.userId}>
                        <TableCell className="font-medium">{person.userName}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {person.withdrawals} · {formatMoney(person.withdrawalValue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {person.overCount} · {formatMoney(person.overValue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{person.pending}</TableCell>
                        <TableCell className={cn("text-right tabular-nums", person.unauthorizedValue > 0 && "font-medium text-destructive")}>{formatMoney(person.unauthorizedValue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>

          <section className="grid gap-3">
            <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
              Previsto x usado em {monthLabel(month)}
              <Hint>Previsto = consumo padrão de cada procedimento concluído no mês. Usado = o que saiu do estoque nos atendimentos. Retiradas manuais e diferenças de contagem aparecem à parte.</Hint>
            </h2>
            {rows.length === 0 ? (
              <EmptyState icon={ClipboardList} title="Sem consumo no mês" description="Quando houver atendimentos concluídos ou retiradas, o comparativo aparece aqui." />
            ) : (
              <div className="rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Produto</TableHead>
                      <TableHead className="text-right">Previsto</TableHead>
                      <TableHead className="text-right">Usado</TableHead>
                      <TableHead className="text-right">A mais</TableHead>
                      <TableHead className="text-right">Retiradas manuais</TableHead>
                      <TableHead className="text-right">Contagem</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.productId}>
                        <TableCell className="font-medium whitespace-normal break-words">{row.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatQty(row.expected, row.unit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatQty(row.used, row.unit)}
                        </TableCell>
                        <TableCell className={cn("text-right tabular-nums", row.over > QTY_EPSILON && "font-medium text-destructive")}>{row.over > QTY_EPSILON ? `+${decimal(row.over)}` : "—"}</TableCell>
                        <TableCell className={cn("text-right tabular-nums", row.manual > 0 && "font-medium text-warning")}>{row.manual > 0 ? formatQty(row.manual, row.unit) : "—"}</TableCell>
                        <TableCell className={cn("text-right tabular-nums", row.counted < 0 && "font-medium text-destructive")}>{row.counted !== 0 ? `${row.counted > 0 ? "+" : ""}${formatQty(row.counted, row.unit)}` : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        </>
      )}

      {counting && <CountDialog products={products} onClose={() => setCounting(false)} />}
      {charging && <ChargeDialog member={charging.member} movements={charging.movements} costs={costs} onClose={() => setCharging(null)} />}
      <Dialog open={declining !== null} onOpenChange={(open) => !open && setDeclining(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Marcar como sem autorização?</DialogTitle>
            <DialogDescription className="break-words">
              {declining ? `${declining.userName}: ${decimal(declining.quantity)} de ${declining.productName}` : ""}. A pessoa é avisada e a administração pode cobrar no salário.
            </DialogDescription>
          </DialogHeader>
          <Field label="Por que não foi autorizada? (obrigatório)">{(id) => <Textarea id={id} rows={3} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclining(null)}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              disabled={note.trim().length < 3 || busy !== null}
              onClick={async () => {
                if (declining && (await decide(declining, "sem_autorizacao", note))) {
                  setDeclining(null);
                  setNote("");
                }
              }}
            >
              Marcar sem autorização
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
