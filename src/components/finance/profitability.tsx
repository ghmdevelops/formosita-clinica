"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState, LoadingBlock } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useProcedures } from "@/hooks/use-clinic";
import { useFinanceData } from "@/hooks/use-finance";
import { addDaysISO, profitByProcedure } from "@/lib/finance";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const PERIODS = { "30": "Últimos 30 dias", "90": "Últimos 90 dias", mes: "Este mês" } as const;
type Period = keyof typeof PERIODS;

/**
 * Rentabilidade por procedimento: receita - material (ficha do procedimento x custo atual) - comissao - taxa de cartao.
 * Mostra o que mais da lucro, a margem de cada um e quais procedimentos estao dando prejuizo.
 */
export function ProcedureProfitability() {
  const finance = useFinanceData();
  const { procedures } = useProcedures();
  const [period, setPeriod] = useState<Period>("30");

  const rows = useMemo(() => {
    const start = period === "mes" ? `${finance.today.slice(0, 7)}-01` : addDaysISO(finance.today, -Number(period));
    const inRange = finance.appointments.filter((item) => item.date >= start && item.date <= finance.today);
    const fees = new Map<string, number>();
    for (const item of finance.transactions) {
      if (item.appointmentId && item.fee) fees.set(item.appointmentId, (fees.get(item.appointmentId) ?? 0) + item.fee);
    }
    return profitByProcedure(inRange, procedures, finance.costs, fees);
  }, [finance.appointments, finance.transactions, finance.costs, finance.today, procedures, period]);

  if (finance.loading) return <LoadingBlock />;
  const total = rows.reduce((sum, row) => ({ revenue: sum.revenue + row.revenue, profit: sum.profit + row.profit }), { revenue: 0, profit: 0 });
  const best = rows.filter((row) => row.revenue > 0).sort((a, b) => b.marginPct - a.marginPct)[0];
  const losing = rows.filter((row) => row.profit < 0);
  const peak = Math.max(...rows.map((row) => Math.abs(row.profit)), 1);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Receita − material − comissão − taxa de cartão, nos atendimentos concluídos.</p>
        <Select value={period} onValueChange={(value) => setPeriod(value as Period)}>
          <SelectTrigger className="w-44" aria-label="Período">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PERIODS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={TrendingUp} title="Sem atendimentos concluídos no período" description="A rentabilidade aparece conforme os atendimentos são concluídos." />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Lucro dos procedimentos</CardDescription>
                <CardTitle className={cn("text-2xl tabular-nums", total.profit < 0 && "text-destructive")}>{formatMoney(total.profit)}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Margem média {total.revenue > 0 ? `${Math.round((total.profit / total.revenue) * 1000) / 10}%` : "—"} sobre {formatMoney(total.revenue)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Melhor margem</CardDescription>
                <CardTitle className="text-lg">{best ? best.name : "—"}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">{best ? `${best.marginPct}% · ${formatMoney(best.perSession)} por atendimento` : "Sem receita no período"}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Com prejuízo</CardDescription>
                <CardTitle className={cn("text-2xl tabular-nums", losing.length > 0 && "text-destructive")}>{losing.length}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {losing.length ? losing.map((row) => row.name).join(", ") : "Nenhum procedimento abaixo de zero"}
              </CardContent>
            </Card>
          </div>

          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">#</TableHead>
                  <TableHead>Procedimento</TableHead>
                  <TableHead className="text-right">Atend.</TableHead>
                  <TableHead className="text-right">Receita</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Material</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Comissão</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Taxas</TableHead>
                  <TableHead className="text-right">Lucro</TableHead>
                  <TableHead className="min-w-36">Margem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-muted-foreground tabular-nums">{index + 1}</TableCell>
                    <TableCell className="whitespace-normal [overflow-wrap:anywhere] lg:whitespace-nowrap">
                      <span className="font-medium">{row.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {row.category} · {formatMoney(row.perSession)} por atendimento
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(row.revenue)}</TableCell>
                    <TableCell className="hidden text-right text-muted-foreground tabular-nums md:table-cell">{formatMoney(row.material)}</TableCell>
                    <TableCell className="hidden text-right text-muted-foreground tabular-nums md:table-cell">{formatMoney(row.commission)}</TableCell>
                    <TableCell className="hidden text-right text-muted-foreground tabular-nums lg:table-cell">{formatMoney(row.fees)}</TableCell>
                    <TableCell className={cn("text-right font-medium tabular-nums", row.profit < 0 ? "text-destructive" : "text-success")}>{formatMoney(row.profit)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                          <div className={cn("h-full rounded-full", row.profit < 0 ? "bg-destructive" : "bg-success")} style={{ width: `${(Math.abs(row.profit) / peak) * 100}%` }} />
                        </div>
                        <Badge variant="outline" className="w-16 justify-center tabular-nums">
                          {row.profit < 0 ? <TrendingDown className="text-destructive" /> : null}
                          {row.marginPct}%
                        </Badge>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs text-muted-foreground">
            Material calculado pela ficha atual de cada procedimento e pelo custo atual dos produtos. Sessões de pacote entram pelo valor do procedimento. As taxas de cartão
            aparecem para pagamentos registrados depois de cadastrar as taxas em Configurações.
          </p>
        </>
      )}
    </div>
  );
}
