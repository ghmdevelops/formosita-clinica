"use client";

import { AlertTriangle, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Landmark, Pencil, Plus, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ApprovalNotice, ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { useSession } from "@/components/auth-provider";
import { PayDialog } from "@/components/bills/pay-dialog";
import { Hint } from "@/components/hint";
import { AdminOnly, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, Spinner, StatCard } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useApprovals } from "@/hooks/use-approvals";
import { useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { saveItem, undoBillPayment } from "@/lib/actions";
import { billAttention, billOccurrences, billTotals, type BillOccurrence } from "@/lib/bills";
import { errorMessage } from "@/lib/firebase";
import { addDaysISO } from "@/lib/finance";
import { formatDate, formatMoney, monthLabel, shiftMonth, todayISO } from "@/lib/format";
import { BILL_CATEGORY_LABEL, PAYMENT_LABEL, type Bill, type BillCategory, type BillPayment, type PaymentMethod, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_STYLE = {
  pago: "border-success/40 bg-success/15",
  pendente: "border-border bg-muted",
  atrasado: "border-destructive/40 bg-destructive/10",
} as const;

function BillForm({ bill, onDone }: { bill: WithId<Bill> | null; onDone: () => void }) {
  const { base, uid, canRelease } = useSession();
  const { members } = useMembers();
  const [form, setForm] = useState({
    category: (bill?.category ?? "outros") as BillCategory,
    name: bill?.name ?? "",
    amount: bill?.amount ?? 0,
    startDate: bill?.startDate ?? addDaysISO(todayISO(), 7),
    monthly: (bill?.recurrence ?? "monthly") === "monthly",
    memberId: bill?.memberId ?? "",
    payMethod: (bill?.payMethod ?? "pix") as PaymentMethod,
    payInfo: bill?.payInfo ?? "",
    notes: bill?.notes ?? "",
  });
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const salary = form.category === "salario";

  function pickCategory(category: BillCategory) {
    // Sugere o nome da conta pelo tipo, sem sobrescrever o que a pessoa ja digitou.
    const suggested = Object.values(BILL_CATEGORY_LABEL);
    set({ category, name: !form.name || suggested.includes(form.name) ? BILL_CATEGORY_LABEL[category] : form.name, ...(category !== "salario" ? { memberId: "" } : {}) });
  }

  function pickMember(memberId: string) {
    const member = members.find((item) => item.id === memberId);
    set({ memberId, name: member ? `Salário · ${member.name}` : form.name });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const member = members.find((item) => item.id === form.memberId);
    if (form.name.trim().length < 2) return void toast.error("Dê um nome para a conta.");
    if (form.amount <= 0) return void toast.error("Informe o valor previsto.");
    if (salary && !member) return void toast.error("Escolha a pessoa da equipe que recebe o salário.");
    setPending(true);
    try {
      const data: Bill = {
        name: form.name.trim(),
        category: form.category,
        amount: form.amount,
        startDate: form.startDate,
        recurrence: form.monthly ? "monthly" : "none",
        ...(form.monthly ? { dueDay: Number(form.startDate.slice(8, 10)) } : {}),
        ...(salary && member ? { memberId: member.id, memberName: member.name, payMethod: form.payMethod, ...(form.payInfo.trim() ? { payInfo: form.payInfo.trim().slice(0, 200) } : {}) } : {}),
        ...(bill?.endDate ? { endDate: bill.endDate } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        active: bill?.active ?? true,
        createdBy: bill?.createdBy ?? uid,
        createdAt: bill?.createdAt ?? Date.now(),
      };
      await saveItem(`${base}/bills`, bill?.id ?? null, data);
      toast.success(bill ? "Conta atualizada." : "Conta cadastrada.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo">
          {(id) => (
            <Select value={form.category} onValueChange={(value) => pickCategory(value as BillCategory)}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(BILL_CATEGORY_LABEL) as BillCategory[])
                  .filter((key) => key !== "salario" || canRelease)
                  .map((key) => (
                    <SelectItem key={key} value={key}>
                      {BILL_CATEGORY_LABEL[key]}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        {salary ? (
          <Field label="Quem recebe">
            {(id) => (
              <Select value={form.memberId} onValueChange={pickMember}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue placeholder="Escolha da equipe" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-2rem)]">
                  {members
                    .filter((member) => member.active)
                    .map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        ) : (
          <Field label="Nome da conta">{(id) => <Input id={id} required value={form.name} onChange={(event) => set({ name: event.target.value })} />}</Field>
        )}
      </div>
      {salary && <Field label="Nome na lista">{(id) => <Input id={id} required value={form.name} onChange={(event) => set({ name: event.target.value })} />}</Field>}
      {salary && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Forma de pagamento">
            {(id) => (
              <Select value={form.payMethod} onValueChange={(value) => set({ payMethod: value as PaymentMethod })}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["pix", "dinheiro"] as PaymentMethod[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {PAYMENT_LABEL[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Dados para pagar" hint="Chave Pix, banco, agência e conta. Só a gestão vê.">
            {(id) => <Input id={id} maxLength={200} value={form.payInfo} onChange={(event) => set({ payInfo: event.target.value })} />}
          </Field>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor previsto">{(id) => <MoneyInput id={id} value={form.amount} onChange={(amount) => set({ amount })} />}</Field>
        <Field label={form.monthly ? "Primeiro vencimento" : "Vencimento"} hint={form.monthly ? "Depois repete no mesmo dia, todo mês." : undefined}>
          {(id) => <Input id={id} type="date" required value={form.startDate} onChange={(event) => set({ startDate: event.target.value })} />}
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={form.monthly} onCheckedChange={(value) => set({ monthly: value === true })} /> Repete todo mês (luz, água, aluguel, salário...)
      </label>
      <Field label="Observações (opcional)">{(id) => <Textarea id={id} rows={2} maxLength={300} value={form.notes} onChange={(event) => set({ notes: event.target.value })} />}</Field>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />} {bill ? "Salvar" : "Cadastrar conta"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UndoDialog({ payment, onClose }: { payment: WithId<BillPayment> | null; onClose: () => void }) {
  const session = useSession();
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  const mustAsk = !!payment?.transactionId && needs(payment.amount);
  const existing = payment?.transactionId ? approvals.openFor("estorno", payment.transactionId) : undefined;

  async function confirm() {
    if (!payment) return;
    setPending(true);
    try {
      if (mustAsk && payment.transactionId) {
        await ask({
          type: "estorno",
          amount: payment.amount,
          title: `Desfazer pagamento de conta (${payment.month}) · ${formatMoney(payment.amount)}`,
          reason,
          targetId: payment.transactionId,
          payload: { via: "conta", billPaymentId: payment.id },
        });
        toast.success(ASKED_MESSAGE);
      } else {
        await undoBillPayment(session, payment, reason);
        toast.success("Pagamento desfeito. A despesa foi estornada.");
      }
      setReason("");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Dialog open={!!payment} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Desfazer o pagamento?</DialogTitle>
          <DialogDescription>A despesa lançada no Financeiro é estornada (fica no histórico) e a conta volta a “em aberto”.</DialogDescription>
        </DialogHeader>
        <Field label="Motivo (obrigatório)">{(id) => <Textarea id={id} rows={3} maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />}</Field>
        {payment && <ApprovalNotice amount={payment.amount} what="desfazer este pagamento" />}
        {existing && <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">Já existe um pedido para desfazer este pagamento. Veja em Aprovações.</p>}
        <DialogFooter>
          <Button variant="destructive" disabled={pending || reason.trim().length < 5 || !!existing} onClick={confirm}>
            {pending && <Spinner />} {mustAsk ? "Pedir aprovação" : "Desfazer pagamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BillsContent() {
  const { base, canRelease } = useSession();
  const [today] = useState(todayISO);
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const bills = useList<Bill>(`${base}/bills`);
  const monthPayments = useList<BillPayment>(`${base}/billPayments`, { orderBy: "month", equalTo: month });
  const recentPayments = useList<BillPayment>(`${base}/billPayments`, { orderBy: "month", startAt: shiftMonth(today.slice(0, 7), -4) });
  const [editing, setEditing] = useState<WithId<Bill> | "new" | null>(null);
  const [paying, setPaying] = useState<BillOccurrence | null>(null);
  const [undoing, setUndoing] = useState<WithId<BillPayment> | null>(null);

  const occurrences = billOccurrences(bills.data, monthPayments.data, month, today);
  const totals = billTotals(occurrences);
  const attention = billAttention(bills.data, recentPayments.data, today);
  const loading = bills.loading || monthPayments.loading;

  return (
    <>
      <PageHeader title="Contas da empresa" description="Luz, água, internet, aluguel, salários e outras contas. Marque como paga e a despesa entra no Financeiro.">
        <Hint>
          Cadastre cada conta uma vez, com o primeiro vencimento e se repete todo mês. Salário: escolha a pessoa da equipe. Ao marcar como paga você informa o valor real, a data e a
          forma, e a despesa entra sozinha no Financeiro (categoria “Contas da empresa” ou “Salários”).
        </Hint>
        <Button onClick={() => setEditing("new")}>
          <Plus /> Nova conta
        </Button>
      </PageHeader>

      {(attention.overdue.length > 0 || attention.soon.length > 0) && (
        <Alert variant={attention.overdue.length > 0 ? "destructive" : "default"}>
          {attention.overdue.length > 0 ? <AlertTriangle /> : <CalendarClock />}
          <AlertTitle>{attention.overdue.length > 0 ? `${attention.overdue.length} conta(s) atrasada(s)` : `${attention.soon.length} conta(s) vencem em até 3 dias`}</AlertTitle>
          <AlertDescription>
            {[...attention.overdue, ...attention.soon]
              .slice(0, 4)
              .map((item) => `${item.bill.name} (${formatDate(item.dueDate, "dd/MM")})`)
              .join(" · ")}
            {attention.overdue.length > 0 && attention.soon.length > 0 ? ` · e ${attention.soon.length} vencendo em breve` : ""}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft />
        </Button>
        <span className="min-w-40 text-center text-sm font-medium first-letter:uppercase">{monthLabel(month)}</span>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Previsto no mês" value={formatMoney(totals.expected)} icon={Landmark} />
        <StatCard title="Pago" value={formatMoney(totals.paid)} icon={CheckCircle2} tone="success" />
        <StatCard title="Em aberto" value={formatMoney(totals.open)} icon={CalendarClock} tone="warning" />
        <StatCard title="Atrasado" value={formatMoney(totals.overdue)} icon={AlertTriangle} tone={totals.overdue > 0 ? "destructive" : "default"} />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : occurrences.length === 0 ? (
        <EmptyState icon={Landmark} title="Nenhuma conta neste mês" description="Cadastre luz, água, aluguel, salários... e elas aparecem aqui todo mês.">
          <Button onClick={() => setEditing("new")}>
            <Plus /> Nova conta
          </Button>
        </EmptyState>
      ) : (
        <ul className="grid gap-2">
          {occurrences.map((item) => (
            <li key={`${item.bill.id}-${item.month}`} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2.5">
              <div className="min-w-40 flex-1 sm:min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="truncate">{item.bill.name}</span>
                  <Badge variant="secondary">{BILL_CATEGORY_LABEL[item.bill.category]}</Badge>
                  {!item.bill.active && <Badge variant="outline">Encerrada</Badge>}
                </p>
                <p className="text-xs break-words text-muted-foreground">
                  {item.status === "pago" && item.payment
                    ? `Paga em ${formatDate(item.payment.paidDate ?? item.dueDate)} por ${item.payment.paidByName ?? "—"}${item.payment.method ? ` · ${PAYMENT_LABEL[item.payment.method as PaymentMethod] ?? item.payment.method}` : ""}`
                    : `Vence em ${formatDate(item.dueDate)}${item.daysLate > 0 ? ` · atrasada há ${item.daysLate} dia(s)` : item.daysLate === 0 ? " · vence hoje" : ` · em ${-item.daysLate} dia(s)`}`}
                  {item.bill.notes ? ` · ${item.bill.notes}` : ""}
                </p>
              </div>
              <Badge variant="outline" className={cn(STATUS_STYLE[item.status])}>
                {item.status === "pago" ? "Paga" : item.status === "atrasado" ? "Atrasada" : "A pagar"}
              </Badge>
              <span className="w-28 text-right font-semibold tabular-nums">{formatMoney(item.amount)}</span>
              <div className="ml-auto flex items-center gap-1">
                {item.status !== "pago" ? (
                  <Button size="sm" onClick={() => setPaying(item)}>
                    <CheckCircle2 /> Pagar
                  </Button>
                ) : (
                  item.payment && (
                    <Button size="icon-sm" variant="ghost" aria-label="Desfazer pagamento" title="Desfazer pagamento" onClick={() => setUndoing(item.payment ?? null)}>
                      <Undo2 />
                    </Button>
                  )
                )}
                {(item.bill.category !== "salario" || canRelease) && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Editar ${item.bill.name}`} onClick={() => setEditing(item.bill)}>
                    <Pencil />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Nova conta" : "Editar conta"}</DialogTitle>
            <DialogDescription>Valor e vencimento valem para os meses que ainda não foram pagos.</DialogDescription>
          </DialogHeader>
          {editing && <BillForm key={editing === "new" ? "new" : editing.id} bill={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      {paying && <PayDialog key={`${paying.bill.id}-${paying.month}`} occurrence={paying} onClose={() => setPaying(null)} />}
      <UndoDialog payment={undoing} onClose={() => setUndoing(null)} />
    </>
  );
}

export default function BillsPage() {
  return (
    <AdminOnly>
      <BillsContent />
    </AdminOnly>
  );
}
