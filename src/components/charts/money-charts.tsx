"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

/**
 * Graficos de dinheiro (Inicio e Financeiro). Ficam num arquivo so porque o `recharts` pesa mais de 400 KB: as telas os carregam por
 * components/charts/lazy-charts.tsx, DEPOIS de abrir, e nao no primeiro carregamento (que e o que o app instalado faz toda vez).
 */
const incomeExpense = {
  income: { label: "Receitas", color: "var(--chart-1)" },
  expense: { label: "Despesas", color: "var(--chart-2)" },
} satisfies ChartConfig;

const daily = { value: { label: "Receita", color: "var(--chart-1)" } } satisfies ChartConfig;

const axisMoney = (value: number) => (value >= 1000 ? `${value / 1000}k` : String(value));

/** Receitas x despesas, uma barra de cada por mes. Valores em reais. */
export function IncomeExpenseChart({ data, className }: { data: { label: string; income: number; expense: number }[]; className?: string }) {
  return (
    <ChartContainer config={incomeExpense} className={className}>
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={axisMoney} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="income" fill="var(--color-income)" radius={4} />
        <Bar dataKey="expense" fill="var(--color-expense)" radius={4} />
      </BarChart>
    </ChartContainer>
  );
}

/** Receita de cada dia do mes. Valores em reais. */
export function DailyIncomeChart({ data, className }: { data: { day: string; value: number }[]; className?: string }) {
  return (
    <ChartContainer config={daily} className={className}>
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} interval={1} />
        <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={axisMoney} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="value" fill="var(--color-value)" radius={3} />
      </BarChart>
    </ChartContainer>
  );
}
