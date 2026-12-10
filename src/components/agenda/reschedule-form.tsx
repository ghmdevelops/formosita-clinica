"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Field, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDayAppointments, useMembers, useTimeOff } from "@/hooks/use-clinic";
import { resourceBusy, timeOffRanges } from "@/lib/agenda-rules";
import { rescheduleAppointment } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateLong, nowTime, todayISO } from "@/lib/format";
import { availableStarts, busyRanges, mergeRanges, toMinutes } from "@/lib/schedule";
import type { Appointment, WithId } from "@/lib/types";

/** Reagendar no proprio atendimento: escolhe nova data, profissional e um horario livre. Mantem cliente, valor e sinal. */
export function RescheduleForm({
  appointment,
  onDone,
  onCancel,
}: {
  appointment: WithId<Appointment>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const session = useSession();
  const { professionals } = useMembers();
  const [clock] = useState(() => ({ today: todayISO(), now: nowTime() }));
  const [form, setForm] = useState({ date: appointment.date, professionalId: appointment.professionalId, start: "" });
  const [pending, setPending] = useState(false);
  const { appointments } = useDayAppointments(form.date || null);
  const { timeOff } = useTimeOff();

  const options = professionals.map((member) => ({ id: member.id, name: member.name }));
  if (!options.some((item) => item.id === appointment.professionalId)) {
    options.push({ id: appointment.professionalId, name: appointment.professionalName });
  }
  const professional = options.find((item) => item.id === form.professionalId);

  const duration = toMinutes(appointment.end) - toMinutes(appointment.start);
  // O proprio atendimento nao conta como ocupado: ele pode ser movido para um horario que se sobrepoe ao antigo.
  const others = appointments.filter((item) => item.id !== appointment.id);
  const busy = mergeRanges([
    ...busyRanges(others, form.professionalId),
    ...timeOffRanges(timeOff, form.professionalId, form.date),
    ...resourceBusy(appointments, appointment.resourceIds, appointment.id),
  ]);
  const starts = form.date
    ? availableStarts({
        open: session.clinic.openTime,
        close: session.clinic.closeTime,
        slotMinutes: session.clinic.slotMinutes,
        durationMin: duration,
        busy,
        notBefore: form.date === clock.today ? clock.now : undefined,
      })
    : [];
  const start = starts.includes(form.start) ? form.start : "";
  const unchanged = form.date === appointment.date && form.professionalId === appointment.professionalId && start === appointment.start;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!professional || !start || unchanged) return;
    setPending(true);
    try {
      await rescheduleAppointment(session, appointment, { date: form.date, start, professional });
      toast.success(`Reagendado para ${form.date.split("-").reverse().join("/")} às ${start}.`);
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="rounded-lg border bg-muted/40 p-3 text-sm">
        <p className="font-medium">
          {appointment.procedureName} · {appointment.clientName}
        </p>
        <p className="text-muted-foreground">
          Agora: <span className="first-letter:uppercase">{formatDateLong(appointment.date)}</span>, {appointment.start}–{appointment.end} com{" "}
          {appointment.professionalName} ({duration} min)
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nova data">
          {(id) => (
            <Input
              id={id}
              type="date"
              min={clock.today}
              required
              value={form.date}
              onChange={(event) => setForm({ ...form, date: event.target.value, start: "" })}
            />
          )}
        </Field>
        <Field label="Profissional">
          {(id) => (
            <Select value={form.professionalId} onValueChange={(professionalId) => setForm({ ...form, professionalId, start: "" })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>

      <div className="grid gap-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
        <p className="font-medium">Horários já reservados de {professional?.name.split(" ")[0]} neste dia</p>
        {busy.length === 0 ? (
          <p className="text-muted-foreground">Nenhum — o dia está livre.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {busy.map((range) => (
              <Badge key={range.start} variant="secondary">
                {range.start}–{range.end}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <Field label="Novo horário" hint={starts.length === 0 ? "Sem horários livres neste dia para este profissional. Tente outra data." : undefined}>
        {(id) => (
          <Select value={start} onValueChange={(value) => setForm({ ...form, start: value })} disabled={starts.length === 0}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Horários disponíveis" />
            </SelectTrigger>
            <SelectContent>
              {starts.map((time) => (
                <SelectItem key={time} value={time}>
                  {time}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      <p className="text-xs text-muted-foreground">
        O atendimento volta para “agendado” e, se o cliente tem conta, ele é avisado na conversa. Combine o novo horário com ele.
      </p>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Voltar
        </Button>
        <SubmitButton pending={pending}>Reagendar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
