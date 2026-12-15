"use client";

import { CalendarPlus, Check, History, MessageSquare, Repeat, UserX } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { EmptyState, Field, LoadingBlock, PageHeader, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useClients } from "@/hooks/use-clinic";
import { useReturns } from "@/hooks/use-returns";
import { contactReturn, finishReturn } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { addDaysIso, returnEventText, returnState, type ReturnTone } from "@/lib/returns";
import { bookingUrl, returnMessage } from "@/lib/sms";
import { appOrigin, openSms } from "@/lib/sms-client";
import type { ClientReturn, WithId } from "@/lib/types";

type Item = WithId<ClientReturn>;

const TONE: Record<ReturnTone, { variant: "default" | "secondary" | "outline" | "destructive"; className?: string }> = {
  chegando: { variant: "outline" },
  livre: { variant: "secondary" },
  ultimos: { variant: "outline", className: "border-warning/50 bg-warning/15" },
  vencido: { variant: "destructive" },
  agendado: { variant: "outline", className: "border-scheduled/40 bg-scheduled/12" },
  realizado: { variant: "outline", className: "border-success/40 bg-success/15" },
  cancelado: { variant: "outline", className: "text-muted-foreground" },
};

function sortedEvents(item: Item) {
  return Object.entries(item.events ?? {})
    .map(([id, event]) => ({ id, ...event }))
    .sort((a, b) => a.at - b.at);
}

/** Registrar contato / remarcar a data / prorrogar o prazo, sempre com a observacao do que aconteceu. */
function ContactDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const session = useSession();
  const today = todayISO();
  const [note, setNote] = useState("");
  const [newDueDate, setNewDueDate] = useState("");
  const [extend, setExtend] = useState(false);
  const [newLimitDate, setNewLimitDate] = useState("");
  const [pending, setPending] = useState(false);
  const passesLimit = !!newDueDate && newDueDate > (extend && newLimitDate ? newLimitDate : item.limitDate);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await contactReturn(session, item, { note, newDueDate: newDueDate || undefined, newLimitDate: extend && newLimitDate ? newLimitDate : undefined });
      toast.success("Registrado no histórico do retorno.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Registrar contato ou remarcar</DialogTitle>
          <DialogDescription>
            {item.clientName} · {item.procedureName}. Retorno a partir de {formatDate(item.dueDate)}, prazo limite {formatDate(item.limitDate)}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="O que aconteceu? (obrigatório)" hint="Ex.: a cliente não conseguiu vir por motivo de saúde e ficou de voltar na semana que vem.">
            {(id) => <Textarea id={id} rows={3} maxLength={400} required value={note} onChange={(event) => setNote(event.target.value)} />}
          </Field>
          <Field label="Nova data para o retorno (opcional)" hint="Deixe em branco se só quer registrar o contato.">
            {(id) => <Input id={id} type="date" min={today} value={newDueDate} onChange={(event) => setNewDueDate(event.target.value)} />}
          </Field>
          <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={extend} onCheckedChange={(value) => setExtend(value === true)} />
              <span>
                <strong>Prorrogar o prazo limite</strong> (adendo): o cliente passa do prazo de {formatDate(item.limitDate)} e a clínica aceita o retorno depois.
              </span>
            </label>
            {extend && (
              <Field label="Novo prazo limite">
                {(id) => <Input id={id} type="date" required min={addDaysIso(item.limitDate, 1)} value={newLimitDate} onChange={(event) => setNewLimitDate(event.target.value)} />}
              </Field>
            )}
          </div>
          {passesLimit && !extend && (
            <Alert variant="destructive">
              <AlertDescription>A nova data passa do prazo limite ({formatDate(item.limitDate)}). Marque “Prorrogar o prazo limite” e informe o novo prazo, ou escolha uma data até ele.</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || note.trim().length < 3 || (passesLimit && !extend)}>
              {pending && <Spinner />} Salvar registro
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Encerra o retorno sem agenda: o cliente voltou por conta propria ("realizado") ou nao vai voltar ("cancelado"). */
function FinishDialog({ item, kind, onClose }: { item: Item; kind: "realizado" | "cancelado"; onClose: () => void }) {
  const session = useSession();
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const cancel = kind === "cancelado";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await finishReturn(session, item, kind, note);
      toast.success(cancel ? "Retorno cancelado, com a observação." : "Retorno marcado como realizado.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{cancel ? "O cliente não vai voltar?" : "O cliente já voltou?"}</DialogTitle>
          <DialogDescription>
            {item.clientName} · {item.procedureName}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label={cancel ? "Por que não vai voltar? (obrigatório)" : "Observação (opcional)"}>
            {(id) => <Textarea id={id} rows={3} maxLength={400} required={cancel} value={note} onChange={(event) => setNote(event.target.value)} />}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Voltar
            </Button>
            <Button type="submit" variant={cancel ? "destructive" : "default"} disabled={pending || (cancel && note.trim().length < 3)}>
              {pending && <Spinner />} {cancel ? "Cancelar retorno" : "Marcar como realizado"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReturnCard({ item, phone, onContact, onFinish }: { item: Item; phone?: string; onContact: () => void; onFinish: (kind: "realizado" | "cancelado") => void }) {
  const session = useSession();
  const state = returnState(item, todayISO());
  const events = sortedEvents(item);
  const last = [...events].reverse().find((event) => event.kind !== "criado");

  function remind() {
    if (!phone) return;
    const link = session.clinic.publicBooking ? bookingUrl(appOrigin(), session.clinicId) : undefined;
    openSms(phone, returnMessage(session.clinic.name, item.clientName, item.procedureName, item.dueDate, item.limitDate, link));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          <span>{item.clientName}</span>
          <Badge variant={TONE[state.tone].variant} className={TONE[state.tone].className}>
            {state.label}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm">
        <p className="font-medium break-words">{item.procedureName}</p>
        <p className="text-muted-foreground">
          Feito em {formatDate(item.originDate)}
          {item.professionalName ? ` com ${item.professionalName}` : ""}
        </p>
        <p>
          Retorno a partir de <strong>{formatDate(item.dueDate)}</strong> · prazo limite <strong>{formatDate(item.limitDate)}</strong>
        </p>
        {item.status === "agendado" && item.scheduledDate && (
          <p>
            Marcado para <strong>{formatDate(item.scheduledDate)}</strong>.{" "}
            <Link href={`/agenda?data=${item.scheduledDate}${item.returnAppointmentId ? `&abrir=${item.returnAppointmentId}` : ""}`} className="underline underline-offset-4">
              Ver na agenda
            </Link>
          </p>
        )}
        {item.note && <p className="rounded-md bg-muted/60 px-2 py-1 text-xs break-words">Orientação: {item.note}</p>}
        {last && (
          <p className="text-xs break-words text-muted-foreground">
            Último registro ({formatDateTime(last.at)}, {last.byName}): {returnEventText(last)}
          </p>
        )}
        {events.length > 1 && (
          <details className="text-xs">
            <summary className="flex cursor-pointer items-center gap-1 text-muted-foreground">
              <History className="size-3.5" /> Histórico ({events.length})
            </summary>
            <ul className="mt-1 grid gap-1 border-l pl-3">
              {events.map((event) => (
                <li key={event.id} className="break-words">
                  <span className="text-muted-foreground">
                    {formatDateTime(event.at)} · {event.byName}:
                  </span>{" "}
                  {returnEventText(event)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
      {item.status === "pendente" && (
        <CardFooter className="flex-wrap justify-end gap-2">
          {phone && (
            <Button variant="ghost" size="sm" onClick={remind}>
              <MessageSquare /> Lembrar por SMS
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => onFinish("cancelado")}>
            <UserX /> Não vai voltar
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onFinish("realizado")}>
            <Check /> Já voltou
          </Button>
          <Button variant="outline" size="sm" onClick={onContact}>
            Registrar / remarcar
          </Button>
          <Button size="sm" asChild>
            <Link href={`/agenda?retorno=${item.id}`}>
              <CalendarPlus /> Agendar retorno
            </Link>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

function ReturnsContent() {
  const { uid, role } = useSession();
  const { clients } = useClients();
  const data = useReturns();
  const [mine, setMine] = useState(role === "profissional");
  const [contact, setContact] = useState<Item | null>(null);
  const [finishing, setFinishing] = useState<{ item: Item; kind: "realizado" | "cancelado" } | null>(null);
  const phones = useMemo(() => new Map(clients.map((client) => [client.id, client.phone])), [clients]);

  const pick = (list: Item[]) => list.filter((item) => !mine || item.professionalId === uid);
  const pending = pick(data.pending).sort((a, b) => a.limitDate.localeCompare(b.limitDate));
  const booked = pick(data.booked).sort((a, b) => (a.scheduledDate ?? a.dueDate).localeCompare(b.scheduledDate ?? b.dueDate));
  const closed = pick(data.closed).sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const today = todayISO();
  const overdue = pending.filter((item) => returnState(item, today).tone === "vencido").length;

  const list = (items: Item[], empty: string) =>
    items.length === 0 ? (
      <EmptyState icon={Repeat} title="Nada por aqui" description={empty} />
    ) : (
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item) => (
          <ReturnCard key={item.id} item={item} phone={phones.get(item.clientId)} onContact={() => setContact(item)} onFinish={(kind) => setFinishing({ item, kind })} />
        ))}
      </div>
    );

  return (
    <>
      <PageHeader title="Retornos" description="Quem precisa voltar depois de um procedimento: a data recomendada, o prazo limite e o que ficou combinado.">
        <Hint>
          Cada procedimento define em quantos dias o cliente deve voltar e até quando (em Procedimentos). Ao concluir o atendimento, o retorno aparece aqui. Se o cliente não puder vir, registre o motivo, remarque a
          data ou prorrogue o prazo com o adendo: tudo fica no histórico. O retorno marcado na agenda não é cobrado.
        </Hint>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={mine} onCheckedChange={(value) => setMine(value === true)} /> Só os meus
        </label>
      </PageHeader>

      {data.error && (
        <Alert variant="destructive">
          <AlertDescription>Os retornos ainda não estão liberados no banco de dados. Peça ao administrador para publicar as regras (database.rules.json).</AlertDescription>
        </Alert>
      )}
      {overdue > 0 && (
        <Alert variant="destructive">
          <AlertDescription>{overdue} retorno(s) com o prazo vencido sem registro. Registre o contato (ou cancele com o motivo) para não perder o histórico.</AlertDescription>
        </Alert>
      )}

      {data.loading ? (
        <LoadingBlock />
      ) : (
        <Tabs defaultValue="marcar">
          <TabsList>
            <TabsTrigger value="marcar">Para marcar ({pending.length})</TabsTrigger>
            <TabsTrigger value="agendados">Agendados ({booked.length})</TabsTrigger>
            <TabsTrigger value="encerrados">Encerrados</TabsTrigger>
          </TabsList>
          <TabsContent value="marcar" className="pt-3">
            {list(pending, "Nenhum retorno esperando agenda. Quando um procedimento com retorno for concluído, ele aparece aqui.")}
          </TabsContent>
          <TabsContent value="agendados" className="pt-3">
            {list(booked, "Nenhum retorno marcado na agenda.")}
          </TabsContent>
          <TabsContent value="encerrados" className="pt-3">
            {list(closed, "Os retornos realizados ou cancelados aparecem aqui.")}
          </TabsContent>
        </Tabs>
      )}

      {contact && <ContactDialog key={contact.id} item={contact} onClose={() => setContact(null)} />}
      {finishing && <FinishDialog key={finishing.item.id} item={finishing.item} kind={finishing.kind} onClose={() => setFinishing(null)} />}
    </>
  );
}

export default function ReturnsPage() {
  const { role } = useSession();
  if (role === "apoio") return <EmptyState icon={Repeat} title="Sem acesso" description="Seu acesso não inclui os retornos dos clientes." />;
  return <ReturnsContent />;
}
