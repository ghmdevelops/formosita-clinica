"use client";

import {
  BadgeCheck,
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  CircleDot,
  CreditCard,
  DoorOpen,
  FileText,
  History,
  Link2,
  Package,
  Play,
  Star,
  Undo2,
  UserX,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { LoadingBlock } from "@/components/shared";
import { ReceiptButton } from "@/components/payments/receipt-picker";
import { useMembers } from "@/hooks/use-clinic";
import { useList, useValue } from "@/hooks/use-realtime";
import { formatDateTime } from "@/lib/format";
import type { Appointment, AppointmentEvent, BookingRequest, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEP: Record<string, { label: string; icon: LucideIcon; tone?: string }> = {
  pedido: { label: "Pedido online recebido", icon: FileText },
  agendado: { label: "Agendado", icon: CalendarCheck },
  confirmado: { label: "Confirmado", icon: CheckCheck },
  confirmado_link: { label: "Cliente confirmou pelo link", icon: Link2 },
  cancelado_link: { label: "Cliente cancelou pelo link", icon: XCircle, tone: "text-destructive" },
  remarcar_link: { label: "Cliente pediu para remarcar", icon: CalendarClock },
  chegou: { label: "Chegou na clínica", icon: DoorOpen },
  chegada_desfeita: { label: "Chegada desmarcada", icon: DoorOpen, tone: "text-muted-foreground" },
  iniciado: { label: "Atendimento iniciado", icon: Play },
  reagendado: { label: "Reagendado", icon: CalendarClock },
  concluido: { label: "Atendimento concluído", icon: BadgeCheck, tone: "text-success" },
  pagamento: { label: "Pagamento registrado", icon: CreditCard, tone: "text-success" },
  sinal: { label: "Sinal recebido", icon: CreditCard, tone: "text-success" },
  estorno: { label: "Pagamento estornado", icon: Undo2, tone: "text-destructive" },
  estoque: { label: "Baixa de estoque", icon: Package },
  cancelado: { label: "Cancelado", icon: XCircle, tone: "text-destructive" },
  faltou: { label: "Falta registrada", icon: UserX, tone: "text-warning" },
  avaliacao: { label: "Avaliação pedida", icon: Star },
};

interface Item {
  key: string;
  at: number;
  type: string;
  byName?: string;
  detail?: string;
  txId?: string;
  estimated?: boolean;
}

/**
 * Dossie do atendimento: o ciclo inteiro (pedido, agendamento, confirmacao, chegada, conclusao, pagamento, recibo, baixa de
 * estoque), quem fez cada passo e a hora. Atendimentos anteriores a este registro mostram o que o proprio cadastro guardou.
 */
export function AppointmentTimeline({ appointment, defaultOpen = false }: { appointment: WithId<Appointment>; defaultOpen?: boolean }) {
  const { base } = useSession();
  const { members } = useMembers();
  const [open, setOpen] = useState(defaultOpen);
  const events = useList<AppointmentEvent>(open ? `${base}/appointmentEvents/${appointment.id}` : null);
  const request = useValue<BookingRequest>(open && appointment.requestId ? `${base}/bookingRequests/${appointment.requestId}` : null).data;

  const items = useMemo<Item[]>(() => {
    const nameOf = (uid?: string) => members.find((member) => member.id === uid)?.name;
    const real: Item[] = events.data.map((event) => ({ key: event.id, at: event.at, type: event.type, byName: event.byName, detail: event.detail, txId: event.txId }));
    const has = (...types: string[]) => real.some((item) => types.includes(item.type));
    // Fatos que o cadastro ja guardava antes da linha do tempo existir (marcados como "registro antigo").
    const legacy: Item[] = [
      ...(request?.createdAt && !has("pedido") ? [{ key: "l-pedido", at: request.createdAt, type: "pedido", byName: request.name, detail: "Pedido pela página de agendamento", estimated: true }] : []),
      ...(!has("agendado") ? [{ key: "l-agendado", at: appointment.createdAt, type: "agendado", byName: nameOf(appointment.createdBy), estimated: true }] : []),
      ...(appointment.arrivedAt && !has("chegou") ? [{ key: "l-chegou", at: appointment.arrivedAt, type: "chegou", estimated: true }] : []),
      ...(appointment.startedAt && !has("iniciado") ? [{ key: "l-iniciado", at: appointment.startedAt, type: "iniciado", estimated: true }] : []),
      ...(appointment.completedAt && !has("concluido") ? [{ key: "l-concluido", at: appointment.completedAt, type: "concluido", estimated: true }] : []),
      ...(appointment.paidAt && !has("pagamento") ? [{ key: "l-pago", at: appointment.paidAt, type: "pagamento", detail: appointment.paymentMethod, estimated: true }] : []),
    ];
    return [...real, ...legacy].sort((a, b) => a.at - b.at);
  }, [events.data, members, request, appointment]);

  return (
    <section className="rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm font-medium hover:bg-muted/50"
      >
        <History className="size-4 text-muted-foreground" /> Dossiê do atendimento
        <span className="ml-auto text-xs font-normal text-muted-foreground">{open ? "Ocultar" : "Ver histórico completo"}</span>
      </button>
      {open && (
        <div className="border-t px-3 py-3">
          {events.loading ? (
            <LoadingBlock />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem registros para este atendimento.</p>
          ) : (
            <ol className="relative grid gap-3 border-l pl-5">
              {items.map((item) => {
                const step = STEP[item.type] ?? { label: item.type, icon: CircleDot };
                const Icon = step.icon;
                return (
                  <li key={item.key} className="relative text-sm">
                    <span className="absolute top-0.5 -left-[1.62rem] flex size-5 items-center justify-center rounded-full border bg-card">
                      <Icon className={cn("size-3", step.tone)} />
                    </span>
                    <p className={cn("font-medium", step.tone)}>
                      {step.label}
                      {item.estimated && <span className="ml-2 text-xs font-normal text-muted-foreground">(registro antigo)</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(item.at)}
                      {item.byName ? ` · ${item.byName}` : ""}
                    </p>
                    {item.detail && <p className="text-xs">{item.detail}</p>}
                    {item.txId && (
                      <div className="mt-1">
                        <ReceiptButton transactionId={item.txId} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
