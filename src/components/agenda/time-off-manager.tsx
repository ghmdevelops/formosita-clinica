"use client";

import { CalendarOff, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMembers, useTimeOff } from "@/hooks/use-clinic";
import { logAudit, removeItem, saveItem } from "@/lib/actions";
import { TIME_OFF_LABEL, WHOLE_CLINIC, type TimeOff, type TimeOffKind } from "@/lib/agenda-rules";
import { errorMessage } from "@/lib/firebase";
import { formatDate, todayISO } from "@/lib/format";
import { LOCK_MINUTES, toMinutes } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function describe(item: TimeOff, names: Map<string, string>): string {
  const who = item.professionalId === WHOLE_CLINIC ? "Clínica toda" : (names.get(item.professionalId) ?? "Profissional removido");
  const period = item.endDate === item.startDate ? formatDate(item.startDate) : `${formatDate(item.startDate)} ${item.endDate ? `a ${formatDate(item.endDate)}` : "em diante"}`;
  const days = item.weekdays?.length ? ` · ${item.weekdays.map((day) => WEEK[day]).join(", ")}` : "";
  const hours = item.start ? ` · ${item.start}–${item.end}` : " · dia inteiro";
  return `${who} · ${period}${days}${hours}`;
}

/**
 * Bloqueios de agenda: folga, almoco/intervalo (ex.: 12h-13h de segunda a sexta, sem fim), ferias (periodo) ou bloqueio
 * pontual. Os horarios bloqueados somem dos horarios livres da agenda, do chat e da pagina publica de agendamento.
 */
export function TimeOffManager({ date }: { date: string }) {
  const session = useSession();
  const { professionals, members } = useMembers();
  const { timeOff } = useTimeOff();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [form, setForm] = useState({
    professionalId: WHOLE_CLINIC,
    kind: "folga" as TimeOffKind,
    startDate: date,
    endDate: date,
    allDay: true,
    start: "12:00",
    end: "13:00",
    weekdays: [] as number[],
    reason: "",
  });
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  // Bloqueios fazem parte da agenda basica da recepcao e do gerente (as regras do banco aceitam administrador, gerente e recepcao).
  const canEdit = session.isAdmin || session.role === "recepcao" || session.role === "gerente";
  if (!canEdit) return null;

  const today = todayISO();
  const names = new Map(members.map((member) => [member.id, member.name]));
  const current = timeOff.filter((item) => !item.endDate || item.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));

  function pickKind(kind: TimeOffKind) {
    // Atalhos: almoco costuma ser todo dia util, sem fim; ferias, um periodo inteiro.
    if (kind === "almoco") set({ kind, allDay: false, start: "12:00", end: "13:00", weekdays: [1, 2, 3, 4, 5], endDate: "" });
    else if (kind === "bloqueio") set({ kind, allDay: false, weekdays: [], endDate: form.startDate });
    else set({ kind, allDay: true, weekdays: [], endDate: form.endDate || form.startDate });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (form.endDate && form.endDate < form.startDate) return void toast.error("A data final precisa ser depois da inicial.");
    if (!form.allDay && (toMinutes(form.end) <= toMinutes(form.start) || toMinutes(form.start) % LOCK_MINUTES || toMinutes(form.end) % LOCK_MINUTES)) {
      return void toast.error("Use um horário de fim depois do início, em intervalos de 15 minutos.");
    }
    setPending(true);
    try {
      const entry: TimeOff = {
        professionalId: form.professionalId,
        kind: form.kind,
        startDate: form.startDate,
        ...(form.endDate ? { endDate: form.endDate } : {}),
        ...(form.allDay ? {} : { start: form.start, end: form.end }),
        ...(form.weekdays.length ? { weekdays: [...form.weekdays].sort() } : {}),
        ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
        createdBy: session.uid,
        createdAt: Date.now(),
      };
      await saveItem(`${session.base}/timeOff`, null, entry);
      logAudit(session, { action: "Criou bloqueio de agenda", target: describe(entry, names) });
      toast.success("Bloqueio salvo. Esses horários não aparecem mais como livres.");
      set({ reason: "" });
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <CalendarOff /> Bloqueios
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Folgas, almoço e bloqueios</DialogTitle>
            <DialogDescription>
              Horários bloqueados não aparecem como livres.
              <Hint>Vale para a agenda, o chat e a página de agendamento online. Almoço: marque “Das/Até as”, os dias da semana e deixe o “Até” vazio.</Hint>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quem">
                {(id) => (
                  <Select value={form.professionalId} onValueChange={(professionalId) => set({ professionalId })}>
                    <SelectTrigger id={id} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-w-(--radix-select-content-available-width)">
                      <SelectItem value={WHOLE_CLINIC}>Clínica toda (feriado, reforma...)</SelectItem>
                      {professionals.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {member.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label="Tipo">
                {(id) => (
                  <Select value={form.kind} onValueChange={(kind) => pickKind(kind as TimeOffKind)}>
                    <SelectTrigger id={id} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(TIME_OFF_LABEL).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label="De">{(id) => <Input id={id} type="date" required value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} />}</Field>
              <Field label="Até" hint="Vazio = sem data para acabar.">
                {(id) => <Input id={id} type="date" min={form.startDate} value={form.endDate} onChange={(e) => set({ endDate: e.target.value })} />}
              </Field>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Dia inteiro">{(id) => <Switch id={id} checked={form.allDay} onCheckedChange={(allDay) => set({ allDay })} />}</Field>
              {!form.allDay && (
                <>
                  <Field label="Das">{(id) => <Input id={id} type="time" step={900} className="w-32" value={form.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
                  <Field label="Até as">{(id) => <Input id={id} type="time" step={900} className="w-32" value={form.end} onChange={(e) => set({ end: e.target.value })} />}</Field>
                </>
              )}
            </div>
            <Field label="Só nestes dias da semana (opcional)">
              {() => (
                <div className="flex flex-wrap gap-1.5">
                  {WEEK.map((label, day) => {
                    const on = form.weekdays.includes(day);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set({ weekdays: on ? form.weekdays.filter((item) => item !== day) : [...form.weekdays, day] })}
                        className={cn("rounded-full border px-3 py-1 text-sm", on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground")}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>
            <Field label="Motivo (opcional, só a equipe vê)">{(id) => <Input id={id} maxLength={60} value={form.reason} onChange={(e) => set({ reason: e.target.value })} />}</Field>
            <SubmitButton pending={pending} className="justify-self-start">
              Salvar bloqueio
            </SubmitButton>
          </form>

          <div className="grid gap-2 border-t pt-3">
            <p className="text-sm font-medium">Bloqueios ativos {current.length > 0 && <Badge variant="secondary">{current.length}</Badge>}</p>
            {current.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum bloqueio ativo.</p>
            ) : (
              current.map((item) => (
                <div key={item.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <strong>{item.reason || TIME_OFF_LABEL[item.kind]}</strong>
                    <span className="block text-xs text-muted-foreground">{describe(item, names)}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remover bloqueio"
                    onClick={() =>
                      removeItem(`${session.base}/timeOff/${item.id}`).then(
                        () => toast.success("Bloqueio removido."),
                        (error) => toast.error(errorMessage(error)),
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
