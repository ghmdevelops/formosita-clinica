"use client";

import { CalendarPlus, Copy, FileText, MessageCircle, Plus, RefreshCw, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AppointmentForm, type AppointmentDraft } from "@/components/agenda/appointment-form";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { SearchSelect } from "@/components/search-select";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, PhoneInput, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useClients, useProcedures } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { cancelQuote, createQuote, renewQuote } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney, formatPhone, todayISO } from "@/lib/format";
import { quoteMessage, quoteUrl } from "@/lib/sms";
import { appOrigin, whatsappLinkTo } from "@/lib/sms-client";
import type { Quote, QuoteItem, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const OTHER = "__outro__";
type Filter = "todos" | "aguardando" | "aprovados" | "agendados" | "encerrados";
const FILTERS: [Filter, string][] = [
  ["todos", "Todos"],
  ["aguardando", "Aguardando resposta"],
  ["aprovados", "Aprovados"],
  ["agendados", "Agendados"],
  ["encerrados", "Recusados e vencidos"],
];

type Shown = "aguardando" | "aprovado" | "agendado" | "recusado" | "vencido" | "cancelado";
const SHOWN_LABEL: Record<Shown, string> = { aguardando: "Aguardando resposta", aprovado: "Aprovado", agendado: "Agendado", recusado: "Recusado", vencido: "Vencido", cancelado: "Cancelado" };
const SHOWN_STYLE: Record<Shown, string> = {
  aguardando: "border-border bg-muted",
  aprovado: "border-success/40 bg-success/15",
  agendado: "border-chart-5/40 bg-chart-5/15",
  recusado: "border-destructive/40 bg-destructive/10",
  vencido: "border-warning/40 bg-warning/15",
  cancelado: "border-border bg-muted text-muted-foreground",
};
const shownStatus = (quote: Quote, now: number): Shown => (quote.status === "enviado" ? (quote.validUntil < now ? "vencido" : "aguardando") : quote.status);

function QuoteForm({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const { clients } = useClients();
  const { procedures } = useProcedures();
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [items, setItems] = useState<QuoteItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [askDeposit, setAskDeposit] = useState(!!session.clinic.depositPct);
  const [deposit, setDeposit] = useState<number | null>(null);
  const [validDays, setValidDays] = useState("7");
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<{ link: string; phone?: string; name: string; total: number; validUntil: number } | null>(null);

  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const total = Math.max(subtotal - discount, 0);
  const suggested = Math.round((total * (session.clinic.depositPct || 30)) / 100);
  const depositValue = askDeposit ? (deposit ?? suggested) : 0;
  const client = clients.find((item) => item.id === clientId);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const clientName = client?.name ?? name;
      const clientPhone = client?.phone ?? phone;
      const days = Number(validDays);
      const token = await createQuote(session, { client, clientName, phone: clientPhone, items, discount, depositAmount: depositValue, validDays: days, notes });
      setCreated({
        link: quoteUrl(appOrigin(), session.clinicId, token),
        phone: clientPhone,
        name: clientName,
        total,
        validUntil: Date.now() + days * 86_400_000,
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  if (created) {
    const text = quoteMessage(session.clinic.name, created.name, created.total, created.validUntil, created.link);
    return (
      <div className="grid gap-4">
        <p className="text-sm">Orçamento criado. Envie o link para {created.name.split(" ")[0]} aprovar:</p>
        <code className="rounded bg-muted px-2 py-1.5 text-xs break-all">{created.link}</code>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              navigator.clipboard.writeText(created.link).then(
                () => toast.success("Link copiado."),
                () => toast.error("Não foi possível copiar."),
              )
            }
          >
            <Copy /> Copiar link
          </Button>
          {created.phone && (
            <Button asChild>
              <a href={whatsappLinkTo(created.phone, text)} target="_blank" rel="noreferrer">
                <MessageCircle /> Enviar no WhatsApp
              </a>
            </Button>
          )}
          <Button variant="ghost" onClick={onDone}>
            Concluir
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Cliente">
        {(id) => (
          <SearchSelect
            id={id}
            value={clientId}
            onChange={setClientId}
            placeholder="Buscar cliente por nome ou telefone"
            searchPlaceholder="Digite o nome ou o telefone"
            pinned={[{ value: OTHER, label: "Outra pessoa (ainda sem cadastro)" }]}
            options={clients.map((item) => ({ value: item.id, label: item.name, hint: formatPhone(item.phone) }))}
          />
        )}
      </Field>
      {clientId === OTHER && (
        <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
          <Field label="Nome">{(id) => <Input id={id} required value={name} onChange={(event) => setName(event.target.value)} />}</Field>
          <Field label="WhatsApp">{(id) => <PhoneInput id={id} value={phone} onChange={(event) => setPhone(event.target.value)} />}</Field>
        </div>
      )}

      <div className="grid gap-2">
        <p className="text-sm font-medium">Procedimentos</p>
        <SearchSelect
          value=""
          onChange={(value) => {
            const procedure = procedures.find((item) => item.id === value);
            if (procedure) setItems((prev) => [...prev, { procedureId: procedure.id, name: procedure.name, durationMin: procedure.durationMin, price: procedure.price }]);
          }}
          placeholder="Adicionar procedimento"
          searchPlaceholder="Buscar procedimento"
          options={procedures.filter((item) => !items.some((chosen) => chosen.procedureId === item.id)).map((item) => ({ value: item.id, label: item.name, hint: formatMoney(item.price) }))}
        />
        {items.length > 0 && (
          <ul className="grid gap-1.5">
            {items.map((item, index) => (
              <li key={item.procedureId} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
                <span className="min-w-full flex-1 truncate sm:min-w-0">{item.name}</span>
                <div className="w-32">
                  <label className="sr-only" htmlFor={`price-${item.procedureId}`}>
                    Valor de {item.name}
                  </label>
                  <MoneyInput
                    id={`price-${item.procedureId}`}
                    value={item.price}
                    onChange={(price) => setItems((prev) => prev.map((entry, position) => (position === index ? { ...entry, price } : entry)))}
                  />
                </div>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remover ${item.name}`} onClick={() => setItems((prev) => prev.filter((_, position) => position !== index))}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Desconto (opcional)">{(id) => <MoneyInput id={id} value={discount} onChange={setDiscount} />}</Field>
        <Field label="Validade">
          {(id) => (
            <Select value={validDays} onValueChange={setValidDays}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["3", "7", "15", "30"].map((days) => (
                  <SelectItem key={days} value={days}>
                    {days} dias
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMoney(subtotal)}</span>
        </div>
        <div className="flex justify-between font-semibold">
          <span>Total do orçamento</span>
          <span className="tabular-nums">{formatMoney(total)}</span>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={askDeposit} onChange={(event) => setAskDeposit(event.target.checked)} /> Pedir sinal para reservar o horário
        </label>
        {askDeposit && (
          <Field label="Valor do sinal" hint={`Sugestão: ${session.clinic.depositPct || 30}% do total. É descontado do pagamento no dia.`}>
            {(id) => <MoneyInput id={id} value={depositValue} onChange={setDeposit} />}
          </Field>
        )}
      </div>
      <Field label="Observações para o cliente (opcional)">{(id) => <Textarea id={id} rows={2} maxLength={300} value={notes} onChange={(event) => setNotes(event.target.value)} />}</Field>
      <DialogFooter>
        <Button type="submit" disabled={pending || items.length === 0 || !clientId}>
          {pending && <Spinner />} Criar orçamento
        </Button>
      </DialogFooter>
    </form>
  );
}

function QuoteCard({ quote, now, onSchedule }: { quote: WithId<Quote>; now: number; onSchedule: (draft: AppointmentDraft) => void }) {
  const session = useSession();
  const status = shownStatus(quote, now);
  const scheduled = quote.scheduled ?? {};
  const pendingItems = quote.items.filter((item) => !scheduled[item.procedureId]);
  const link = quoteUrl(appOrigin(), session.clinicId, quote.id);
  const act = (action: Promise<unknown>, message: string) => action.then(() => toast.success(message), (error) => toast.error(errorMessage(error)));

  return (
    <li className="grid gap-2 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-full flex-1 font-medium sm:min-w-0">
          {quote.clientName}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {quote.phone ? `${formatPhone(quote.phone)} · ` : ""}
            criado por {quote.createdByName ?? "—"} em {formatDate(new Date(quote.createdAt).toISOString().slice(0, 10))}
          </span>
        </p>
        <Badge variant="outline" className={cn(SHOWN_STYLE[status])}>
          {SHOWN_LABEL[status]}
        </Badge>
        <span className="ml-auto font-semibold tabular-nums">{formatMoney(quote.total)}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {quote.items.map((item) => item.name).join(", ")}
        {quote.depositAmount ? ` · sinal ${formatMoney(quote.depositAmount)}` : ""}
        {status === "aguardando" || status === "vencido" ? ` · válido até ${formatDate(new Date(quote.validUntil).toISOString().slice(0, 10))}` : ""}
      </p>

      {status === "aprovado" && (
        <div className="grid gap-1.5 rounded-lg bg-success/10 p-2.5">
          <p className="text-sm font-medium">Aprovado pelo cliente. Agende cada procedimento:</p>
          <div className="flex flex-wrap gap-2">
            {quote.items.map((item) => (
              <Button
                key={item.procedureId}
                size="sm"
                variant={scheduled[item.procedureId] ? "ghost" : "default"}
                className="h-auto min-h-7 max-w-full py-1 text-left whitespace-normal [overflow-wrap:anywhere]"
                disabled={!!scheduled[item.procedureId]}
                onClick={() =>
                  onSchedule({
                    date: todayISO(),
                    procedureId: item.procedureId,
                    client: { id: quote.clientId, name: quote.clientName, phone: quote.phone },
                    deposit: Object.keys(scheduled).length === 0 ? quote.depositAmount : undefined,
                    quote: { token: quote.id, procedureId: item.procedureId, last: pendingItems.length === 1 },
                  })
                }
              >
                <CalendarPlus /> {scheduled[item.procedureId] ? `${item.name} (agendado)` : `Agendar ${item.name}`}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(status === "aguardando" || status === "vencido") && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(link).then(
                  () => toast.success("Link copiado."),
                  () => toast.error("Não foi possível copiar."),
                )
              }
            >
              <Copy /> Copiar link
            </Button>
            {quote.phone && (
              <Button size="sm" variant="outline" asChild>
                <a href={whatsappLinkTo(quote.phone, quoteMessage(quote.clinicName, quote.clientName, quote.total, quote.validUntil, link))} target="_blank" rel="noreferrer">
                  <MessageCircle /> WhatsApp
                </a>
              </Button>
            )}
          </>
        )}
        {(status === "vencido" || status === "recusado") && (
          <Button size="sm" variant="outline" onClick={() => act(renewQuote(session, quote.id, 7), "Orçamento renovado por 7 dias.")}>
            <RefreshCw /> Renovar por 7 dias
          </Button>
        )}
        {(status === "aguardando" || status === "vencido" || status === "aprovado") && (
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="ghost">
                <XCircle /> Cancelar
              </Button>
            }
            title="Cancelar este orçamento?"
            description="O link deixa de funcionar para o cliente. Agendamentos já feitos não são alterados."
            confirmLabel="Cancelar orçamento"
            destructive
            onConfirm={() => void act(cancelQuote(session, quote.id, quote.clientName), "Orçamento cancelado.")}
          />
        )}
      </div>
    </li>
  );
}

export default function QuotesPage() {
  const { base } = useSession();
  const quotes = useList<Quote>(`${base}/quotes`, { limitToLast: 200 });
  const [filter, setFilter] = useState<Filter>("todos");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<AppointmentDraft | null>(null);
  const [now] = useState(Date.now);

  const rows = [...quotes.data].sort((a, b) => b.createdAt - a.createdAt);
  const visible = rows.filter((quote) => {
    const status = shownStatus(quote, now);
    return (
      filter === "todos" ||
      (filter === "aguardando" && status === "aguardando") ||
      (filter === "aprovados" && status === "aprovado") ||
      (filter === "agendados" && status === "agendado") ||
      (filter === "encerrados" && (status === "recusado" || status === "vencido" || status === "cancelado"))
    );
  });
  const approved = rows.filter((quote) => quote.status === "aprovado").length;

  return (
    <>
      <PageHeader title="Orçamentos" description="Proposta com validade. O cliente aprova pelo link e você agenda com o sinal.">
        <Hint>
          Monte o orçamento com os procedimentos e o valor combinado, defina a validade e envie o link pelo WhatsApp. O cliente vê os itens, aprova (ou recusa) em 1 toque e, se
          houver sinal, já vê o Pix. Aprovado, aparece aqui em verde para você agendar cada procedimento com o sinal já preenchido.
        </Hint>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Novo orçamento
        </Button>
      </PageHeader>

      {approved > 0 && (
        <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm">
          <strong>{approved}</strong> orçamento(s) aprovado(s) esperando agendamento.
        </p>
      )}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar orçamentos">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            onClick={() => setFilter(value)}
            className={cn("rounded-full border px-3 py-1 text-sm", filter === value ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {quotes.loading ? (
        <LoadingBlock />
      ) : visible.length === 0 ? (
        <EmptyState icon={FileText} title="Nenhum orçamento aqui" description="Crie um orçamento e envie o link ao cliente.">
          <Button onClick={() => setCreating(true)}>
            <Plus /> Novo orçamento
          </Button>
        </EmptyState>
      ) : (
        <ul className="grid gap-2">
          {visible.map((quote) => (
            <QuoteCard key={quote.id} quote={quote} now={now} onSchedule={setDraft} />
          ))}
        </ul>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo orçamento</DialogTitle>
            <DialogDescription>Escolha o cliente e os procedimentos. O cliente aprova pelo link.</DialogDescription>
          </DialogHeader>
          {creating && <QuoteForm onDone={() => setCreating(false)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Agendar orçamento aprovado</DialogTitle>
            <DialogDescription>Escolha o profissional, o dia e o horário. O sinal combinado já vem preenchido.</DialogDescription>
          </DialogHeader>
          {draft && <AppointmentForm draft={draft} onDone={() => setDraft(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
