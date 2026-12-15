"use client";

import { CheckCircle2, Circle, ClipboardList, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDayAppointments, useProducts } from "@/hooks/use-clinic";
import { useClock } from "@/hooks/use-clock";
import { useList, useValue } from "@/hooks/use-realtime";
import { cashDayKey, setDayTask } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { addDaysISO, isUnpaid } from "@/lib/finance";
import { formatDateTime, toISODate } from "@/lib/format";
import { toMinutes } from "@/lib/schedule";
import type { BookingRequest, CashDay, DayTask } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Step {
  key: string;
  group: "Abertura" | "Fechamento";
  label: string;
  detail: string;
  /** Pronto sozinho (nada pendente). A pessoa tambem pode marcar a mao. */
  auto: boolean;
  href?: string;
  cta?: string;
}

/**
 * Rotina do dia da recepcao. Cada item mostra o que ainda falta (contagens ao vivo) e some do "pendente" sozinho quando
 * nao ha mais nada a fazer; tambem da para marcar a mao, e fica registrado quem marcou e quando.
 */
export function DayRoutine() {
  const session = useSession();
  const clock = useClock(60_000);
  const today = toISODate(clock);
  const tomorrow = addDaysISO(today, 1);
  const nowMinutes = clock.getHours() * 60 + clock.getMinutes();
  const todays = useDayAppointments(today).appointments;
  const nextDay = useDayAppointments(tomorrow).appointments;
  const { products } = useProducts();
  const requests = useList<BookingRequest>(`${session.base}/bookingRequests`, { orderBy: "status", equalTo: "novo" });
  const cashDay = useValue<CashDay>(`${session.base}/cashDays/${cashDayKey(today, session.uid)}`).data;
  const tasks = useList<DayTask>(`${session.base}/dayTasks/${today}`);
  const [busy, setBusy] = useState<string | null>(null);

  const active = (list: typeof todays) => list.filter((item) => item.status === "agendado" || item.status === "confirmado");
  const unconfirmed = [...active(todays).filter((item) => item.status === "agendado" && !item.arrivedAt), ...active(nextDay).filter((item) => item.status === "agendado")];
  const lowStock = products.filter((item) => item.quantity <= item.minQuantity);
  const unpaid = todays.filter((item) => item.status === "concluido" && isUnpaid(item));
  const missed = active(todays).filter((item) => !item.arrivedAt && toMinutes(item.end) < nowMinutes);
  const tomorrowOpen = active(nextDay).filter((item) => item.status === "agendado");

  const steps: Step[] = [
    {
      key: "caixa-aberto",
      group: "Abertura",
      label: "Abrir o caixa",
      detail: cashDay ? "Caixa aberto." : "Informe o troco da gaveta.",
      auto: !!cashDay,
      href: "/pagamentos",
      cta: "Abrir caixa",
    },
    {
      key: "nao-confirmados",
      group: "Abertura",
      label: "Falar com quem ainda não confirmou",
      detail: unconfirmed.length ? `${unconfirmed.length} sem confirmação (hoje e amanhã).` : "Todos confirmados.",
      auto: unconfirmed.length === 0,
      href: "/agenda",
      cta: "Ver agenda",
    },
    {
      key: "estoque",
      group: "Abertura",
      label: "Conferir o estoque",
      detail: lowStock.length ? `${lowStock.length} produto(s) no mínimo ou abaixo.` : "Nada abaixo do mínimo.",
      auto: lowStock.length === 0,
      href: "/estoque",
      cta: "Ver estoque",
    },
    {
      key: "pedidos",
      group: "Abertura",
      label: "Responder os pedidos do site",
      detail: requests.data.length ? `${requests.data.length} pedido(s) novo(s).` : "Nenhum pedido novo.",
      auto: requests.data.length === 0,
      href: "/solicitacoes",
      cta: "Ver pedidos",
    },
    {
      key: "pagamentos",
      group: "Fechamento",
      label: "Registrar os pagamentos do dia",
      detail: unpaid.length ? `${unpaid.length} atendimento(s) concluído(s) sem pagamento.` : "Tudo recebido.",
      auto: unpaid.length === 0,
      href: "/pagamentos",
      cta: "Receber",
    },
    {
      key: "faltas",
      group: "Fechamento",
      label: "Marcar quem não veio",
      detail: missed.length ? `${missed.length} horário(s) já passaram sem registro.` : "Nenhum atendimento esquecido.",
      auto: missed.length === 0,
      href: "/agenda",
      cta: "Ver agenda",
    },
    {
      key: "amanha",
      group: "Fechamento",
      label: "Confirmar os de amanhã",
      detail: tomorrowOpen.length ? `${tomorrowOpen.length} de amanhã sem confirmação.` : "Amanhã está confirmado.",
      auto: tomorrowOpen.length === 0,
      href: "/agenda",
      cta: "Ver agenda",
    },
    {
      key: "caixa-fechado",
      group: "Fechamento",
      label: "Fechar o caixa",
      detail: cashDay?.closedAt ? "Caixa fechado." : "Conte a gaveta e feche.",
      auto: !!cashDay?.closedAt,
      href: "/pagamentos",
      cta: "Fechar caixa",
    },
  ];

  const manual = new Map(tasks.data.map((task) => [task.id, task]));
  const done = (step: Step) => step.auto || manual.has(step.key);
  const total = steps.filter(done).length;

  async function toggle(step: Step, value: boolean) {
    setBusy(step.key);
    try {
      await setDayTask(session, today, step.key, value);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <ClipboardList className="size-5" /> Rotina do dia
          <Badge variant={total === steps.length ? "default" : "secondary"}>
            {total} de {steps.length}
          </Badge>
        </CardTitle>
        <CardDescription>Os itens se completam sozinhos quando não há mais nada pendente. Você também pode marcar à mão.</CardDescription>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(total / steps.length) * 100}%` }} />
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        {(["Abertura", "Fechamento"] as const).map((group) => (
          <div key={group} className="grid content-start gap-1.5">
            <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{group}</p>
            {steps
              .filter((step) => step.group === group)
              .map((step) => {
                const finished = done(step);
                const by = manual.get(step.key);
                return (
                  <div key={step.key} className={cn("flex flex-wrap items-start gap-x-2.5 gap-y-1.5 rounded-lg border px-2.5 py-2 lg:flex-nowrap", finished && "bg-muted/30")}>
                    {finished ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" /> : <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
                    <div className="min-w-36 flex-1 text-sm lg:min-w-0">
                      <p className={cn("font-medium", finished && "text-muted-foreground")}>{step.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {step.detail}
                        {by && !step.auto ? ` Marcado por ${by.byName} às ${formatDateTime(by.at).slice(-5)}.` : ""}
                      </p>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      {!finished && step.href && (
                        <Button asChild size="sm" variant="outline">
                          <Link href={step.href}>{step.cta}</Link>
                        </Button>
                      )}
                      {!step.auto &&
                        (finished ? (
                          <Button size="icon-sm" variant="ghost" aria-label="Desmarcar" disabled={busy === step.key} onClick={() => toggle(step, false)}>
                            <Undo2 />
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" disabled={busy === step.key} onClick={() => toggle(step, true)}>
                            Feito
                          </Button>
                        ))}
                    </div>
                  </div>
                );
              })}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
