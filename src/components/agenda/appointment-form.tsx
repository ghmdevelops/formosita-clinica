"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { StartTimeField } from "@/components/agenda/start-time-field";
import { UsageEditor } from "@/components/agenda/usage-editor";
import { DuplicateWarning, useDuplicateMatches } from "@/components/clients/duplicate-warning";
import { SearchSelect } from "@/components/search-select";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, MoneyInput, PhoneInput, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useClients, useDayAppointments, useMembers, useProcedures, useProducts, useTimeOff } from "@/hooks/use-clinic";
import { resourceBusy, seriesDates, timeOffRanges } from "@/lib/agenda-rules";
import { useList } from "@/hooks/use-realtime";
import { createAppointment, createClient } from "@/lib/actions";
import { returnPlan } from "@/lib/returns";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, formatPhone, todayISO } from "@/lib/format";
import { availableStarts, availableStartsFine, busyRanges, mergeRanges } from "@/lib/schedule";
import { initialUsage, overStandardItems, usageDiffers, usageProblem, usedFromDraft, type UsageDraft } from "@/lib/stock-control";
import { samePhone } from "@/lib/sms";
import { Switch } from "@/components/ui/switch";
import type { Appointment, ClientPackage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatQty } from "@/lib/units";

const NEW_CLIENT = "__novo__";

export interface AppointmentDraft {
  date: string;
  start?: string;
  professionalId?: string;
  procedureId?: string;
  notes?: string;
  /** Pedido da pagina publica que esta sendo transformado em agendamento (dados do cliente ja preenchidos). */
  request?: { id: string; name: string; phone: string; clientUid?: string; depositAmount?: number; source?: string };
  /** Cliente ja escolhido (ex.: vindo de um orcamento aprovado). Sem `id`, abre o cadastro de cliente novo ja preenchido. */
  client?: { id?: string; name: string; phone?: string };
  /** Sinal sugerido (centavos). */
  deposit?: number;
  /** Orcamento aprovado que esta sendo agendado: o item (e o orcamento, se for o ultimo) e marcado como agendado. */
  quote?: { token: string; procedureId: string; last: boolean };
  /** Retorno (returns/{id}) que esta sendo marcado: cliente e procedimento ficam fixos, sem cobranca, sinal nem serie. */
  returnId?: string;
}

export function AppointmentForm({ draft, onDone }: { draft: AppointmentDraft; onDone: () => void }) {
  const session = useSession();
  const { request } = draft;
  const { clients } = useClients();
  const { procedures } = useProcedures();
  const { products } = useProducts();
  const { professionals, adminIds } = useMembers();
  const [form, setForm] = useState({
    clientId: draft.client?.id ?? (draft.client ? NEW_CLIENT : ""),
    newName: request?.name ?? draft.client?.name ?? "",
    newPhone: request?.phone ?? draft.client?.phone ?? "",
    newBirth: "",
    procedureId: draft.procedureId ?? "",
    professionalId: draft.professionalId ?? "",
    date: draft.date,
    start: draft.start ?? "",
    notes: draft.notes ?? "",
    otherPerson: false,
  });
  const duplicates = useDuplicateMatches(form.newName, form.newPhone);
  const [deposit, setDeposit] = useState(request?.depositAmount ?? draft.deposit ?? 0);
  const [depositKey, setDepositKey] = useState(0);
  const [usePackage, setUsePackage] = useState(false);
  const [repeat, setRepeat] = useState({ every: 0, count: 4 });
  // Consumo de produtos diferente do padrao, combinado ja ao agendar (o rascunho vale so para o procedimento escolhido).
  const [customUsage, setCustomUsage] = useState(false);
  const [usagePlan, setUsagePlan] = useState<{ procedureId: string; draft: UsageDraft } | null>(null);
  const [now] = useState(Date.now);
  const [pending, setPending] = useState(false);
  const { appointments } = useDayAppointments(form.date || null);
  const { timeOff } = useTimeOff();

  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const procedure = procedures.find((item) => item.id === form.procedureId);
  const professional = professionals.find((item) => item.id === form.professionalId);
  const isReturn = !!draft.returnId;
  // Retorno previsto pela regra do procedimento (aparece em Retornos depois que o atendimento e concluido).
  const plan = procedure && !isReturn && form.date ? returnPlan(procedure, form.date) : null;
  // Materiais que este procedimento consome: avisa na hora de agendar se o estoque nao da conta.
  const uses = Object.entries(isReturn ? {} : (procedure?.materials ?? {})).flatMap(([productId, quantity]) => {
    const product = products.find((item) => item.id === productId);
    return product ? [{ product, quantity }] : [];
  });
  const standard = isReturn ? {} : (procedure?.materials ?? {});
  const usage = usagePlan && usagePlan.procedureId === procedure?.id ? usagePlan.draft : initialUsage(standard);
  const usedNow = usedFromDraft(usage);
  const productName = (productId: string) => products.find((item) => item.id === productId)?.name ?? "produto";
  const usageIssue = customUsage && procedure ? usageProblem(usage, standard, session.isAdmin, productName) : null;
  const overItems = customUsage ? overStandardItems(standard, usedNow) : [];
  const planChanged = customUsage && usageDiffers(standard, usedNow);
  const overSummary = overItems
    .map((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      return `${product?.name ?? "produto"}: ${formatQty(item.quantity, product?.unit ?? "")} (padrão ${String(item.expected).replace(".", ",")})`.replace(" )", ")");
    })
    .join("; ");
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

  const busy = professional
    ? mergeRanges([
        ...busyRanges(appointments, professional.id),
        ...timeOffRanges(timeOff, professional.id, form.date),
        ...resourceBusy(appointments, procedure?.resourceIds),
      ])
    : [];
  const blocks = professional ? timeOffRanges(timeOff, professional.id, form.date) : [];
  const availability = professional && procedure ? { open: session.clinic.openTime, close: session.clinic.closeTime, durationMin: procedure.durationMin, busy } : null;
  const starts = availability ? availableStarts({ ...availability, slotMinutes: session.clinic.slotMinutes }) : [];
  // "Outro horario": qualquer um de 15 em 15 minutos que esteja livre (alem dos da grade).
  const fineStarts = availability ? availableStartsFine(availability) : [];
  // Se o horario escolhido deixou de caber (mudou a duracao ou alguem reservou), o campo volta a ficar vazio.
  const start = fineStarts.includes(form.start) ? form.start : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!procedure || !professional || !start) {
      toast.error("Escolha procedimento, profissional e horário.");
      return;
    }
    if (usageIssue) {
      toast.error(usageIssue);
      return;
    }
    if (clientId === NEW_CLIENT && duplicates.strong && !form.otherPerson) {
      toast.error("Já existe uma ficha com este telefone. Use a ficha existente ou marque “É outra pessoa”.");
      return;
    }
    setPending(true);
    try {
      const client =
        clientId === NEW_CLIENT
          ? await createClient(session, form.newName.trim(), form.newPhone.trim(), request?.clientUid, { birthDate: form.newBirth, source: request?.source })
          : clients.find((item) => item.id === clientId);
      if (!client) throw new Error("Selecione o cliente.");
      const firstId = await createAppointment(session, {
        date: form.date,
        start,
        client,
        procedure,
        professional,
        notes: form.notes.trim(),
        deposit: !isReturn && deposit > 0 && !(usePackage && usablePackage) ? deposit : undefined,
        packageId: !isReturn && usePackage && usablePackage ? usablePackage.id : undefined,
        requestId: request?.id,
        requestClientUid: request?.clientUid,
        quote: draft.quote,
        returnId: draft.returnId,
        ...(planChanged
          ? {
              plannedUsage: usedNow,
              plannedNotes: Object.fromEntries(Object.keys(usedNow).map((productId) => [productId, usage.justifications[productId] ?? ""])),
              plannedOverSummary: overSummary,
              adminIds,
            }
          : {}),
      });
      if (repeat.every > 0 && !isReturn) {
        // Sessoes seguintes: mesmo horario e profissional. O que estiver ocupado ou bloqueado e pulado e informado.
        const skipped: string[] = [];
        let created = 1;
        for (const date of seriesDates(form.date, repeat.every, repeat.count)) {
          try {
            await createAppointment(session, { date, start, client, procedure, professional, notes: form.notes.trim(), seriesId: firstId });
            created++;
          } catch {
            skipped.push(date.split("-").reverse().slice(0, 2).join("/"));
          }
        }
        if (skipped.length) toast.warning(`Série: ${created} de ${repeat.count} sessões agendadas. Ocupado/bloqueado em ${skipped.join(", ")}: agende esses dias manualmente.`, { duration: 10000 });
        else toast.success(`Série agendada: ${created} sessões de ${procedure.name} às ${start}.`);
      } else toast.success(isReturn ? `Retorno agendado: ${procedure.name} às ${start}. Sem cobrança.` : `Agendado: ${procedure.name} às ${start}`);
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
          <SearchSelect
            id={id}
            value={clientId}
            onChange={(value) => set({ clientId: value })}
            disabled={isReturn}
            placeholder="Buscar cliente por nome ou telefone"
            searchPlaceholder="Digite o nome ou o telefone"
            emptyText="Nenhum cliente encontrado. Use “+ Novo cliente”."
            pinned={[{ value: NEW_CLIENT, label: "+ Novo cliente" }]}
            options={clients.map((client) => ({ value: client.id, label: client.name, hint: formatPhone(client.phone) }))}
          />
        )}
      </Field>
      {clientId === NEW_CLIENT && (
        <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
          <Field label="Nome">
            {(id) => <Input id={id} required value={form.newName} onChange={(e) => set({ newName: e.target.value })} />}
          </Field>
          <Field label="Telefone / WhatsApp">
            {(id) => (
              <PhoneInput id={id} required value={form.newPhone} onChange={(e) => set({ newPhone: e.target.value })} />
            )}
          </Field>
          <Field label="Data de nascimento">
            {(id) => (
              <Input id={id} type="date" required max={todayISO()} value={form.newBirth} onChange={(e) => set({ newBirth: e.target.value })} />
            )}
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <DuplicateWarning matches={duplicates.matches} onUse={(existing) => set({ clientId: existing.id })} />
            {duplicates.strong && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={form.otherPerson} onCheckedChange={(value) => set({ otherPerson: value === true })} />É outra pessoa (cadastrar mesmo assim)
              </label>
            )}
          </div>
        </div>
      )}

      <Field label="Procedimento">
        {(id) => (
          <Select
            value={form.procedureId}
            onValueChange={(procedureId) => {
              set({ procedureId });
              setCustomUsage(false);
            }}
            required
            disabled={isReturn}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Selecione o procedimento" />
            </SelectTrigger>
            <SelectContent className="max-w-(--radix-select-content-available-width)">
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

      {plan && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs">
          Este procedimento pede <strong>retorno</strong>: a partir de {plan.dueDate.split("-").reverse().join("/")}, prazo limite até {plan.limitDate.split("-").reverse().join("/")}. Depois que o atendimento for concluído, ele entra em Retornos.
        </p>
      )}
      {isReturn && <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs">Retorno do procedimento: não há cobrança, sinal nem baixa de estoque.</p>}

      {uses.length > 0 && (
        <div
          className={cn(
            "grid gap-1.5 rounded-lg border p-3 text-sm",
            lacking.length > 0 ? "border-destructive/40 bg-destructive/10" : tight.length > 0 ? "border-warning/40 bg-warning/10" : "bg-muted/40",
          )}
        >
          <p className="flex items-center gap-1.5 font-medium">
            {(lacking.length > 0 || tight.length > 0) && <AlertTriangle className="size-4" />}
            Materiais previstos para este procedimento (consumo padrão)
          </p>
          <ul className="grid gap-0.5">
            {uses.map(({ product, quantity }) => (
              <li key={product.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {formatQty(quantity, product.unit)} · {product.name}
                </span>
                <span className={cn("shrink-0 text-xs text-muted-foreground", product.quantity < quantity && "font-medium text-destructive")}>
                  saldo: {product.quantity}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Ao concluir o atendimento esses produtos saem do estoque. Usar mais do que o previsto exige explicação e fica para a gestão conferir.</p>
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
      {procedure && !isReturn && uses.length === 0 && (
        <p className="text-xs text-muted-foreground">Este procedimento ainda não tem consumo padrão: nada sai do estoque ao concluir. A gestão define em Estoque → Consumo padrão.</p>
      )}
      {procedure && !isReturn && (
        <div className="grid gap-2 rounded-lg border p-3">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={customUsage} onCheckedChange={(value) => setCustomUsage(value === true)} />
            <span>
              <strong>Vou usar mais (ou outros produtos) do que o padrão.</strong> Ajuste as quantidades (ml, unidades...) logo abaixo. O que passar do padrão precisa de explicação e o administrador é avisado ao salvar o agendamento.
            </span>
          </label>
          {customUsage && <UsageEditor planning standard={standard} products={products} draft={usage} onChange={(draft) => setUsagePlan({ procedureId: procedure.id, draft })} isManager={session.isAdmin} />}
          {customUsage && overItems.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs font-medium">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{session.canRelease ? `Acima do padrão: ${overSummary}.` : `O administrador será avisado: ${overSummary}.`}</span>
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Profissional">
          {(id) => (
            <SearchSelect
              id={id}
              value={form.professionalId}
              onChange={(professionalId) => set({ professionalId })}
              placeholder="Selecione"
              searchPlaceholder="Buscar profissional"
              options={professionals.map((member) => ({ value: member.id, label: member.name, hint: member.jobTitle }))}
            />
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
          {blocks.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Bloqueios: {blocks.map((item) => (item.start === "00:00" ? `${item.label} (dia inteiro)` : `${item.label} ${item.start}–${item.end}`)).join(" · ")}
            </p>
          )}
          {(procedure?.resourceIds?.length ?? 0) > 0 && (
            <p className="text-xs text-muted-foreground">Este procedimento usa sala/equipamento: horários em que eles já estão em uso também ficam de fora.</p>
          )}
        </div>
      )}

      <Field
        label="Horário"
        hint={
          professional && procedure && fineStarts.length === 0
            ? "Sem horários disponíveis neste dia para este profissional. Tente outra data."
            : undefined
        }
      >
        {(id) => (
          <StartTimeField
            id={id}
            value={form.start}
            onChange={(time) => set({ start: time })}
            gridStarts={starts}
            fineStarts={fineStarts}
            disabled={!professional || !procedure || fineStarts.length === 0}
            placeholder={professional && procedure ? "Horários disponíveis" : "Escolha procedimento e profissional"}
          />
        )}
      </Field>

      {!isReturn && usablePackage && (
        <Field
          label={`Usar sessão do pacote “${usablePackage.packageName}”`}
          hint={`Restam ${usablePackage.total - usablePackage.used} de ${usablePackage.total} sessões. O pagamento já foi feito na venda do pacote.`}
        >
          {(id) => <Switch id={id} checked={usePackage} onCheckedChange={setUsePackage} />}
        </Field>
      )}

      {!isReturn && (
      <Field
        label="Sinal de reserva (opcional)"
        hint={
          noShows > 0
            ? `Cliente com ${noShows} falta(s) no histórico: sinal sugerido de ${depositPct}%. É descontado do pagamento no dia do procedimento.`
            : "Valor antecipado para reservar o horário. É descontado do pagamento no dia do procedimento."
        }
      >
        {(id) => (
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-32 flex-1">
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
      )}

      <Field label="Observações (opcional)">
        {(id) => <Textarea id={id} rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />}
      </Field>

      {!isReturn && (
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
        <Field label="Repetir (sessões em série)" hint="Mesmo horário e profissional. Sinal, pacote e consumo diferente do padrão valem só para a primeira.">
          {(id) => (
            <Select value={String(repeat.every)} onValueChange={(value) => setRepeat((prev) => ({ ...prev, every: Number(value) }))}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Não repetir</SelectItem>
                <SelectItem value="1">Toda semana</SelectItem>
                <SelectItem value="2">A cada 2 semanas</SelectItem>
                <SelectItem value="3">A cada 3 semanas</SelectItem>
                <SelectItem value="4">A cada 4 semanas</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
        {repeat.every > 0 && (
          <Field label="Total de sessões" hint={`Até ${seriesDates(form.date, repeat.every, repeat.count).at(-1)?.split("-").reverse().join("/") ?? "—"}.`}>
            {(id) => (
              <Select value={String(repeat.count)} onValueChange={(value) => setRepeat((prev) => ({ ...prev, count: Number(value) }))}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 11 }, (_, i) => i + 2).map((count) => (
                    <SelectItem key={count} value={String(count)}>
                      {count} sessões
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        )}
      </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Agendar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
