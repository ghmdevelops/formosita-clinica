"use client";

import { Check, PackageCheck, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useMembers, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createPurchase, decidePurchase, purchaseTotal, receivePurchase, removeItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PURCHASE_STATUS_LABEL, type Purchase, type PurchaseItem, type PurchaseStatus, type Urgency, type WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const NEW_ITEM = "__novo__";
const MIN_JUSTIFICATION = 15;
const URGENCY_LABEL: Record<Urgency, string> = { baixa: "Baixa", media: "Média", alta: "Alta" };
const STATUS_STYLE: Record<PurchaseStatus, string> = {
  pendente: "border-warning/40 bg-warning/15",
  aprovada: "border-chart-5/40 bg-chart-5/15",
  rejeitada: "border-destructive/30 bg-destructive/10",
  recebida: "border-success/40 bg-success/15",
};

interface ItemRow {
  key: number;
  productId: string;
  name: string;
  quantity: string;
  unitCost: number;
}

function PurchaseForm({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const { products } = useProducts();
  const { adminIds } = useMembers();
  const [rows, setRows] = useState<ItemRow[]>([{ key: 0, productId: "", name: "", quantity: "1", unitCost: 0 }]);
  const [justification, setJustification] = useState("");
  const [urgency, setUrgency] = useState<Urgency>("media");
  const [pending, setPending] = useState(false);

  const patch = (key: number, data: Partial<ItemRow>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...data } : row)));
  const items: PurchaseItem[] = rows
    .map((row) => ({
      productId: row.productId && row.productId !== NEW_ITEM ? row.productId : undefined,
      name: row.name.trim(),
      quantity: Number(row.quantity.replace(",", ".")),
      unitCost: row.unitCost,
    }))
    .filter((item) => item.name && item.quantity > 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (items.length === 0) {
      toast.error("Adicione pelo menos um item com nome e quantidade.");
      return;
    }
    setPending(true);
    try {
      await createPurchase(session, { items, justification: justification.trim(), urgency }, adminIds);
      toast.success(session.isAdmin ? "Solicitação registrada." : "Solicitação enviada para aprovação.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <p className="text-sm font-medium">Itens</p>
        {rows.map((row) => (
          <div key={row.key} className="grid gap-2 rounded-lg border bg-muted/40 p-2.5">
            <div className="flex gap-2">
              <Select
                value={row.productId}
                onValueChange={(productId) => {
                  const product = products.find((item) => item.id === productId);
                  // A chave muda para o MoneyInput recomecar com o custo do produto escolhido.
                  patch(row.key, { productId, name: product?.name ?? "", unitCost: product?.cost ?? 0 });
                }}
              >
                <SelectTrigger className="min-w-0 flex-1" aria-label="Produto">
                  <SelectValue placeholder="Escolha o produto" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW_ITEM}>+ Item que ainda não está no estoque</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} (saldo: {product.quantity})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {rows.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover item"
                  onClick={() => setRows((prev) => prev.filter((item) => item.key !== row.key))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            {row.productId === NEW_ITEM && (
              <Input
                placeholder="Nome do novo item"
                aria-label="Nome do novo item"
                required
                value={row.name}
                onChange={(event) => patch(row.key, { name: event.target.value })}
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <Field label="Quantidade">
                {(id) => (
                  <Input
                    id={id}
                    inputMode="decimal"
                    required
                    value={row.quantity}
                    onChange={(event) => patch(row.key, { quantity: event.target.value })}
                  />
                )}
              </Field>
              <Field label="Custo unitário estimado">
                {(id) => (
                  <MoneyInput
                    key={row.productId}
                    id={id}
                    value={row.unitCost}
                    onChange={(unitCost) => patch(row.key, { unitCost })}
                  />
                )}
              </Field>
            </div>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() =>
            setRows((prev) => [...prev, { key: Math.max(...prev.map((r) => r.key)) + 1, productId: "", name: "", quantity: "1", unitCost: 0 }])
          }
        >
          <Plus /> Adicionar item
        </Button>
      </div>

      <Field
        label="Justificativa"
        hint={`Explique por que a compra é necessária (mínimo de ${MIN_JUSTIFICATION} caracteres). O administrador decide com base nisso.`}
      >
        {(id) => (
          <Textarea
            id={id}
            rows={3}
            required
            minLength={MIN_JUSTIFICATION}
            placeholder="Ex.: restam 2 seringas e temos 6 preenchimentos agendados para a próxima semana."
            value={justification}
            onChange={(event) => setJustification(event.target.value)}
          />
        )}
      </Field>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="Urgência">
          {(id) => (
            <Select value={urgency} onValueChange={(value) => setUrgency(value as Urgency)}>
              <SelectTrigger id={id} className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(URGENCY_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <p className="text-sm">
          Total estimado: <strong className="tabular-nums">{formatMoney(purchaseTotal(items))}</strong>
        </p>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Enviar solicitação</SubmitButton>
      </DialogFooter>
    </form>
  );
}

function DecisionForm({ purchase, approve, onDone }: { purchase: WithId<Purchase>; approve: boolean; onDone: () => void }) {
  const session = useSession();
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      await decidePurchase(session, purchase, approve, note.trim());
      toast.success(approve ? "Compra aprovada." : "Compra rejeitada.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label={approve ? "Observação (opcional)" : "Motivo da rejeição"}>
        {(id) => <Textarea id={id} rows={3} required={!approve} value={note} onChange={(event) => setNote(event.target.value)} />}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Voltar
        </Button>
        <SubmitButton pending={pending}>{approve ? "Aprovar compra" : "Rejeitar compra"}</SubmitButton>
      </DialogFooter>
    </form>
  );
}

export default function PurchasesPage() {
  const session = useSession();
  const { data, loading } = useList<Purchase>(`${session.base}/purchases`);
  const [filter, setFilter] = useState<PurchaseStatus | "todas">("todas");
  const [creating, setCreating] = useState(false);
  const [deciding, setDeciding] = useState<{ purchase: WithId<Purchase>; approve: boolean } | null>(null);

  const purchases = [...data].sort((a, b) => b.createdAt - a.createdAt);
  const visible = purchases.filter((purchase) => filter === "todas" || purchase.status === filter);
  const count = (status: PurchaseStatus) => purchases.filter((purchase) => purchase.status === status).length;

  const act = (action: Promise<void>, message: string) =>
    action.then(
      () => toast.success(message),
      (error) => toast.error(errorMessage(error)),
    );

  return (
    <>
      <PageHeader title="Compras de material" description="Solicite materiais com justificativa. Ao receber, o estoque e o financeiro são atualizados.">
        <Button onClick={() => setCreating(true)}>
          <Plus /> Solicitar compra
        </Button>
      </PageHeader>

      <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
        <TabsList className="h-auto! max-w-full flex-wrap justify-start">
          <TabsTrigger value="todas">Todas</TabsTrigger>
          {(Object.keys(PURCHASE_STATUS_LABEL) as PurchaseStatus[]).map((status) => (
            <TabsTrigger key={status} value={status}>
              {PURCHASE_STATUS_LABEL[status]}s{count(status) > 0 && ` (${count(status)})`}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {loading ? (
        <LoadingBlock />
      ) : visible.length === 0 ? (
        <EmptyState icon={ShoppingCart} title="Nenhuma solicitação" description="Quando faltar material, registre o pedido com a justificativa." />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((purchase) => (
            <Card key={purchase.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{formatMoney(purchase.total)}</span>
                  <Badge variant="outline" className={STATUS_STYLE[purchase.status]}>
                    {PURCHASE_STATUS_LABEL[purchase.status]}
                  </Badge>
                  <Badge variant={purchase.urgency === "alta" ? "destructive" : "secondary"}>
                    Urgência {URGENCY_LABEL[purchase.urgency].toLowerCase()}
                  </Badge>
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {purchase.requestedByName} · {formatDateTime(purchase.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="grid gap-2.5">
                <ul className="grid gap-1">
                  {purchase.items.map((item, index) => (
                    <li key={index} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate">
                        {item.quantity}x {item.name}
                        {!item.productId && <span className="text-xs text-muted-foreground"> (novo)</span>}
                      </span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">{formatMoney(item.quantity * item.unitCost)}</span>
                    </li>
                  ))}
                </ul>
                <div className="rounded-lg bg-muted/60 px-2.5 py-2">
                  <p className="text-xs font-medium text-muted-foreground">Justificativa</p>
                  <p className="whitespace-pre-line">{purchase.justification}</p>
                </div>
                {purchase.decidedByName && (
                  <p className={cn("text-xs text-muted-foreground", purchase.status === "rejeitada" && "text-destructive")}>
                    {purchase.status === "rejeitada" ? "Rejeitada" : "Aprovada"} por {purchase.decidedByName}
                    {purchase.decisionNote && `: ${purchase.decisionNote}`}
                  </p>
                )}
              </CardContent>
              {session.isAdmin && purchase.status !== "recebida" && (
                <CardFooter className="flex-wrap justify-end gap-2">
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" size="sm" className="mr-auto">
                        <Trash2 /> Excluir
                      </Button>
                    }
                    title="Excluir solicitação?"
                    description="A solicitação some da lista para todos."
                    confirmLabel="Excluir"
                    destructive
                    onConfirm={() => act(removeItem(`${session.base}/purchases/${purchase.id}`, purchase.items.map((item) => item.name).slice(0, 3).join(", ")), "Solicitação excluída.")}
                  />
                  {purchase.status === "pendente" && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => setDeciding({ purchase, approve: false })}>
                        <X /> Rejeitar
                      </Button>
                      <Button size="sm" onClick={() => setDeciding({ purchase, approve: true })}>
                        <Check /> Aprovar
                      </Button>
                    </>
                  )}
                  {purchase.status === "aprovada" && (
                    <ConfirmDialog
                      trigger={
                        <Button size="sm">
                          <PackageCheck /> Marcar como recebida
                        </Button>
                      }
                      title="Confirmar recebimento?"
                      description={`Os itens entram no estoque e uma despesa de ${formatMoney(purchase.total)} é lançada no financeiro.`}
                      confirmLabel="Confirmar recebimento"
                      onConfirm={() => act(receivePurchase(session, purchase), "Estoque e financeiro atualizados.")}
                    />
                  )}
                </CardFooter>
              )}
            </Card>
          ))}
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Solicitar compra de material</DialogTitle>
            <DialogDescription>Liste os itens e justifique a necessidade.</DialogDescription>
          </DialogHeader>
          {creating && <PurchaseForm onDone={() => setCreating(false)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={deciding !== null} onOpenChange={(open) => !open && setDeciding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{deciding?.approve ? "Aprovar compra" : "Rejeitar compra"}</DialogTitle>
            <DialogDescription>Quem solicitou será notificado da decisão.</DialogDescription>
          </DialogHeader>
          {deciding && <DecisionForm purchase={deciding.purchase} approve={deciding.approve} onDone={() => setDeciding(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
