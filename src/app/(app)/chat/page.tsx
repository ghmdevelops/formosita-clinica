"use client";

import { addDays, parseISO } from "date-fns";
import { Bot, RotateCcw, Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useReducer, useRef, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { PageHeader, Spinner } from "@/components/shared";
import { ProcedurePicker } from "@/components/chat/procedure-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useClients, useDayAppointments, useMembers, useProcedures, useTimeOff } from "@/hooks/use-clinic";
import { resourceBusy, timeOffRanges } from "@/lib/agenda-rules";
import { appointmentClientUid, createAppointment, createClient, SlotTakenError } from "@/lib/actions";
import { whatsappConfirmation } from "@/lib/client-messages";
import { findMatches } from "@/lib/duplicates";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateLong, formatMoney, nowTime, toISODate, todayISO } from "@/lib/format";
import { availableStarts, availableStartsFine, busyRanges, mergeRanges } from "@/lib/schedule";
import { appOrigin, whatsappLinkTo } from "@/lib/sms-client";
import type { Client, Member, Procedure, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

/* O chat e uma maquina de estados: cada resposta do usuario avanca um passo e preenche o rascunho. */
type Step = "procedure" | "professional" | "date" | "time" | "client" | "phone" | "dup" | "confirm" | "saving" | "done";

interface Draft {
  procedure?: WithId<Procedure>;
  /** null = sem preferencia de profissional. */
  professional?: WithId<Member> | null;
  date?: string;
  /** Preenchido quando a data e hoje, para nao oferecer horarios que ja passaram. */
  notBefore?: string;
  start?: string;
  assigned?: WithId<Member>;
  client?: WithId<Client>;
  newClient?: { name: string; phone?: string };
  /** Fichas que ja usam o telefone digitado para um cliente novo (a pessoa escolhe usar uma delas ou cadastrar mesmo assim). */
  duplicates?: WithId<Client>[];
  /** Depois de agendar: quem e o cliente e se ele ja ve o horario no portal. */
  result?: { clientName: string; phone?: string; hasAccount: boolean };
}

interface Message {
  from: "bot" | "user";
  text: string;
}

interface ChatState {
  step: Step;
  draft: Draft;
  messages: Message[];
}

type ChatAction =
  | { type: "answer"; text: string; reply: string; step: Step; draft?: Draft }
  | { type: "bot"; text: string; step?: Step }
  | { type: "result"; result: NonNullable<Draft["result"]> }
  | { type: "reset"; greeting: string };

const bot = (text: string): Message => ({ from: "bot", text });

function reducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "answer":
      return {
        step: action.step,
        draft: { ...state.draft, ...action.draft },
        messages: [...state.messages, { from: "user", text: action.text }, bot(action.reply)],
      };
    case "bot":
      return { ...state, step: action.step ?? state.step, messages: [...state.messages, bot(action.text)] };
    case "result":
      return { ...state, draft: { ...state.draft, result: action.result } };
    case "reset":
      return { step: "procedure", draft: {}, messages: [bot(action.greeting)] };
  }
}

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Aceita "12/12", "12/12/2026" ou "2026-12-12". */
function parseDateInput(text: string, today: string): string | null {
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const br = text.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  const [year, month, day] = iso
    ? [iso[1], iso[2], iso[3]]
    : br
      ? [br[3] ?? today.slice(0, 4), br[2].padStart(2, "0"), br[1].padStart(2, "0")]
      : [];
  if (!year) return null;
  const value = `${year}-${month}-${day}`;
  return Number.isNaN(parseISO(value).getTime()) ? null : value;
}

function Bubble({ from, children }: { from: Message["from"]; children: React.ReactNode }) {
  return (
    <div className={cn("flex", from === "user" && "justify-end")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line sm:max-w-[70%]",
          from === "user" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <Button variant="outline" size="lg" className="h-auto min-h-9 max-w-full rounded-full py-1.5 whitespace-normal [overflow-wrap:anywhere]" onClick={onClick}>
      {children}
    </Button>
  );
}

export default function ChatPage() {
  const session = useSession();
  const { clinic } = session;
  const { procedures } = useProcedures();
  const { professionals } = useMembers();
  const { clients } = useClients();
  const greeting = `Olá, ${session.name.split(" ")[0]}! Vou te ajudar a marcar um horário. Qual procedimento?`;
  const [state, dispatch] = useReducer(reducer, { step: "procedure", draft: {}, messages: [bot(greeting)] });
  const { step, draft, messages } = state;
  const [text, setText] = useState("");
  const [today] = useState(todayISO);
  const bottom = useRef<HTMLDivElement>(null);
  const { appointments, loading: loadingDay } = useDayAppointments(step === "time" ? (draft.date ?? null) : null);
  const { timeOff } = useTimeOff();

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, step, loadingDay]);

  const activeProcedures = procedures.filter((item) => item.active);
  const candidates = draft.professional ? [draft.professional] : professionals;

  /** Disponibilidade ao vivo: se alguem reservar enquanto o chat esta aberto, os horarios somem na hora. */
  const availability = candidates.map((member) => {
    const busy = mergeRanges([
      ...busyRanges(appointments, member.id),
      ...timeOffRanges(timeOff, member.id, draft.date ?? today),
      ...resourceBusy(appointments, draft.procedure?.resourceIds),
    ]);
    const window = draft.procedure ? { open: clinic.openTime, close: clinic.closeTime, durationMin: draft.procedure.durationMin, busy, notBefore: draft.notBefore } : null;
    const starts = window ? availableStarts({ ...window, slotMinutes: clinic.slotMinutes }) : [];
    // Alem dos horarios da grade (botoes), quem digita pode pedir qualquer um de 15 em 15 minutos que esteja livre.
    const fine = window ? availableStartsFine(window) : [];
    return { member, busy, starts, fine };
  });
  const starts = [...new Set(availability.flatMap((item) => item.starts))].sort();
  const fineStarts = [...new Set(availability.flatMap((item) => item.fine))].sort();
  const reservedText =
    availability
      .filter((item) => item.busy.length)
      .map((item) => `${item.member.name.split(" ")[0]}: ${item.busy.map((r) => `${r.start}–${r.end}`).join(", ")}`)
      .join("\n") || "nenhum";

  const typed = normalize(text);
  const clientMatches = step === "client" && typed ? clients.filter((c) => normalize(c.name).includes(typed)).slice(0, 6) : [];

  function pickProcedure(procedure: WithId<Procedure>) {
    dispatch({
      type: "answer",
      text: procedure.name,
      reply: `${procedure.name} dura ${procedure.durationMin} min e custa ${formatMoney(procedure.price)}. Com qual profissional?`,
      step: "professional",
      draft: { procedure },
    });
  }

  function pickProfessional(professional: WithId<Member> | null) {
    dispatch({
      type: "answer",
      text: professional?.name ?? "Sem preferência",
      reply: "Para qual dia? Escolha abaixo ou digite a data (ex.: 15/12).",
      step: "date",
      draft: { professional },
    });
  }

  function pickDate(date: string) {
    const today = todayISO();
    if (date < today) {
      dispatch({ type: "bot", text: "Essa data já passou. Escolha hoje ou um dia futuro." });
      return;
    }
    const closed = !clinic.workDays.includes(parseISO(date).getDay());
    dispatch({
      type: "answer",
      text: formatDate(date),
      reply: closed
        ? `Atenção: a clínica normalmente não abre em ${formatDateLong(date).split(",")[0]}. Mesmo assim, consultei a agenda:`
        : `Consultei a agenda de ${formatDateLong(date)}:`,
      step: "time",
      draft: { date, notBefore: date === today ? nowTime() : undefined },
    });
  }

  function pickTime(start: string) {
    const assigned = availability.find((item) => item.fine.includes(start))?.member;
    if (!assigned) return;
    dispatch({ type: "bot", text: `Horários já reservados em ${formatDate(draft.date as string)}:\n${reservedText}` });
    dispatch({
      type: "answer",
      text: start,
      reply: `Horário das ${start} com ${assigned.name}. Para qual cliente? Digite o nome.`,
      step: "client",
      draft: { start, assigned },
    });
  }

  function summary(clientName: string): string {
    return [
      "Confira antes de confirmar:",
      `• ${draft.procedure?.name} (${formatMoney(draft.procedure?.price ?? 0)})`,
      `• ${formatDateLong(draft.date as string)} às ${draft.start}`,
      `• Profissional: ${draft.assigned?.name}`,
      `• Cliente: ${clientName}`,
    ].join("\n");
  }

  function pickClient(client: WithId<Client>) {
    const draftPatch = { client, newClient: undefined };
    dispatch({ type: "answer", text: client.name, reply: summary(client.name), step: "confirm", draft: draftPatch });
  }

  async function confirm() {
    const { procedure, assigned, date, start } = draft;
    if (!procedure || !assigned || !date || !start) return;
    dispatch({ type: "answer", text: "Confirmar", reply: "Reservando o horário...", step: "saving" });
    try {
      const client =
        draft.client ?? (draft.newClient && (await createClient(session, draft.newClient.name, draft.newClient.phone ?? "")));
      if (!client) throw new Error("Cliente não informado.");
      const id = await createAppointment(session, { date, start, client, procedure, professional: assigned });
      // O horario so "volta" para o cliente se a ficha dele estiver ligada a uma conta do portal.
      const hasAccount = !!(await appointmentClientUid(session, id));
      dispatch({ type: "result", result: { clientName: client.name, phone: client.phone || undefined, hasAccount } });
      dispatch({
        type: "bot",
        text: `Pronto! ${client.name} está na agenda de ${formatDate(date)} às ${start}, com ${assigned.name}.\n${
          hasAccount
            ? "O cliente já vê o horário e quem vai atender no portal dele e recebeu uma mensagem na conversa com a clínica."
            : "Esse cliente ainda não tem conta no portal (ou a ficha não está ligada a uma), então ele não vê o horário por lá. Envie a confirmação pelo WhatsApp: o texto já convida para criar a conta."
        }`,
        step: "done",
      });
    } catch (error) {
      const taken = error instanceof SlotTakenError;
      dispatch({ type: "bot", text: taken ? `${error.message} Veja os horários atualizados:` : errorMessage(error), step: taken ? "time" : "confirm" });
    }
  }

  function registerNewClient(name: string) {
    setText("");
    dispatch({
      type: "answer",
      text: name,
      reply: `Vou cadastrar "${name}" como novo cliente. Qual o telefone/WhatsApp? (ou digite "pular")`,
      step: "phone",
      draft: { client: undefined, newClient: { name } },
    });
  }

  function send(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value) return;
    if (step === "client") {
      const exact = clients.find((client) => normalize(client.name) === normalize(value));
      const match = exact ?? (clientMatches.length === 1 ? clientMatches[0] : undefined);
      if (match) {
        setText("");
        pickClient(match);
      } else if (clientMatches.length > 1) {
        // Mantem o texto para as sugestoes continuarem visiveis.
        dispatch({ type: "bot", text: "Encontrei mais de um cliente. Toque no nome certo ou em “Cadastrar novo”." });
      } else registerNewClient(value);
      return;
    }
    setText("");
    const fuzzy = <T extends { name: string }>(items: T[]) => items.filter((item) => normalize(item.name).includes(normalize(value)));
    const notFound = () => dispatch({ type: "bot", text: `Não encontrei "${value}". Escolha uma das opções abaixo.` });

    if (step === "procedure") {
      const found = fuzzy(activeProcedures);
      if (found.length === 1) pickProcedure(found[0]);
      else notFound();
    } else if (step === "professional") {
      const found = fuzzy(professionals);
      if (found.length === 1) pickProfessional(found[0]);
      else notFound();
    } else if (step === "date") {
      const date = parseDateInput(value, todayISO());
      if (date) pickDate(date);
      else dispatch({ type: "bot", text: "Não entendi a data. Use o formato dia/mês, por exemplo 15/12." });
    } else if (step === "time") {
      const time = value.replace("h", ":").replace(/^(\d):/, "0$1:");
      const match = fineStarts.find((item) => item === time || item === `${time.padStart(2, "0")}:00`);
      if (match) pickTime(match);
      else dispatch({ type: "bot", text: `${value} não está disponível. Escolha um dos horários livres abaixo ou digite outro de 15 em 15 minutos (ex.: 14:15).` });
    } else if (step === "phone") {
      const name = draft.newClient?.name ?? "";
      const phone = normalize(value) === "pular" ? undefined : value;
      const same = phone ? findMatches({ name, phone }, clients).filter((match) => match.reasons.includes("telefone")) : [];
      if (same.length > 0) {
        dispatch({
          type: "answer",
          text: value,
          reply: `Já existe cadastro com este telefone: ${same.map((match) => match.client.name).join(", ")}. Quer usar essa ficha? Assim o cliente vê o horário no portal dele, sem duplicar o cadastro.`,
          step: "dup",
          draft: { newClient: { name, phone }, duplicates: same.map((match) => match.client) },
        });
      } else dispatch({ type: "answer", text: value, reply: summary(name), step: "confirm", draft: { newClient: { name, phone } } });
    }
  }

  const dateOptions = Array.from({ length: 10 }, (_, i) => toISODate(addDays(parseISO(today), i)))
    .filter((date) => clinic.workDays.includes(parseISO(date).getDay()))
    .slice(0, 6);
  const placeholder: Partial<Record<Step, string>> = {
    procedure: "Digite ou escolha o procedimento",
    professional: "Digite ou escolha o profissional",
    date: "Digite a data, ex.: 15/12",
    time: "Digite o horário (de 15 em 15 min), ex.: 14:15",
    client: "Nome do cliente",
    phone: "Telefone do cliente",
  };

  return (
    <>
      <PageHeader title="Agendar por chat" description="Responda ao assistente: ele mostra o que já está reservado e o que está livre.">
        <Button variant="outline" onClick={() => dispatch({ type: "reset", greeting })}>
          <RotateCcw /> Recomeçar
        </Button>
      </PageHeader>

      <div className="flex h-[calc(100dvh-15rem)] min-h-96 flex-col overflow-hidden rounded-xl border bg-card lg:h-[calc(100dvh-11rem)]">
        <div className="flex items-center gap-2.5 border-b px-3 py-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-medium">Assistente de agendamento</p>
            <p className="text-xs text-muted-foreground">Agenda de {clinic.name} em tempo real</p>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
          {messages.map((message, index) => (
            <Bubble key={index} from={message.from}>
              {message.text}
            </Bubble>
          ))}

          {step === "time" && (
            <Bubble from="bot">
              {loadingDay ? (
                <Spinner />
              ) : (
                <div className="grid gap-2">
                  <div>
                    <p className="font-medium">Horários já reservados</p>
                    {availability.every((item) => item.busy.length === 0) && <p>Nenhum — o dia está livre.</p>}
                    {availability
                      .filter((item) => item.busy.length)
                      .map((item) => (
                        <div key={item.member.id} className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="text-xs text-muted-foreground">{item.member.name.split(" ")[0]}:</span>
                          {item.busy.map((range) => (
                            <Badge key={range.start} variant="outline" className="bg-background">
                              {range.start}–{range.end}
                            </Badge>
                          ))}
                        </div>
                      ))}
                  </div>
                  <p className="font-medium">
                    {starts.length ? "Horários disponíveis — escolha um:" : "Não há horários livres neste dia."}
                  </p>
                </div>
              )}
            </Bubble>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {step === "procedure" && activeProcedures.length > 0 && <ProcedurePicker procedures={activeProcedures} query={text} onPick={pickProcedure} />}
            {step === "procedure" && activeProcedures.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhum procedimento cadastrado ainda.{" "}
                {session.isAdmin && (
                  <Link href="/procedimentos" className="font-medium text-primary underline">
                    Cadastrar procedimentos
                  </Link>
                )}
              </p>
            )}
            {step === "professional" && (
              <>
                {professionals.map((member) => (
                  <Chip key={member.id} onClick={() => pickProfessional(member)}>
                    {member.name}
                  </Chip>
                ))}
                {professionals.length > 1 && <Chip onClick={() => pickProfessional(null)}>Sem preferência</Chip>}
              </>
            )}
            {step === "date" &&
              dateOptions.map((date, index) => (
                <Chip key={date} onClick={() => pickDate(date)}>
                  {date === today ? "Hoje" : index === 1 && dateOptions[0] === today ? "Amanhã" : formatDate(date, "EEE dd/MM")}
                </Chip>
              ))}
            {step === "time" && !loadingDay && (
              <>
                {starts.map((time) => (
                  <Chip key={time} onClick={() => pickTime(time)}>
                    {time}
                  </Chip>
                ))}
                <Chip onClick={() => dispatch({ type: "bot", text: "Sem problema. Para qual outro dia?", step: "date" })}>
                  Escolher outro dia
                </Chip>
              </>
            )}
            {step === "client" &&
              clientMatches.map((client) => (
                <Chip
                  key={client.id}
                  onClick={() => {
                    setText("");
                    pickClient(client);
                  }}
                >
                  {client.name}
                  {client.uid ? " · portal" : ""}
                </Chip>
              ))}
            {step === "client" && text.trim() && (
              <Chip onClick={() => registerNewClient(text.trim())}>Cadastrar “{text.trim()}” como novo</Chip>
            )}
            {step === "dup" && (
              <>
                {(draft.duplicates ?? []).map((client) => (
                  <Chip key={client.id} onClick={() => pickClient(client)}>
                    Usar {client.name}
                    {client.uid ? " (tem conta no portal)" : ""}
                  </Chip>
                ))}
                <Chip onClick={() => dispatch({ type: "answer", text: "Cadastrar mesmo assim", reply: summary(draft.newClient?.name ?? ""), step: "confirm", draft: { duplicates: undefined } })}>
                  Cadastrar mesmo assim (é outra pessoa)
                </Chip>
              </>
            )}
            {step === "confirm" && (
              <>
                <Button size="lg" className="rounded-full" onClick={confirm}>
                  Confirmar agendamento
                </Button>
                <Chip onClick={() => dispatch({ type: "reset", greeting })}>Cancelar</Chip>
              </>
            )}
            {step === "saving" && <Spinner className="text-primary" />}
            {step === "done" && (
              <>
                {draft.result?.phone && !draft.result.hasAccount && draft.procedure && draft.assigned && draft.date && draft.start && (
                  <Button size="lg" className="rounded-full" asChild>
                    <a
                      href={whatsappLinkTo(
                        draft.result.phone,
                        whatsappConfirmation(
                          clinic.name,
                          draft.result.clientName,
                          { procedureName: draft.procedure.name, date: draft.date, start: draft.start, professionalName: draft.assigned.name },
                          `${appOrigin()}/conta?c=${session.clinicId}`,
                        ),
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Enviar confirmação pelo WhatsApp
                    </a>
                  </Button>
                )}
                <Chip onClick={() => dispatch({ type: "reset", greeting })}>Novo agendamento</Chip>
                <Button variant="outline" size="lg" className="rounded-full" asChild>
                  <Link href={`/agenda?data=${draft.date}`}>Ver na agenda</Link>
                </Button>
              </>
            )}
          </div>
          <div ref={bottom} />
        </div>

        <form onSubmit={send} className="flex gap-2 border-t p-2.5">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={placeholder[step] ?? "Use os botões acima"}
            disabled={!(step in placeholder)}
            className="h-10"
            aria-label="Mensagem"
          />
          <Button type="submit" size="icon-lg" className="size-10" disabled={!(step in placeholder)} aria-label="Enviar">
            <Send />
          </Button>
        </form>
      </div>
    </>
  );
}
