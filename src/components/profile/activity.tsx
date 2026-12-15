"use client";

import { ChevronLeft, ChevronRight, Package, Receipt, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/auth-provider";
import { LoadingBlock, StatCard } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAppointmentsBetween } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { formatDate, formatDateTime, formatMoney, monthLabel, monthRange, shiftMonth, todayISO } from "@/lib/format";
import type { ClientPackage, Transaction } from "@/lib/types";

const LIST_LIMIT = 15;

function Section({ title, icon: Icon, children, footer }: { title: string; icon: typeof Package; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className="grid gap-2 rounded-xl border bg-card p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" /> {title}
      </h3>
      {children}
      {footer}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-3 text-center text-sm text-muted-foreground">{children}</p>;

/**
 * "Minha atividade": o que a pessoa fez no mes escolhido: procedimentos realizados (e a comissao), pacotes que fechou e
 * pagamentos que registrou. Tudo calculado so com o que ela mesma fez.
 */
export function ProfileActivity() {
  const { base, uid, role } = useSession();
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const enabled = role !== "apoio";
  const { start, end } = monthRange(month);
  const appointments = useAppointmentsBetween(start, end, enabled);
  const packages = useList<ClientPackage>(enabled ? `${base}/clientPackages` : null, { orderBy: "soldBy", equalTo: uid });
  const payments = useList<Transaction>(enabled ? `${base}/transactions` : null, { orderBy: "createdBy", equalTo: uid });

  if (!enabled) return <Empty>Este acesso não registra atendimentos, pacotes nem pagamentos.</Empty>;
  if (appointments.loading || packages.loading || payments.loading) return <LoadingBlock />;

  const inMonth = (ms: number) => ms >= new Date(`${start}T00:00:00`).getTime() && ms <= new Date(`${end}T23:59:59.999`).getTime();
  const done = appointments.data
    .filter((item) => item.professionalId === uid && item.status === "concluido")
    .sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  const sold = packages.data.filter((item) => inMonth(item.soldAt)).sort((a, b) => b.soldAt - a.soldAt);
  const received = payments.data.filter((item) => item.type === "receita" && item.date.startsWith(month)).sort((a, b) => b.createdAt - a.createdAt);
  const revenue = done.reduce((sum, item) => sum + item.price, 0);
  const commission = done.reduce((sum, item) => sum + (item.commission ?? 0), 0);
  const soldTotal = sold.reduce((sum, item) => sum + item.price, 0);
  const receivedTotal = received.reduce((sum, item) => sum + item.amount, 0);
  const allTimeSold = packages.data.reduce((sum, item) => sum + item.price, 0);

  return (
    <div className="grid gap-4">
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft />
        </Button>
        <span className="min-w-36 text-center text-sm font-medium first-letter:uppercase">{monthLabel(month)}</span>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= todayISO().slice(0, 7)}>
          <ChevronRight />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Procedimentos feitos" value={String(done.length)} icon={Sparkles} />
        <StatCard title="Minha comissão" value={formatMoney(commission)} hint={`Sobre ${formatMoney(revenue)} atendidos`} icon={Wallet} tone="success" />
        <StatCard title="Pacotes fechados" value={String(sold.length)} hint={formatMoney(soldTotal)} icon={Package} />
        <StatCard title="Pagamentos registrados" value={String(received.length)} hint={formatMoney(receivedTotal)} icon={Receipt} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section
          title="Procedimentos que fiz"
          icon={Sparkles}
          footer={
            (role === "admin" || role === "gerente" || role === "profissional") && done.length > 0 ? (
              <Button asChild variant="link" size="sm" className="justify-self-start px-0">
                <Link href="/extrato">Ver o extrato completo (e imprimir)</Link>
              </Button>
            ) : undefined
          }
        >
          {done.length === 0 ? (
            <Empty>Nenhum procedimento concluído por você neste mês.</Empty>
          ) : (
            <ul className="grid gap-1">
              {done.slice(0, LIST_LIMIT).map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.procedureName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {formatDate(item.date)} · {item.clientName}
                    </span>
                  </span>
                  <span className="text-right text-xs tabular-nums">
                    {formatMoney(item.price)}
                    {item.commission ? <span className="block text-success">+ {formatMoney(item.commission)}</span> : null}
                  </span>
                </li>
              ))}
              {done.length > LIST_LIMIT && <li className="text-center text-xs text-muted-foreground">e mais {done.length - LIST_LIMIT} neste mês</li>}
            </ul>
          )}
        </Section>

        <div className="grid content-start gap-3">
          <Section title="Pacotes que fechei" icon={Package}>
            {sold.length === 0 ? (
              <Empty>Nenhum pacote vendido por você neste mês.</Empty>
            ) : (
              <ul className="grid gap-1">
                {sold.slice(0, LIST_LIMIT).map((item) => (
                  <li key={item.soldAt + item.clientId} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.packageName}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatDateTime(item.soldAt)} · {item.clientName} · {item.total} sessões
                      </span>
                    </span>
                    <span className="text-xs tabular-nums">{formatMoney(item.price)}</span>
                  </li>
                ))}
              </ul>
            )}
            {packages.data.length > 0 && <p className="text-xs text-muted-foreground">No total, você fechou {packages.data.length} pacote(s): {formatMoney(allTimeSold)}.</p>}
          </Section>

          <Section title="Pagamentos que registrei" icon={Receipt}>
            {received.length === 0 ? (
              <Empty>Nenhum pagamento registrado por você neste mês.</Empty>
            ) : (
              <ul className="grid gap-1">
                {received.slice(0, 10).map((item) => (
                  <li key={item.createdAt + item.description} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.description}</span>
                      <span className="block text-xs text-muted-foreground">{formatDate(item.date)}</span>
                    </span>
                    <span className="text-xs tabular-nums">{formatMoney(item.amount)}</span>
                  </li>
                ))}
                {received.length > 10 && <li className="text-center text-xs text-muted-foreground">e mais {received.length - 10} neste mês</li>}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
