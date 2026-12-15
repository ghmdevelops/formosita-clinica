"use client";

import { Check, DoorOpen, MessageCircle, Play, UserX } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useClients } from "@/hooks/use-clinic";
import { setAppointmentStatus, setArrived, startService } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate } from "@/lib/format";
import { whatsappLinkTo } from "@/lib/sms-client";
import type { Appointment, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Hora em que a pessoa chegou ("14:05"), se a recepcao marcou. */
export const arrivedTime = (appointment: Pick<Appointment, "arrivedAt">): string | null =>
  appointment.arrivedAt ? new Date(appointment.arrivedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : null;

/**
 * Acoes rapidas do atendimento, sem abrir a janela: confirmar, "chegou", faltou e WhatsApp. Confirmar e "chegou" tem
 * "Desfazer" no aviso; "faltou" pede confirmacao porque libera o horario. Em cartoes pequenos (`compact`) so os icones.
 */
export function QuickActions({ appointment, compact = false, className }: { appointment: WithId<Appointment>; compact?: boolean; className?: string }) {
  const session = useSession();
  const { clients } = useClients();
  const open = appointment.status === "agendado" || appointment.status === "confirmado";
  const phone = clients.find((client) => client.id === appointment.clientId)?.phone;
  const size = compact ? "icon-xs" : "sm";
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  const fail = (error: unknown) => toast.error(errorMessage(error));

  const confirmIt = () =>
    setAppointmentStatus(session, appointment, "confirmado").then(() => {
      toast.success(`${appointment.clientName} confirmado(a).`, {
        action: { label: "Desfazer", onClick: () => void setAppointmentStatus(session, appointment, "agendado").catch(fail) },
      });
    }, fail);

  const arrived = () =>
    setArrived(session, appointment, !appointment.arrivedAt).then(() => {
      const notified = !appointment.arrivedAt && appointment.professionalId !== session.uid ? ` ${appointment.professionalName.split(" ")[0]} foi avisado(a).` : "";
      toast.success(appointment.arrivedAt ? "Chegada desmarcada." : `${appointment.clientName} chegou.${notified}`, {
        action: appointment.arrivedAt ? undefined : { label: "Desfazer", onClick: () => void setArrived(session, appointment, false).catch(fail) },
      });
    }, fail);

  const start = () => startService(session, appointment).then(() => toast.success(`Atendimento de ${appointment.clientName} iniciado.`), fail);

  const when = `${formatDate(appointment.date, "dd/MM")} às ${appointment.start}`;
  const message = `Olá, ${appointment.clientName.split(" ")[0]}! Sobre o seu atendimento de ${appointment.procedureName} em ${when}.`;

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)} onClick={stop} onKeyDown={stop} onPointerDown={stop}>
      {open && appointment.status === "agendado" && (
        <Button type="button" size={size} variant="outline" aria-label="Confirmar presença" title="Confirmar" onClick={confirmIt}>
          <Check /> {!compact && "Confirmar"}
        </Button>
      )}
      {open && appointment.arrivedAt && !appointment.startedAt && (
        <Button type="button" size={size} variant="outline" aria-label="Iniciar atendimento" title="Iniciar atendimento" onClick={start}>
          <Play /> {!compact && "Iniciar"}
        </Button>
      )}
      {open && (
        <Button
          type="button"
          size={size}
          variant={appointment.arrivedAt ? "default" : "outline"}
          aria-label={appointment.arrivedAt ? "Desmarcar chegada" : "Marcar que chegou"}
          aria-pressed={!!appointment.arrivedAt}
          title={appointment.arrivedAt ? `Chegou às ${arrivedTime(appointment)}` : "Chegou"}
          onClick={arrived}
        >
          <DoorOpen /> {!compact && (appointment.arrivedAt ? `Chegou ${arrivedTime(appointment)}` : "Chegou")}
        </Button>
      )}
      {open && (
        <ConfirmDialog
          trigger={
            <Button type="button" size={size} variant="outline" aria-label="Registrar falta" title="Faltou">
              <UserX /> {!compact && "Faltou"}
            </Button>
          }
          title="Registrar falta?"
          description={`${appointment.clientName} não compareceu. O horário volta a ficar livre e nenhum material é baixado do estoque.`}
          confirmLabel="Registrar falta"
          onConfirm={() => setAppointmentStatus(session, appointment, "faltou").then(() => toast.success("Falta registrada."), fail)}
        />
      )}
      {phone && (
        <Button type="button" size={size} variant="outline" asChild>
          <a href={whatsappLinkTo(phone, message)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${appointment.clientName}`} title="WhatsApp">
            <MessageCircle /> {!compact && "WhatsApp"}
          </a>
        </Button>
      )}
    </div>
  );
}
