"use client";

import { ChevronDown, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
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
import { appOrigin, reportSmsResult, sendSms } from "@/lib/sms-client";
import { attends, type Appointment, type WithId } from "@/lib/types";

/** Envia por SMS a agenda do dia exibido: para o proprio usuario e, para administradores, para cada profissional. */
export function SmsDayMenu({ date, appointments }: { date: string; appointments: WithId<Appointment>[] }) {
  const session = useSession();
  const { members } = useMembers();
  const { clients } = useClients();
  const [tomorrow] = useState(() => toISODate(addDays(new Date(), 1)));
  const nextDay = useDayAppointments(tomorrow);
  const [pending, setPending] = useState(false);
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

  const sendMine = () =>
    run(async () => {
      const mine = active.filter((item) => item.professionalId === session.uid);
      // Para "self" o servidor ignora o destino e usa o celular cadastrado do proprio usuario.
      reportSmsResult(await sendSms(session, "self", [{ to: "self", text: agendaMessage(session.clinic.name, date, mine) }]));
    });

  const sendTeam = () =>
    run(async () => {
      const messages = members
        .filter((member) => member.active && member.phone && attends(member))
        .flatMap((member) => {
          const items = active.filter((item) => item.professionalId === member.id);
          return items.length ? [{ to: member.phone as string, text: agendaMessage(session.clinic.name, date, items) }] : [];
        });
      if (messages.length === 0) {
        toast.info("Nenhum profissional com celular cadastrado tem atendimentos neste dia.");
        return;
      }
      reportSmsResult(await sendSms(session, "agenda", messages));
    });

  /** Lembrete do dia seguinte aos CLIENTES, com link de 1 toque para confirmar, remarcar ou cancelar. */
  const sendReminders = () =>
    run(async () => {
      const messages: { id: string; to: string; text: string }[] = [];
      for (const item of nextDay.appointments.filter((a) => isBlocking(a.status) && a.reminderDate !== tomorrow)) {
        const phone = clients.find((client) => client.id === item.clientId)?.phone;
        if (!phone || !toE164BR(phone)) continue;
        const token = await createConfirmLink(session, item);
        const link = confirmUrl(appOrigin(), session.clinicId, token);
        messages.push({ id: item.id, to: phone, text: reminderMessage(session.clinic.name, item.clientName, item.procedureName, item.date, item.start, link) });
      }
      if (messages.length === 0) {
        toast.info("Nenhum cliente de amanhã com celular válido para lembrar (ou todos já foram lembrados).");
        return;
      }
      const result = await sendSms(session, "cliente", messages.map(({ to, text }) => ({ to, text })));
      reportSmsResult(result);
      if (result.configured && result.sent > 0) {
        await Promise.all(messages.map((message) => patchItem(`${session.base}/appointments/${message.id}`, { reminderDate: tomorrow })));
      }
    });

  return (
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
  );
}
