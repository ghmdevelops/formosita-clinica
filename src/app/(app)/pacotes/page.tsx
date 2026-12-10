"use client";

import { Package2, Pencil, Plus, Ticket } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { CardInstallments } from "@/components/payments/card-installments";
import { ReceiptPicker } from "@/components/payments/receipt-picker";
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
import { formatDate, formatMoney } from "@/lib/format";
import { PAYMENT_LABEL, type ClientPackage, type PaymentMethod, type ServicePackage, type WithId } from "@/lib/types";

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
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const procedure = procedures.find((entry) => entry.id === form.procedureId);
    const sessions = Math.round(Number(form.sessions));
    if (!procedure) return void toast.error("Escolha o procedimento do pacote.");
    if (!(sessions >= 2)) return void toast.error("O pacote precisa ter pelo menos 2 sessões.");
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
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Nome do pacote">{(id) => <Input id={id} required placeholder="Ex.: Limpeza de pele (5 sessões)" value={form.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Procedimento">
        {(id) => (
          <Select value={form.procedureId} onValueChange={(procedureId) => set({ procedureId })}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Escolha" />
            </SelectTrigger>
            <SelectContent>
              {procedures.filter((procedure) => procedure.active).map((procedure) => (
                <SelectItem key={procedure.id} value={procedure.id}>
                  {procedure.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-3 gap-4">
        <Field label="Sessões">{(id) => <Input id={id} inputMode="numeric" value={form.sessions} onChange={(e) => set({ sessions: e.target.value })} />}</Field>
        <Field label="Valor do pacote">{(id) => <MoneyInput id={id} value={form.price} onChange={(price) => set({ price })} />}</Field>
        <Field label="Validade (dias)">{(id) => <Input id={id} inputMode="numeric" value={form.validityDays} onChange={(e) => set({ validityDays: e.target.value })} />}</Field>
      </div>
      <Field label="À venda">{(id) => <Switch id={id} checked={form.active} onCheckedChange={(active) => set({ active })} />}</Field>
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
          <Select value={clientId} onValueChange={setClientId}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder="Escolha" />
            </SelectTrigger>
            <SelectContent>
              {clients.map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
            <SelectContent>
              {packages.data.filter((entry) => entry.active).map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.name} · {entry.sessions} sessões · {formatMoney(entry.price)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Valor recebido">{(id) => <MoneyInput id={id} value={price} onChange={setPrice} />}</Field>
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
                  <span className="min-w-0 flex-1">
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
                  <CardTitle className="flex items-center gap-2">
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
        <DialogContent className="sm:max-w-lg">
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
