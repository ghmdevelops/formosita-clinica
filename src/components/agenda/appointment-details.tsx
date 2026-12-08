"use client";

import { AlertTriangle, CalendarClock, Check, CheckCheck, MessageCircle, Star, UserX, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { RescheduleForm } from "@/components/agenda/reschedule-form";
import { useSession } from "@/components/auth-provider";
import { CardInstallments } from "@/components/payments/card-installments";
import { PixQr } from "@/components/pix-qr";
import { ReceiptPicker } from "@/components/payments/receipt-picker";
import { ConfirmDialog, Field, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useClients, useMembers, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useById } from "@/hooks/use-realtime";
import { completeAppointment, createReviewLink, receiveDeposit, setAppointmentStatus } from "@/lib/actions";
import { reviewMessage } from "@/lib/sms";
import { appOrigin, sendSingleSms } from "@/lib/sms-client";
import { amountDue, amountRemaining, commissionFor, installmentsError, type Installments } from "@/lib/finance";
import { errorMessage } from "@/lib/firebase";
import { formatDateLong, formatInstallments, formatMoney } from "@/lib/format";
import {
  PAYMENT_LABEL,
  STATUS_LABEL,
  type Appointment,
  type AppointmentStatus,
  type PaymentMethod,
  type WithId,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export const STATUS_STYLE: Record<AppointmentStatus, string> = {
  agendado: "border-primary/30 bg-primary/10 text-foreground",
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
  const [pending, setPending] = useState(false);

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
  const materials = procedures.find((item) => item.id === appointment.procedureId)?.materials ?? {};
  const commissionPct = members.find((item) => item.id === appointment.professionalId)?.commissionPct ?? 0;
  const open = appointment.status === "agendado" || appointment.status === "confirmado";

  async function run(action: () => Promise<void>, message: string) {
    setPending(true);
    try {
      await action();
      toast.success(message);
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
          products: productsById,
          commissionPct,
          adminIds,
        }),
      "Atendimento concluído: estoque e financeiro atualizados.",
    );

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
      <div className="flex items-center justify-between gap-2">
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

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium first-letter:uppercase">{value}</dd>
          </div>
        ))}
      </dl>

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
              <SelectTrigger className="w-48" aria-label="Forma de pagamento do sinal">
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
          <div className="text-sm">
            <p className="font-medium">Baixa automática no estoque</p>
            {Object.keys(materials).length === 0 && (
              <p className="text-muted-foreground">Este procedimento não consome materiais.</p>
            )}
            <ul className="mt-1 grid gap-1">
              {Object.entries(materials).map(([productId, quantity]) => {
                const product = productsById.get(productId);
                if (!product) return null;
                const missing = product.quantity < quantity;
                return (
                  <li key={productId} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      {quantity} {product.unit} · {product.name}
                    </span>
                    <span className={cn("shrink-0 text-xs text-muted-foreground", missing && "font-medium text-destructive")}>
                      {missing && <AlertTriangle className="mr-1 inline size-3.5" />}
                      em estoque: {product.quantity}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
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
              <Button onClick={complete} disabled={pending || (needsReceipt && !receipt) || !!completionInstallmentProblem}>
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
                await sendSingleSms(session, "cliente", client.phone, reviewMessage(session.clinic.name, appointment.clientName, link));
              }, "Pedido de avaliação enviado ao cliente.")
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
