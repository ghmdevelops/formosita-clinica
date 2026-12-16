"use client";

import { parseISO } from "date-fns";
import { push, ref, serverTimestamp, set, update } from "firebase/database";
import { CalendarCheck, CalendarPlus, CircleAlert, CircleCheck, Clock3 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { AuthHeader, AuthTabs, Field, LoadingBlock, PhoneInput, Spinner, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useHoldUpdates } from "@/hooks/use-hold-updates";
import { useNow } from "@/hooks/use-now";
import { useValue } from "@/hooks/use-realtime";
import { sendChatMessage } from "@/lib/actions";
import { CLINIC_ADDRESS, POLICY_VERSION } from "@/lib/brand";
import { useClinic } from "@/lib/clinic-context";
import { errorMessage, firebase } from "@/lib/firebase";
import { downloadFile, formatDateLong, formatMoney } from "@/lib/format";
import { appointmentIcs } from "@/lib/ics";
import { describeWindow, inWindow, instantMode, notBeforeFor, spClock, spNow } from "@/lib/online-booking";
import { timeOffRanges } from "@/lib/agenda-rules";
import { addMinutes, availableStarts, rangesFromLockKeys } from "@/lib/schedule";
import { isValidPhone } from "@/lib/sms";
import { StepIndicator } from "@/components/booking-steps";
import { EmailSuggestion } from "@/components/signup-hints";
import { ProcedurePicker, safeImage } from "@/components/chat/procedure-picker";
import { PixQr } from "@/components/pix-qr";
import { SOURCE_OPTIONS, type Account, type PublicBooking } from "@/lib/types";

const ANY = "__qualquer__";

interface Sent {
  /** "pedido": a recepcao confirma por contato. "marcado": o horario ja ficou reservado (marcacao na hora, fora do expediente). */
  kind: "pedido" | "marcado";
  procedureName: string;
  date: string;
  start: string;
  end?: string;
  professionalName?: string;
  depositAmount: number;
  depositPct: number;
  /** Token do link de /confirmar (marcado na hora): confirmar, remarcar ou cancelar depois. */
  manageToken?: string;
  appointmentId?: string;
  /** Por que a tentativa de marcar na hora virou pedido normal. */
  notice?: string;
}

const FALLBACK_NOTICE = "Não foi possível marcar na hora agora. Enviamos como pedido e a clínica confirma por contato.";

function BookingForm({ clinicId, defaultSource, defaultProcedure, loginHref }: { clinicId: string; defaultSource: string; defaultProcedure: string; loginHref: string }) {
  const { user, profile, member } = useAuth();
  const pub = useValue<PublicBooking>(`publicBooking/${clinicId}`);
  // Cliente logado (cadastro sem liberacao): os dados vem do cadastro e o pedido fica ligado a conta dele.
  const signedClient = !!user && !!profile && !member && profile.clinicId === clinicId;
  const account = useValue<Account>(signedClient && user ? `clinics/${clinicId}/accounts/${user.uid}` : null);

  // Hora de Sao Paulo (a da clinica), atualizada de tempos em tempos: a marcacao na hora depende dela.
  const nowMs = useNow();
  const now = spNow(nowMs);
  const today = now.date;
  const [procedureId, setProcedureId] = useState(defaultProcedure);
  const [source, setSource] = useState(defaultSource);
  const [professionalId, setProfessionalId] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [typed, setTyped] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [trap, setTrap] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);

  const info = pub.data;
  const slots = useValue<Record<string, Record<string, string>>>(date ? `clinics/${clinicId}/slots/${date}` : null);
  const resourceSlots = useValue<Record<string, Record<string, string>>>(date ? `clinics/${clinicId}/resourceSlots/${date}` : null);

  const name = typed.name ?? account.data?.name ?? profile?.name ?? "";
  const phone = typed.phone ?? account.data?.phone ?? "";
  const email = typed.email ?? (signedClient ? (profile?.email ?? "") : "");

  const procedures = Object.entries(info?.procedures ?? {}).map(([id, item]) => ({ id, ...item }));
  const professionals = Object.entries(info?.professionals ?? {}).map(([id, item]) => ({ id, ...item }));
  const procedure = procedures.find((item) => item.id === procedureId);
  const candidates = professionalId ? professionals.filter((item) => item.id === professionalId) : professionals;
  const open = !date || !info?.workDays || info.workDays.includes(parseISO(date).getDay());
  // Marcacao na hora: so dentro da faixa que a clinica escolheu (e nunca em procedimento "so por pedido"). A rota confere de novo.
  const mode = instantMode({ window: info?.instant, requestOnly: procedure?.requestOnly, date, now });
  const instant = mode.instant;
  const depositPct = info?.depositPct ?? 0;
  const deposit = procedure && depositPct > 0 ? Math.round((procedure.price * depositPct) / 100) : 0;

  const starts =
    info && procedure && date && open
      ? [
          ...new Set(
            candidates.flatMap((item) =>
              availableStarts({
                open: info.openTime,
                close: info.closeTime,
                slotMinutes: info.slotMinutes,
                durationMin: procedure.durationMin,
                busy: [
                  ...rangesFromLockKeys(Object.keys(slots.data?.[item.id] ?? {})),
                  ...timeOffRanges((info.timeOff ?? []).map((off) => ({ ...off, kind: "bloqueio" as const })), item.id, date),
                  ...(procedure.resourceIds ?? []).flatMap((resourceId) => rangesFromLockKeys(Object.keys(resourceSlots.data?.[resourceId] ?? {}))),
                ],
                notBefore: notBeforeFor(date, now),
              }),
            ),
          ),
        ].sort()
      : [];
  const chosenStart = starts.includes(start) ? start : "";

  const [waitlisted, setWaitlisted] = useState(false);
  const [joiningWaitlist, setJoiningWaitlist] = useState(false);
  // Passos: 1 procedimento, 2 dia e horario, 3 seus dados. Vindo da pagina de um procedimento, ja comeca no passo 2.
  const [stepChoice, setStepChoice] = useState<number | null>(null);
  const step = stepChoice ?? (defaultProcedure && procedure ? 2 : 1);
  const goTo = (next: number) => {
    setError("");
    setStepChoice(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  // Com o dia escolhido ou nos dados finais, uma versao nova do site espera o pedido terminar antes de recarregar a tela.
  useHoldUpdates(!sent && (pending || !!date || step === 3));

  /** Sem horario livre no dia: o cliente entra na lista de espera (usa o nome, o celular e o aceite do formulario). */
  async function joinWaitlist() {
    setError("");
    if (!procedure || !date) return;
    if (name.trim().length < 2) return setError("Informe seu nome para entrar na lista de espera.");
    if (!isValidPhone(phone)) return setError("Informe um celular válido, com DDD.");
    if (!consent) return setError("Aceite a Política de Privacidade para entrar na lista de espera.");
    setJoiningWaitlist(true);
    try {
      await set(push(ref(firebase().db, `clinics/${clinicId}/waitlist`)), {
        name: name.trim(),
        phone: phone.trim(),
        procedureId: procedure.id,
        procedureName: procedure.name,
        desiredDate: date,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        status: "aguardando",
        consentVersion: POLICY_VERSION,
        createdAt: serverTimestamp(),
      });
      setWaitlisted(true);
    } catch (cause) {
      setError(errorMessage(cause));
    }
    setJoiningWaitlist(false);
  }

  /** Pedido normal: fica em Solicitacoes e a recepcao confirma por contato. */
  async function sendRequest(notice?: string) {
    if (!procedure || !chosenStart) return;
    const chosen = professionals.find((item) => item.id === professionalId);
    const request = {
      name: name.trim(),
      phone: phone.trim(),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(source ? { source } : {}),
      ...(signedClient && user ? { clientUid: user.uid } : {}),
      procedureId: procedure.id,
      procedureName: procedure.name,
      durationMin: procedure.durationMin,
      price: procedure.price,
      ...(chosen ? { professionalId: chosen.id, professionalName: chosen.name } : {}),
      date,
      start: chosenStart,
      end: addMinutes(chosenStart, procedure.durationMin),
      ...(deposit > 0 ? { depositPct, depositAmount: deposit } : {}),
      consentVersion: POLICY_VERSION,
      status: "novo",
      // O servidor carimba a hora: as regras exigem que createdAt seja o horario real do banco.
      createdAt: serverTimestamp(),
    };
    const requestRef = push(ref(firebase().db, `clinics/${clinicId}/bookingRequests`));
    const paths: Record<string, unknown> = { [`clinics/${clinicId}/bookingRequests/${requestRef.key}`]: request };
    // Cliente logado: o pedido tambem aparece no portal dele, para acompanhar a resposta da clinica.
    if (signedClient && user) {
      paths[`clinics/${clinicId}/portal/${user.uid}/requests/${requestRef.key}`] = {
        procedureName: procedure.name,
        ...(chosen ? { professionalName: chosen.name } : {}),
        date,
        start: chosenStart,
        status: "novo",
        createdAt: serverTimestamp(),
      };
    }
    try {
      await update(ref(firebase().db), paths);
    } catch (cause) {
      // Regras antigas (ainda sem o resumo no portal): grava so o pedido, que e o que importa.
      if (!/permission[_ ]denied/i.test(String((cause as Error).message)) || Object.keys(paths).length === 1) throw cause;
      await set(requestRef, request);
    }
    if (signedClient && user) {
      // O pedido tambem aparece na conversa do cliente com a clinica (falha aqui nao desfaz o pedido).
      const text = `Pedido de agendamento: ${procedure.name} em ${date.split("-").reverse().join("/")} às ${chosenStart}.`;
      await sendChatMessage(`clinics/${clinicId}`, user.uid, "cliente", { uid: user.uid, name: name.trim() }, name.trim(), text).catch(() => undefined);
    }
    setSent({ kind: "pedido", procedureName: procedure.name, date, start: chosenStart, depositAmount: deposit, depositPct, ...(notice ? { notice } : {}) });
  }

  /**
   * Marcacao na hora: a rota /api/book confere (faixa do dia, horario livre, profissional) e reserva. Devolve null quando terminou
   * (marcado, ou um erro que a pessoa precisa ver) e o texto do motivo quando nao deu para marcar na hora e vale o pedido normal.
   */
  async function bookNow(): Promise<string | null> {
    if (!procedure || !chosenStart) return null;
    const token = signedClient && user ? await user.getIdToken().catch(() => "") : "";
    const response = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        clinicId,
        procedureId: procedure.id,
        professionalId,
        date,
        start: chosenStart,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        notes: notes.trim(),
        source,
        consentVersion: POLICY_VERSION,
      }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      message?: string;
      booking?: { appointmentId: string; procedureName: string; professionalName: string; date: string; start: string; end: string; depositAmount: number; depositPct: number; manageToken: string };
    } | null;

    if (response?.ok && body?.ok && body.booking) {
      const booked = body.booking;
      setSent({ kind: "marcado", procedureName: booked.procedureName, date: booked.date, start: booked.start, end: booked.end, professionalName: booked.professionalName, depositAmount: booked.depositAmount, depositPct: booked.depositPct, manageToken: booked.manageToken, appointmentId: booked.appointmentId });
      return null;
    }
    if (response?.status === 409) {
      // Alguem reservou este horario agora: volta para escolher outro (a lista de horarios ja esta atualizada).
      setStart("");
      setStepChoice(2);
      setError(body?.message ?? "Este horário acabou de ser reservado. Escolha outro horário.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return null;
    }
    if (response?.status === 400 || response?.status === 429) {
      setError(body?.message ?? "Não foi possível agendar. Confira os dados e tente de novo.");
      return null;
    }
    // Servidor sem acesso, fora da faixa, cliente a conferir, fora do ar...: vale o pedido normal.
    return body?.code === "fallback" && body.message ? body.message : FALLBACK_NOTICE;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    // Enter nos passos 1 e 2 so avanca; o envio acontece no passo 3.
    if (step === 1) return void (procedure ? goTo(2) : setError("Escolha um procedimento para continuar."));
    if (step === 2) return void (date && chosenStart ? goTo(3) : setError("Escolha o dia e um horário disponível para continuar."));
    if (trap) {
      // Campo-armadilha preenchido: so robos fazem isso. Fingimos sucesso e nao gravamos nada.
      setSent({ kind: instant ? "marcado" : "pedido", procedureName: procedure?.name ?? "", date, start, depositAmount: 0, depositPct: 0 });
      return;
    }
    if (!procedure || !date || !chosenStart) return setError("Escolha o procedimento, o dia e um horário disponível.");
    if (name.trim().length < 2) return setError("Informe seu nome.");
    if (!isValidPhone(phone)) return setError("Informe um celular válido, com DDD.");
    if (!consent) return setError("Autorize o uso dos seus dados para podermos entrar em contato.");

    setPending(true);
    try {
      // Conta ainda sem celular (entrou com o Google): o numero informado aqui completa o cadastro, e a clinica acha a ficha por ele.
      if (signedClient && user && account.data && !account.data.phone?.trim()) {
        await update(ref(firebase().db), { [`clinics/${clinicId}/accounts/${user.uid}/phone`]: phone.trim() }).catch(() => undefined);
      }
      let notice: string | undefined;
      // Decide com a hora de agora (nao a de quando a tela abriu): a faixa pode ter comecado ou acabado enquanto a pessoa preenchia.
      if (instantMode({ window: info?.instant, requestOnly: procedure.requestOnly, date, now: spClock() }).instant) {
        const fallbackNotice = await bookNow();
        if (fallbackNotice === null) {
          setPending(false);
          return;
        }
        notice = fallbackNotice;
      }
      await sendRequest(notice);
    } catch (cause) {
      setError(errorMessage(cause));
    }
    setPending(false);
  }

  if (pub.loading) return <LoadingBlock />;
  if (!info?.enabled) {
    return (
      <Alert>
        <CircleAlert />
        <AlertDescription>Esta clínica não está recebendo pedidos de agendamento pela internet no momento. Fale com a recepção.</AlertDescription>
      </Alert>
    );
  }

  if (sent) {
    const booked = sent.kind === "marcado";
    return (
      <div className="grid gap-5">
        {sent.notice && (
          <Alert>
            <CircleAlert />
            <AlertDescription>{sent.notice}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-3 rounded-2xl border bg-card p-5">
          <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
            <CalendarCheck className="size-5" />
          </div>
          <h2 className="font-heading text-xl font-semibold">{booked ? "Agendamento confirmado!" : "Pedido enviado!"}</h2>
          <p className="text-sm break-words">
            <strong>{sent.procedureName}</strong> · <span className="first-letter:uppercase">{formatDateLong(sent.date)}</span> às <strong>{sent.start}</strong>
            {sent.professionalName && <span className="text-muted-foreground"> · com {sent.professionalName}</span>}
          </p>
          {booked ? (
            <>
              <p className="text-sm text-muted-foreground">
                O horário <strong>já está reservado</strong> para você na {info.name}. Se precisar mudar ou cancelar, use o botão “Confirmar, remarcar ou cancelar” abaixo.
              </p>
              <p className="text-xs text-muted-foreground">{CLINIC_ADDRESS}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Este horário ainda <strong>não está confirmado</strong>. A {info.name} entrará em contato com você por telefone ou WhatsApp para confirmar.
            </p>
          )}
          {sent.depositAmount > 0 && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              {booked ? "A clínica pede um " : "Para reservar o horário é necessário um "}
              <strong>sinal de {formatMoney(sent.depositAmount)}</strong> ({sent.depositPct}% do valor). Ele é <strong>descontado do pagamento no dia do procedimento</strong>.{" "}
              {booked ? "Pague pelo Pix abaixo ou combine com a recepção." : "Combinaremos a forma de pagamento no contato."}
            </p>
          )}
          {sent.depositAmount > 0 && info.pixKey && (
            <PixQr
              label={booked ? `Pague o sinal agora pelo Pix (${formatMoney(sent.depositAmount)})` : `Se preferir, pague o sinal agora pelo Pix (${formatMoney(sent.depositAmount)})`}
              pix={{ key: info.pixKey, name: info.pixName ?? info.name, city: info.pixCity ?? "Brasil", amount: sent.depositAmount, txid: "SINAL" }}
            />
          )}
        </div>
        <div className="grid gap-2">
          {booked && sent.appointmentId && sent.end && (
            <Button
              variant="outline"
              className="h-11"
              onClick={() =>
                downloadFile(
                  `horario-${sent.date}.ics`,
                  "text/calendar;charset=utf-8",
                  appointmentIcs({
                    uid: sent.appointmentId as string,
                    title: `${sent.procedureName} · ${info.name}`,
                    date: sent.date,
                    start: sent.start,
                    end: sent.end as string,
                    location: `${info.name}, ${CLINIC_ADDRESS}`,
                    description: sent.professionalName ? `Com ${sent.professionalName}.` : undefined,
                  }),
                )
              }
            >
              <CalendarPlus /> Adicionar ao meu calendário
            </Button>
          )}
          {booked && sent.manageToken && (
            <Button variant="outline" className="h-11" asChild>
              <Link href={`/confirmar?c=${clinicId}&t=${sent.manageToken}`}>Confirmar, remarcar ou cancelar</Link>
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              setSent(null);
              setProcedureId("");
              setDate("");
              setStart("");
              setNotes("");
              setConsent(false);
              setStepChoice(1);
            }}
          >
            {booked ? "Fazer outro agendamento" : "Fazer outro pedido"}
          </Button>
          {signedClient ? (
            <Button className="h-auto min-h-11 py-2 text-center whitespace-normal" asChild>
              <Link href="/portal">Ver meu painel e conversar com a clínica</Link>
            </Button>
          ) : (
            <Button className="h-auto min-h-11 py-2 text-center whitespace-normal" asChild>
              <Link href={`/conta?c=${clinicId}`}>Criar conta para acompanhar seus agendamentos</Link>
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <StepIndicator steps={["Procedimento", "Dia e horário", "Seus dados"]} current={step} />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {step === 1 && signedClient && (
        <p className="rounded-xl border bg-card px-3 py-2 text-sm text-muted-foreground">
          Agendando como <strong className="font-medium text-foreground">{name || "você"}</strong>: seus dados já vêm preenchidos e o pedido aparece no seu painel.{" "}
          <Link href="/portal" className="font-medium text-primary underline-offset-4 hover:underline">
            Ver meu painel
          </Link>
        </p>
      )}
      {step === 1 && user === null && (
        <p className="text-sm text-muted-foreground">
          Já tem conta?{" "}
          <Link href={loginHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Entre
          </Link>{" "}
          para vir com os seus dados preenchidos e acompanhar o pedido no seu painel. Sem conta também dá para agendar.
        </p>
      )}

      {step === 1 && (
        <section className="grid gap-4">
          <h2 className="font-heading text-lg font-semibold">Qual procedimento você quer?</h2>
          {procedures.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum procedimento disponível para agendamento online no momento. Fale com a recepção.</p>
          ) : (
            <ProcedurePicker
              procedures={procedures}
              showSearch
              selectedId={procedureId}
              onPick={(item) => {
                setProcedureId(item.id);
                setStart("");
              }}
            />
          )}
          {procedure && (
            <article className="grid gap-3 rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="min-w-0 font-heading text-base font-semibold break-words">{procedure.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {procedure.durationMin} min{procedure.price > 0 ? <> · <strong className="text-foreground">{formatMoney(procedure.price)}</strong></> : ""}
                </p>
              </div>
              {safeImage(procedure.beforeAfterUrl) && (
                <figure className="grid gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- links externos cadastrados pela clinica */}
                  <img src={safeImage(procedure.beforeAfterUrl)} alt={`Antes e depois: ${procedure.name}`} loading="lazy" referrerPolicy="no-referrer" className="max-h-72 w-full rounded-xl object-cover" />
                  <figcaption className="text-xs text-muted-foreground">Antes e depois. Os resultados variam de pessoa para pessoa.</figcaption>
                </figure>
              )}
              {!safeImage(procedure.beforeAfterUrl) && safeImage(procedure.photoUrl) && (
                // eslint-disable-next-line @next/next/no-img-element -- links externos cadastrados pela clinica
                <img src={safeImage(procedure.photoUrl)} alt={procedure.name} loading="lazy" referrerPolicy="no-referrer" className="max-h-72 w-full rounded-xl object-cover" />
              )}
              {procedure.description && <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{procedure.description}</p>}
            </article>
          )}
          <Button type="button" className="h-11 text-base" disabled={!procedure} onClick={() => goTo(2)}>
            Continuar
          </Button>
        </section>
      )}

      {step >= 2 && procedure && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 break-words">
            <strong>{procedure.name}</strong>
            <span className="text-muted-foreground">
              {" "}
              · {procedure.durationMin} min{procedure.price > 0 ? ` · ${formatMoney(procedure.price)}` : ""}
              {step === 3 && date && chosenStart ? ` · ${formatDateLong(date)} às ${chosenStart}` : ""}
            </span>
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => goTo(step === 3 ? 2 : 1)}>
            {step === 3 ? "Trocar horário" : "Trocar"}
          </Button>
        </div>
      )}

      {step === 2 && (
      <div className="grid gap-5">
      {professionals.length > 1 && (
        <Field label="Profissional (opcional)">
          {(id) => (
            <Select
              value={professionalId || ANY}
              onValueChange={(value) => {
                setProfessionalId(value === ANY ? "" : value);
                setStart("");
              }}
            >
              <SelectTrigger id={id} className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Sem preferência</SelectItem>
                {professionals.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                    {item.jobTitle ? ` · ${item.jobTitle}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}

      <Field label="Dia">
        {(id) => (
          <Input
            id={id}
            type="date"
            min={today}
            required
            className="h-11"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setStart("");
            }}
          />
        )}
      </Field>

      {date && procedure && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Horários disponíveis</p>
          {!open ? (
            <p className="text-sm text-muted-foreground">A clínica não atende neste dia da semana. Escolha outra data.</p>
          ) : slots.loading ? (
            <Spinner className="text-primary" />
          ) : professionals.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum profissional disponível para agendamento no momento.</p>
          ) : starts.length === 0 ? (
            <div className="grid gap-2 rounded-lg border border-dashed p-3">
              <p className="text-sm text-muted-foreground">Não há horários livres neste dia. Escolha outra data ou entre na lista de espera: avisamos quando abrir uma vaga.</p>
              {waitlisted ? (
                <p className="flex items-center gap-1.5 text-sm text-success">
                  <CircleCheck className="size-4 shrink-0" /> Você está na lista de espera. Entraremos em contato se abrir uma vaga.
                </p>
              ) : (
                <Button type="button" variant="outline" disabled={joiningWaitlist} onClick={joinWaitlist}>
                  {joiningWaitlist && <Spinner />} Entrar na lista de espera
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {starts.map((time) => (
                <Button
                  key={time}
                  type="button"
                  variant={chosenStart === time ? "default" : "outline"}
                  className="h-10 px-1 tabular-nums sm:px-2.5"
                  aria-pressed={chosenStart === time}
                  onClick={() => setStart(time)}
                >
                  {time}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {procedure && deposit > 0 && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          Para reservar o horário pedimos um <strong className="text-foreground">sinal de {formatMoney(deposit)}</strong> ({depositPct}%), que é{" "}
          <strong className="text-foreground">descontado do pagamento no dia do procedimento</strong>. {instant ? "Você paga pelo Pix ou combina com a recepção." : "Entramos em contato para combinar."}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={() => goTo(1)}>
          Voltar
        </Button>
        <Button type="button" className="h-11 flex-1 text-base" disabled={!date || !chosenStart} onClick={() => goTo(3)}>
          Continuar
        </Button>
      </div>
      </div>
      )}

      {step === 3 && (
      <div className="grid gap-5">
        <Field label="Seu nome">
          {(id) => (
            <Input id={id} autoComplete="name" required className="h-11" value={name} onChange={(e) => setTyped({ ...typed, name: e.target.value })} />
          )}
        </Field>
        <Field label="Celular (WhatsApp)">
          {(id) => (
            <PhoneInput
              id={id}
              required
              className="h-11"
              value={phone}
              onChange={(e) => setTyped({ ...typed, phone: e.target.value })}
            />
          )}
        </Field>
        <Field label="E-mail (opcional)">
          {(id) => (
            <>
              <Input id={id} type="email" autoComplete="email" className="h-11" value={email} onChange={(e) => setTyped({ ...typed, email: e.target.value })} />
              <EmailSuggestion email={email} onAccept={(fixed) => setTyped({ ...typed, email: fixed })} />
            </>
          )}
        </Field>
        <Field label="Observações (opcional)">
          {(id) => <Textarea id={id} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <Field label="Como nos conheceu? (opcional)">
          {(id) => (
            <Select value={source} onValueChange={setSource}>
              <SelectTrigger id={id} className="h-11 w-full">
                <SelectValue placeholder="Escolha uma opção" />
              </SelectTrigger>
              <SelectContent>
                {SOURCE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>

        {/* Armadilha para robos: invisivel e fora do foco para pessoas. */}
        <input
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden
          className="absolute -left-[9999px] h-0 w-0 opacity-0"
          value={trap}
          onChange={(e) => setTrap(e.target.value)}
        />

        <div className="flex items-start gap-2">
          <Checkbox id="consent" checked={consent} onCheckedChange={(value) => setConsent(value === true)} className="mt-0.5" />
          <Label htmlFor="consent" className="min-w-0 text-sm leading-snug font-normal max-lg:block">
            Li e concordo com a{" "}
            <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
              Política de Privacidade
            </Link>{" "}
            e autorizo a {info.name} a usar meus dados para entrar em contato sobre este agendamento.
          </Label>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={() => goTo(2)}>
            Voltar
          </Button>
          <SubmitButton pending={pending} className="h-auto min-h-11 min-w-0 flex-1 py-1.5 text-center text-base whitespace-normal">
            {instant ? "Confirmar agendamento" : "Enviar pedido de agendamento"}
          </SubmitButton>
        </div>
        {instant ? (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <CircleCheck className="size-3.5 shrink-0 text-success" /> Fora do expediente o horário já fica marcado na hora, sem esperar a clínica.
          </p>
        ) : (
          <p className="text-center text-xs text-muted-foreground">Enviar não confirma o horário: a clínica entra em contato para confirmar.</p>
        )}
        {!instant && info.instant && !mode.instant && mode.reason === "horario" && (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <Clock3 className="size-3.5 shrink-0" /> Dica: {describeWindow(info.instant)} o horário já fica marcado na hora (nos procedimentos que não pedem avaliação).
          </p>
        )}
      </div>
      )}
    </form>
  );
}

function BookingPageContent() {
  const params = useSearchParams();
  const { clinicId, loading } = useClinic(params.get("c"));
  const pub = useValue<PublicBooking>(clinicId ? `publicBooking/${clinicId}` : null);
  const nowMs = useNow();
  const marcaNaHora = !!pub.data?.enabled && !!pub.data.instant && inWindow(pub.data.instant, spNow(nowMs).time);
  // ?origem=qr (QR Code impresso) marca "Como nos conheceu?"; ?procedimento=<id> vem das paginas de cada procedimento.
  const defaultSource = params.get("origem") === "qr" ? "QR Code" : "";
  const defaultProcedure = params.get("procedimento") ?? "";
  // Quem entra a partir daqui volta para este mesmo agendamento (clinica, procedimento e origem continuam no endereco).
  const query = params.toString();
  const loginHref = `/login?next=${encodeURIComponent(`/agendar${query ? `?${query}` : ""}`)}`;

  return (
    <>
      <AuthTabs active="agendar" />
      <AuthHeader title="Agendar consulta" description={marcaNaHora ? "Em 3 passos: procedimento, dia e horário, e seus dados. Agora o horário fica marcado na hora." : "Em 3 passos: procedimento, dia e horário, e seus dados. A clínica confirma com você."} />
      <div className="mt-8">
        {loading ? (
          <LoadingBlock />
        ) : clinicId ? (
          <BookingForm key={clinicId} clinicId={clinicId} defaultSource={defaultSource} defaultProcedure={defaultProcedure} loginHref={loginHref} />
        ) : (
          <Alert>
            <CircleAlert />
            <AlertDescription>O agendamento online ainda não está disponível. Fale com a recepção da clínica.</AlertDescription>
          </Alert>
        )}
      </div>
    </>
  );
}

export default function BookingPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <BookingPageContent />
    </Suspense>
  );
}
