"use client";

import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  HandCoins,
  Megaphone,
  Scale,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { DayChecklist } from "@/components/agenda/day-checklist";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader, Spinner, StatCard } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { InsightsList } from "@/components/finance/insights";
import { useAppointmentsBetween, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useFinanceData } from "@/hooks/use-finance";
import { useList } from "@/hooks/use-realtime";
import { seedDemoData } from "@/lib/actions";
import { earningsByProfessional, incomeBetween, monthlySeries, summarize, topProcedures } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { formatDateLong, formatMoney, monthLabel, monthRange, todayISO } from "@/lib/format";
import { noticeVisible, type Notice, type Purchase, type Transaction, type WithId } from "@/lib/types";

const chartConfig = {
  income: { label: "Receitas", color: "var(--chart-1)" },
  expense: { label: "Despesas", color: "var(--chart-2)" },
} satisfies ChartConfig;

/** Avisos de gestao no Inicio: meses superados, perdas da semana, pagamentos em aberto e baixas de estoque. */
function ManagementAlerts() {
  const finance = useFinanceData();
  const { clinic } = useSession();
  if (finance.loading) return null;
  const month = finance.today.slice(0, 7);
  const income = incomeBetween(finance.transactions, `${month}-01`, `${month}-31`);
  const goal = clinic.monthlyGoal ?? 0;
  const progress = goal > 0 ? Math.min(100, Math.round((income / goal) * 100)) : 0;
  const ranking = earningsByProfessional(finance.appointments.filter((item) => item.date.startsWith(month))).slice(0, 3);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Avisos de gestão</CardTitle>
        <CardDescription>Ganhos, perdas e pendências financeiras em tempo real.</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" asChild>
            <Link href="/financeiro">Painel financeiro</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {goal > 0 && (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">Meta do mês</span>
              <span className="tabular-nums">
                {formatMoney(income)} de {formatMoney(goal)} · <strong>{progress}%</strong>
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Meta do mês">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
            {income >= goal && <p className="text-xs font-medium text-success">Meta batida! Parabéns à equipe.</p>}
          </div>
        )}
        {ranking.length > 0 && (
          <div className="grid gap-1 text-sm">
            <span className="font-medium">Ranking do mês (receita dos atendimentos)</span>
            {ranking.map((row, index) => (
              <p key={row.professionalId} className="flex items-center justify-between">
                <span>
                  {index + 1}º {row.professionalName} <span className="text-muted-foreground">· {row.count} atendimento(s)</span>
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(row.revenue)}</span>
              </p>
            ))}
          </div>
        )}
        <InsightsList insights={finance.insights} limit={5} />
      </CardContent>
    </Card>
  );
}

function AdminCharts({ today }: { today: string }) {
  const { base } = useSession();
  const month = today.slice(0, 7);
  const { start, end, months } = monthRange(month, 6);
  const { data, loading } = useList<Transaction>(`${base}/transactions`, { orderBy: "date", startAt: start, endAt: end });
  const { data: purchases } = useList<Purchase>(`${base}/purchases`, { orderBy: "status", equalTo: "pendente" });

  const current = summarize(data.filter((item) => item.date.startsWith(month)));
  const series = monthlySeries(data, months).map((point) => ({
    label: monthLabel(point.month, "MMM"),
    income: point.income / 100,
    expense: point.expense / 100,
  }));

  return (
    <>
      <ManagementAlerts />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title="Receita do mês" value={formatMoney(current.income)} icon={TrendingUp} tone="success" />
        <StatCard
          title="Resultado do mês"
          value={formatMoney(current.profit)}
          icon={Scale}
          tone={current.profit >= 0 ? "success" : "destructive"}
        />
        <StatCard title="A receber" value={formatMoney(current.receivable)} icon={HandCoins} tone="warning" />
        <Link href="/compras">
          <StatCard
            title="Compras aguardando você"
            value={String(purchases.length)}
            icon={ShoppingCart}
            tone={purchases.length ? "warning" : "default"}
          />
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Receitas x despesas</CardTitle>
          <CardDescription>Últimos 6 meses, somente valores já pagos.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingBlock />
          ) : (
            <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
              <BarChart data={series} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} />
                <YAxis tickLine={false} axisLine={false} width={44} tickFormatter={(value: number) => (value >= 1000 ? `${value / 1000}k` : String(value))} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="income" fill="var(--color-income)" radius={4} />
                <Bar dataKey="expense" fill="var(--color-expense)" radius={4} />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function UnreadNoticesBanner({ unread }: { unread: WithId<Notice>[] }) {
  if (unread.length === 0) return null;
  return (
    <Link href="/avisos" className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 hover:bg-primary/10">
      <Megaphone className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{unread.length === 1 ? "1 aviso não lido" : `${unread.length} avisos não lidos`}</span>
        <span className="block truncate text-muted-foreground">{unread[0].title}</span>
      </span>
      {unread.some((notice) => notice.priority === "urgente") && <Badge variant="destructive">Urgente</Badge>}
    </Link>
  );
}

/** Inicio do acesso "apoio" (ex.: faxineira): avisos da equipe e pedido de material, sem dados de clientes. */
function SupportDashboard() {
  const { base, uid, name, isAdmin } = useSession();
  const [today] = useState(todayISO);
  const { data: notices, loading } = useList<Notice>(`${base}/notices`);
  const sorted = [...notices].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
  const unread = sorted.filter((notice) => noticeVisible(notice, uid, isAdmin) && !notice.readBy?.[uid]);

  return (
    <>
      <PageHeader title={`Olá, ${name.split(" ")[0]}`} description={formatDateLong(today)}>
        <Button asChild>
          <Link href="/compras">
            <ShoppingCart /> Solicitar material
          </Link>
        </Button>
      </PageHeader>
      <UnreadNoticesBanner unread={unread} />
      <Card>
        <CardHeader>
          <CardTitle>Avisos da equipe</CardTitle>
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <Link href="/avisos">Ver todos</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingBlock />
          ) : sorted.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhum aviso por enquanto.</p>
          ) : (
            <ul className="grid gap-1.5">
              {sorted.slice(0, 5).map((notice) => (
                <li key={notice.id}>
                  <Link href="/avisos" className="flex items-center gap-2 rounded-lg border px-2.5 py-2 hover:bg-muted">
                    <span className="min-w-0 flex-1 truncate font-medium">{notice.title}</span>
                    {!notice.readBy?.[uid] && <Badge>Novo</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default function DashboardPage() {
  const { role } = useSession();
  return role === "apoio" ? <SupportDashboard /> : <ClinicDashboard />;
}

function ClinicDashboard() {
  const session = useSession();
  const { base, uid, isAdmin } = session;
  const [today] = useState(todayISO);
  const month = today.slice(0, 7);
  const { start, end } = monthRange(month);
  const monthAppointments = useAppointmentsBetween(start, end);
  const { procedures, loading: loadingProcedures } = useProcedures();
  const { products } = useProducts();
  const { data: notices } = useList<Notice>(`${base}/notices`);
  const [seeding, setSeeding] = useState(false);

  const visible = monthAppointments.data.filter((item) => isAdmin || item.professionalId === uid);
  const todayAppointments = visible.filter((item) => item.date === today).sort((a, b) => a.start.localeCompare(b.start));
  const done = visible.filter((item) => item.status === "concluido");
  const myCommission = done.filter((item) => item.professionalId === uid).reduce((sum, item) => sum + (item.commission ?? 0), 0);
  const low = products.filter((item) => item.quantity <= item.minQuantity);
  const unread = notices.filter((notice) => noticeVisible(notice, uid, isAdmin) && !notice.readBy?.[uid]).sort((a, b) => b.createdAt - a.createdAt);
  const ranking = topProcedures(visible);

  async function seed() {
    setSeeding(true);
    try {
      await seedDemoData(session);
      toast.success("Dados de exemplo criados: procedimentos, produtos e clientes.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setSeeding(false);
  }

  return (
    <>
      <PageHeader title={`Olá, ${session.name.split(" ")[0]}`} description={formatDateLong(today)}>
        <Button asChild>
          <Link href="/chat">
            <CalendarCheck /> Agendar
          </Link>
        </Button>
      </PageHeader>

      {isAdmin && !loadingProcedures && procedures.length === 0 && (
        <EmptyState
          icon={Sparkles}
          title="Sua clínica está pronta para configurar"
          description="Cadastre procedimentos, estoque e equipe — ou carregue dados de exemplo para explorar o sistema."
        >
          <Button onClick={seed} disabled={seeding}>
            {seeding && <Spinner />} Carregar dados de exemplo
          </Button>
          <Button variant="outline" asChild>
            <Link href="/procedimentos">Cadastrar procedimentos</Link>
          </Button>
        </EmptyState>
      )}

      <UnreadNoticesBanner unread={unread} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title={isAdmin ? "Atendimentos hoje" : "Meus atendimentos hoje"} value={String(todayAppointments.length)} icon={CalendarDays} />
        <StatCard title="Concluídos no mês" value={String(done.length)} icon={CalendarCheck} tone="success" />
        <StatCard title="Minha comissão no mês" value={formatMoney(myCommission)} icon={HandCoins} />
        <Link href="/estoque">
          <StatCard title="Itens com estoque baixo" value={String(low.length)} icon={AlertTriangle} tone={low.length ? "warning" : "success"} />
        </Link>
      </div>

      {isAdmin && <AdminCharts today={today} />}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Atendimentos de hoje</CardTitle>
            <CardAction>
              <Button variant="outline" size="sm" asChild>
                <Link href="/agenda">Abrir agenda</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {monthAppointments.loading ? (
              <LoadingBlock />
            ) : (
              <DayChecklist appointments={todayAppointments} emptyText="Nenhum atendimento para hoje." />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Procedimentos que mais faturaram</CardTitle>
            <CardDescription className="first-letter:uppercase">{monthLabel(month)}</CardDescription>
          </CardHeader>
          <CardContent>
            {ranking.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nenhum atendimento concluído neste mês.</p>
            ) : (
              <ul className="grid gap-2.5">
                {ranking.map((row) => (
                  <li key={row.name} className="grid gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{row.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {row.count}x · {formatMoney(row.revenue)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(row.revenue / (ranking[0].revenue || 1)) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
