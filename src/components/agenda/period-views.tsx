"use client";

import { addDays, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { STATUS_STYLE, StatusBadge } from "@/components/agenda/appointment-details";
import { arrivedTime } from "@/components/agenda/quick-actions";
import { toISODate } from "@/lib/format";
import { isBlocking } from "@/lib/schedule";
import { STATUS_LABEL, type Appointment, type AppointmentStatus, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Segunda-feira da semana de `date` e os 7 dias dela ("yyyy-MM-dd"). */
export function weekDays(date: string): string[] {
  const monday = startOfWeek(parseISO(date), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => toISODate(addDays(monday, i)));
}

/** Os 42 dias (6 semanas, segunda a domingo) que cobrem o mes de `date`. */
export function monthGrid(date: string): string[] {
  const first = startOfWeek(startOfMonth(parseISO(date)), { weekStartsOn: 1 });
  return Array.from({ length: 42 }, (_, i) => toISODate(addDays(first, i)));
}

const dayLabel = (day: string) => format(parseISO(day), "EEE", { locale: ptBR }).replace(".", "");
const firstName = (name: string) => name.split(" ")[0];

/** Legenda das cores da agenda: os status e o que sao a faixa hachurada e a linha vermelha. */
export function StatusLegend({ showNow = false, showBlock = true }: { showNow?: boolean; showBlock?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground" aria-label="Legenda das cores">
      {(Object.keys(STATUS_LABEL) as AppointmentStatus[]).map((status) => (
        <StatusBadge key={status} status={status} />
      ))}
      {showBlock && (
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 rounded-sm border border-dashed border-muted-foreground/40 bg-[repeating-linear-gradient(135deg,var(--muted)_0_4px,transparent_4px_8px)]" /> Bloqueio (folga, almoço)
        </span>
      )}
      {showNow && (
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-5 bg-destructive" /> Agora
        </span>
      )}
    </div>
  );
}

function Mini({ item, onSelect }: { item: WithId<Appointment>; onSelect: (id: string) => void }) {
  const arrived = arrivedTime(item);
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={cn("w-full cursor-pointer rounded-md border px-1.5 py-1 text-left text-xs leading-tight transition hover:brightness-95", STATUS_STYLE[item.status])}
    >
      <span className="block truncate font-semibold">
        {item.start} · {item.clientName}
      </span>
      <span className="block truncate text-muted-foreground">
        {item.procedureName} · {firstName(item.professionalName)}
        {arrived && item.status !== "concluido" ? ` · chegou ${arrived}` : ""}
      </span>
    </button>
  );
}

/** Semana: uma coluna por dia (no celular, um bloco por dia), com os atendimentos em ordem de horario. */
export function WeekView({
  days,
  appointments,
  today,
  onOpenDay,
  onSelect,
}: {
  days: string[];
  appointments: WithId<Appointment>[];
  today: string;
  onOpenDay: (day: string) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-7">
      {days.map((day) => {
        const items = appointments.filter((item) => item.date === day).sort((a, b) => a.start.localeCompare(b.start));
        const active = items.filter((item) => isBlocking(item.status));
        return (
          <section key={day} className={cn("flex min-h-24 flex-col gap-1.5 rounded-xl border bg-card p-1.5", day === today && "border-primary/60 ring-1 ring-primary/30")}>
            <button
              type="button"
              onClick={() => onOpenDay(day)}
              className="flex cursor-pointer items-baseline justify-between gap-1 rounded-md px-1 py-0.5 text-left hover:bg-muted"
              aria-label={`Abrir o dia ${day.split("-").reverse().join("/")}`}
            >
              <span className="text-sm font-semibold capitalize">
                {dayLabel(day)} <span className="font-normal text-muted-foreground tabular-nums">{day.slice(8)}/{day.slice(5, 7)}</span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{active.length || "—"}</span>
            </button>
            {items.map((item) => (
              <Mini key={item.id} item={item} onSelect={onSelect} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** Mes: um quadro por dia com o total e os primeiros atendimentos; tocar no dia abre o dia. */
export function MonthView({
  cells,
  month,
  appointments,
  today,
  onOpenDay,
}: {
  cells: string[];
  /** "yyyy-MM" do mes exibido (dias de fora ficam apagados). */
  month: string;
  appointments: WithId<Appointment>[];
  today: string;
  onOpenDay: (day: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
        {cells.slice(0, 7).map((day) => (
          <div key={day} className="py-1.5 capitalize">
            {dayLabel(day)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day) => {
          const items = appointments.filter((item) => item.date === day && isBlocking(item.status)).sort((a, b) => a.start.localeCompare(b.start));
          const outside = !day.startsWith(month);
          return (
            <button
              key={day}
              type="button"
              onClick={() => onOpenDay(day)}
              aria-label={`${day.split("-").reverse().join("/")}: ${items.length} atendimento(s)`}
              className={cn(
                "flex min-h-14 cursor-pointer flex-col gap-0.5 border-r border-b p-1 text-left hover:bg-accent/50 sm:min-h-24 sm:p-1.5",
                outside && "bg-muted/30 text-muted-foreground",
                day === today && "bg-primary/10",
              )}
            >
              <span className={cn("text-xs font-semibold tabular-nums", day === today && "text-primary")}>{Number(day.slice(8))}</span>
              {items.length > 0 && (
                <span className="rounded-full bg-primary/15 px-1.5 text-[11px] font-medium tabular-nums sm:hidden">{items.length}</span>
              )}
              <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                {items.slice(0, 3).map((item) => (
                  <span key={item.id} className={cn("truncate rounded px-1 text-[11px] leading-4", STATUS_STYLE[item.status])}>
                    {item.start} {firstName(item.clientName)}
                  </span>
                ))}
                {items.length > 3 && <span className="text-[11px] text-muted-foreground">+{items.length - 3} mais</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
