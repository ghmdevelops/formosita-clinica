"use client";

import { Check, PackageCheck, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ASKED_MESSAGE, useAskApproval } from "@/components/approvals/ask-approval";
import { useSession } from "@/components/auth-provider";
import { ChoiceOrText } from "@/components/choice-or-text";
import { CashStrip } from "@/components/finance/cash-card";
import { SupplierSelect } from "@/components/supplier-select";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, MoneyInput, PageHeader, Spinner, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useApprovals } from "@/hooks/use-approvals";
import { useMembers, useProducts, useSuppliers } from "@/hooks/use-clinic";
import { useCashPosition } from "@/hooks/use-finance";
import { useList } from "@/hooks/use-realtime";
import { createPurchase, decidePurchase, purchaseTitle, purchaseTotal, receivePurchase, removeItem, updatePurchaseReceipt } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PURCHASE_CATEGORIES, PURCHASE_STATUS_LABEL, type Product, type Purchase, type PurchaseCategory, type PurchaseItem, type PurchaseStatus, type Urgency, type WithId } from "@/lib/types";
import { formatQty, hasPack, packCost, packName, packsText, pluralUnit, USE_UNITS } from "@/lib/units";
import { cn } from "@/lib/utils";

/** "1,5 ml", "3 vidros": a quantidade do pedido com a medida do produto (e a embalagem, quando o produto tem). */
function formatQuantity(item: PurchaseItem, products: { id: string; unit: string; packLabel?: string; packSize?: number }[]): string {
  const product = item.productId ? products.find((entry) => entry.id === item.productId) : undefined;
  if (product && hasPack(product)) {
    const packs = Math.round((item.quantity / product.packSize) * 1000) / 1000;
    return `${formatQty(packs, product.packLabel)} (${formatQty(item.quantity, product.unit)})`;
  }
  return formatQty(item.quantity, item.unit ?? product?.unit ?? "un");
}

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
  /** Medida do item novo (so quando ele ainda nao esta no estoque). */
  unit: string;
  unitCost: number;
}

function PurchaseForm({ onDone }: { onDone: () => void }) {
  const session = useSession();
  const { products } = useProducts();
  const { adminIds } = useMembers();
  const { suppliers } = useSuppliers(session.isAdmin);
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(null);
  const [rows, setRows] = useState<ItemRow[]>([{ key: 0, productId: "", name: "", quantity: "1", unit: "un", unitCost: 0 }]);
  const [justification, setJustification] = useState("");
  const [urgency, setUrgency] = useState<Urgency>("media");
  const [category, setCategory] = useState<PurchaseCategory>("procedimento");
  const [pending, setPending] = useState(false);

  const patch = (key: number, data: Partial<ItemRow>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...data } : row)));
  const productOf = (row: ItemRow) => products.find((item) => item.id === row.productId);
  // Produto com embalagem (vidro de 10 ml): a pessoa pede em embalagens e o pedido guarda na medida de uso, como o estoque.
  const items: PurchaseItem[] = rows
    .map((row) => {
      const product = productOf(row);
      const basis = product && hasPack(product) ? product.packSize : 1;
      return {
        productId: row.productId && row.productId !== NEW_ITEM ? row.productId : undefined,
        name: row.name.trim(),
        ...(row.productId === NEW_ITEM && row.unit.trim()
          ? { unit: row.unit.trim() }
          : product
            ? { unit: product.unit, ...(hasPack(product) ? { packLabel: product.packLabel, packSize: product.packSize } : {}) }
            : {}),
        quantity: Math.round(Number(row.quantity.replace(",", ".")) * basis * 1000) / 1000,
        unitCost: Math.round((row.unitCost / basis) * 10000) / 10000,
      };
    })
    .filter((item) => item.name && item.quantity > 0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (items.length === 0) {
      toast.error("Adicione pelo menos um item com nome e quantidade.");
      return;
    }
    setPending(true);
    try {
      await createPurchase(session, { items, justification: justification.trim(), urgency, category, ...(supplier ? { supplier } : {}) }, adminIds);
      toast.success(session.isAdmin ? "Pedido registrado." : "Pedido enviado. O administrador responde se vai comprar.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="O que você está pedindo?" hint="Material entra no estoque quando a compra chega; equipamento e serviço viram só despesa.">
        {(id) => (
          <Select value={category} onValueChange={(value) => setCategory(value as PurchaseCategory)}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {PURCHASE_CATEGORIES.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {session.isAdmin && suppliers.length > 0 && (
        <Field label="Fornecedor (opcional)" hint="Se já sabe de quem vai comprar. Dá para escolher ou trocar na hora de receber.">
          {(id) => <SupplierSelect id={id} suppliers={suppliers} value={supplier?.id ?? ""} noneLabel="Ainda não sei" onChange={(pick) => setSupplier(pick)} />}
        </Field>
      )}
      <div className="grid gap-2">
        <p className="text-sm font-medium">Itens</p>
        {rows.map((row) => {
          const product = productOf(row);
          const packed = !!product && hasPack(product);
          const measure = product ? (hasPack(product) ? pluralUnit(product.packLabel, 2) : pluralUnit(product.unit, 2)) : row.productId === NEW_ITEM ? pluralUnit(row.unit.trim() || "un", 2) : "";
          const typed = Number(row.quantity.replace(",", "."));
          return (
          <div key={row.key} className="grid gap-2 rounded-lg border bg-muted/40 p-2.5">
            <div className="flex gap-2">
              <Select
                value={row.productId}
                onValueChange={(productId) => {
                  const product = products.find((item) => item.id === productId);
                  // A chave muda para o MoneyInput recomecar com o custo do produto escolhido (por embalagem, quando ele tem).
                  patch(row.key, { productId, name: product?.name ?? "", unitCost: product ? packCost(product) : 0 });
                }}
              >
                <SelectTrigger className="min-w-0 flex-1" aria-label="Produto">
                  <SelectValue placeholder="Escolha o produto" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-2rem)]">
                  <SelectItem value={NEW_ITEM}>+ Item que ainda não está no estoque</SelectItem>
                  {products.map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} (saldo: {hasPack(product) ? packsText(product.quantity, product) : formatQty(product.quantity, product.unit)})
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
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
                <Input
                  placeholder="Nome do novo item"
                  aria-label="Nome do novo item"
                  required
                  value={row.name}
                  onChange={(event) => patch(row.key, { name: event.target.value })}
                />
                <ChoiceOrText value={row.unit} onChange={(unit) => patch(row.key, { unit })} options={USE_UNITS} placeholder="Medida" otherLabel="Outra medida (digitar)" maxLength={20} />
              </div>
            )}
            <div className="grid grid-cols-2 items-end gap-2">
              <Field
                label={measure ? `Quantidade (${measure})` : "Quantidade"}
                hint={packed && product && typed > 0 ? `${packName(product)} · total ${formatQty(Math.round(typed * (product.packSize ?? 1) * 1000) / 1000, product.unit)}` : undefined}
              >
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
              <Field label={product ? `Custo por ${hasPack(product) ? product.packLabel : product.unit} (estimado)` : "Custo unitário estimado"}>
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
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() =>
            setRows((prev) => [...prev, { key: Math.max(...prev.map((r) => r.key)) + 1, productId: "", name: "", quantity: "1", unit: "un", unitCost: 0 }])
          }
        >
          <Plus /> Adicionar item
        </Button>
      </div>

      <Field
        label="Por que precisa?"
        hint={`Explique por que a compra é necessária (mínimo de ${MIN_JUSTIFICATION} caracteres). O administrador responde sim ou não com base nisso.`}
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
        <SubmitButton pending={pending}>Enviar pedido</SubmitButton>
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
      toast.success(approve ? "Respondido: sim, vamos comprar. Quem pediu foi avisado." : "Respondido: não vamos comprar. Quem pediu foi avisado.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label={approve ? "Recado para quem pediu (opcional)" : "Por que não vamos comprar? (obrigatório)"} hint="Quem pediu recebe a resposta no sino e vê aqui no pedido.">
        {(id) => (
          <Textarea
            id={id}
            rows={3}
            required={!approve}
            maxLength={300}
            placeholder={approve ? "Ex.: compro na sexta-feira, chega na semana que vem." : "Ex.: ainda temos em estoque; pedimos de novo no mês que vem."}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Voltar
        </Button>
        <SubmitButton pending={pending}>{approve ? "Sim, vamos comprar" : "Não vamos comprar"}</SubmitButton>
      </DialogFooter>
    </form>
  );
}

/**
 * Recebimento da compra: a gestao confere de quem comprou e o preco de verdade de cada item (o pedido so guarda a estimativa). Os
 * precos pagos viram o historico do fornecedor. Se o valor pedir aprovacao, o pedido segue para o administrador com os valores novos.
 */
function ReceiveDialog({
  purchase,
  products,
  approvalNeeded,
  onConfirm,
}: {
  purchase: WithId<Purchase>;
  products: WithId<Product>[];
  approvalNeeded: (total: number) => boolean;
  onConfirm: (purchase: WithId<Purchase>) => Promise<unknown>;
}) {
  const session = useSession();
  const { suppliers } = useSuppliers();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(purchase.supplierId ? { id: purchase.supplierId, name: purchase.supplierName ?? "" } : null);
  // Preco digitado por item (por embalagem, quando o produto tem; senao por medida). Sem digitar, vale o do pedido.
  const [typed, setTyped] = useState<Record<number, number>>({});

  const info = (item: PurchaseItem) => {
    const product = item.productId ? products.find((entry) => entry.id === item.productId) : undefined;
    const packSize = item.packSize && item.packSize > 0 ? item.packSize : product && hasPack(product) ? product.packSize : 1;
    const label = packSize > 1 || item.packLabel ? (item.packLabel ?? (product && hasPack(product) ? product.packLabel : item.unit ?? "un")) : (item.unit ?? product?.unit ?? "un");
    return { packSize, label };
  };
  const items = purchase.items.map((item, index) => {
    const price = typed[index];
    return price === undefined ? item : { ...item, unitCost: Math.round((price / info(item).packSize) * 10000) / 10000 };
  });
  const total = purchaseTotal(items);
  const needsApproval = total > 0 && approvalNeeded(total);

  async function confirm() {
    setPending(true);
    try {
      const supplierChanged = (supplier?.id ?? "") !== (purchase.supplierId ?? "");
      const pricesChanged = Object.keys(typed).length > 0 && items.some((item, index) => item.unitCost !== purchase.items[index].unitCost);
      const updated = supplierChanged || pricesChanged ? await updatePurchaseReceipt(session, purchase, { ...(supplierChanged ? { supplier } : {}), ...(pricesChanged ? { items } : {}) }) : purchase;
      await onConfirm(updated);
      setOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PackageCheck /> Marcar como recebida
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Receber a compra</DialogTitle>
            <DialogDescription>Confira de quem comprou e o preço de verdade de cada item. Os itens entram no estoque e a despesa vai para o financeiro.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            {suppliers.length > 0 && (
              <Field label="Fornecedor" hint="O preço pago fica guardado no histórico dele.">
                {(id) => <SupplierSelect id={id} suppliers={suppliers} value={supplier?.id ?? ""} noneLabel="Sem fornecedor" onChange={(pick) => setSupplier(pick)} />}
              </Field>
            )}
            <ul className="grid gap-2.5">
              {purchase.items.map((item, index) => {
                const { packSize, label } = info(item);
                const quantity = Math.round((item.quantity / packSize) * 1000) / 1000;
                return (
                  <li key={index} className="grid gap-2 rounded-lg border bg-muted/40 p-2.5">
                    <p className="text-sm font-medium break-words">{item.name}</p>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                      <Field label={`Preço por ${label}`}>
                        {(id) => <MoneyInput id={id} value={Math.round(item.unitCost * packSize)} onChange={(price) => setTyped((prev) => ({ ...prev, [index]: price }))} />}
                      </Field>
                      <p className="pb-2 text-right text-sm text-muted-foreground tabular-nums">
                        {formatQty(quantity, label)}
                        <strong className="block text-foreground">{formatMoney(Math.round(item.quantity * items[index].unitCost))}</strong>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm">
              Total: <strong className="tabular-nums">{formatMoney(total)}</strong>
              {needsApproval && <span className="text-muted-foreground"> · esse valor precisa da aprovação do administrador: ao confirmar, enviamos o pedido.</span>}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Voltar
            </Button>
            <Button type="button" onClick={confirm} disabled={pending}>
              {pending && <Spinner />} {needsApproval ? "Pedir aprovação" : "Confirmar recebimento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function PurchasesPage() {
  const session = useSession();
  const { data, loading } = useList<Purchase>(`${session.base}/purchases`);
  // Quem decide ve o caixa (so a gestao le o financeiro): em caixa, o que ja esta comprometido e quanto sobra.
  const cash = useCashPosition(session.isAdmin);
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

  // Receber uma compra acima do limite de aprovacao e sair dinheiro: vira pedido (o administrador aprova).
  const { needs, ask } = useAskApproval();
  const approvals = useApprovals();
  const { products } = useProducts();
  const receive = (purchase: WithId<Purchase>) =>
    purchase.total > 0 && needs(purchase.total)
      ? ask({ type: "despesa", amount: purchase.total, title: purchaseTitle(purchase), payload: { kind: "compra", purchaseId: purchase.id } }).then(() => toast.success(ASKED_MESSAGE), (error) => toast.error(errorMessage(error)))
      : act(receivePurchase(session, purchase), "Estoque e financeiro atualizados.");

  return (
    <>
      <PageHeader title="Compras" description="Peça materiais e itens para a clínica. O administrador responde sim ou não, com um recado, e você é avisado. Ao receber, o estoque e o financeiro são atualizados.">
        <Button onClick={() => setCreating(true)}>
          <Plus /> Pedir compra
        </Button>
      </PageHeader>

      {session.isAdmin && !cash.loading && <CashStrip position={cash.position} />}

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
        <EmptyState icon={ShoppingCart} title="Nenhum pedido de compra" description="Quando faltar material ou precisar de algo para a clínica, abra um pedido com o motivo.">
          <Button onClick={() => setCreating(true)}>
            <Plus /> Pedir compra
          </Button>
        </EmptyState>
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
                  {purchase.category && <Badge variant="outline">{PURCHASE_CATEGORIES.find((entry) => entry.value === purchase.category)?.label.split(" (")[0]}</Badge>}
                </CardTitle>
                <p className="text-xs break-words text-muted-foreground">
                  {purchase.requestedByName} · {formatDateTime(purchase.createdAt)}
                </p>
              </CardHeader>
              <CardContent className="grid gap-2.5">
                {purchase.supplierName && <p className="text-xs text-muted-foreground">Fornecedor: {purchase.supplierName}</p>}
                <ul className="grid gap-1">
                  {purchase.items.map((item, index) => (
                    <li key={index} className="flex justify-between gap-2">
                      <span className="min-w-0 break-words sm:truncate">
                        {formatQuantity(item, products)} {item.name}
                        {!item.productId && <span className="text-xs text-muted-foreground"> (novo)</span>}
                      </span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">{formatMoney(Math.round(item.quantity * item.unitCost))}</span>
                    </li>
                  ))}
                </ul>
                <div className="rounded-lg bg-muted/60 px-2.5 py-2">
                  <p className="text-xs font-medium text-muted-foreground">Justificativa</p>
                  <p className="whitespace-pre-line break-words">{purchase.justification}</p>
                </div>
                {purchase.decidedByName && (
                  <div className={cn("rounded-lg border px-2.5 py-2", purchase.status === "rejeitada" ? "border-destructive/30 bg-destructive/10" : "border-success/40 bg-success/10")}>
                    <p className="text-xs font-medium">{purchase.status === "rejeitada" ? "Resposta: não vamos comprar" : "Resposta: sim, vamos comprar"}</p>
                    <p className="text-sm break-words">
                      <span className="text-muted-foreground">{purchase.decidedByName}:</span> {purchase.decisionNote || (purchase.status === "rejeitada" ? "sem recado." : "sem recado.")}
                    </p>
                  </div>
                )}
                {session.isAdmin && purchase.status === "pendente" && !cash.loading && purchase.total > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Se comprar, o caixa livre vai de {formatMoney(cash.position.free)} para{" "}
                    <strong className={cn("tabular-nums", cash.position.free - purchase.total < 0 ? "text-destructive" : "text-foreground")}>{formatMoney(cash.position.free - purchase.total)}</strong>.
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
                        <X /> Não comprar
                      </Button>
                      <Button size="sm" onClick={() => setDeciding({ purchase, approve: true })}>
                        <Check /> Sim, comprar
                      </Button>
                    </>
                  )}
                  {purchase.status === "aprovada" && approvals.openForPurchase(purchase.id) && (
                    <Badge variant="secondary">Pedido de aprovação em andamento</Badge>
                  )}
                  {purchase.status === "aprovada" && !approvals.openForPurchase(purchase.id) && (
                    <ReceiveDialog purchase={purchase} products={products} approvalNeeded={needs} onConfirm={receive} />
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
            <DialogTitle>Pedir compra</DialogTitle>
            <DialogDescription>Escolha o tipo, liste os itens e explique por que precisa. O administrador responde sim ou não.</DialogDescription>
          </DialogHeader>
          {creating && <PurchaseForm onDone={() => setCreating(false)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={deciding !== null} onOpenChange={(open) => !open && setDeciding(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{deciding?.approve ? "Sim, vamos comprar" : "Não vamos comprar"}</DialogTitle>
            <DialogDescription>
              {deciding ? `${purchaseTitle(deciding.purchase)} · ${formatMoney(deciding.purchase.total)}. ` : ""}Quem pediu recebe a resposta e o seu recado.
            </DialogDescription>
          </DialogHeader>
          {deciding && <DecisionForm purchase={deciding.purchase} approve={deciding.approve} onDone={() => setDeciding(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
