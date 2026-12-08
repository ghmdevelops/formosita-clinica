"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Field, MoneyInput, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useClients, useDayAppointments, useMembers, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createAppointment, createClient } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, todayISO } from "@/lib/format";
import { availableStarts, busyRanges, mergeRanges } from "@/lib/schedule";
import { samePhone } from "@/lib/sms";
import { Switch } from "@/components/ui/switch";
import type { Appointment, ClientPackage } from "@/lib/types";
import { cn } from "@/lib/utils";

const NEW_CLIENT = "__novo__";

export interface AppointmentDraft {
  date: string;
  start?: string;
  professionalId?: string;
  procedureId?: string;
  notes?: string;
  /** Pedido da pagina publica que esta sendo transformado em agendamento (dados do cliente ja preenchidos). */
  request?: { id: string; name: string; phone: string; clientUid?: string; depositAmount?: number; source?: string };
}

export function AppointmentForm({ draft, onDone }: { draft: AppointmentDraft; onDone: () => void }) {
  const session = useSession();
  const { request } = draft;
  const { clients } = useClients();
  const { procedures } = useProcedures();
  const { products } = useProducts();
  const { professionals } = useMembers();
  const [form, setForm] = useState({
    clientId: "",
    newName: request?.name ?? "",
    newPhone: request?.phone ?? "",
    newBirth: "",
    procedureId: draft.procedureId ?? "",
    professionalId: draft.professionalId ?? "",
    date: draft.date,
    start: draft.start ?? "",
    notes: draft.notes ?? "",
  });
  const [deposit, setDeposit] = useState(request?.depositAmount ?? 0);
  const [depositKey, setDepositKey] = useState(0);
  const [usePackage, setUsePackage] = useState(false);
  const [now] = useState(Date.now);
  const [pending, setPending] = useState(false);
  const { appointments } = useDayAppointments(form.date || null);

  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const procedure = procedures.find((item) => item.id === form.procedureId);
  const professional = professionals.find((item) => item.id === form.professionalId);
  // Materiais que este procedimento consome: avisa na hora de agendar se o estoque nao da conta.
  const uses = Object.entries(procedure?.materials ?? {}).flatMap(([productId, quantity]) => {
    const product = products.find((item) => item.id === productId);
    return product ? [{ product, quantity }] : [];
  });
  const lacking = uses.filter((use) => use.product.quantity < use.quantity);
  const tight = uses.filter((use) => use.product.quantity >= use.quantity && use.product.quantity - use.quantity <= use.product.minQuantity);
  // Pedido da pagina publica: usa a ficha que ja existe (mesma conta ou mesmo celular) ou propoe cadastrar uma nova.
  const matched = request
    ? clients.find((item) => (request.clientUid && item.uid === request.clientUid) || samePhone(item.phone, request.phone))
    : undefined;
  const clientId = form.clientId || (request ? (matched?.id ?? NEW_CLIENT) : "");
  // Sinal dinamico: cliente com falta no historico recebe a sugestao do sinal para quem ja faltou (mesmo que o sinal geral seja 0).
  const history = useList<Appointment>(clientId && clientId !== NEW_CLIENT ? `${session.base}/appointments` : null, { orderBy: "clientId", equalTo: clientId });
  // Pacote do cliente para este procedimento (com saldo e dentro da validade): a sessao ja foi paga na venda do pacote.
  const owned = useList<ClientPackage>(clientId && clientId !== NEW_CLIENT ? `${session.base}/clientPackages` : null, { orderBy: "clientId", equalTo: clientId });
  const usablePackage = procedure ? owned.data.find((item) => item.procedureId === procedure.id && item.used < item.total && item.expiresAt > now) : undefined;
  const noShows = history.data.filter((item) => item.status === "faltou").length;
  const basePct = session.clinic.depositPct ?? 0;
  const depositPct = noShows > 0 ? Math.max(basePct, session.clinic.noShowDepositPct ?? 30) : basePct;
  const suggestedDeposit = procedure && depositPct > 0 ? Math.round((procedure.price * depositPct) / 100) : 0;

  const busy = professional ? mergeRanges(busyRanges(appointments, professional.id)) : [];
  const starts =
    professional && procedure
      ? availableStarts({
          open: session.clinic.openTime,
          close: session.clinic.closeTime,
          slotMinutes: session.clinic.slotMinutes,
          durationMin: procedure.durationMin,
          busy,
        })
      : [];
  // Se o horario escolhido deixou de caber (mudou a duracao ou alguem reservou), o select volta a ficar vazio.
  const start = starts.includes(form.start) ? form.start : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!procedure || !professional || !start) {
      toast.error("Escolha procedimento, profissional e horário.");
      return;
    }
    setPending(true);
    try {
      const client =
        clientId === NEW_CLIENT
          ? await createClient(session, form.newName.trim(), form.newPhone.trim(), request?.clientUid, { birthDate: form.newBirth, source: request?.source })
          : clients.find((item) => item.id === clientId);
      if (!client) throw new Error("Selecione o cliente.");
      await createAppointment(session, {
        date: form.date,
        start,
        client,
        procedure,
        professional,
        notes: form.notes.trim(),
        deposit: deposit > 0 && !(usePackage && usablePackage) ? deposit : undefined,
        packageId: usePackage && usablePackage ? usablePackage.id : undefined,
        requestId: request?.id,
        requestClientUid: request?.clientUid,
      });
      toast.success(`Agendado: ${procedure.name} às ${start}`);
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Cliente">
        {(id) => (
          <Select value={clientId} onValueChange={(value) => set({ clientId: value })} required>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Selecione o cliente" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NEW_CLIENT}>+ Novo cliente</SelectItem>
              {clients.map((client) => (
                <SelectItem key={client.id} value={client.id}>
                  {client.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {clientId === NEW_CLIENT && (
        <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
          <Field label="Nome">
            {(id) => <Input id={id} required value={form.newName} onChange={(e) => set({ newName: e.target.value })} />}
          </Field>
          <Field label="Telefone / WhatsApp">
            {(id) => (
              <Input id={id} type="tel" required value={form.newPhone} onChange={(e) => set({ newPhone: e.target.value })} />
            )}
          </Field>
          <Field label="Data de nascimento">
            {(id) => (
              <Input id={id} type="date" required max={todayISO()} value={form.newBirth} onChange={(e) => set({ newBirth: e.target.value })} />
            )}
          </Field>
        </div>
      )}

      <Field label="Procedimento">
        {(id) => (
          <Select value={form.procedureId} onValueChange={(procedureId) => set({ procedureId })} required>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Selecione o procedimento" />
            </SelectTrigger>
            <SelectContent>
              {procedures
                .filter((item) => item.active)
                .map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} · {item.durationMin} min · {formatMoney(item.price)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      {uses.length > 0 && (
        <div
          className={cn(
            "grid gap-1.5 rounded-lg border p-3 text-sm",
            lacking.length > 0 ? "border-destructive/40 bg-destructive/10" : tight.length > 0 ? "border-warning/40 bg-warning/10" : "bg-muted/40",
          )}
        >
          <p className="flex items-center gap-1.5 font-medium">
            {(lacking.length > 0 || tight.length > 0) && <AlertTriangle className="size-4" />}
            Este procedimento consome do estoque
          </p>
          <ul className="grid gap-0.5">
            {uses.map(({ product, quantity }) => (
              <li key={product.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {quantity} {product.unit} · {product.name}
                </span>
                <span className={cn("shrink-0 text-xs text-muted-foreground", product.quantity < quantity && "font-medium text-destructive")}>
                  saldo: {product.quantity}
                </span>
              </li>
            ))}
          </ul>
          {lacking.length > 0 && (
            <p>
              Estoque insuficiente de {lacking.map((use) => use.product.name).join(", ")}. Dê entrada ou solicite a compra antes do atendimento.
            </p>
          )}
          {lacking.length === 0 && tight.length > 0 && (
            <p>Depois deste atendimento, {tight.map((use) => use.product.name).join(", ")} ficará no estoque mínimo. Vale repor.</p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Profissional">
          {(id) => (
            <Select value={form.professionalId} onValueChange={(professionalId) => set({ professionalId })} required>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {professionals.map((member) => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Data">
          {(id) => <Input id={id} type="date" required value={form.date} onChange={(e) => set({ date: e.target.value })} />}
        </Field>
      </div>

      {professional && (
        <div className="grid gap-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
          <p className="font-medium">Horários já reservados de {professional.name.split(" ")[0]} neste dia</p>
          {busy.length === 0 ? (
            <p className="text-muted-foreground">Nenhum — o dia está livre.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {busy.map((range) => (
                <Badge key={range.start} variant="secondary">
                  {range.start}–{range.end}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}

      <Field
        label="Horário"
        hint={
          professional && procedure && starts.length === 0
            ? "Sem horários disponíveis neste dia para este profissional. Tente outra data."
            : undefined
        }
      >
        {(id) => (
          <Select
            value={start}
            onValueChange={(value) => set({ start: value })}
            disabled={!professional || !procedure || starts.length === 0}
            required
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder={professional && procedure ? "Horários disponíveis" : "Escolha procedimento e profissional"} />
            </SelectTrigger>
            <SelectContent>
              {starts.map((time) => (
                <SelectItem key={time} value={time}>
                  {time}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      {usablePackage && (
        <Field
          label={`Usar sessão do pacote “${usablePackage.packageName}”`}
          hint={`Restam ${usablePackage.total - usablePackage.used} de ${usablePackage.total} sessões. O pagamento já foi feito na venda do pacote.`}
        >
          {(id) => <Switch id={id} checked={usePackage} onCheckedChange={setUsePackage} />}
        </Field>
      )}

      <Field
        label="Sinal de reserva (opcional)"
        hint={
          noShows > 0
            ? `Cliente com ${noShows} falta(s) no histórico: sinal sugerido de ${depositPct}%. É descontado do pagamento no dia do procedimento.`
            : "Valor antecipado para reservar o horário. É descontado do pagamento no dia do procedimento."
        }
      >
        {(id) => (
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <MoneyInput key={depositKey} id={id} value={deposit} onChange={setDeposit} />
            </div>
            {suggestedDeposit > 0 && suggestedDeposit !== deposit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDeposit(suggestedDeposit);
                  setDepositKey((value) => value + 1);
                }}
              >
                Usar {depositPct}% ({formatMoney(suggestedDeposit)})
              </Button>
            )}
          </div>
        )}
      </Field>

      <Field label="Observações (opcional)">
        {(id) => <Textarea id={id} rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />}
      </Field>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Agendar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
