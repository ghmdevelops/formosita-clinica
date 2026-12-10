"use client";

import { CalendarPlus, ChevronDown, Inbox, Mail, MessageSquareText, Phone, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AppointmentForm } from "@/components/agenda/appointment-form";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useList } from "@/hooks/use-realtime";
import { updateBookingRequest } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateLong, formatDateTime, formatMoney, formatPhone } from "@/lib/format";
import { bookingReplyMessage, toE164BR } from "@/lib/sms";
import { sendSingleSms, smsLink } from "@/lib/sms-client";
import { BOOKING_STATUS_LABEL, type BookingRequest, type BookingStatus, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "abertos" | "confirmado" | "recusado";

const STATUS_STYLE: Record<BookingStatus, string> = {
  novo: "border-primary/30 bg-primary/10",
  contatado: "border-warning/40 bg-warning/15",
  confirmado: "border-success/40 bg-success/15",
  recusado: "border-border bg-muted text-muted-foreground",
};

function ReplyMenu({ request }: { request: WithId<BookingRequest> }) {
  const session = useSession();
  const text = bookingReplyMessage(
    session.clinic.name,
    request,
    request.depositAmount ? formatMoney(request.depositAmount) : undefined,
  );

  // Responder ao cliente marca o pedido como "em contato" (se ainda era novo) e executa o canal escolhido.
  async function reply(action: () => unknown) {
    try {
      if (request.status === "novo") await updateBookingRequest(session, request.id, { status: "contatado" });
      await action();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <MessageSquareText /> Responder <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={() =>
            reply(async () => {
              const outcome = await sendSingleSms(session, "cliente", request.phone, text);
              toast.success(outcome === "enviado" ? "SMS enviado." : "Sem SMS automático ativado: abrimos o WhatsApp com a mensagem pronta (e copiamos o texto). É só enviar.");
            })
          }
        >
          SMS pelo sistema
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => reply(() => (window.location.href = smsLink(request.phone, text)))}>
          SMS pelo meu celular
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            reply(() =>
              window.open(`https://wa.me/${(toE164BR(request.phone) ?? request.phone).replace(/\D/g, "")}?text=${encodeURIComponent(text)}`, "_blank", "noopener"),
            )
          }
        >
          WhatsApp
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => reply(() => (window.location.href = `tel:${toE164BR(request.phone) ?? request.phone}`))}>
          Ligar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function RequestsPage() {
  const session = useSession();
  const { data, loading } = useList<BookingRequest>(`${session.base}/bookingRequests`);
  const [filter, setFilter] = useState<Filter>("abertos");
  const [scheduling, setScheduling] = useState<WithId<BookingRequest> | null>(null);

  const requests = [...data].sort((a, b) => b.createdAt - a.createdAt);
  const isOpen = (request: BookingRequest) => request.status === "novo" || request.status === "contatado";
  const visible = requests.filter((request) =>
    filter === "abertos" ? isOpen(request) : request.status === filter,
  );
  const openCount = requests.filter(isOpen).length;

  return (
    <>
      <PageHeader
        title="Solicitações"
        description="Pedidos feitos pelos clientes na página de agendamento. Entre em contato para confirmar e combinar o sinal de reserva."
      />

      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
        <TabsList>
          <TabsTrigger value="abertos">Abertos{openCount > 0 && ` (${openCount})`}</TabsTrigger>
          <TabsTrigger value="confirmado">Confirmados</TabsTrigger>
          <TabsTrigger value="recusado">Recusados</TabsTrigger>
        </TabsList>
      </Tabs>

      {loading ? (
        <LoadingBlock />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Nenhuma solicitação aqui"
          description="Quando um cliente pedir um horário pela página pública, o pedido aparece nesta lista."
        >
          {session.isAdmin && (
            <Button variant="outline" asChild>
              <Link href="/configuracoes">Configurar página de agendamento</Link>
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((request) => (
            <Card key={request.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {request.name}
                  <Badge variant="outline" className={cn(STATUS_STYLE[request.status])}>
                    {BOOKING_STATUS_LABEL[request.status]}
                  </Badge>
                  {request.clientUid && <Badge variant="secondary">Tem conta</Badge>}
                </CardTitle>
                <p className="text-xs text-muted-foreground">Pedido em {formatDateTime(request.createdAt)}</p>
              </CardHeader>
              <CardContent className="grid gap-2 text-sm">
                <p>
                  <strong>{request.procedureName}</strong> · {request.durationMin} min · {formatMoney(request.price)}
                </p>
                <p>
                  <span className="first-letter:uppercase">{formatDateLong(request.date)}</span> às <strong>{request.start}</strong>
                  {request.professionalName && <span className="text-muted-foreground"> · com {request.professionalName}</span>}
                </p>
                {request.depositAmount ? (
                  <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs">
                    Sinal sugerido: <strong>{formatMoney(request.depositAmount)}</strong> ({request.depositPct}%), descontado no dia.
                  </p>
                ) : null}
                {request.notes && <p className="whitespace-pre-line text-muted-foreground">“{request.notes}”</p>}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <a className="inline-flex items-center gap-1 hover:text-foreground" href={`tel:${toE164BR(request.phone) ?? request.phone}`}>
                    <Phone className="size-3.5" /> {formatPhone(request.phone)}
                  </a>
                  {request.email && (
                    <a className="inline-flex items-center gap-1 hover:text-foreground" href={`mailto:${request.email}`}>
                      <Mail className="size-3.5" /> {request.email}
                    </a>
                  )}
                </div>
                {request.handledByName && (
                  <p className="text-xs text-muted-foreground">
                    Atendido por {request.handledByName}
                    {request.handledAt ? ` · ${formatDateTime(request.handledAt)}` : ""}
                  </p>
                )}
              </CardContent>
              {isOpen(request) ? (
                <CardFooter className="flex-wrap justify-end gap-2">
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="sm" className="mr-auto">
                        <X /> Recusar
                      </Button>
                    }
                    title="Recusar este pedido?"
                    description="O pedido sai da lista de abertos. Avise o cliente por outro canal, se quiser."
                    confirmLabel="Recusar pedido"
                    destructive
                    onConfirm={() =>
                      updateBookingRequest(session, request.id, { status: "recusado" }).then(
                        () => toast.success("Pedido recusado."),
                        (error) => toast.error(errorMessage(error)),
                      )
                    }
                  />
                  <ReplyMenu request={request} />
                  <Button size="sm" onClick={() => setScheduling(request)}>
                    <CalendarPlus /> Agendar
                  </Button>
                </CardFooter>
              ) : request.status === "confirmado" ? (
                <CardFooter className="justify-end">
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/agenda?data=${request.date}`}>Ver na agenda</Link>
                  </Button>
                </CardFooter>
              ) : null}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={scheduling !== null} onOpenChange={(open) => !open && setScheduling(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Agendar pedido de {scheduling?.name.split(" ")[0]}</DialogTitle>
            <DialogDescription>Confira o horário e o profissional. Ao salvar, o pedido é marcado como confirmado.</DialogDescription>
          </DialogHeader>
          {scheduling && (
            <AppointmentForm
              draft={{
                date: scheduling.date,
                start: scheduling.start,
                professionalId: scheduling.professionalId,
                procedureId: scheduling.procedureId,
                notes: scheduling.notes,
                request: {
                  id: scheduling.id,
                  name: scheduling.name,
                  phone: scheduling.phone,
                  clientUid: scheduling.clientUid,
                  depositAmount: scheduling.depositAmount,
                  source: scheduling.source,
                },
              }}
              onDone={() => setScheduling(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
