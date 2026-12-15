"use client";

import { CalendarClock, Check, CheckCheck, HeartPulse, MessageCircle, Repeat, Star, UserX, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { RescheduleForm } from "@/components/agenda/reschedule-form";
import { AppointmentConsent } from "@/components/consent/appointment-consent";
import { UsageEditor } from "@/components/agenda/usage-editor";
import { useSession } from "@/components/auth-provider";
import { CardInstallments } from "@/components/payments/card-installments";
import { PixQr } from "@/components/pix-qr";
import { ReceiptPicker } from "@/components/payments/receipt-picker";
import { ConfirmDialog, Field, Spinner } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { useClientHealth } from "@/hooks/use-client-health";
import { useAppointmentConsent } from "@/hooks/use-consents";
import { useAppointmentReturn } from "@/hooks/use-returns";
import { useClients, useMembers, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useById } from "@/hooks/use-realtime";
import { completeAppointment, createReviewLink, logAudit, receiveDeposit, setAppointmentStatus } from "@/lib/actions";
import { healthAlert, healthFrom } from "@/lib/client-record";
import { returnPlan, returnState } from "@/lib/returns";
import { reviewMessage } from "@/lib/sms";
import { appOrigin, openSms } from "@/lib/sms-client";
import { amountDue, amountRemaining, commissionFor, installmentsError, type Installments } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateLong, formatInstallments, formatMoney, todayISO } from "@/lib/format";
import { initialUsage, QTY_EPSILON, usageProblem, usedFromDraft, type UsageDraft } from "@/lib/stock-control";
import {
  PAYMENT_LABEL,
  STATUS_LABEL,
  type Appointment,
  type AppointmentStatus,
  type PaymentMethod,
  type WithId,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatQty } from "@/lib/units";

export const STATUS_STYLE: Record<AppointmentStatus, string> = {
  agendado: "border-scheduled/35 bg-scheduled/12 text-foreground",
  confirmado: "border-chart-5/40 bg-chart-5/15 text-foreground",
  concluido: "border-success/40 bg-success/15 text-foreground",
  cancelado: "border-border bg-muted text-muted-foreground line-through",
  faltou: "border-warning/40 bg-warning/15 text-foreground",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <Badge variant="outline" className={cn(STATUS_STYLE[status], "no-underline")}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}?text=${encodeURIComponent(text)}`;
}

export type DetailsMode = "complete" | "reschedule";

/** `startIn` abre direto no fluxo de conclusao ("compareceu") ou de reagendamento (usado pela lista do dia). */
export function AppointmentDetails({
  appointment,
  onDone,
  startIn,
}: {
  appointment: WithId<Appointment>;
  onDone: () => void;
  startIn?: DetailsMode;
}) {
  const session = useSession();
  const { clients } = useClients();
  const { procedures } = useProcedures();
  const { products } = useProducts();
  const { members, adminIds } = useMembers();
  const productsById = useById(products);
  const [completing, setCompleting] = useState(startIn === "complete");
  const [rescheduling, setRescheduling] = useState(startIn === "reschedule");
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [paid, setPaid] = useState(true);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [installments, setInstallments] = useState<Installments | null>(null);
  const [usageEdit, setUsageEdit] = useState<UsageDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [skipConsent, setSkipConsent] = useState(false);

  // Dinheiro recebido exige a foto nitida do recibo (no pagamento do dia e no sinal).
  const needsReceipt = paid && amountDue(appointment) > 0;
  // Cartao de credito: pergunta se foi parcelado, em quantas vezes e o valor da parcela.
  const completionInstallmentProblem = needsReceipt && method === "credito" ? installmentsError(amountDue(appointment), installments) : null;
  const depositInstallmentProblem = method === "credito" ? installmentsError(appointment.deposit ?? 0, installments) : null;
  const changeMethod = (value: string) => {
    setMethod(value as PaymentMethod);
    if (value !== "credito") setInstallments(null);
  };
  const client = clients.find((item) => item.id === appointment.clientId);
  const procedure = procedures.find((item) => item.id === appointment.procedureId);
  // Retorno: atendimento de cortesia (sem cobranca e sem baixa de estoque); os demais podem gerar um retorno ao concluir.
  const isReturn = !!appointment.returnId;
  const plan = isReturn ? null : returnPlan(procedure ?? {}, appointment.date);
  const generated = useAppointmentReturn(appointment.status === "concluido" && !isReturn ? appointment.id : null);
  const consent = useAppointmentConsent(appointment, procedure);
  // Aviso de saude (alergias, gestacao, condicoes) para quem tem acesso aos dados de saude: aparece antes de comecar o atendimento.
  const clientHealth = useClientHealth(appointment.status === "agendado" || appointment.status === "confirmado" ? appointment.clientId : null);
  const healthLines = healthAlert(healthFrom(clientHealth.data));
  const missingConsent = consent.required && !consent.signed && !consent.loading && !consent.unavailable;
  const materials = isReturn ? {} : (procedure?.materials ?? {});
  // Produtos usados: comeca no padrao do procedimento; quem usou diferente ajusta (acima do padrao exige explicacao).
  const usage = usageEdit ?? initialUsage(materials, appointment.plannedUsage, appointment.plannedNotes);
  const usageIssue = usageProblem(usage, materials, session.isAdmin, (productId) => productsById.get(productId)?.name ?? "produto");
  const commissionPct = members.find((item) => item.id === appointment.professionalId)?.commissionPct ?? 0;
  const open = appointment.status === "agendado" || appointment.status === "confirmado";

  async function run(action: () => Promise<void>, message?: string) {
    setPending(true);
    try {
      await action();
      if (message) toast.success(message);
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  const complete = () =>
    run(
      () =>
        completeAppointment(session, appointment, {
          method,
          paid,
          installments: method === "credito" ? installments : null,
          receipt: receipt ?? undefined,
          materials,
          returnPlan: plan,
          used: usedFromDraft(usage),
          justifications: usage.justifications,
          products: productsById,
          commissionPct,
          adminIds,
        }),
      "Atendimento concluído: estoque e financeiro atualizados.",
    ).then(() => {
      if (missingConsent) logAudit(session, { action: "Concluiu sem termo de consentimento", target: `${appointment.clientName} · ${appointment.procedureName}`, detail: `${appointment.date} ${appointment.start} com ${appointment.professionalName}`, area: "Agenda" });
    });

  const rows: [string, React.ReactNode][] = [
    ["Quando", `${formatDateLong(appointment.date)} · ${appointment.start}–${appointment.end}`],
    ["Cliente", appointment.clientName],
    ["Procedimento", appointment.procedureName],
    ["Profissional", appointment.professionalName],
    ["Valor", formatMoney(appointment.price)],
  ];
  if (appointment.deposit) {
    rows.push(["Sinal", `${formatMoney(appointment.deposit)} · ${appointment.depositPaid ? "recebido" : "pendente"}`]);
  }
  if (appointment.paymentMethod) {
    const parcelas = formatInstallments(appointment.paymentInstallments, appointment.paymentInstallmentValue);
    rows.push(["Pagamento", parcelas ? `${PAYMENT_LABEL[appointment.paymentMethod]} · ${parcelas}` : PAYMENT_LABEL[appointment.paymentMethod]]);
  }
  if (appointment.status === "concluido" && appointment.paymentStatus === "pendente") {
    rows.push(["Situação do pagamento", `Pendente — falta receber ${formatMoney(amountRemaining(appointment))} (registre em Pagamentos)`]);
  }
  if (appointment.commission !== undefined && (session.isAdmin || appointment.professionalId === session.uid)) {
    rows.push(["Comissão", formatMoney(appointment.commission)]);
  }
  if (isReturn) rows.unshift(["Tipo", "Retorno do procedimento (sem cobrança)"]);
  if (appointment.online) rows.push(["Origem", "Marcado pelo cliente no site, na hora (fora do expediente)"]);
  if (appointment.notes) rows.push(["Observações", appointment.notes]);
  if (appointment.rescheduledFrom) {
    const [day, time] = appointment.rescheduledFrom.split(" ");
    rows.push(["Reagendado de", `${day.split("-").reverse().join("/")} às ${time}`]);
  }

  if (rescheduling) {
    return <RescheduleForm appointment={appointment} onDone={onDone} onCancel={() => setRescheduling(false)} />;
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusBadge status={appointment.status} />
        {client?.phone && open && (
          <Button variant="outline" size="sm" asChild>
            <a
              href={whatsappLink(
                client.phone,
                `Olá, ${client.name.split(" ")[0]}! Lembrete do seu horário de ${appointment.procedureName} em ${formatDateLong(appointment.date)} às ${appointment.start} na ${session.clinic.name}.`,
              )}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle /> Lembrar por WhatsApp
            </a>
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="sm:col-span-2 sm:grid sm:grid-cols-subgrid">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-words first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>

      {open && healthLines.length > 0 && (
        <Alert variant="destructive">
          <HeartPulse />
          <AlertTitle>Atenção à saúde do cliente</AlertTitle>
          <AlertDescription>
            <ul className="grid gap-0.5">
              {healthLines.map((line) => (
                <li key={line} className="break-words">
                  {line}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <AppointmentConsent appointment={appointment} client={client} procedure={procedure} state={consent} />

      {open && appointment.plannedUsage && (
        <div className="grid gap-1.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-medium">Consumo combinado ao agendar (diferente do padrão)</p>
          <ul className="grid gap-0.5">
            {[...new Set([...Object.keys(materials), ...Object.keys(appointment.plannedUsage)])]
              .filter((productId) => Math.abs((appointment.plannedUsage?.[productId] ?? 0) - (materials[productId] ?? 0)) > QTY_EPSILON)
              .map((productId) => {
                const product = productsById.get(productId);
                const planned = appointment.plannedUsage?.[productId] ?? 0;
                const note = appointment.plannedNotes?.[productId];
                return (
                  <li key={productId} className="break-words">
                    {product?.name ?? "Produto"}: {formatQty(planned, product?.unit ?? "")} <span className="text-muted-foreground">(padrão {String(materials[productId] ?? 0).replace(".", ",")})</span>
                    {note ? ` — ${note}` : ""}
                  </li>
                );
              })}
          </ul>
          <p className="text-xs text-muted-foreground">Ao concluir, a baixa do estoque já vem com estas quantidades; o que passar do padrão fica para a gestão conferir.</p>
        </div>
      )}

      {generated && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
          <p className="flex min-w-0 items-start gap-2">
            <Repeat className="mt-0.5 size-4 shrink-0" />
            <span>
              Retorno: a partir de <strong>{formatDate(generated.dueDate)}</strong>, prazo até <strong>{formatDate(generated.limitDate)}</strong> · {returnState(generated, todayISO()).label}.
            </span>
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link href="/retornos">Abrir Retornos</Link>
          </Button>
        </div>
      )}

      {open && !completing && appointment.deposit && !appointment.depositPaid && (
        <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
          <p>
            Sinal combinado: <strong>{formatMoney(appointment.deposit)}</strong> — ainda não recebido. Ao registrar, entra no caixa e é descontado do
            pagamento final.
          </p>
          {method === "credito" && <CardInstallments amount={appointment.deposit ?? 0} value={installments} onChange={setInstallments} />}
          {method === "pix" && session.clinic.pixKey && (
            <PixQr
              label={`Cobrar o sinal por Pix (${formatMoney(appointment.deposit ?? 0)})`}
              pix={{ key: session.clinic.pixKey, name: session.clinic.pixName ?? session.clinic.name, city: session.clinic.pixCity ?? "Brasil", amount: appointment.deposit ?? 0, txid: "SINAL" }}
            />
          )}
          <ReceiptPicker value={receipt} onChange={setReceipt} />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={method} onValueChange={changeMethod}>
              <SelectTrigger className="w-full sm:w-48" aria-label="Forma de pagamento do sinal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PAYMENT_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              disabled={pending || !receipt || !!depositInstallmentProblem}
              onClick={() =>
                run(
                  () => receiveDeposit(session, appointment, method, receipt ?? "", method === "credito" ? installments : null),
                  "Sinal registrado no financeiro.",
                )
              }
            >
              Registrar sinal recebido
            </Button>
          </div>
        </div>
      )}

      {completing && (
        <div className="grid gap-3 rounded-lg border bg-muted/40 p-3">
          {appointment.deposit && appointment.depositPaid ? (
            <p className="text-sm">
              Sinal já recebido: <strong>{formatMoney(appointment.deposit)}</strong> · restante a cobrar:{" "}
              <strong>{formatMoney(Math.max(appointment.price - appointment.deposit, 0))}</strong>
            </p>
          ) : null}
          {!isReturn && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Forma de pagamento">
              {(id) => (
                <Select value={method} onValueChange={changeMethod}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_LABEL).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field
              label="Pagamento recebido"
              hint={paid ? "Entra no caixa agora." : "Fica em Pagamentos (a receber) e o administrador é avisado de que falta pagar."}
            >
              {(id) => <Switch id={id} checked={paid} onCheckedChange={setPaid} />}
            </Field>
          </div>
          )}
          {needsReceipt && method === "pix" && session.clinic.pixKey && (
            <PixQr
              label={`Cobrar por Pix (${formatMoney(amountDue(appointment))})`}
              pix={{ key: session.clinic.pixKey, name: session.clinic.pixName ?? session.clinic.name, city: session.clinic.pixCity ?? "Brasil", amount: amountDue(appointment), txid: "ATEND" }}
            />
          )}
          {needsReceipt && method === "credito" && (
            <CardInstallments amount={amountDue(appointment)} value={installments} onChange={setInstallments} />
          )}
          {needsReceipt && <ReceiptPicker value={receipt} onChange={setReceipt} />}
          {isReturn && <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted-foreground">Este atendimento é o retorno de um procedimento: não há cobrança nem baixa de estoque, e ao concluir o retorno fica registrado como realizado.</p>}
          {plan && (
            <p className="rounded-lg bg-background px-3 py-2 text-xs text-muted-foreground">
              Este procedimento pede retorno: a partir de <strong>{formatDate(plan.dueDate)}</strong>, com prazo limite até <strong>{formatDate(plan.limitDate)}</strong>. Ao concluir, ele entra em Retornos para a equipe marcar na agenda.
            </p>
          )}
          {missingConsent && (
            <label className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              <Checkbox className="mt-0.5" checked={skipConsent} onCheckedChange={(value) => setSkipConsent(value === true)} />
              <span>
                <strong>Falta o termo de consentimento assinado.</strong> Colha a assinatura acima antes de concluir, ou marque aqui para concluir mesmo assim (fica registrado na auditoria).
              </span>
            </label>
          )}
          <UsageEditor standard={materials} products={products} draft={usage} onChange={setUsageEdit} isManager={session.isAdmin} />
          {usageIssue && <p className="text-xs font-medium text-destructive">{usageIssue}</p>}
          {commissionPct > 0 && (
            <p className="text-xs text-muted-foreground">
              Comissão de {appointment.professionalName.split(" ")[0]}: {commissionPct}% ={" "}
              {formatMoney(commissionFor(appointment.price, commissionPct))}
            </p>
          )}
        </div>
      )}

      {open && (
        <DialogFooter className="sm:flex-wrap">
          {completing ? (
            <>
              <Button variant="outline" onClick={() => setCompleting(false)} disabled={pending}>
                Voltar
              </Button>
              <Button onClick={complete} disabled={pending || (needsReceipt && !receipt) || !!completionInstallmentProblem || !!usageIssue || (missingConsent && !skipConsent)}>
                {pending ? <Spinner /> : <CheckCheck />} Concluir atendimento
              </Button>
            </>
          ) : (
            <>
              <ConfirmDialog
                trigger={
                  <Button variant="destructive" disabled={pending}>
                    <X /> Cancelar
                  </Button>
                }
                title="Cancelar agendamento?"
                description="O horário volta a ficar disponível na agenda."
                confirmLabel="Cancelar agendamento"
                destructive
                onConfirm={() => run(() => setAppointmentStatus(session, appointment, "cancelado"), "Agendamento cancelado.")}
              />
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => run(() => setAppointmentStatus(session, appointment, "faltou"), "Falta registrada.")}
              >
                <UserX /> Faltou
              </Button>
              <Button variant="outline" disabled={pending} onClick={() => setRescheduling(true)}>
                <CalendarClock /> Reagendar
              </Button>
              {appointment.status === "agendado" && (
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => run(() => setAppointmentStatus(session, appointment, "confirmado"), "Presença confirmada.")}
                >
                  <Check /> Confirmar
                </Button>
              )}
              <Button onClick={() => setCompleting(true)} disabled={pending}>
                <CheckCheck /> Concluir
              </Button>
            </>
          )}
        </DialogFooter>
      )}

      {/* Faltou ou cancelou e quer outro horario: reagenda sem refazer o agendamento. */}
      {appointment.status === "concluido" && client?.phone && (
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending || !!appointment.reviewRequested}
            onClick={() =>
              run(async () => {
                const token = await createReviewLink(session, appointment);
                const link = `${appOrigin()}/avaliar?c=${session.clinicId}&t=${token}`;
                openSms(client.phone, reviewMessage(session.clinic.name, appointment.clientName, link));
              })
            }
          >
            <Star /> {appointment.reviewRequested ? "Avaliação já pedida" : "Pedir avaliação por SMS"}
          </Button>
        </DialogFooter>
      )}

      {!open && appointment.status !== "concluido" && (
        <DialogFooter>
          <Button variant="outline" onClick={() => setRescheduling(true)}>
            <CalendarClock /> Reagendar
          </Button>
        </DialogFooter>
      )}
    </div>
  );
}
