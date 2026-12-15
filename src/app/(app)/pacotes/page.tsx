"use client";

import { Package2, Pencil, Plus, Ticket } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ChoiceOrText } from "@/components/choice-or-text";
import { CardInstallments } from "@/components/payments/card-installments";
import { ReceiptPicker } from "@/components/payments/receipt-picker";
import { SearchSelect } from "@/components/search-select";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClients, useProcedures } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { removeItem, saveItem, sellPackage } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { installmentsError, type Installments } from "@/lib/finance";
import { formatDate, formatMoney, formatPhone } from "@/lib/format";
import { PAYMENT_LABEL, type ClientPackage, type PaymentMethod, type ServicePackage, type WithId } from "@/lib/types";

const SESSION_CHOICES = [3, 5, 6, 8, 10, 12];
const DISCOUNT_CHOICES = [0, 5, 10, 15, 20];
const VALIDITY_OPTIONS = [
  { value: "90", label: "3 meses (90 dias)" },
  { value: "180", label: "6 meses (180 dias)" },
  { value: "365", label: "1 ano (365 dias)" },
];

function PackageForm({ item, onDone }: { item: WithId<ServicePackage> | null; onDone: () => void }) {
  const { base } = useSession();
  const { procedures } = useProcedures();
  const [form, setForm] = useState({
    name: item?.name ?? "",
    procedureId: item?.procedureId ?? "",
    sessions: String(item?.sessions ?? 5),
    price: item?.price ?? 0,
    validityDays: String(item?.validityDays ?? 180),
    active: item?.active ?? true,
  });
  // Pacote novo: o nome acompanha o procedimento e as sessoes ate a pessoa escrever o proprio.
  const [autoName, setAutoName] = useState(!item);
  // Desconto escolhido nos botoes (null = valor digitado a mao). O valor e refeito quando mudam o procedimento ou as sessoes.
  const [discount, setDiscount] = useState<number | null>(item ? null : 0);
  // Muda quando o valor e calculado pelo sistema, para o campo mostrar o novo valor.
  const [priceKey, setPriceKey] = useState(0);
  const [pending, setPending] = useState(false);

  const procedure = procedures.find((entry) => entry.id === form.procedureId);
  const sessions = Math.round(Number(form.sessions)) || 0;
  const full = procedure ? procedure.price * sessions : 0;
  const perSession = sessions > 0 ? Math.round(form.price / sessions) : 0;
  const saving = full - form.price;

  /** Aplica a mudanca e, se o valor segue um desconto dos botoes, refaz o valor e o nome sugerido. */
  function change(patch: Partial<typeof form>, nextDiscount: number | null = discount) {
    const next = { ...form, ...patch };
    const chosen = procedures.find((entry) => entry.id === next.procedureId);
    const count = Math.round(Number(next.sessions)) || 0;
    if (chosen && count > 0 && nextDiscount !== null && !("price" in patch)) {
      next.price = Math.round((chosen.price * count * (100 - nextDiscount)) / 100);
      setPriceKey((key) => key + 1);
    }
    if (autoName && chosen && count > 0 && !("name" in patch)) next.name = `${chosen.name} (${count} sessões)`;
    setDiscount(nextDiscount);
    setForm(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!procedure) return void toast.error("Escolha o procedimento do pacote.");
    if (!(sessions >= 2 && sessions <= 200)) return void toast.error("O pacote precisa ter de 2 a 200 sessões.");
    if (form.name.trim().length < 2) return void toast.error("Dê um nome ao pacote.");
    setPending(true);
    try {
      const data: ServicePackage = {
        name: form.name.trim(),
        procedureId: procedure.id,
        procedureName: procedure.name,
        sessions,
        price: form.price,
        validityDays: Math.max(1, Math.round(Number(form.validityDays)) || 180),
        active: form.active,
      };
      await saveItem<ServicePackage>(`${base}/packages`, item?.id ?? null, data);
      toast.success("Pacote salvo.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Field label="Procedimento" hint="As sessões do pacote são deste procedimento.">
        {(id) => (
          <Select value={form.procedureId} onValueChange={(procedureId) => change({ procedureId })}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Escolha o procedimento" />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {procedures.filter((entry) => entry.active || entry.id === form.procedureId).map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.name} · {formatMoney(entry.price)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      <Field label="Quantas sessões">
        {(id) => (
          <div className="flex flex-wrap items-center gap-1.5">
            {SESSION_CHOICES.map((count) => (
              <Button key={count} type="button" size="sm" variant={sessions === count ? "default" : "outline"} aria-pressed={sessions === count} onClick={() => change({ sessions: String(count) })}>
                {count}
              </Button>
            ))}
            <Input id={id} inputMode="numeric" className="w-20" aria-label="Outra quantidade de sessões" value={form.sessions} onChange={(e) => change({ sessions: e.target.value })} />
          </div>
        )}
      </Field>

      <fieldset className="grid gap-3 rounded-xl border p-3.5">
        <legend className="px-1.5 text-sm font-medium">Valor</legend>
        {procedure && sessions > 0 && (
          <p className="text-sm text-muted-foreground">
            Avulso: {sessions} × {formatMoney(procedure.price)} = <strong className="text-foreground">{formatMoney(full)}</strong>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm">Desconto:</span>
          {DISCOUNT_CHOICES.map((pct) => (
            <Button key={pct} type="button" size="sm" variant={discount === pct ? "default" : "outline"} aria-pressed={discount === pct} disabled={full === 0} onClick={() => change({}, pct)}>
              {pct === 0 ? "sem desconto" : `${pct}%`}
            </Button>
          ))}
        </div>
        <Field label="Valor do pacote" hint="Você também pode digitar o valor que quiser.">
          {(id) => <MoneyInput key={priceKey} id={id} value={form.price} onChange={(price) => change({ price }, null)} />}
        </Field>
        {form.price > 0 && sessions > 0 && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs">
            Sai por <strong>{formatMoney(perSession)}</strong> por sessão.
            {full > 0 && saving > 0 && ` O cliente economiza ${formatMoney(saving)} (${Math.round((saving / full) * 100)}%) em relação ao avulso.`}
            {full > 0 && saving < 0 && " Atenção: está mais caro do que pagar as sessões avulsas."}
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Validade" hint="Prazo para usar as sessões, contado da venda.">
          {(id) => (
            <ChoiceOrText id={id} value={form.validityDays} onChange={(validityDays) => change({ validityDays: validityDays.replace(/\D/g, "") })} options={VALIDITY_OPTIONS} otherLabel="Outro prazo (digitar os dias)" inputPlaceholder="Dias" maxLength={4} />
          )}
        </Field>
        <Field label="Nome do pacote" hint="Aparece na venda e no recibo.">
          {(id) => (
            <Input
              id={id}
              required
              placeholder="Ex.: Limpeza de pele (5 sessões)"
              value={form.name}
              onChange={(e) => {
                setAutoName(false);
                change({ name: e.target.value });
              }}
            />
          )}
        </Field>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm">
        <span>
          <strong>À venda</strong>
          <span className="block text-xs text-muted-foreground">Desligado, o pacote some da venda. Os que já foram vendidos continuam valendo.</span>
        </span>
        <Switch checked={form.active} onCheckedChange={(active) => change({ active })} />
      </label>

      <DialogFooter>
        {item && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="destructive" className="sm:mr-auto">
                Excluir
              </Button>
            }
            title="Excluir pacote?"
            description="Os pacotes já vendidos continuam valendo; ele só deixa de ser oferecido."
            confirmLabel="Excluir"
            destructive
            onConfirm={() => removeItem(`${base}/packages/${item.id}`, item.name).then(onDone, (error) => toast.error(errorMessage(error)))}
          />
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Salvar pacote</SubmitButton>
      </DialogFooter>
    </form>
  );
}
function SellForm({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const { clients } = useClients();
  const packages = useList<ServicePackage>(`${session.base}/packages`);
  const [clientId, setClientId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [price, setPrice] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const [installments, setInstallments] = useState<Installments | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const pkg = packages.data.find((entry) => entry.id === packageId);
  const client = clients.find((entry) => entry.id === clientId);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!pkg || !client) return void toast.error("Escolha o cliente e o pacote.");
    if (price <= 0) return void toast.error("Informe o valor recebido.");
    const problem = method === "credito" ? installmentsError(price, installments) : null;
    if (problem) return void toast.error(problem);
    if (!receipt) return void toast.error("Tire a foto do recibo: ela é obrigatória e precisa estar nítida.");
    setPending(true);
    try {
      await sellPackage(session, { pkg, client, price, method, installments: method === "credito" ? installments : null, receipt });
      toast.success("Pacote vendido e lançado no financeiro.");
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
            onChange={setClientId}
            options={clients.map((entry) => ({ value: entry.id, label: entry.name, hint: formatPhone(entry.phone) }))}
            placeholder="Escolha o cliente"
            searchPlaceholder="Buscar por nome ou telefone"
            emptyText="Nenhum cliente encontrado."
          />
        )}
      </Field>
      <Field label="Pacote">
        {(id) => (
          <Select
            value={packageId}
            onValueChange={(value) => {
              setPackageId(value);
              setPrice(packages.data.find((entry) => entry.id === value)?.price ?? 0);
            }}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Escolha" />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {packages.data.filter((entry) => entry.active).map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.name} · {entry.sessions} sessões · {formatMoney(entry.price)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {pkg && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
          <strong>{pkg.sessions} sessões</strong> de {pkg.procedureName} · {formatMoney(Math.round(pkg.price / pkg.sessions))} por sessão · vale por {pkg.validityDays} dias a partir de hoje.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor recebido">{(id) => <MoneyInput key={packageId} id={id} value={price} onChange={setPrice} />}</Field>
        <Field label="Forma de pagamento">
          {(id) => (
            <Select
              value={method}
              onValueChange={(value) => {
                setMethod(value as PaymentMethod);
                if (value !== "credito") setInstallments(null);
              }}
            >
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
      </div>
      {method === "credito" && <CardInstallments amount={price} value={installments} onChange={setInstallments} />}
      <ReceiptPicker value={receipt} onChange={setReceipt} />
      <DialogFooter>
        <SubmitButton pending={pending}>Vender pacote</SubmitButton>
      </DialogFooter>
    </form>
  );
}

export default function PackagesPage() {
  const { base, isAdmin } = useSession();
  const templates = useList<ServicePackage>(`${base}/packages`);
  const sold = useList<ClientPackage>(`${base}/clientPackages`);
  const [editing, setEditing] = useState<WithId<ServicePackage> | "new" | null>(null);
  const [selling, setSelling] = useState(false);
  const [now] = useState(Date.now);

  const balances = [...sold.data].sort((a, b) => b.soldAt - a.soldAt);

  return (
    <>
      <PageHeader title="Pacotes e sessões" description="Venda pacotes de sessões e acompanhe o saldo de cada cliente. Ao agendar, é só usar uma sessão do pacote.">
        {isAdmin && (
          <Button variant="outline" onClick={() => setEditing("new")}>
            <Plus /> Novo pacote
          </Button>
        )}
        <Button onClick={() => setSelling(true)} disabled={templates.data.filter((item) => item.active).length === 0}>
          <Ticket /> Vender pacote
        </Button>
      </PageHeader>

      <Tabs defaultValue="vendidos">
        <TabsList>
          <TabsTrigger value="vendidos">Pacotes vendidos</TabsTrigger>
          <TabsTrigger value="modelos">Pacotes à venda</TabsTrigger>
        </TabsList>

        <TabsContent value="vendidos" className="grid gap-2">
          {sold.loading ? (
            <LoadingBlock />
          ) : balances.length === 0 ? (
            <EmptyState icon={Package2} title="Nenhum pacote vendido" description="Cadastre um pacote e venda para um cliente: o saldo de sessões aparece aqui." />
          ) : (
            balances.map((item) => {
              const left = item.total - item.used;
              const expired = item.expiresAt < now;
              return (
                <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                  <span className="min-w-40 flex-1 break-words sm:min-w-0">
                    <strong>{item.clientName}</strong> · {item.packageName}
                    <span className="block text-xs text-muted-foreground">Válido até {formatDate(new Date(item.expiresAt).toISOString().slice(0, 10))}</span>
                  </span>
                  <span className="tabular-nums">
                    {item.used}/{item.total} usadas
                  </span>
                  {left <= 0 ? <Badge variant="secondary">Esgotado</Badge> : expired ? <Badge variant="destructive">Vencido</Badge> : <Badge>{left} restante(s)</Badge>}
                </div>
              );
            })
          )}
        </TabsContent>

        <TabsContent value="modelos" className="grid gap-3 md:grid-cols-2">
          {templates.data.length === 0 ? (
            <EmptyState icon={Package2} title="Nenhum pacote cadastrado" description={isAdmin ? "Crie o primeiro com “Novo pacote”." : "A administração ainda não cadastrou pacotes."} />
          ) : (
            templates.data.map((item) => (
              <Card key={item.id}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 [overflow-wrap:anywhere]">
                    {item.name} {!item.active && <Badge variant="secondary">Pausado</Badge>}
                  </CardTitle>
                  <CardDescription>
                    {item.sessions} sessões de {item.procedureName} · válido por {item.validityDays} dias
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between">
                  <span className="text-lg font-semibold tabular-nums">{formatMoney(item.price)}</span>
                  {isAdmin && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Editar ${item.name}`} onClick={() => setEditing(item)}>
                      <Pencil />
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo pacote" : "Editar pacote"}</DialogTitle>
            <DialogDescription>Defina o procedimento, quantas sessões, o valor e por quanto tempo vale.</DialogDescription>
          </DialogHeader>
          {editing && <PackageForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={selling} onOpenChange={setSelling}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Vender pacote</DialogTitle>
            <DialogDescription>O valor entra no financeiro e o cliente ganha o saldo de sessões. A foto do recibo é obrigatória.</DialogDescription>
          </DialogHeader>
          {selling && <SellForm onDone={() => setSelling(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
