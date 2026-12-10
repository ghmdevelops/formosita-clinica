"use client";

import { BellRing, CalendarClock, CircleAlert, HandCoins, MessageSquareText, Receipt, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { PaymentForm } from "@/components/payments/payment-form";
import { AdminOnly, EmptyState, LoadingBlock, PageHeader, Spinner, StatCard } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useClients, useMembers, useUnpaidAppointments } from "@/hooks/use-clinic";
import { markOverdueSms } from "@/lib/actions";
import { amountRemaining } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney } from "@/lib/format";
import { collectionMessage, delinquencyMessage, delinquencyPlan, toE164BR, type OverdueItem } from "@/lib/sms";
import { reportSmsResult, sendSingleSms, sendSms } from "@/lib/sms-client";
import type { Appointment, WithId } from "@/lib/types";

function DelinquencyContent() {
  const session = useSession();
  const { unpaid, overdue, loading, today } = useUnpaidAppointments();
  const { members } = useMembers();
  const { clients } = useClients();
  const [paying, setPaying] = useState<WithId<Appointment> | null>(null);
  const [notifying, setNotifying] = useState<string | null>(null);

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

  /** SMS para a equipe (administracao, gerencia, recepcao e o profissional do atendimento). */
  async function notifyTeam(list: WithId<Appointment>[], key: string) {
    setNotifying(key);
    try {
      const plan = delinquencyPlan(
        members.map((member) => ({ id: member.id, phone: member.phone, role: member.role, active: member.active })),
        list.map(toItem),
      );
      if (plan.length === 0) throw new Error("Ninguém da equipe tem celular cadastrado (Equipe → coluna Celular).");
      const result = await sendSms(
        session,
        "aviso",
        plan.map((entry) => ({ to: entry.to, text: delinquencyMessage(session.clinic.name, entry.items) })),
      );
      reportSmsResult(result);
      if (result.configured && result.sent > 0) await markOverdueSms(session, list.map((item) => item.id), today);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setNotifying(null);
  }

  /** Cobranca ao cliente (SMS pelo sistema ou WhatsApp). */
  async function charge(item: WithId<Appointment>, channel: "sms" | "whatsapp") {
    const phone = clientById.get(item.clientId)?.phone;
    if (!phone || !toE164BR(phone)) return void toast.error("Este cliente não tem um celular válido cadastrado.");
    const text = collectionMessage(session.clinic.name, item.clientName, item.procedureName, item.date, amountRemaining(item));
    if (channel === "whatsapp") {
      window.open(`https://wa.me/${(toE164BR(phone) ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      return;
    }
    try {
      const outcome = await sendSingleSms(session, "cliente", phone, text);
      toast.success(outcome === "enviado" ? "SMS de cobrança enviado." : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <>
      <PageHeader
        title="Inadimplências"
        description="Atendimentos concluídos sem pagamento registrado. Verifique com a equipe e registre o pagamento com a foto do recibo."
      >
        <Button variant="outline" disabled={overdue.length === 0 || notifying !== null} onClick={() => notifyTeam(overdue, "all")}>
          {notifying === "all" ? <Spinner /> : <MessageSquareText />} Avisar a equipe por SMS agora
        </Button>
      </PageHeader>

      <Alert>
        <BellRing />
        <AlertTitle>Aviso automático por SMS</AlertTitle>
        <AlertDescription>
          Enquanto houver pagamento em aberto de dias anteriores, o sistema envia um SMS por dia à administração, à gerência, à recepção e ao profissional do
          atendimento. Isso acontece toda manhã (agendador) e sempre que um administrador abre o sistema. Exige o provedor de SMS configurado e o celular da
          equipe cadastrado em Equipe.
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
                <CardContent className="grid gap-1 text-sm">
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
                  <Button variant="outline" size="sm" disabled={notifying !== null} onClick={() => notifyTeam([item], item.id)}>
                    {notifying === item.id ? <Spinner /> : <MessageSquareText />} Avisar equipe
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
