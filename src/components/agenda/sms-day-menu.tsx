"use client";

import { ChevronDown, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { SmsQueueDialog, type SmsQueue, type SmsQueueItem } from "@/components/sms-queue";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { addDays } from "date-fns";
import { useClients, useDayAppointments, useMembers } from "@/hooks/use-clinic";
import { createConfirmLink, patchItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { toISODate } from "@/lib/format";
import { isBlocking } from "@/lib/schedule";
import { agendaMessage, confirmUrl, reminderMessage, toE164BR } from "@/lib/sms";
import { appOrigin, openSms } from "@/lib/sms-client";
import { attends, type Appointment, type WithId } from "@/lib/types";

/** SMS da agenda do dia exibido, pelo app de mensagens do seu celular: para voce e, para administradores, para cada profissional. */
export function SmsDayMenu({ date, appointments }: { date: string; appointments: WithId<Appointment>[] }) {
  const session = useSession();
  const { members } = useMembers();
  const { clients } = useClients();
  const [tomorrow] = useState(() => toISODate(addDays(new Date(), 1)));
  const nextDay = useDayAppointments(tomorrow);
  const [pending, setPending] = useState(false);
  const [queue, setQueue] = useState<SmsQueue | null>(null);
  const active = appointments.filter((item) => isBlocking(item.status));

  async function run(action: () => Promise<void>) {
    setPending(true);
    try {
      await action();
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const sendMine = () => {
    const phone = members.find((member) => member.id === session.uid)?.phone;
    if (!phone || !toE164BR(phone)) return void toast.error("Cadastre o seu celular em Equipe para receber SMS.");
    const mine = active.filter((item) => item.professionalId === session.uid);
    openSms(phone, agendaMessage(session.clinic.name, date, mine));
  };

  const sendTeam = () => {
    const items = members
      .filter((member) => member.active && member.phone && toE164BR(member.phone) && attends(member))
      .flatMap((member) => {
        const list = active.filter((item) => item.professionalId === member.id);
        return list.length
          ? [{ key: member.id, name: member.name, phone: member.phone as string, text: agendaMessage(session.clinic.name, date, list), detail: `${list.length} atendimento(s)` }]
          : [];
      });
    if (items.length === 0) return void toast.info("Nenhum profissional com celular cadastrado tem atendimentos neste dia.");
    setQueue({ title: "Agenda de cada profissional", items });
  };

  /** Lembrete do dia seguinte aos CLIENTES, com link de 1 toque para confirmar, remarcar ou cancelar. */
  const sendReminders = () =>
    run(async () => {
      const items: SmsQueueItem[] = [];
      for (const item of nextDay.appointments.filter((a) => isBlocking(a.status) && a.reminderDate !== tomorrow)) {
        const phone = clients.find((client) => client.id === item.clientId)?.phone;
        if (!phone || !toE164BR(phone)) continue;
        const token = await createConfirmLink(session, item);
        const link = confirmUrl(appOrigin(), session.clinicId, token);
        items.push({
          key: item.id,
          name: item.clientName,
          phone,
          text: reminderMessage(session.clinic.name, item.clientName, item.procedureName, item.date, item.start, link),
          detail: `${item.procedureName} às ${item.start}`,
        });
      }
      if (items.length === 0) {
        toast.info("Nenhum cliente de amanhã com celular válido para lembrar (ou todos já foram lembrados).");
        return;
      }
      setQueue({
        title: "Lembrar clientes de amanhã",
        description: "Cada cliente recebe um link para confirmar, remarcar ou cancelar. Toque em Enviar SMS: o app de mensagens do seu celular abre com o texto pronto.",
        items,
        onOpened: (item) => patchItem(`${session.base}/appointments/${item.key}`, { reminderDate: tomorrow }),
      });
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={pending}>
            {pending ? <Spinner /> : <MessageSquareText />} SMS do dia <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={sendMine}>Enviar minha agenda para o meu celular</DropdownMenuItem>
          {session.isAdmin && <DropdownMenuItem onSelect={sendTeam}>Enviar a agenda de cada profissional</DropdownMenuItem>}
          <DropdownMenuItem onSelect={sendReminders}>Lembrar clientes de amanhã (com link para confirmar)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SmsQueueDialog queue={queue} onClose={() => setQueue(null)} />
    </>
  );
}
