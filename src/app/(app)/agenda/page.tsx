"use client";

import { addDays, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, UserCog } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppointmentDetails, STATUS_STYLE, StatusBadge } from "@/components/agenda/appointment-details";
import { AppointmentForm, type AppointmentDraft } from "@/components/agenda/appointment-form";
import { DayChecklist } from "@/components/agenda/day-checklist";
import { SmsDayMenu } from "@/components/agenda/sms-day-menu";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDayAppointments, useMembers } from "@/hooks/use-clinic";
import { formatDateLong, toISODate, todayISO } from "@/lib/format";
import { gridTimes, isBlocking, toMinutes } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 44;
const ALL = "todos";

function AgendaView({ initialDate }: { initialDate: string }) {
  const { clinic, canRelease } = useSession();
  const { professionals, loading: loadingMembers } = useMembers();
  const [date, setDate] = useState(initialDate);
  const [filter, setFilter] = useState(ALL);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [draft, setDraft] = useState<AppointmentDraft | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"grade" | "lista">("grade");
  const { appointments, loading } = useDayAppointments(date);

  const times = gridTimes(clinic.openTime, clinic.closeTime, clinic.slotMinutes);
  const pxPerMinute = ROW_HEIGHT / clinic.slotMinutes;
  const openMinutes = toMinutes(clinic.openTime);
  const columns = professionals.filter((member) => filter === ALL || member.id === filter);
  const selected = appointments.find((item) => item.id === selectedId);
  const inactive = appointments.filter((item) => !isBlocking(item.status));
  const closed = !clinic.workDays.includes(parseISO(date).getDay());
  const shift = (days: number) => setDate(toISODate(addDays(parseISO(date), days)));

  return (
    <>
      <PageHeader title="Agenda" description={formatDateLong(date)}>
        <SmsDayMenu date={date} appointments={appointments} />
        <Button onClick={() => setDraft({ date })}>
          <Plus /> Novo agendamento
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" onClick={() => shift(-1)} aria-label="Dia anterior">
            <ChevronLeft />
          </Button>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="lg" className="min-w-36 justify-start">
                <CalendarDays /> {date.split("-").reverse().join("/")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                locale={ptBR}
                selected={parseISO(date)}
                defaultMonth={parseISO(date)}
                onSelect={(day) => {
                  if (day) setDate(toISODate(day));
                  setCalendarOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="icon-lg" onClick={() => shift(1)} aria-label="Próximo dia">
            <ChevronRight />
          </Button>
        </div>
        <Button variant="ghost" size="lg" onClick={() => setDate(todayISO())}>
          Hoje
        </Button>
        <div className="ml-auto flex rounded-lg bg-muted p-0.5" role="group" aria-label="Modo de exibição">
          <Button size="sm" variant={view === "grade" ? "default" : "ghost"} aria-pressed={view === "grade"} onClick={() => setView("grade")}>
            Grade
          </Button>
          <Button size="sm" variant={view === "lista" ? "default" : "ghost"} aria-pressed={view === "lista"} onClick={() => setView("lista")}>
            Lista do dia
          </Button>
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="h-9!" aria-label="Filtrar profissional">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos os profissionais</SelectItem>
            {professionals.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {closed && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          A clínica não abre neste dia da semana, mas você ainda pode agendar se precisar.
        </p>
      )}

      {view === "lista" ? (
        // Lista do dia: marque quem veio (baixa o estoque), quem faltou ou reagende ali mesmo.
        loading ? (
          <LoadingBlock />
        ) : (
          <DayChecklist
            appointments={appointments.filter((item) => filter === ALL || item.professionalId === filter)}
            emptyText="Nenhum atendimento neste dia."
          />
        )
      ) : loading || loadingMembers ? (
        <LoadingBlock />
      ) : columns.length === 0 ? (
        <EmptyState icon={UserCog} title="Nenhum profissional ativo" description="Cadastre a equipe para começar a agendar.">
          {canRelease && (
            <Button asChild>
              <Link href="/equipe">Gerenciar equipe</Link>
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `3.25rem repeat(${columns.length}, minmax(9.5rem, 1fr))` }}>
            <div className="sticky left-0 z-20 border-b bg-card" />
            {columns.map((member) => (
              <div key={member.id} className="truncate border-b border-l px-2 py-1.5 text-center text-sm font-medium">
                {member.name}
                {member.jobTitle && <span className="block text-[11px] font-normal text-muted-foreground">{member.jobTitle}</span>}
              </div>
            ))}

            <div className="sticky left-0 z-20 bg-card">
              {times.map((time) => (
                <div key={time} className="pr-2 text-right text-xs text-muted-foreground" style={{ height: ROW_HEIGHT }}>
                  <span className="relative -top-2">{time}</span>
                </div>
              ))}
            </div>

            {columns.map((member) => (
              <div key={member.id} className="relative border-l" style={{ height: times.length * ROW_HEIGHT }}>
                {times.map((time) => (
                  <button
                    key={time}
                    type="button"
                    aria-label={`Agendar ${member.name} às ${time}`}
                    onClick={() => setDraft({ date, start: time, professionalId: member.id })}
                    className="block w-full cursor-pointer border-b border-dashed hover:bg-accent/60 focus-visible:bg-accent"
                    style={{ height: ROW_HEIGHT }}
                  />
                ))}
                {appointments
                  .filter((item) => item.professionalId === member.id && isBlocking(item.status))
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={cn(
                        "absolute inset-x-1 z-10 cursor-pointer overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight shadow-xs transition hover:brightness-95",
                        STATUS_STYLE[item.status],
                      )}
                      style={{
                        top: (toMinutes(item.start) - openMinutes) * pxPerMinute + 1,
                        height: (toMinutes(item.end) - toMinutes(item.start)) * pxPerMinute - 2,
                      }}
                    >
                      <span className="block truncate font-semibold">
                        {item.start} · {item.clientName}
                      </span>
                      <span className="block truncate text-muted-foreground">{item.procedureName}</span>
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {view === "grade" && inactive.length > 0 && (
        <div className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">Cancelamentos e faltas do dia</p>
          {inactive.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className="flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-sm hover:bg-muted"
            >
              <span className="font-medium tabular-nums">{item.start}</span>
              <span className="min-w-0 flex-1 truncate">
                {item.clientName} · {item.procedureName} · {item.professionalName}
              </span>
              <StatusBadge status={item.status} />
            </button>
          ))}
        </div>
      )}

      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo agendamento</DialogTitle>
            <DialogDescription>Os horários ocupados do dia aparecem ao escolher o profissional.</DialogDescription>
          </DialogHeader>
          {draft && <AppointmentForm draft={draft} onDone={() => setDraft(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Atendimento</DialogTitle>
            <DialogDescription>Confirme, conclua ou cancele este horário.</DialogDescription>
          </DialogHeader>
          {selected && <AppointmentDetails appointment={selected} onDone={() => setSelectedId(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AgendaFromUrl() {
  const param = useSearchParams().get("data");
  const valid = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : null;
  const [today] = useState(todayISO);
  // A chave recria a tela quando uma notificacao aponta para outro dia.
  return <AgendaView key={valid ?? "hoje"} initialDate={valid ?? today} />;
}

export default function AgendaPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AgendaFromUrl />
    </Suspense>
  );
}
