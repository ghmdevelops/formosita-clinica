"use client";

import { ChevronLeft, ChevronRight, HandCoins, Plus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { PayDialog } from "@/components/bills/pay-dialog";
import { Hint } from "@/components/hint";
import { DiscountRow } from "@/components/payroll/discounts-panel";
import { AdminOnly, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, Spinner, StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { MemberDialog } from "@/components/team/member-dialog";
import { useAppointmentsBetween, useMembers, useSalaryDiscounts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { cancelSalaryDiscount, createSalaryDiscount } from "@/lib/actions";
import { billOccurrences } from "@/lib/bills";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, monthLabel, monthRange, shiftMonth, todayISO } from "@/lib/format";
import { managesOwners, ownershipOf } from "@/lib/owners";
import { findSalaryBill, payrollRows, payrollTotals, type PayrollRow } from "@/lib/payroll";
import { DISCOUNT_KIND_LABEL, ROLE_LABEL, type Bill, type BillPayment, type DiscountKind } from "@/lib/types";
import { cn } from "@/lib/utils";

function DiscountDialog({ rows, initial, month, onClose }: { rows: PayrollRow[]; initial: string; month: string; onClose: () => void }) {
  const session = useSession();
  const [memberId, setMemberId] = useState(initial);
  const [kind, setKind] = useState<DiscountKind>("falta");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const [forMonth, setForMonth] = useState(month);
  const [pending, setPending] = useState(false);
  const member = rows.find((row) => row.member.id === memberId)?.member;
  const thisMonth = todayISO().slice(0, 7);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!member) return;
    setPending(true);
    try {
      await createSalaryDiscount(session, { member: { id: member.id, name: member.name }, month: forMonth, amount, kind, reason });
      toast.success(`Desconto lançado para ${member.name.split(" ")[0]}. Ela(e) foi avisada(o).`);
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
          <DialogTitle>Lançar desconto no salário</DialogTitle>
          <DialogDescription>A pessoa é avisada e vê o motivo e o valor no extrato dela, onde marca “estou ciente”. Confirme com o contador as regras para descontar do salário.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Pessoa">
            {(id) => (
              <Select value={memberId} onValueChange={setMemberId}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue placeholder="Escolha" />
                </SelectTrigger>
                <SelectContent>
                  {rows.map((row) => (
                    <SelectItem key={row.member.id} value={row.member.id}>
                      {row.member.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipo">
              {(id) => (
                <Select value={kind} onValueChange={(value) => setKind(value as DiscountKind)}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(DISCOUNT_KIND_LABEL) as DiscountKind[]).map((value) => (
                      <SelectItem key={value} value={value}>
                        {DISCOUNT_KIND_LABEL[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label="Valor">{(id) => <MoneyInput id={id} required value={amount} onChange={setAmount} />}</Field>
          </div>
          <Field label="Descontar na folha de">
            {(id) => (
              <Select value={forMonth} onValueChange={setForMonth}>
                <SelectTrigger id={id} className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([shiftMonth(thisMonth, -1), thisMonth, shiftMonth(thisMonth, 1), month])].sort().map((value) => (
                    <SelectItem key={value} value={value}>
                      {monthLabel(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Motivo (a pessoa vê)">{(id) => <Textarea id={id} rows={3} maxLength={300} required value={reason} onChange={(event) => setReason(event.target.value)} />}</Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Voltar
            </Button>
            <Button type="submit" variant="destructive" disabled={pending || !member || amount <= 0 || reason.trim().length < 3}>
              {pending && <Spinner />} Lançar desconto
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DetailsDialog({ row, month, onClose }: { row: PayrollRow; month: string; onClose: () => void }) {
  const session = useSession();
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const [pending, setPending] = useState(false);

  async function cancel(id: string) {
    const discount = row.discounts.find((item) => item.id === id);
    if (!discount) return;
    setPending(true);
    try {
      await cancelSalaryDiscount(session, discount, why);
      toast.success("Desconto cancelado. Ele continua no histórico.");
      setCancelling(null);
      setWhy("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {row.member.name} · {monthLabel(month)}
          </DialogTitle>
          <DialogDescription>
            Salário {formatMoney(row.base)} + comissões {formatMoney(row.commission)} − descontos {formatMoney(row.discountTotal)} = <strong>{formatMoney(row.net)}</strong>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {row.discounts.length === 0 && <p className="text-sm text-muted-foreground">Nenhum desconto neste mês.</p>}
          {row.discounts.map((discount) => (
            <DiscountRow key={discount.id} discount={discount}>
              {session.canRelease &&
                (cancelling === discount.id ? (
                  <div className="grid gap-2">
                    <Textarea aria-label="Motivo do cancelamento" rows={2} maxLength={300} placeholder="Por que está cancelando? (obrigatório)" value={why} onChange={(event) => setWhy(event.target.value)} />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="destructive" disabled={pending || why.trim().length < 5} onClick={() => cancel(discount.id)}>
                        {pending && <Spinner />} Cancelar desconto
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setCancelling(null)}>
                        Voltar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setCancelling(discount.id)}>
                    Cancelar este desconto
                  </Button>
                ))}
            </DiscountRow>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PayrollContent() {
  const { base, canRelease, uid, clinic } = useSession();
  const { members } = useMembers();
  const [today] = useState(todayISO);
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const { start, end } = monthRange(month);
  const bills = useList<Bill>(`${base}/bills`);
  const payments = useList<BillPayment>(`${base}/billPayments`, { orderBy: "month", equalTo: month });
  const appointments = useAppointmentsBetween(start, end);
  const { discounts, loading: loadingDiscounts } = useSalaryDiscounts();
  const [adding, setAdding] = useState<string | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [paying, setPaying] = useState<PayrollRow | null>(null);

  const occurrences = billOccurrences(bills.data, payments.data, month, today);
  const rows = payrollRows({ members, occurrences, appointments: appointments.data, discounts, month });
  const totals = payrollTotals(rows);
  const loading = bills.loading || payments.loading || appointments.loading || loadingDiscounts;
  const detailRow = rows.find((row) => row.member.id === details);
  const editingMember = members.find((item) => item.id === editing);
  const unseen = rows.reduce((sum, row) => sum + row.unacknowledged, 0);

  return (
    <>
      <PageHeader title="Pagamento e salários" description="Salário, comissões e descontos de cada pessoa da equipe no mês, com o valor líquido a pagar.">
        <Hint>
          Defina o salário de cada pessoa em “Salário” (ou em Equipe → Editar ficha): valor, dia do pagamento e dados para pagar. “Pagar” registra o pagamento e a despesa entra no Financeiro. Descontos por produtos
          retirados sem autorização vêm de Estoque → Controle de uso. Cada pessoa vê os próprios descontos no Extrato e marca “estou ciente”.
        </Hint>
        {canRelease && (
          <Button onClick={() => setAdding(rows[0]?.member.id ?? "")} disabled={rows.length === 0}>
            <Plus /> Lançar desconto
          </Button>
        )}
      </PageHeader>

      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior">
          <ChevronLeft />
        </Button>
        <p className="min-w-40 text-center font-medium first-letter:uppercase">{monthLabel(month)}</p>
        <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês">
          <ChevronRight />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Salários" value={formatMoney(totals.base)} icon={Users} />
        <StatCard title="Comissões" value={formatMoney(totals.commission)} icon={Users} />
        <StatCard title="Descontos" value={formatMoney(totals.discounts)} hint={unseen ? `${unseen} sem “estou ciente”` : undefined} icon={HandCoins} tone={totals.discounts ? "destructive" : "success"} />
        <StatCard title="Líquido a pagar" value={formatMoney(totals.net)} icon={Users} />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState icon={Users} title="Ninguém na folha deste mês" description="Cadastre a equipe e uma conta de salário por pessoa em Contas da empresa." />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pessoa</TableHead>
                <TableHead className="text-right">Salário</TableHead>
                <TableHead className="text-right">Comissões</TableHead>
                <TableHead className="text-right">Descontos</TableHead>
                <TableHead className="text-right">Líquido</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.member.id}>
                  <TableCell className="whitespace-normal break-words">
                    <span className="font-medium">{row.member.name}</span>
                    <span className="block text-xs text-muted-foreground">{row.member.jobTitle || ROLE_LABEL[row.member.role]}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.occurrence ? (
                      <>
                        {formatMoney(row.base)}
                        <span className="block">
                          <Badge variant={row.occurrence.status === "pago" ? "secondary" : "outline"}>{row.occurrence.status === "pago" ? "pago" : "a pagar"}</Badge>
                        </span>
                      </>
                    ) : (
                      (() => {
                        const configured = findSalaryBill(bills.data, row.member.id);
                        if (configured) return <span className="block text-xs text-muted-foreground">{formatMoney(configured.amount)} a partir de {monthLabel(configured.startDate.slice(0, 7))}</span>;
                        return canRelease ? (
                          <Button size="sm" variant="outline" onClick={() => setEditing(row.member.id)}>
                            Definir salário
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">sem salário</span>
                        );
                      })()
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(row.commission)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", row.discountTotal > 0 && "font-medium text-destructive")}>
                    {row.discountTotal > 0 ? `− ${formatMoney(row.discountTotal)}` : "—"}
                    {row.unacknowledged > 0 && <span className="block text-xs font-normal text-muted-foreground">{row.unacknowledged} sem ciente</span>}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatMoney(row.net)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      {row.occurrence && row.occurrence.status !== "pago" && (
                        <Button size="sm" onClick={() => setPaying(row)}>
                          Pagar
                        </Button>
                      )}
                      <Button size="sm" variant="outline" onClick={() => setDetails(row.member.id)}>
                        Detalhes
                      </Button>
                      {canRelease && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setEditing(row.member.id)}>
                            Salário
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setAdding(row.member.id)}>
                            Desconto
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(totals.base)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(totals.commission)}</TableCell>
                <TableCell className="text-right tabular-nums">{totals.discounts ? `− ${formatMoney(totals.discounts)}` : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(totals.net)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}

      {adding !== null && <DiscountDialog rows={rows} initial={adding} month={month} onClose={() => setAdding(null)} />}
      {editingMember && <MemberDialog key={editingMember.id} member={editingMember} bills={bills.data} locked={editingMember.id === uid || (ownershipOf(editingMember, editingMember.id, clinic) !== null && !managesOwners(members.find((item) => item.id === uid), uid, clinic))} tab="salario" onClose={() => setEditing(null)} />}
      {paying?.occurrence && (
        <PayDialog
          key={`${paying.occurrence.bill.id}-${paying.occurrence.month}`}
          occurrence={paying.occurrence}
          suggestions={paying.commission > 0 || paying.discountTotal > 0 ? [{ label: "Salário + comissões − descontos", amount: paying.net }] : []}
          onClose={() => setPaying(null)}
        />
      )}
      {detailRow && <DetailsDialog row={detailRow} month={month} onClose={() => setDetails(null)} />}
    </>
  );
}

export default function PayrollPage() {
  return (
    <AdminOnly>
      <PayrollContent />
    </AdminOnly>
  );
}
