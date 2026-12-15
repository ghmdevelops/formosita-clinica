"use client";

import { CalendarClock, CheckCheck } from "lucide-react";
import { useRef, useState } from "react";
import { AppointmentDetails, StatusBadge, type DetailsMode } from "@/components/agenda/appointment-details";
import { AppointmentTimeline } from "@/components/agenda/appointment-timeline";
import { QuickActions, arrivedTime } from "@/components/agenda/quick-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Appointment, WithId } from "@/lib/types";

const LONG_PRESS_MS = 550;

/**
 * Lista do dia para a equipe registrar o que aconteceu com cada atendimento. Acoes rapidas na propria linha
 * (confirmar, chegou, faltou, WhatsApp); "Veio" abre a conclusao (pagamento + baixa de estoque) e "Reagendar" move o
 * atendimento. No celular, tocar e segurar numa linha abre o reagendamento (arrastar so funciona no computador).
 */
export function DayChecklist({ appointments, emptyText = "Nenhum atendimento neste dia." }: { appointments: WithId<Appointment>[]; emptyText?: string }) {
  const [dialog, setDialog] = useState<{ id: string; mode?: DetailsMode } | null>(null);
  const timer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const sorted = [...appointments].sort((a, b) => a.start.localeCompare(b.start));
  const selected = sorted.find((item) => item.id === dialog?.id);

  const cancelPress = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const startPress = (item: WithId<Appointment>) => {
    longPressed.current = false;
    if (item.status === "concluido") return;
    cancelPress();
    timer.current = window.setTimeout(() => {
      longPressed.current = true;
      navigator.vibrate?.(30);
      setDialog({ id: item.id, mode: "reschedule" });
    }, LONG_PRESS_MS);
  };

  if (sorted.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;

  return (
    <>
      <ul className="grid gap-1.5">
        {sorted.map((item) => {
          const open = item.status === "agendado" || item.status === "confirmado";
          const arrived = arrivedTime(item);
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2">
              <button
                type="button"
                onClick={() => {
                  // O toque que termina uma pressao longa nao abre os detalhes por cima do reagendamento.
                  if (longPressed.current) longPressed.current = false;
                  else setDialog({ id: item.id });
                }}
                onPointerDown={() => startPress(item)}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={(event) => event.preventDefault()}
                className="flex min-w-52 flex-1 cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 text-left select-none lg:min-w-0 lg:flex-nowrap"
                aria-label={`Abrir atendimento de ${item.clientName}`}
              >
                <span className="w-11 shrink-0 font-semibold tabular-nums">{item.start}</span>
                <span className="min-w-28 flex-1 lg:min-w-0">
                  <span className="block truncate font-medium">{item.clientName}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.procedureName} · {item.professionalName.split(" ")[0]}
                  </span>
                </span>
                {arrived && open && (
                  <Badge variant="outline" className="border-success/40 bg-success/15">
                    Chegou {arrived}
                  </Badge>
                )}
                <StatusBadge status={item.status} />
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                <QuickActions appointment={item} />
                {open && (
                  <Button size="sm" onClick={() => setDialog({ id: item.id, mode: "complete" })}>
                    <CheckCheck /> Veio
                  </Button>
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
      <p className="hidden pointer-coarse:block text-center text-xs text-muted-foreground">Dica: toque e segure um atendimento para remarcar.</p>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Atendimento</DialogTitle>
            <DialogDescription>Registre se o atendimento aconteceu, a falta ou reagende.</DialogDescription>
          </DialogHeader>
          {selected && (
            <AppointmentDetails key={`${selected.id}-${dialog?.mode ?? "detalhes"}`} appointment={selected} startIn={dialog?.mode} onDone={() => setDialog(null)} />
          )}
          {selected && <AppointmentTimeline appointment={selected} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
