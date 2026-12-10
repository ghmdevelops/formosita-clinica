"use client";

import { parseISO } from "date-fns";
import { push, ref, serverTimestamp, set } from "firebase/database";
import { CalendarCheck, CircleAlert, CircleCheck } from "lucide-react";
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
import { useValue } from "@/hooks/use-realtime";
import { sendChatMessage } from "@/lib/actions";
import { POLICY_VERSION } from "@/lib/brand";
import { useClinic } from "@/lib/clinic-context";
import { errorMessage, firebase } from "@/lib/firebase";
import { formatDateLong, formatMoney, nowTime, todayISO } from "@/lib/format";
import { timeOffRanges } from "@/lib/agenda-rules";
import { addMinutes, availableStarts, rangesFromLockKeys } from "@/lib/schedule";
import { isValidPhone } from "@/lib/sms";
import { StepIndicator } from "@/components/booking-steps";
import { ProcedurePicker, safeImage } from "@/components/chat/procedure-picker";
import { PixQr } from "@/components/pix-qr";
import { SOURCE_OPTIONS, type Account, type PublicBooking } from "@/lib/types";

const ANY = "__qualquer__";

interface Sent {
  procedureName: string;
  date: string;
  start: string;
  depositAmount: number;
  depositPct: number;
}

function BookingForm({ clinicId, defaultSource, defaultProcedure }: { clinicId: string; defaultSource: string; defaultProcedure: string }) {
  const { user, profile, member } = useAuth();
  const pub = useValue<PublicBooking>(`publicBooking/${clinicId}`);
  // Cliente logado (cadastro sem liberacao): os dados vem do cadastro e o pedido fica ligado a conta dele.
  const signedClient = !!user && !!profile && !member && profile.clinicId === clinicId;
  const account = useValue<Account>(signedClient && user ? `clinics/${clinicId}/accounts/${user.uid}` : null);

  const [today] = useState(todayISO);
  const [notBeforeToday] = useState(() => addMinutes(nowTime(), 60));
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
                notBefore: date === today ? notBeforeToday : undefined,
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

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    // Enter nos passos 1 e 2 so avanca; o envio acontece no passo 3.
    if (step === 1) return void (procedure ? goTo(2) : setError("Escolha um procedimento para continuar."));
    if (step === 2) return void (date && chosenStart ? goTo(3) : setError("Escolha o dia e um horário disponível para continuar."));
    if (trap) {
      // Campo-armadilha preenchido: so robos fazem isso. Fingimos sucesso e nao gravamos nada.
      setSent({ procedureName: procedure?.name ?? "", date, start, depositAmount: 0, depositPct: 0 });
      return;
    }
    if (!procedure || !date || !chosenStart) return setError("Escolha o procedimento, o dia e um horário disponível.");
    if (name.trim().length < 2) return setError("Informe seu nome.");
    if (!isValidPhone(phone)) return setError("Informe um celular válido, com DDD.");
    if (!consent) return setError("Autorize o uso dos seus dados para podermos entrar em contato.");

    setPending(true);
    try {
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
      await set(push(ref(firebase().db, `clinics/${clinicId}/bookingRequests`)), request);
      if (signedClient && user) {
        // O pedido tambem aparece na conversa do cliente com a clinica (falha aqui nao desfaz o pedido).
        const text = `Pedido de agendamento: ${procedure.name} em ${date.split("-").reverse().join("/")} às ${chosenStart}.`;
        await sendChatMessage(`clinics/${clinicId}`, user.uid, "cliente", { uid: user.uid, name: name.trim() }, name.trim(), text).catch(
          () => undefined,
        );
      }
      setSent({ procedureName: procedure.name, date, start: chosenStart, depositAmount: deposit, depositPct });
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
    return (
      <div className="grid gap-5">
        <div className="grid gap-3 rounded-2xl border bg-card p-5">
          <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
            <CalendarCheck className="size-5" />
          </div>
          <h2 className="font-heading text-xl font-semibold">Pedido enviado!</h2>
          <p className="text-sm">
            <strong>{sent.procedureName}</strong> · <span className="first-letter:uppercase">{formatDateLong(sent.date)}</span> às{" "}
            <strong>{sent.start}</strong>
          </p>
          <p className="text-sm text-muted-foreground">
            Este horário ainda <strong>não está confirmado</strong>. A {info.name} entrará em contato com você por telefone ou WhatsApp para confirmar.
          </p>
          {sent.depositAmount > 0 && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              Para reservar o horário é necessário um <strong>sinal de {formatMoney(sent.depositAmount)}</strong> ({sent.depositPct}% do valor). Ele é{" "}
              <strong>descontado do pagamento no dia do procedimento</strong>. Combinaremos a forma de pagamento no contato.
            </p>
          )}
          {sent.depositAmount > 0 && info.pixKey && (
            <PixQr
              label={`Se preferir, pague o sinal agora pelo Pix (${formatMoney(sent.depositAmount)})`}
              pix={{ key: info.pixKey, name: info.pixName ?? info.name, city: info.pixCity ?? "Brasil", amount: sent.depositAmount, txid: "SINAL" }}
            />
          )}
        </div>
        <div className="grid gap-2">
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
            Fazer outro pedido
          </Button>
          {signedClient ? (
            <Button className="h-11" asChild>
              <Link href="/portal">Ver meu painel e conversar com a clínica</Link>
            </Button>
          ) : (
            <Button className="h-11" asChild>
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
                <h3 className="font-heading text-base font-semibold">{procedure.name}</h3>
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
          <span className="min-w-0 flex-1">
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
                  <CircleCheck className="size-4" /> Você está na lista de espera. Entraremos em contato se abrir uma vaga.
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
                  className="h-10 tabular-nums"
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
          <strong className="text-foreground">descontado do pagamento no dia do procedimento</strong>. Entramos em contato para combinar.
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
            <Input id={id} type="email" autoComplete="email" className="h-11" value={email} onChange={(e) => setTyped({ ...typed, email: e.target.value })} />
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
          <Label htmlFor="consent" className="text-sm leading-snug font-normal">
            Li e concordo com a{" "}
            <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
              Política de Privacidade
            </Link>{" "}
            e autorizo a {info.name} a usar meus dados para entrar em contato sobre este agendamento.
          </Label>
        </div>

        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={() => goTo(2)}>
            Voltar
          </Button>
          <SubmitButton pending={pending} className="h-11 flex-1 text-base">
            Enviar pedido de agendamento
          </SubmitButton>
        </div>
        <p className="text-center text-xs text-muted-foreground">Enviar não confirma o horário: a clínica entra em contato para confirmar.</p>
      </div>
      )}
    </form>
  );
}

function BookingPageContent() {
  const params = useSearchParams();
  const { clinicId, loading } = useClinic(params.get("c"));
  // ?origem=qr (QR Code impresso) marca "Como nos conheceu?"; ?procedimento=<id> vem das paginas de cada procedimento.
  const defaultSource = params.get("origem") === "qr" ? "QR Code" : "";
  const defaultProcedure = params.get("procedimento") ?? "";

  return (
    <>
      <AuthTabs active="agendar" />
      <AuthHeader title="Agendar consulta" description="Em 3 passos: procedimento, dia e horário, e seus dados. A clínica confirma com você." />
      <div className="mt-8">
        {loading ? (
          <LoadingBlock />
        ) : clinicId ? (
          <BookingForm key={clinicId} clinicId={clinicId} defaultSource={defaultSource} defaultProcedure={defaultProcedure} />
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
