"use client";

import { CalendarClock, CheckCheck, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppointmentDetails, StatusBadge, type DetailsMode } from "@/components/agenda/appointment-details";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { setAppointmentStatus } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import type { Appointment, WithId } from "@/lib/types";

/**
 * Lista do dia para a equipe registrar o que aconteceu com cada atendimento:
 * "Veio" abre a conclusao (forma de pagamento + baixa automatica dos materiais no estoque),
 * "Faltou" libera o horario e "Reagendar" move o atendimento ali mesmo.
 */
export function DayChecklist({ appointments, emptyText = "Nenhum atendimento neste dia." }: { appointments: WithId<Appointment>[]; emptyText?: string }) {
  const session = useSession();
  const [dialog, setDialog] = useState<{ id: string; mode?: DetailsMode } | null>(null);
  const sorted = [...appointments].sort((a, b) => a.start.localeCompare(b.start));
  const selected = sorted.find((item) => item.id === dialog?.id);

  if (sorted.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;

  return (
    <>
      <ul className="grid gap-1.5">
        {sorted.map((item) => {
          const open = item.status === "agendado" || item.status === "confirmado";
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2">
              <button
                type="button"
                onClick={() => setDialog({ id: item.id })}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                aria-label={`Abrir atendimento de ${item.clientName}`}
              >
                <span className="w-11 shrink-0 font-semibold tabular-nums">{item.start}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.clientName}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.procedureName} · {item.professionalName.split(" ")[0]}
                  </span>
                </span>
                <StatusBadge status={item.status} />
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                {open && (
                  <>
                    <Button size="sm" onClick={() => setDialog({ id: item.id, mode: "complete" })}>
                      <CheckCheck /> Veio
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button size="sm" variant="outline">
                          <UserX /> Faltou
                        </Button>
                      }
                      title="Registrar falta?"
                      description={`${item.clientName} não compareceu. O horário volta a ficar livre e nenhum material é baixado do estoque.`}
                      confirmLabel="Registrar falta"
                      onConfirm={() =>
                        setAppointmentStatus(session, item, "faltou").then(
                          () => toast.success("Falta registrada."),
                          (error) => toast.error(errorMessage(error)),
                        )
                      }
                    />
                  </>
                )}
                {item.status !== "concluido" && (
                  <Button size="sm" variant="outline" onClick={() => setDialog({ id: item.id, mode: "reschedule" })}>
                    <CalendarClock /> Reagendar
                  </Button>
                )}
                {item.status === "concluido" && (
                  <span className="flex items-center gap-1 text-xs text-success">
                    <CheckCheck className="size-3.5" /> Atendido · estoque baixado
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Atendimento</DialogTitle>
            <DialogDescription>Registre se o atendimento aconteceu, a falta ou reagende.</DialogDescription>
          </DialogHeader>
          {selected && (
            <AppointmentDetails
              key={`${selected.id}-${dialog?.mode ?? "detalhes"}`}
              appointment={selected}
              startIn={dialog?.mode}
              onDone={() => setDialog(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
