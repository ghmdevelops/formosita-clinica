"use client";

import { CalendarPlus, Check, Hourglass, MessageSquareText, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, EmptyState, LoadingBlock, PageHeader, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useList } from "@/hooks/use-realtime";
import { patchItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { waitlistMessage } from "@/lib/sms";
import { appOrigin, sendSingleSms } from "@/lib/sms-client";
import type { WaitlistEntry, WithId } from "@/lib/types";

/** Lista de espera: pessoas que queriam um dia sem horario livre. Quando abre vaga (cancelamento/falta), a equipe avisa por SMS. */
export default function WaitlistPage() {
  const session = useSession();
  const { base, clinicId } = session;
  const { data, loading } = useList<WaitlistEntry>(`${base}/waitlist`);
  const [busy, setBusy] = useState<string | null>(null);

  const entries = data.filter((item) => item.status === "aguardando" || item.status === "avisado").sort((a, b) => a.createdAt - b.createdAt);

  const setStatus = (item: WithId<WaitlistEntry>, status: WaitlistEntry["status"], message: string) =>
    patchItem(`${base}/waitlist/${item.id}`, { status }).then(
      () => toast.success(message),
      (error) => toast.error(errorMessage(error)),
    );

  async function notify(item: WithId<WaitlistEntry>) {
    setBusy(item.id);
    try {
      const link = `${appOrigin()}/agendar?c=${clinicId}&procedimento=${item.procedureId}`;
      const outcome = await sendSingleSms(session, "cliente", item.phone, waitlistMessage(session.clinic.name, item.name, item.procedureName, link));
      await patchItem(`${base}/waitlist/${item.id}`, { status: "avisado" });
      toast.success(outcome === "enviado" ? "SMS enviado." : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  return (
    <>
      <PageHeader title="Lista de espera" description="Clientes que queriam um dia sem horário livre. Quando abrir uma vaga, avise por SMS e eles agendam pelo link." />
      {loading ? (
        <LoadingBlock />
      ) : entries.length === 0 ? (
        <EmptyState icon={Hourglass} title="Ninguém na lista de espera" description="Quando um cliente não achar horário no agendamento online, ele pode entrar na lista e aparece aqui." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {entries.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {item.name}
                  {item.status === "avisado" && <Badge variant="secondary">Avisado</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-1 text-sm">
                <p>
                  <strong>{item.procedureName}</strong>
                  {item.desiredDate ? ` · queria ${formatDate(item.desiredDate)}` : ""}
                </p>
                <a href={`tel:${item.phone}`} className="text-muted-foreground hover:text-foreground">
                  {formatPhone(item.phone)}
                </a>
                {item.notes && <p className="text-muted-foreground">“{item.notes}”</p>}
                <p className="text-xs text-muted-foreground">Entrou em {formatDateTime(item.createdAt)}</p>
              </CardContent>
              <CardFooter className="flex-wrap justify-end gap-2">
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="sm" className="mr-auto">
                      <Trash2 /> Remover
                    </Button>
                  }
                  title="Remover da lista de espera?"
                  description="A pessoa sai da lista e não será mais avisada."
                  confirmLabel="Remover"
                  destructive
                  onConfirm={() => setStatus(item, "removido", "Removido da lista.")}
                />
                <Button variant="outline" size="sm" onClick={() => setStatus(item, "agendado", "Marcado como agendado.")}>
                  <Check /> Já agendou
                </Button>
                <Button size="sm" disabled={busy === item.id} onClick={() => notify(item)}>
                  {busy === item.id ? <Spinner /> : <MessageSquareText />} Avisar vaga por SMS
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={`/agenda`}>
                    <CalendarPlus /> Agenda
                  </a>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
