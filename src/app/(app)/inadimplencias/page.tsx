"use client";

import { BellRing, CalendarClock, CircleAlert, HandCoins, MessageSquareText, Receipt, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { PaymentForm } from "@/components/payments/payment-form";
import { AdminOnly, EmptyState, LoadingBlock, PageHeader, StatCard } from "@/components/shared";
import { SmsQueueDialog, type SmsQueue } from "@/components/sms-queue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useClients, useMembers, useUnpaidAppointments } from "@/hooks/use-clinic";
import { markOverdueSms } from "@/lib/actions";
import { amountRemaining } from "@/lib/finance";
import { formatDate, formatMoney } from "@/lib/format";
import { collectionMessage, delinquencyMessage, delinquencyPlan, toE164BR, type OverdueItem } from "@/lib/sms";
import { openSms } from "@/lib/sms-client";
import type { Appointment, WithId } from "@/lib/types";

function DelinquencyContent() {
  const session = useSession();
  const { unpaid, overdue, loading, today } = useUnpaidAppointments();
  const { members } = useMembers();
  const { clients } = useClients();
  const [paying, setPaying] = useState<WithId<Appointment> | null>(null);
  const [queue, setQueue] = useState<SmsQueue | null>(null);

  const clientById = new Map(clients.map((client) => [client.id, client]));
  const daysLate = (date: string) => Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  const total = unpaid.reduce((sum, item) => sum + amountRemaining(item), 0);
  const overdueTotal = overdue.reduce((sum, item) => sum + amountRemaining(item), 0);
  const toItem = (item: WithId<Appointment>): OverdueItem => ({
    id: item.id,
    clientName: item.clientName,
    procedureName: item.procedureName,
    date: item.date,
    remaining: amountRemaining(item),
    professionalId: item.professionalId,
  });

  /** SMS para a equipe (administracao, gerencia, recepcao e o profissional do atendimento), um por pessoa, pelo celular de quem usa o sistema. */
  function notifyTeam(list: WithId<Appointment>[]) {
    const plan = delinquencyPlan(
      members.map((member) => ({ id: member.id, phone: member.phone, role: member.role, active: member.active })),
      list.map(toItem),
    ).filter((entry) => toE164BR(entry.to));
    if (plan.length === 0) return void toast.error("Ninguém da equipe tem celular cadastrado (Equipe → coluna Celular).");
    const nameOf = new Map(members.map((member) => [member.id, member.name]));
    setQueue({
      title: "Avisar a equipe por SMS",
      items: plan.map((entry) => ({
        key: entry.memberId,
        name: nameOf.get(entry.memberId) ?? "Equipe",
        phone: entry.to,
        text: delinquencyMessage(session.clinic.name, entry.items),
        detail: `${entry.items.length} pagamento(s) em aberto`,
      })),
      onOpened: (item) => markOverdueSms(session, plan.find((entry) => entry.memberId === item.key)?.items.map((overdueItem) => overdueItem.id) ?? [], today),
    });
  }

  /** Cobranca ao cliente (SMS pelo celular ou WhatsApp). */
  function charge(item: WithId<Appointment>, channel: "sms" | "whatsapp") {
    const phone = clientById.get(item.clientId)?.phone;
    if (!phone || !toE164BR(phone)) return void toast.error("Este cliente não tem um celular válido cadastrado.");
    const text = collectionMessage(session.clinic.name, item.clientName, item.procedureName, item.date, amountRemaining(item));
    if (channel === "whatsapp") {
      window.open(`https://wa.me/${(toE164BR(phone) ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      return;
    }
    openSms(phone, text);
  }

  return (
    <>
      <PageHeader
        title="Inadimplências"
        description="Atendimentos concluídos sem pagamento registrado. Verifique com a equipe e registre o pagamento com a foto do recibo."
      >
        <Button variant="outline" disabled={overdue.length === 0} onClick={() => notifyTeam(overdue)}>
          <MessageSquareText /> Avisar a equipe por SMS agora
        </Button>
      </PageHeader>

      <Alert>
        <BellRing />
        <AlertTitle>Aviso por SMS pelo seu celular</AlertTitle>
        <AlertDescription>
          Em “Avisar equipe”, o app de mensagens do seu celular abre com o texto pronto para a administração, a gerência, a recepção e o profissional do
          atendimento: é só enviar (cada um recebe um SMS comum, do seu número). É preciso o celular da equipe cadastrado em Equipe.
        </AlertDescription>
      </Alert>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard title="Em atraso" value={String(overdue.length)} hint="Dias anteriores a hoje" icon={CircleAlert} tone={overdue.length ? "destructive" : "success"} />
        <StatCard title="Valor em aberto" value={formatMoney(total)} hint={`${formatMoney(overdueTotal)} em atraso`} icon={Wallet} tone={total ? "warning" : "success"} />
        <StatCard
          title="Mais antigo"
          value={unpaid[0] ? formatDate(unpaid[0].date, "dd/MM") : "—"}
          hint={unpaid[0] ? unpaid[0].clientName : "Nada em aberto"}
          icon={CalendarClock}
        />
      </div>

      {loading ? (
        <LoadingBlock />
      ) : unpaid.length === 0 ? (
        <EmptyState icon={HandCoins} title="Nenhuma inadimplência" description="Todos os atendimentos concluídos nos últimos 90 dias estão com o pagamento registrado." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {unpaid.map((item) => {
            const late = daysLate(item.date);
            return (
              <Card key={item.id} className={late > 0 ? "ring-destructive/40" : undefined}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    Falta o pagamento do dia {formatDate(item.date, "dd/MM")}
                    {late > 0 ? <Badge variant="destructive">{late} dia(s) de atraso</Badge> : <Badge variant="secondary">Hoje</Badge>}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-1 text-sm break-words">
                  <p className="font-medium">
                    {item.clientName} · {item.procedureName}
                  </p>
                  <p className="text-muted-foreground">Atendido por {item.professionalName}</p>
                  <p>
                    Falta receber <strong>{formatMoney(amountRemaining(item))}</strong>
                    {item.paidAmount ? <span className="text-muted-foreground"> (já pagou {formatMoney(item.paidAmount)})</span> : null}
                  </p>
                  <p className="font-medium text-destructive">Verifique com a equipe.</p>
                  {item.overdueSmsDate === today && <p className="text-xs text-muted-foreground">A equipe já foi avisada por SMS hoje.</p>}
                </CardContent>
                <CardFooter className="flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => notifyTeam([item])}>
                    <MessageSquareText /> Avisar equipe
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        Cobrar cliente
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => charge(item, "whatsapp")}>WhatsApp</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => charge(item, "sms")}>SMS</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button size="sm" onClick={() => setPaying(item)}>
                    <Receipt /> Registrar pagamento
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={paying !== null} onOpenChange={(open) => !open && setPaying(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar pagamento</DialogTitle>
            <DialogDescription>Informe quanto foi recebido e anexe a foto nítida do recibo.</DialogDescription>
          </DialogHeader>
          {paying && <PaymentForm key={paying.id} appointment={paying} onDone={() => setPaying(null)} />}
        </DialogContent>
      </Dialog>

      <SmsQueueDialog queue={queue} onClose={() => setQueue(null)} />
    </>
  );
}

export default function DelinquencyPage() {
  return (
    <AdminOnly>
      <DelinquencyContent />
    </AdminOnly>
  );
}
