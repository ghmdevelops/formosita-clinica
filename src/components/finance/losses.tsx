"use client";

import { Boxes, CalendarX2, PackageMinus, UserX } from "lucide-react";
import { StatusBadge } from "@/components/agenda/appointment-details";
import { EmptyState, StatCard } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { lossSummary, stockSummary, weekRange } from "@/lib/finance";
import { formatDate, formatMoney, monthLabel } from "@/lib/format";
import type { Appointment, StockMovement, WithId } from "@/lib/types";

/** Perdas do mes escolhido: atendimentos que nao aconteceram (faltas/cancelamentos) e baixas de estoque. */
export function FinanceLosses({
  month,
  today,
  monthAppointments,
  recentAppointments,
  movements,
  costs,
}: {
  month: string;
  today: string;
  monthAppointments: WithId<Appointment>[];
  /** Atendimentos recentes (inclui a semana atual) para o resumo da semana. */
  recentAppointments: WithId<Appointment>[];
  movements: WithId<StockMovement>[];
  costs: Map<string, number>;
}) {
  const start = `${month}-01`;
  const end = `${month}-31`;
  const lost = lossSummary(monthAppointments, start, end);
  const week = weekRange(today);
  const weekLost = lossSummary(recentAppointments, week.start, week.end);
  const stock = stockSummary(movements, (productId) => costs.get(productId) ?? 0, start, end);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Perdido na semana"
          value={formatMoney(weekLost.value)}
          hint={`${weekLost.noShows} falta(s) · ${weekLost.cancelled} cancelamento(s)`}
          icon={CalendarX2}
          tone={weekLost.count ? "warning" : "success"}
        />
        <StatCard
          title="Faltas no mês"
          value={String(lost.noShows)}
          hint={formatMoney(lost.items.filter((item) => item.status === "faltou").reduce((sum, item) => sum + item.price, 0))}
          icon={UserX}
          tone={lost.noShows ? "warning" : "success"}
        />
        <StatCard
          title="Materiais usados"
          value={formatMoney(stock.consumptionValue)}
          hint="Baixado pelos atendimentos"
          icon={Boxes}
        />
        <StatCard
          title="Baixas manuais"
          value={formatMoney(stock.lossValue)}
          hint={`${stock.lossCount} lançamento(s)`}
          icon={PackageMinus}
          tone={stock.lossCount ? "warning" : "success"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Atendimentos que não aconteceram</CardTitle>
          <CardDescription>
            Faltas e cancelamentos de {monthLabel(month)}: {formatMoney(lost.value)} que deixaram de entrar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {lost.count === 0 ? (
            <EmptyState icon={CalendarX2} title="Nenhuma perda no mês" description="Sem faltas nem cancelamentos neste mês." />
          ) : (
            <div className="rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead className="hidden sm:table-cell">Procedimento</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lost.items.slice(0, 30).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">{formatDate(item.date, "dd/MM")}</TableCell>
                      <TableCell className="font-medium whitespace-normal [overflow-wrap:anywhere]">{item.clientName}</TableCell>
                      <TableCell className="hidden whitespace-normal [overflow-wrap:anywhere] sm:table-cell">{item.procedureName}</TableCell>
                      <TableCell>
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(item.price)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Baixas de estoque</CardTitle>
          <CardDescription>
            Saídas manuais de {monthLabel(month)} (perda, vencimento, uso avulso), valorizadas pelo custo atual do produto. As baixas dos atendimentos somam{" "}
            {formatMoney(stock.consumptionValue)}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {stock.losses.length === 0 ? (
            <EmptyState icon={PackageMinus} title="Nenhuma baixa manual" description="Saídas avulsas registradas em Estoque aparecem aqui." />
          ) : (
            <div className="rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead className="hidden sm:table-cell">Motivo</TableHead>
                    <TableHead className="hidden md:table-cell">Quem</TableHead>
                    <TableHead className="text-right">Custo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stock.losses.slice(0, 40).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">{formatDate(row.date, "dd/MM")}</TableCell>
                      <TableCell className="font-medium whitespace-normal [overflow-wrap:anywhere]">
                        {row.productName} <span className="text-xs font-normal text-muted-foreground">({row.quantity})</span>
                      </TableCell>
                      <TableCell className="hidden max-w-60 truncate sm:table-cell">{row.reason || "—"}</TableCell>
                      <TableCell className="hidden md:table-cell">{row.userName}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(row.value)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
