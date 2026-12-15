"use client";

import {
  AlertTriangle,
  CalendarCheck,
  CalendarDays,
  HandCoins,
  Megaphone,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { FlowerWatermark } from "@/components/brand-mark";
import { DayChecklist } from "@/components/agenda/day-checklist";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, Spinner, StatCard } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { InsightsList } from "@/components/finance/insights";
import { useAppointmentsBetween, useMembers, useProcedures, useProducts } from "@/hooks/use-clinic";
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
              <p key={row.professionalId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  {index + 1}º {row.professionalName} <span className="text-muted-foreground">· {row.count} atendimento(s)</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatMoney(row.revenue)}</span>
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

/** Faixa de boas-vindas do Inicio: data, saudacao, resumo do dia e a acao principal, sobre um brilho suave nas cores do tema. */
function Welcome({ name, date, summary, children }: { name: string; date: string; summary: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card px-5 py-6 sm:px-8 sm:py-8">
      <div aria-hidden className="pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-primary/15 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/4 size-64 rounded-full bg-chart-3/15 blur-3xl" />
      <FlowerWatermark className="-right-24 -bottom-48 size-[24rem] text-leaf opacity-[0.11] sm:-right-36 sm:-bottom-72 sm:size-[36rem] dark:opacity-[0.1]" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground first-letter:uppercase">{date}</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight break-words sm:text-4xl">Olá, {name}</h1>
          <p className="mt-2 text-sm break-words text-muted-foreground">{summary}</p>
        </div>
        {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
      </div>
    </section>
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
      <Welcome name={name.split(" ")[0]} date={formatDateLong(today)} summary="Avisos da equipe e pedido de material em um só lugar.">
        <Button asChild size="lg" className="rounded-full px-5">
          <Link href="/compras">
            <ShoppingCart /> Solicitar material
          </Link>
        </Button>
      </Welcome>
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
  const { members } = useMembers();
  const { data: notices } = useList<Notice>(`${base}/notices`);
  const [seeding, setSeeding] = useState(false);
  // O administrador ainda nao liberou nada: a equipe esta so com o basico (agenda, extrato, avisos, pendencias e perfil).
  const teamBasicOnly = session.canRelease && Object.keys(session.permissions ?? {}).length === 0 && members.some((member) => member.active && member.role !== "admin");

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
      <Welcome
        name={session.name.split(" ")[0]}
        date={formatDateLong(today)}
        summary={
          monthAppointments.loading
            ? "Carregando a agenda de hoje..."
            : todayAppointments.length === 0
              ? "Nenhum atendimento marcado para hoje."
              : `${todayAppointments.length} ${todayAppointments.length === 1 ? "atendimento" : "atendimentos"} hoje${isAdmin ? " na clínica" : " na sua agenda"}.`
        }
      >
        <Button asChild size="lg" className="rounded-full px-5">
          <Link href={session.can("atendimento") ? "/chat" : "/agenda"}>
            <CalendarCheck /> Agendar
          </Link>
        </Button>
      </Welcome>

      {teamBasicOnly && (
        <Alert>
          <ShieldCheck />
          <AlertTitle>Sua equipe está só com o acesso básico</AlertTitle>
          <AlertDescription>
            <p>Agenda, extrato, avisos, pendências e perfil. Para liberar clientes, pagamentos, estoque, financeiro e outras áreas, defina o que cada função pode acessar.</p>
            <Button asChild size="sm" variant="outline" className="mt-2">
              <Link href="/configuracoes">Definir permissões</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {session.can("procedimentos") && !loadingProcedures && procedures.length === 0 && (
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title={isAdmin ? "Atendimentos hoje" : "Meus atendimentos hoje"} value={String(todayAppointments.length)} icon={CalendarDays} />
        <StatCard title="Concluídos no mês" value={String(done.length)} icon={CalendarCheck} tone="success" />
        <StatCard title="Minha comissão no mês" value={formatMoney(myCommission)} icon={HandCoins} />
        {session.can("estoque") ? (
          <Link href="/estoque">
            <StatCard title="Itens com estoque baixo" value={String(low.length)} icon={AlertTriangle} tone={low.length ? "warning" : "success"} />
          </Link>
        ) : (
          <StatCard title="Itens com estoque baixo" value={String(low.length)} icon={AlertTriangle} tone={low.length ? "warning" : "success"} />
        )}
      </div>

      {session.can("financeiro") && <AdminCharts today={today} />}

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
