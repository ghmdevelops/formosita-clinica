"use client";

import { Banknote, CheckCheck, Clock, Hourglass, Stethoscope, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AppointmentDetails } from "@/components/agenda/appointment-details";
import { AppointmentTimeline } from "@/components/agenda/appointment-timeline";
import { QuickActions } from "@/components/agenda/quick-actions";
import { useSession } from "@/components/auth-provider";
import { DayRoutine } from "@/components/balcao/day-routine";
import { PaymentForm } from "@/components/payments/payment-form";
import { LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDayAppointments } from "@/hooks/use-clinic";
import { useClock } from "@/hooks/use-clock";
import { amountRemaining, isUnpaid } from "@/lib/finance";
import { formatMoney, toISODate } from "@/lib/format";
import { toMinutes } from "@/lib/schedule";
import type { Appointment, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

type Dialogs = { id: string; mode: "complete" | "pay" | "details" } | null;

const minutesSince = (ms: number, now: number) => Math.max(Math.floor((now - ms) / 60_000), 0);
const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`);

function Column({ title, hint, icon: Icon, count, tone, children }: { title: string; hint: string; icon: typeof Clock; count: number; tone?: string; children: React.ReactNode }) {
  return (
    <section className="flex min-h-40 flex-col gap-2 rounded-xl border bg-card p-2.5" aria-label={title}>
      <header className="flex items-center gap-2 px-0.5">
        <Icon className={cn("size-4.5", tone)} />
        <h2 className="flex-1 text-sm font-semibold">{title}</h2>
        <Badge variant="secondary" className="tabular-nums">
          {count}
        </Badge>
      </header>
      <p className="px-0.5 text-xs text-muted-foreground">{hint}</p>
      <div className="grid content-start gap-2">{count === 0 ? <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">Ninguém aqui.</p> : children}</div>
    </section>
  );
}

function Ticket({ item, wait, waitTone, children, onOpen }: { item: WithId<Appointment>; wait: string; waitTone?: string; children?: React.ReactNode; onOpen: () => void }) {
  return (
    <article className="grid gap-1.5 rounded-lg border bg-background p-2.5">
      <button type="button" onClick={onOpen} className="grid cursor-pointer gap-0.5 text-left" aria-label={`Abrir atendimento de ${item.clientName}`}>
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{item.clientName}</span>
          <span className="shrink-0 text-xs font-semibold tabular-nums">{item.start}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {item.procedureName} · {item.professionalName.split(" ")[0]}
        </span>
        <span className={cn("text-xs font-medium", waitTone)}>{wait}</span>
      </button>
      {children}
    </article>
  );
}

/**
 * Painel de balcao: o dia da recepcao em 4 colunas. A pessoa anda da esquerda para a direita:
 * "Chegando" -> (Chegou) -> "Na espera" -> (Iniciar) -> "Em atendimento" -> (Concluir) -> "Para pagar" -> (Receber).
 * O tempo de espera de cada um aparece em cada cartao e atualiza sozinho.
 */
export default function CounterPage() {
  const { role, isAdmin } = useSession();
  const clock = useClock(30_000);
  const today = toISODate(clock);
  const { appointments, loading } = useDayAppointments(today);
  const [dialog, setDialog] = useState<Dialogs>(null);

  const nowMinutes = clock.getHours() * 60 + clock.getMinutes();
  const nowMs = clock.getTime();
  const active = appointments.filter((item) => item.status === "agendado" || item.status === "confirmado");
  const coming = active.filter((item) => !item.arrivedAt).sort((a, b) => a.start.localeCompare(b.start));
  const waiting = active.filter((item) => item.arrivedAt && !item.startedAt).sort((a, b) => (a.arrivedAt ?? 0) - (b.arrivedAt ?? 0));
  const serving = active.filter((item) => item.startedAt).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const toPay = appointments.filter((item) => item.status === "concluido" && isUnpaid(item)).sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  const finished = appointments.filter((item) => item.status === "concluido" && !isUnpaid(item)).length;
  const selected = appointments.find((item) => item.id === dialog?.id);

  return (
    <>
      <PageHeader title="Balcão" description="O dia da recepção: quem está chegando, esperando, sendo atendido e pagando.">
        <Button asChild variant="outline">
          <Link href="/agenda">Abrir a agenda</Link>
        </Button>
      </PageHeader>

      <DayRoutine />

      {loading ? (
        <LoadingBlock />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {appointments.length} atendimento(s) hoje · {finished} concluído(s) e pago(s)
            {toPay.length > 0 && (
              <>
                {" "}
                · <strong className="text-foreground">{formatMoney(toPay.reduce((sum, item) => sum + amountRemaining(item), 0))}</strong> a receber
              </>
            )}
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Column title="Chegando" hint="Ainda não chegaram. Toque em “Chegou” quando entrarem." icon={Clock} count={coming.length}>
              {coming.map((item) => {
                const diff = toMinutes(item.start) - nowMinutes;
                const late = diff < 0;
                return (
                  <Ticket
                    key={item.id}
                    item={item}
                    wait={late ? `atrasado há ${duration(-diff)}` : diff === 0 ? "é agora" : `em ${duration(diff)}`}
                    waitTone={late ? (diff < -10 ? "text-destructive" : "text-warning") : "text-muted-foreground"}
                    onOpen={() => setDialog({ id: item.id, mode: "details" })}
                  >
                    <QuickActions appointment={item} className="flex-wrap" />
                  </Ticket>
                );
              })}
            </Column>

            <Column title="Na espera" hint="Já chegaram. O profissional foi avisado." icon={Hourglass} count={waiting.length} tone="text-warning">
              {waiting.map((item) => {
                const minutes = minutesSince(item.arrivedAt ?? nowMs, nowMs);
                return (
                  <Ticket
                    key={item.id}
                    item={item}
                    wait={`aguardando há ${duration(minutes)}`}
                    waitTone={minutes > 30 ? "text-destructive" : minutes > 15 ? "text-warning" : "text-muted-foreground"}
                    onOpen={() => setDialog({ id: item.id, mode: "details" })}
                  >
                    <QuickActions appointment={item} className="flex-wrap" />
                  </Ticket>
                );
              })}
            </Column>

            <Column title="Em atendimento" hint="Quando terminar, toque em “Concluir”." icon={Stethoscope} count={serving.length} tone="text-primary">
              {serving.map((item) => {
                const minutes = minutesSince(item.startedAt ?? nowMs, nowMs);
                const planned = toMinutes(item.end) - toMinutes(item.start);
                return (
                  <Ticket
                    key={item.id}
                    item={item}
                    wait={`em atendimento há ${duration(minutes)} (previsto ${duration(planned)})`}
                    waitTone={minutes > planned + 15 ? "text-warning" : "text-muted-foreground"}
                    onOpen={() => setDialog({ id: item.id, mode: "details" })}
                  >
                    <Button size="sm" onClick={() => setDialog({ id: item.id, mode: "complete" })}>
                      <CheckCheck /> Concluir
                    </Button>
                  </Ticket>
                );
              })}
            </Column>

            <Column title="Para pagar" hint="Concluídos com valor em aberto." icon={Banknote} count={toPay.length} tone="text-success">
              {toPay.map((item) => (
                <Ticket
                  key={item.id}
                  item={item}
                  wait={`a receber ${formatMoney(amountRemaining(item))}`}
                  waitTone="text-foreground"
                  onOpen={() => setDialog({ id: item.id, mode: "details" })}
                >
                  <Button size="sm" onClick={() => setDialog({ id: item.id, mode: "pay" })}>
                    <UserRoundCheck /> Receber
                  </Button>
                </Ticket>
              ))}
            </Column>
          </div>
          {(role === "recepcao" || isAdmin) && (
            <p className="text-xs text-muted-foreground">Cliente em outro dia? Veja em Pagamentos (atrasados) ou na Agenda. Este painel mostra só hoje.</p>
          )}
        </>
      )}

      <Dialog open={!!selected} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{dialog?.mode === "pay" ? "Receber pagamento" : dialog?.mode === "complete" ? "Concluir atendimento" : "Atendimento"}</DialogTitle>
            <DialogDescription>{selected ? `${selected.clientName} · ${selected.procedureName}` : ""}</DialogDescription>
          </DialogHeader>
          {selected && dialog?.mode === "pay" ? (
            <PaymentForm appointment={selected} onDone={() => setDialog(null)} />
          ) : selected ? (
            <>
              <AppointmentDetails key={`${selected.id}-${dialog?.mode}`} appointment={selected} startIn={dialog?.mode === "complete" ? "complete" : undefined} onDone={() => setDialog(null)} />
              <AppointmentTimeline appointment={selected} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
