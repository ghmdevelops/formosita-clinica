"use client";

import { CalendarCheck, Receipt, UserX } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { StatCard } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { dailyIncome, expensesByCategory, incomeByMethod, lossSummary, monthlySeries, topProcedures } from "@/lib/finance";
import { formatMoney, monthLabel, monthRange } from "@/lib/format";
import { PAYMENT_LABEL, type Appointment, type Transaction } from "@/lib/types";

const yearConfig = {
  income: { label: "Receitas", color: "var(--chart-1)" },
  expense: { label: "Despesas", color: "var(--chart-2)" },
} satisfies ChartConfig;

const dailyConfig = { value: { label: "Receita", color: "var(--chart-1)" } } satisfies ChartConfig;

const axisMoney = (value: number) => (value >= 1000 ? `${value / 1000}k` : String(value));

function Bars({ rows, empty }: { rows: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (rows.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="grid gap-3">
      {rows.map((row) => (
        <li key={row.label} className="grid gap-1 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 break-words sm:truncate">{row.label}</span>
            <span className="shrink-0 font-medium tabular-nums">
              {formatMoney(row.value)} <span className="text-xs font-normal text-muted-foreground">{Math.round((row.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Painel do mes escolhido: ticket medio, taxa de faltas, evolucao em 12 meses, receita por dia e distribuicoes. */
export function FinanceOverview({
  month,
  monthTransactions,
  yearTransactions,
  monthAppointments,
}: {
  month: string;
  monthTransactions: Transaction[];
  yearTransactions: Transaction[];
  monthAppointments: Appointment[];
}) {
  const done = monthAppointments.filter((item) => item.status === "concluido");
  const lost = lossSummary(monthAppointments, `${month}-01`, `${month}-31`);
  const ticket = done.length ? Math.round(done.reduce((sum, item) => sum + item.price, 0) / done.length) : 0;
  const lossRate = done.length + lost.count > 0 ? Math.round((lost.count / (done.length + lost.count)) * 100) : 0;

  const year = monthRange(month, 12);
  const series = monthlySeries(yearTransactions, year.months).map((point) => ({
    label: monthLabel(point.month, "MMM"),
    income: point.income / 100,
    expense: point.expense / 100,
  }));
  const days = dailyIncome(monthTransactions, month).map((point) => ({ day: point.day, value: point.value / 100 }));
  const methods = incomeByMethod(monthTransactions).map((row) => ({ label: row.method === "outros" ? "Outros" : PAYMENT_LABEL[row.method], value: row.value }));
  const categories = expensesByCategory(monthTransactions).map((row) => ({ label: row.category, value: row.value }));
  const procedures = topProcedures(monthAppointments, 6).map((row) => ({ label: `${row.name} (${row.count}x)`, value: row.revenue }));

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 md:grid-cols-3">
        <StatCard title="Atendimentos concluídos" value={String(done.length)} icon={CalendarCheck} tone="success" />
        <StatCard title="Ticket médio" value={formatMoney(ticket)} hint="Valor médio por atendimento concluído" icon={Receipt} />
        <StatCard
          title="Faltas e cancelamentos"
          value={`${lossRate}%`}
          hint={`${lost.count} atendimento(s) · ${formatMoney(lost.value)} que não renderam`}
          icon={UserX}
          tone={lossRate >= 15 ? "destructive" : lossRate > 0 ? "warning" : "success"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Receitas x despesas</CardTitle>
          <CardDescription>Últimos 12 meses até o mês escolhido, somente valores já pagos.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={yearConfig} className="aspect-auto h-64 w-full">
            <BarChart data={series} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={axisMoney} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="income" fill="var(--color-income)" radius={4} />
              <Bar dataKey="expense" fill="var(--color-expense)" radius={4} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Receita por dia</CardTitle>
          <CardDescription>Quanto entrou em cada dia de {monthLabel(month)}.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={dailyConfig} className="aspect-auto h-52 w-full">
            <BarChart data={days} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} interval={1} />
              <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={axisMoney} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="value" fill="var(--color-value)" radius={3} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Formas de pagamento</CardTitle>
            <CardDescription>Como os clientes pagaram no mês.</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars rows={methods} empty="Nenhuma receita recebida." />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Despesas por categoria</CardTitle>
            <CardDescription>Para onde o dinheiro foi.</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars rows={categories} empty="Nenhuma despesa paga." />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Procedimentos que mais rendem</CardTitle>
            <CardDescription>Receita dos atendimentos concluídos.</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars rows={procedures} empty="Nenhum atendimento concluído." />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
