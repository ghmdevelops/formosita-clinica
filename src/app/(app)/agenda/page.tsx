"use client";

import { addDays, addMonths, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, UserCog } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppointmentDetails, STATUS_STYLE, StatusBadge } from "@/components/agenda/appointment-details";
import { AppointmentForm, type AppointmentDraft } from "@/components/agenda/appointment-form";
import { AppointmentTimeline } from "@/components/agenda/appointment-timeline";
import { DayChecklist } from "@/components/agenda/day-checklist";
import { MonthView, StatusLegend, WeekView, monthGrid, weekDays } from "@/components/agenda/period-views";
import { QuickActions, arrivedTime } from "@/components/agenda/quick-actions";
import { SmsDayMenu } from "@/components/agenda/sms-day-menu";
import { TimeOffManager } from "@/components/agenda/time-off-manager";
import { useSession } from "@/components/auth-provider";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppointmentsBetween, useClients, useDayAppointments, useMembers, useTimeOff } from "@/hooks/use-clinic";
import { useClock } from "@/hooks/use-clock";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useValue } from "@/hooks/use-realtime";
import { rescheduleAppointment } from "@/lib/actions";
import { timeOffRanges } from "@/lib/agenda-rules";
import { errorMessage } from "@/lib/firebase";
import { formatDateLong, toISODate, todayISO } from "@/lib/format";
import { gridTimes, isBlocking, toMinutes } from "@/lib/schedule";
import type { ClientReturn } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 44;
const ALL = "todos";

type View = "grade" | "lista" | "semana" | "mes";
const VIEW_LABEL: Record<View, string> = { grade: "Grade", lista: "Lista", semana: "Semana", mes: "Mês" };

function AgendaView({ initialDate, openId, initialDraft }: { initialDate: string; openId: string | null; initialDraft?: AppointmentDraft | null }) {
  const session = useSession();
  const { clinic, canRelease, role, uid } = session;
  const { professionals, loading: loadingMembers } = useMembers();
  const { timeOff } = useTimeOff();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const clock = useClock();
  const scroller = useRef<HTMLDivElement>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(initialDate);
  // O profissional abre "Meu dia": a agenda ja filtrada por ele.
  const [filter, setFilter] = useState(role === "profissional" ? uid : ALL);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [draft, setDraft] = useState<AppointmentDraft | null>(initialDraft ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(openId);
  const [viewChoice, setViewChoice] = useState<View | null>(null);
  // No celular a lista do dia e o padrao (a grade larga pede rolagem lateral).
  const view: View = viewChoice ?? (isMobile ? "lista" : "grade");
  const { appointments, loading } = useDayAppointments(date);

  const today = toISODate(clock);
  const days = weekDays(date);
  const cells = monthGrid(date);
  const range = view === "semana" ? { start: days[0], end: days[6] } : { start: cells[0], end: cells[41] };
  const period = useAppointmentsBetween(range.start, range.end, view === "semana" || view === "mes");

  const activeFilter = filter === ALL || professionals.some((member) => member.id === filter) ? filter : ALL;
  const own = role === "profissional" && activeFilter === uid;
  const byFilter = <T extends { professionalId: string }>(items: T[]) => items.filter((item) => activeFilter === ALL || item.professionalId === activeFilter);
  const times = gridTimes(clinic.openTime, clinic.closeTime, clinic.slotMinutes);
  const pxPerMinute = ROW_HEIGHT / clinic.slotMinutes;
  const openMinutes = toMinutes(clinic.openTime);
  const closeMinutes = toMinutes(clinic.closeTime);
  const columns = professionals.filter((member) => activeFilter === ALL || member.id === activeFilter);
  const selected = [...appointments, ...period.data].find((item) => item.id === selectedId);
  const inactive = byFilter(appointments).filter((item) => !isBlocking(item.status));
  const closed = !clinic.workDays.includes(parseISO(date).getDay());

  const nowMinutes = clock.getHours() * 60 + clock.getMinutes();
  const nowTop = date === today && nowMinutes >= openMinutes && nowMinutes <= closeMinutes ? (nowMinutes - openMinutes) * pxPerMinute : null;
  const nowLabel = `${String(clock.getHours()).padStart(2, "0")}:${String(clock.getMinutes()).padStart(2, "0")}`;

  // Ao abrir a grade de hoje, rola ate a hora atual.
  useEffect(() => {
    if (view === "grade" && nowTop !== null && scroller.current) scroller.current.scrollTop = Math.max(nowTop - 160, 0);
    // So na troca de visao/dia: rolar a cada minuto atrapalharia quem esta olhando outro horario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, date, loading]);

  const shift = (direction: -1 | 1) => {
    const base = parseISO(date);
    setDate(toISODate(view === "mes" ? addMonths(base, direction) : addDays(base, direction * (view === "semana" ? 7 : 1))));
  };
  const openDay = (day: string) => {
    setDate(day);
    setViewChoice(isMobile ? "lista" : "grade");
  };

  /** Arrastar e soltar: remarca para o horario/profissional de destino (as mesmas verificacoes do "Reagendar"). */
  async function moveTo(id: string | null, member: { id: string; name: string }, time: string) {
    setDraggingId(null);
    setDropTarget(null);
    const appointment = appointments.find((item) => item.id === id);
    if (!appointment || (appointment.start === time && appointment.professionalId === member.id)) return;
    const end = toMinutes(time) + toMinutes(appointment.end) - toMinutes(appointment.start);
    if (end > closeMinutes) return void toast.error("Não cabe antes do fechamento. Escolha um horário mais cedo.");
    setMoving(true);
    try {
      await rescheduleAppointment(session, appointment, { date, start: time, professional: member });
      toast.success(`${appointment.clientName} remarcado(a) para ${time} com ${member.name.split(" ")[0]}. O cliente precisa confirmar de novo.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setMoving(false);
  }

  const description =
    view === "semana"
      ? `Semana de ${days[0].split("-").reverse().slice(0, 2).join("/")} a ${days[6].split("-").reverse().slice(0, 2).join("/")}`
      : view === "mes"
        ? parseISO(date).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
        : formatDateLong(date);

  return (
    <>
      <PageHeader title={own ? "Meu dia" : "Agenda"} description={description}>
        <SmsDayMenu date={date} appointments={appointments} />
        <TimeOffManager date={date} />
        <Button onClick={() => setDraft({ date })}>
          <Plus /> Novo agendamento
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" onClick={() => shift(-1)} aria-label={view === "mes" ? "Mês anterior" : view === "semana" ? "Semana anterior" : "Dia anterior"}>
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
          <Button variant="outline" size="icon-lg" onClick={() => shift(1)} aria-label={view === "mes" ? "Próximo mês" : view === "semana" ? "Próxima semana" : "Próximo dia"}>
            <ChevronRight />
          </Button>
        </div>
        <Button variant="ghost" size="lg" onClick={() => setDate(todayISO())}>
          Hoje
        </Button>
        <div className="ml-auto flex rounded-lg bg-muted p-0.5" role="group" aria-label="Modo de exibição">
          {(Object.keys(VIEW_LABEL) as View[]).map((item) => (
            <Button key={item} size="sm" variant={view === item ? "default" : "ghost"} aria-pressed={view === item} onClick={() => setViewChoice(item)}>
              {VIEW_LABEL[item]}
            </Button>
          ))}
        </div>
        <Select value={activeFilter} onValueChange={setFilter}>
          <SelectTrigger className="h-9! max-w-full" aria-label="Filtrar profissional">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-w-(--radix-select-content-available-width)">
            <SelectItem value={ALL}>Todos os profissionais</SelectItem>
            {professionals.map((member) => (
              <SelectItem key={member.id} value={member.id}>
                {member.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {view !== "lista" && <StatusLegend showNow={view === "grade"} showBlock={view === "grade"} />}

      {closed && view !== "semana" && view !== "mes" && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">A clínica não abre neste dia da semana, mas você ainda pode agendar se precisar.</p>
      )}

      {view === "lista" ? (
        // Lista do dia: confirme, marque quem chegou/veio (baixa o estoque) ou faltou, e reagende ali mesmo.
        loading ? <LoadingBlock /> : <DayChecklist appointments={byFilter(appointments)} emptyText="Nenhum atendimento neste dia." />
      ) : view === "semana" ? (
        period.loading ? <LoadingBlock /> : <WeekView days={days} appointments={byFilter(period.data)} today={today} onOpenDay={openDay} onSelect={setSelectedId} />
      ) : view === "mes" ? (
        period.loading ? <LoadingBlock /> : <MonthView cells={cells} month={date.slice(0, 7)} appointments={byFilter(period.data)} today={today} onOpenDay={openDay} />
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
        // A grade rola dentro do quadro: assim o nome do profissional (topo) e as horas (lado) ficam sempre visiveis.
        <div ref={scroller} className="max-h-[calc(100dvh-17rem)] min-h-96 overflow-auto rounded-xl border bg-card">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `3.25rem repeat(${columns.length}, minmax(9.5rem, 1fr))` }}>
            <div className="sticky top-0 left-0 z-30 border-b bg-card" />
            {columns.map((member) => (
              <div key={member.id} className="sticky top-0 z-20 truncate border-b border-l bg-card px-2 py-1.5 text-center text-sm font-medium">
                {member.name}
                {member.jobTitle && <span className="block text-[11px] font-normal text-muted-foreground">{member.jobTitle}</span>}
              </div>
            ))}

            <div className="sticky left-0 z-20 bg-card">
              <div className="relative" style={{ height: times.length * ROW_HEIGHT }}>
                {times.map((time) => (
                  <div key={time} className="pr-2 text-right text-xs text-muted-foreground" style={{ height: ROW_HEIGHT }}>
                    <span className="relative -top-2">{time}</span>
                  </div>
                ))}
                {nowTop !== null && (
                  <span className="absolute right-1 z-10 -translate-y-1/2 rounded bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular-nums" style={{ top: nowTop }}>
                    {nowLabel}
                  </span>
                )}
              </div>
            </div>

            {columns.map((member) => (
              <div key={member.id} className="relative border-l" style={{ height: times.length * ROW_HEIGHT }}>
                {times.map((time) => (
                  <button
                    key={time}
                    type="button"
                    aria-label={`Agendar ${member.name} às ${time}`}
                    onClick={() => setDraft({ date, start: time, professionalId: member.id })}
                    onDragOver={(event) => {
                      if (!draggingId) return;
                      event.preventDefault();
                      setDropTarget(`${member.id}|${time}`);
                    }}
                    onDragLeave={() => setDropTarget((value) => (value === `${member.id}|${time}` ? null : value))}
                    onDrop={(event) => {
                      event.preventDefault();
                      void moveTo(event.dataTransfer.getData("text/appointment") || draggingId, member, time);
                    }}
                    className={cn(
                      "block w-full cursor-pointer border-b border-dashed hover:bg-accent/60 focus-visible:bg-accent",
                      dropTarget === `${member.id}|${time}` && "bg-primary/20 ring-2 ring-primary ring-inset",
                    )}
                    style={{ height: ROW_HEIGHT }}
                  />
                ))}
                {timeOffRanges(timeOff, member.id, date).flatMap((range) => {
                  const from = Math.max(toMinutes(range.start), openMinutes);
                  const to = Math.min(toMinutes(range.end), closeMinutes);
                  if (to <= from) return [];
                  return [
                    <div
                      key={`${range.start}-${range.label}`}
                      title={`${range.label}: sem agendamentos`}
                      className="absolute inset-x-0 z-5 flex items-start overflow-hidden border-y border-dashed border-muted-foreground/30 bg-[repeating-linear-gradient(135deg,var(--muted)_0_6px,transparent_6px_12px)] px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                      style={{ top: (from - openMinutes) * pxPerMinute, height: (to - from) * pxPerMinute }}
                    >
                      {range.label}
                    </div>,
                  ];
                })}
                {appointments
                  .filter((item) => item.professionalId === member.id && isBlocking(item.status))
                  .map((item) => {
                    const height = (toMinutes(item.end) - toMinutes(item.start)) * pxPerMinute - 2;
                    const arrived = arrivedTime(item);
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedId(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedId(item.id);
                          }
                        }}
                        draggable={item.status !== "concluido" && !moving}
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/appointment", item.id);
                          event.dataTransfer.effectAllowed = "move";
                          setDraggingId(item.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDropTarget(null);
                        }}
                        title={item.status === "concluido" ? undefined : "Arraste para outro horário ou profissional para remarcar"}
                        className={cn(
                          "group absolute inset-x-1 z-10 cursor-pointer overflow-hidden rounded-md border px-1.5 py-1 text-left text-xs leading-tight shadow-xs transition hover:z-18 hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          STATUS_STYLE[item.status],
                          draggingId === item.id && "opacity-50",
                          draggingId && draggingId !== item.id && "pointer-events-none",
                        )}
                        style={{ top: (toMinutes(item.start) - openMinutes) * pxPerMinute + 1, height }}
                      >
                        <span className="block truncate font-semibold">
                          {item.start} · {item.clientName}
                          {arrived && item.status !== "concluido" && <span className="ml-1 font-normal text-success">· chegou {arrived}</span>}
                        </span>
                        <span className="block truncate text-muted-foreground">{item.procedureName}</span>
                        {height >= 40 && (
                          <QuickActions
                            appointment={item}
                            compact
                            className="mt-1 hidden group-focus-within:flex group-hover:flex pointer-coarse:flex"
                          />
                        )}
                      </div>
                    );
                  })}
                {nowTop !== null && (
                  <div className="pointer-events-none absolute inset-x-0 z-15 h-0.5 bg-destructive" style={{ top: nowTop }}>
                    <span className="absolute -top-0.75 -left-1 size-2 rounded-full bg-destructive" />
                  </div>
                )}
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
            <DialogTitle>{draft?.returnId ? "Agendar retorno" : "Novo agendamento"}</DialogTitle>
            <DialogDescription>{draft?.returnId ? "Retorno do procedimento: sem cobrança. Escolha o dia e o horário." : "Os horários ocupados do dia aparecem ao escolher o profissional."}</DialogDescription>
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
          {selected && <AppointmentTimeline appointment={selected} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AgendaFromUrl() {
  const params = useSearchParams();
  const param = params.get("data");
  const valid = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : null;
  const openId = params.get("abrir");
  const returnId = params.get("retorno");
  const { base } = useSession();
  const { clients, loading: loadingClients } = useClients();
  const ret = useValue<ClientReturn>(returnId ? `${base}/returns/${returnId}` : null);
  const [today] = useState(todayISO);
  if (returnId && (ret.loading || loadingClients)) return <LoadingBlock />;
  // Vindo de Retornos: abre o agendamento do retorno com cliente, procedimento e profissional ja escolhidos.
  const draft: AppointmentDraft | null =
    returnId && ret.data && ret.data.status === "pendente"
      ? {
          date: ret.data.dueDate >= today ? ret.data.dueDate : today,
          procedureId: ret.data.procedureId,
          professionalId: ret.data.professionalId,
          client: { id: ret.data.clientId, name: ret.data.clientName, phone: clients.find((item) => item.id === ret.data?.clientId)?.phone },
          notes: `Retorno de ${ret.data.procedureName} (feito em ${ret.data.originDate.split("-").reverse().join("/")})`,
          returnId,
        }
      : null;
  // A chave recria a tela quando uma notificacao ou a busca geral aponta para outro dia/atendimento.
  return <AgendaView key={`${valid ?? "hoje"}-${openId ?? ""}-${returnId ?? ""}`} initialDate={draft?.date ?? valid ?? today} openId={openId} initialDraft={draft} />;
}

export default function AgendaPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AgendaFromUrl />
    </Suspense>
  );
}
