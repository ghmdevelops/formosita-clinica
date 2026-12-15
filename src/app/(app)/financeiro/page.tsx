"use client";

import {
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Hourglass,
  Plus,
  Scale,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { useSession } from "@/components/auth-provider";
import {
  AdminOnly,
  EmptyState,
  Field,
  LoadingBlock,
  MoneyInput,
  PageHeader,
  StatCard,
  SubmitButton,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccountantReport } from "@/components/finance/accountant-report";
import { CashCard } from "@/components/finance/cash-card";
import { MonthClosing } from "@/components/finance/month-closing";
import { OwnerSummary } from "@/components/finance/owner-summary";
import { ReverseButton } from "@/components/finance/reverse-button";
import { CashFlowProjection } from "@/components/finance/cashflow";
import { ReceiptButton } from "@/components/payments/receipt-picker";
import { FinanceLosses } from "@/components/finance/losses";
import { FinanceOverview } from "@/components/finance/overview";
import { ProcedureProfitability } from "@/components/finance/profitability";
import { InsightsList } from "@/components/finance/insights";
import { useAppointmentsBetween } from "@/hooks/use-clinic";
import { useApprovals } from "@/hooks/use-approvals";
import { useFinanceData } from "@/hooks/use-finance";
import { useList } from "@/hooks/use-realtime";
import { recordTransaction, settleTransaction } from "@/lib/actions";
import { amountRemaining, earningsByProfessional, summarize } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { downloadCsv, formatDate, formatDateTime, formatInstallments, formatMoney, monthLabel, monthRange, shiftMonth, todayISO } from "@/lib/format";
import {
  PAYMENT_LABEL,
  type PaymentMethod,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
  type WithId,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const CATEGORIES: Record<TransactionType, string[]> = {
  receita: ["Procedimentos", "Venda de produtos", "Outras receitas"],
  despesa: ["Compra de material", "Aluguel", "Salários e comissões", "Água, luz e internet", "Marketing", "Impostos", "Outras despesas"],
};

type Filter = "todos" | TransactionType | "pendente";

function TransactionForm({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const [form, setForm] = useState(() => ({
    type: "despesa" as TransactionType,
    category: CATEGORIES.despesa[0],
    description: "",
    amount: 0,
    date: todayISO(),
    status: "pago" as TransactionStatus,
    method: "pix" as PaymentMethod,
  }));
  const [pending, setPending] = useState(false);
  const { needs, ask } = useAskApproval();
  const mustAsk = form.type === "despesa" && form.status === "pago" && needs(form.amount);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.amount <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    setPending(true);
    try {
      const input = { ...form, description: form.description.trim() };
      if (mustAsk) {
        await ask({ type: "despesa", amount: form.amount, title: input.description, payload: { kind: "lancamento", category: form.category, date: form.date, method: form.method } });
        toast.success(ASKED_MESSAGE);
      } else {
        await recordTransaction(session, input);
        toast.success("Lançamento registrado.");
      }
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Tabs value={form.type} onValueChange={(value) => set({ type: value as TransactionType, category: CATEGORIES[value as TransactionType][0] })}>
        <TabsList className="w-full">
          <TabsTrigger value="despesa">Despesa</TabsTrigger>
          <TabsTrigger value="receita">Receita</TabsTrigger>
        </TabsList>
      </Tabs>
      <Field label="Descrição">
        {(id) => <Input id={id} required maxLength={200} value={form.description} onChange={(e) => set({ description: e.target.value })} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor">{(id) => <MoneyInput id={id} required value={form.amount} onChange={(amount) => set({ amount })} />}</Field>
        <Field label="Data">{(id) => <Input id={id} type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />}</Field>
        <Field label="Categoria">
          {(id) => (
            <Select value={form.category} onValueChange={(category) => set({ category })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES[form.type].map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Forma de pagamento">
          {(id) => (
            <Select value={form.method} onValueChange={(method) => set({ method: method as PaymentMethod })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PAYMENT_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Situação">
        {(id) => (
          <Select value={form.status} onValueChange={(status) => set({ status: status as TransactionStatus })}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pago">{form.type === "receita" ? "Recebido" : "Pago"}</SelectItem>
              <SelectItem value="pendente">{form.type === "receita" ? "A receber" : "A pagar"}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>{mustAsk ? "Pedir aprovação" : "Lançar"}</SubmitButton>
      </DialogFooter>
    </form>
  );
}

function FinanceContent() {
  const session = useSession();
  const { base } = session;
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [filter, setFilter] = useState<Filter>("todos");
  const [creating, setCreating] = useState(false);
  const finance = useFinanceData();
  const { start, end } = monthRange(month);
  // 12 meses ate o mes escolhido: alimentam o grafico anual; os lancamentos do mes saem do mesmo conjunto.
  const year = monthRange(month, 12);
  const yearQuery = useList<Transaction>(`${base}/transactions`, { orderBy: "date", startAt: year.start, endAt: year.end });
  const loading = yearQuery.loading;
  const appointments = useAppointmentsBetween(start, end);

  const transactions = yearQuery.data
    .filter((item) => item.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  // Atendimentos concluidos sem pagamento registrado tambem sao "a receber" (nao viram lancamento ate serem pagos).
  const owed = finance.unpaid.filter((item) => item.date.startsWith(month)).reduce((sum, item) => sum + amountRemaining(item), 0);
  const summary = summarize(transactions);
  summary.receivable += owed;
  const visible = transactions.filter(
    (item) => filter === "todos" || (filter === "pendente" ? item.status === "pendente" : item.type === filter),
  );
  const earnings = earningsByProfessional(appointments.data);
  const totalCommission = earnings.reduce((sum, row) => sum + row.commission, 0);

  // Quitar: despesa acima do limite de aprovacao vira pedido (o administrador aprova); o resto quita na hora.
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  async function settle(item: WithId<Transaction>) {
    try {
      if (item.type === "despesa" && needs(item.amount)) {
        await ask({ type: "despesa", amount: item.amount, title: item.description, targetId: item.id, payload: { kind: "quitar" } });
        toast.success(ASKED_MESSAGE);
      } else {
        await settleTransaction(session, item);
        toast.success("Lançamento quitado.");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function exportCsv() {
    downloadCsv(`financeiro-${month}.csv`, [
      ["Data", "Tipo", "Categoria", "Descrição", "Forma", "Situação", "Valor (R$)"],
      ...transactions.map((item) => [
        formatDate(item.date),
        item.type,
        item.category,
        item.description,
        item.method ? [PAYMENT_LABEL[item.method], formatInstallments(item.installments, item.installmentValue)].filter(Boolean).join(" · ") : "",
        item.status,
        ((item.type === "receita" ? item.amount : -item.amount) / 100).toFixed(2).replace(".", ","),
      ]),
    ]);
  }

  return (
    <>
      <PageHeader title="Financeiro" description="Painel, avisos de ganhos e perdas, lançamentos, comissões e baixas de estoque.">
        <Button variant="outline" asChild>
          <Link href="/pagamentos">
            <CreditCard /> Pagamentos
          </Link>
        </Button>
        <AccountantReport month={month} transactions={transactions} />
        <Button variant="outline" onClick={exportCsv} disabled={transactions.length === 0}>
          <Download /> Exportar CSV
        </Button>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Novo lançamento
        </Button>
      </PageHeader>

      <section className="grid gap-2">
        <h2 className="font-heading text-lg font-semibold">Avisos</h2>
        {finance.loading ? <LoadingBlock /> : <InsightsList insights={finance.insights} />}
      </section>

      <CashCard />

      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior">
          <ChevronLeft />
        </Button>
        <p className="min-w-40 text-center font-medium first-letter:uppercase">{monthLabel(month)}</p>
        <Button variant="outline" size="icon-lg" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês">
          <ChevronRight />
        </Button>
      </div>

      <MonthClosing month={month} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard title="Receitas recebidas" value={formatMoney(summary.income)} icon={ArrowUpCircle} tone="success" />
        <StatCard title="Despesas pagas" value={formatMoney(summary.expense)} icon={ArrowDownCircle} tone="destructive" />
        <StatCard
          title="Resultado"
          value={formatMoney(summary.profit)}
          hint={`Comissões do mês: ${formatMoney(totalCommission)}`}
          icon={Scale}
          tone={summary.profit >= 0 ? "success" : "destructive"}
        />
        {summary.fees > 0 && <StatCard title="Taxas de cartão" value={formatMoney(summary.fees)} hint="Já descontadas do lucro" icon={CreditCard} tone="destructive" />}
        <StatCard title="A receber" value={formatMoney(summary.receivable)} icon={Clock} tone="warning" />
        <StatCard title="A pagar" value={formatMoney(summary.payable)} icon={Clock} tone="warning" />
      </div>

      <Tabs defaultValue="painel">
        <TabsList className="h-auto! flex-wrap justify-start">
          <TabsTrigger value="painel">Painel</TabsTrigger>
          <TabsTrigger value="resumo">Resumo do mês</TabsTrigger>
          <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
          <TabsTrigger value="comissoes">Comissões e ganhos</TabsTrigger>
          <TabsTrigger value="rentabilidade">Rentabilidade</TabsTrigger>
          <TabsTrigger value="fluxo">Fluxo de caixa</TabsTrigger>
          <TabsTrigger value="perdas">Perdas e estoque</TabsTrigger>
        </TabsList>

        <TabsContent value="painel">
          {loading ? (
            <LoadingBlock />
          ) : (
            <FinanceOverview
              month={month}
              monthTransactions={transactions}
              yearTransactions={yearQuery.data}
              monthAppointments={appointments.data}
            />
          )}
        </TabsContent>

        <TabsContent value="resumo">
          <OwnerSummary month={month} />
        </TabsContent>

        <TabsContent value="rentabilidade">
          <ProcedureProfitability />
        </TabsContent>

        <TabsContent value="fluxo">
          <CashFlowProjection />
        </TabsContent>

        <TabsContent value="perdas">
          <FinanceLosses
            month={month}
            today={finance.today}
            monthAppointments={appointments.data}
            recentAppointments={finance.appointments}
            movements={finance.movements}
            costs={finance.costs}
          />
        </TabsContent>

        <TabsContent value="lancamentos" className="grid gap-3">
          <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
            <SelectTrigger className="w-44" aria-label="Filtrar lançamentos">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="receita">Receitas</SelectItem>
              <SelectItem value="despesa">Despesas</SelectItem>
              <SelectItem value="pendente">Pendentes</SelectItem>
            </SelectContent>
          </Select>
          {loading ? (
            <LoadingBlock />
          ) : visible.length === 0 ? (
            <EmptyState icon={Wallet} title="Sem lançamentos" description="Atendimentos concluídos e compras recebidas entram aqui sozinhos." />
          ) : (
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead className="hidden md:table-cell">Forma</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="w-0" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">{formatDate(item.date, "dd/MM")}</TableCell>
                      <TableCell>
                        <span className="line-clamp-2 font-medium whitespace-normal [overflow-wrap:anywhere]">{item.description || item.category}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-xs whitespace-normal text-muted-foreground">
                          {item.category}
                          {item.status === "pendente" && (
                            <Badge variant="outline" className="border-warning/40 bg-warning/15">
                              {item.type === "receita" ? "A receber" : "A pagar"}
                            </Badge>
                          )}
                          {item.status === "estornado" && (
                            <Badge variant="outline" className="border-destructive/40 bg-destructive/10">
                              {item.type === "receita" ? "Estornado" : "Cancelada"}
                            </Badge>
                          )}
                        </span>
                        {item.reversal && (
                          <span className="block text-xs whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
                            {item.reversal.byName}, {formatDateTime(item.reversal.at)}: {item.reversal.reason}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {item.method ? PAYMENT_LABEL[item.method] : "—"}
                        {formatInstallments(item.installments, item.installmentValue) && (
                          <span className="block text-xs text-muted-foreground">{formatInstallments(item.installments, item.installmentValue)}</span>
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-medium whitespace-nowrap tabular-nums",
                          item.type === "receita" ? "text-success" : "text-destructive",
                          item.status === "estornado" && "text-muted-foreground line-through",
                        )}
                      >
                        {item.type === "receita" ? "+" : "−"} {formatMoney(item.amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-end gap-1">
                          {item.receipt && <ReceiptButton transactionId={item.id} />}
                          {item.status === "pendente" &&
                            (approvals.openFor("despesa", item.id) ? (
                              <Button variant="outline" size="sm" asChild>
                                <Link href="/aprovacoes" title="Pedido de aprovação em andamento">
                                  <Hourglass /> <span className="hidden sm:inline">Em aprovação</span>
                                </Link>
                              </Button>
                            ) : (
                              <Button variant="outline" size="sm" onClick={() => settle(item)}>
                                <Check /> <span className="hidden sm:inline">{item.type === "despesa" && needs(item.amount) ? "Pedir aprovação" : "Quitar"}</span>
                              </Button>
                            ))}
                          {item.status !== "estornado" && <ReverseButton transaction={item} />}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="comissoes">
          {earnings.length === 0 ? (
            <EmptyState icon={Wallet} title="Sem atendimentos concluídos no mês" description="As comissões são calculadas quando o atendimento é concluído." />
          ) : (
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Profissional</TableHead>
                    <TableHead className="text-right">Atendimentos</TableHead>
                    <TableHead className="text-right">Faturou</TableHead>
                    <TableHead className="text-right">Comissão</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {earnings.map((row) => (
                    <TableRow key={row.professionalId}>
                      <TableCell className="font-medium whitespace-normal [overflow-wrap:anywhere]">{row.professionalName}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(row.revenue)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatMoney(row.commission)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={3}>Total de comissões</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(totalCommission)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo lançamento</DialogTitle>
            <DialogDescription>Registre despesas fixas, contas a pagar ou receitas avulsas.</DialogDescription>
          </DialogHeader>
          {creating && <TransactionForm onDone={() => setCreating(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function FinancePage() {
  return (
    <AdminOnly>
      <FinanceContent />
    </AdminOnly>
  );
}
