"use client";

import { CalendarPlus, CalendarX2, Clock, Hourglass, MessageCircleQuestion, RefreshCw, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { StatusBadge } from "@/components/agenda/appointment-details";
import { usePortal } from "@/components/portal-shell";
import { ProfessionalAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { appointmentIcs } from "@/lib/ics";
import { downloadFile, formatDate, formatDateLong, formatMoney } from "@/lib/format";
import type { PortalAppointment, PortalRequest, WithId } from "@/lib/types";

const STATUS_NOTE: Record<PortalAppointment["status"], string> = {
  agendado: "Horário reservado. A clínica pode entrar em contato para confirmar.",
  confirmado: "Horário confirmado. Até lá!",
  concluido: "Atendimento realizado.",
  cancelado: "Este horário foi cancelado.",
  faltou: "Falta registrada neste horário.",
};

/** Quem vai atender: foto ou avatar, nome, cargo e a apresentacao (a mesma que a pessoa escreveu em "Meu perfil"). */
function WhoAttends({ item }: { item: PortalAppointment }) {
  const { base, professionals } = usePortal();
  const entries = Object.entries(professionals ?? {});
  const found = item.professionalId && professionals?.[item.professionalId] ? ([item.professionalId, professionals[item.professionalId]] as const) : entries.find(([, pro]) => pro.name === item.professionalName);
  const [id, pro] = found ?? [item.professionalId, undefined];
  const [more, setMore] = useState(false);
  const bio = pro?.bio?.trim();

  return (
    <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-2.5">
      <ProfessionalAvatar base={base} uid={id} name={item.professionalName} avatar={pro?.avatar} className="size-11 text-sm" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-xs text-muted-foreground">Quem vai atender você</p>
        <p className="font-medium break-words">{item.professionalName}</p>
        {pro?.jobTitle && <p className="text-xs text-muted-foreground">{pro.jobTitle}</p>}
        {bio && (
          <>
            <p className={`mt-1 text-xs break-words whitespace-pre-line text-muted-foreground ${more ? "" : "line-clamp-2"}`}>{bio}</p>
            {bio.length > 90 && (
              <button type="button" onClick={() => setMore((value) => !value)} className="mt-0.5 text-xs font-medium text-primary underline underline-offset-4">
                {more ? "Mostrar menos" : "Ler mais"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Atendimento do cliente: data e hora, status com uma frase clara, quem vai atender e os atalhos para tirar duvida, remarcar,
 * cancelar (viram uma mensagem pronta na conversa com a clinica) e guardar o horario no calendario do celular.
 */
export function PortalAppointmentCard({ item, onAsk }: { item: WithId<PortalAppointment>; onAsk: (text: string) => void }) {
  const { clinicId, clinicName } = usePortal();
  const open = item.status === "agendado" || item.status === "confirmado";
  const context = `${item.procedureName} (${formatDate(item.date, "dd/MM")} às ${item.start})`;

  function addToCalendar() {
    downloadFile(
      `horario-${item.date}.ics`,
      "text/calendar;charset=utf-8",
      appointmentIcs({
        uid: item.id,
        title: `${item.procedureName} · ${clinicName ?? "Clínica"}`,
        date: item.date,
        start: item.start,
        end: item.end,
        location: clinicName,
        description: `Com ${item.professionalName}.`,
      }),
    );
  }

  return (
    <Card size="sm">
      <CardContent className="grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium first-letter:uppercase">{formatDateLong(item.date)}</p>
          <StatusBadge status={item.status} />
        </div>
        <p className="text-sm break-words">
          <span className="font-semibold tabular-nums">
            {item.start}–{item.end}
          </span>{" "}
          · {item.procedureName} · {formatMoney(item.price)}
        </p>
        <p className="text-xs text-muted-foreground">{STATUS_NOTE[item.status]}</p>

        <WhoAttends item={item} />

        {item.deposit ? (
          <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            Sinal de reserva: <strong className="text-foreground">{formatMoney(item.deposit)}</strong> · {item.depositPaid ? "recebido" : "pendente"} · é descontado do valor no dia do procedimento.
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onAsk(`Olá! Tenho uma dúvida sobre o meu atendimento de ${context}: `)}>
            <MessageCircleQuestion /> Tirar dúvida
          </Button>
          {open && (
            <>
              <Button size="sm" variant="outline" onClick={() => onAsk(`Olá! Preciso remarcar o meu atendimento de ${context}. Podem me sugerir outros horários?`)}>
                <RefreshCw /> Quero remarcar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onAsk(`Olá! Preciso cancelar o meu atendimento de ${context}.`)}>
                <XCircle /> Quero cancelar
              </Button>
              <Button size="sm" variant="ghost" onClick={addToCalendar}>
                <CalendarPlus /> Salvar no calendário
              </Button>
            </>
          )}
          {item.status === "cancelado" && (
            <Button size="sm" asChild>
              <Link href={`/agendar?c=${clinicId}`}>
                <CalendarX2 /> Pedir novo horário
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/** Pedido de horario feito pelo site: o cliente acompanha se a clinica ja respondeu. */
export function PortalRequestCard({ item, onAsk }: { item: WithId<PortalRequest>; onAsk: (text: string) => void }) {
  const { clinicId } = usePortal();
  const declined = item.status === "recusado";
  return (
    <Card size="sm" className={declined ? "ring-destructive/30" : "ring-primary/30"}>
      <CardContent className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {declined ? <CalendarX2 className="size-4 text-destructive" /> : <Hourglass className="size-4 text-primary" />}
          <p className="flex-1 font-medium">{declined ? "Não conseguimos atender este horário" : "Pedido enviado, aguardando a clínica"}</p>
        </div>
        <p className="text-sm break-words">
          {item.procedureName}
          {item.professionalName ? ` · com ${item.professionalName}` : ""}
        </p>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="size-3.5" /> Pedido para {formatDate(item.date, "dd/MM")} às {item.start}
          {declined ? " · escolha outro horário" : " · a clínica responde por aqui e entra em contato para confirmar"}
        </p>
        <div className="flex flex-wrap gap-2">
          {declined && (
            <Button size="sm" asChild>
              <Link href={`/agendar?c=${clinicId}`}>
                <CalendarPlus /> Pedir outro horário
              </Link>
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => onAsk(`Olá! Sobre o meu pedido de ${item.procedureName} (${formatDate(item.date, "dd/MM")} às ${item.start}): `)}>
            <MessageCircleQuestion /> Falar com a clínica
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
