"use client";

import { addDays } from "date-fns";
import { AlertTriangle, ArrowDownUp, Boxes, Package, Pencil, Plus, Search, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import {
  ConfirmDialog,
  EmptyState,
  Field,
  LoadingBlock,
  MoneyInput,
  PageHeader,
  Spinner,
  StatCard,
  SubmitButton,
} from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { CatalogImport } from "@/components/catalog-import";
import { ChoiceOrText } from "@/components/choice-or-text";
import { SupplierSelect } from "@/components/supplier-select";
import { StandardUsage } from "@/components/stock/standard-usage";
import { UsageControl } from "@/components/stock/usage-control";
import { useAppointmentsBetween, useMembers, useProcedures, useProducts, useSuppliers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createPurchase, moveStock, patchItem, removeItem, saveItem } from "@/lib/actions";
import { PRODUCT_CATEGORIES, catalogKey } from "@/lib/catalog";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatMoney, toISODate, todayISO } from "@/lib/format";
import { daysToExpiry, EXPIRY_WARNING_DAYS, stockForecast, type StockForecastRow } from "@/lib/stock";
import { formatQty, fromPacks, hasPack, PACK_LABELS, packCost, packsText, pluralUnit, toPacks, USE_UNITS } from "@/lib/units";
import { MOVEMENT_CATEGORY_LABEL, type MovementCategory, type MovementType, type Product, type PurchaseItem, type StockMovement, type WithId } from "@/lib/types";

const MOVEMENT_LABEL: Record<MovementType, string> = { entrada: "Entrada", saida: "Saída", ajuste: "Ajuste de saldo" };
const toNumber = (text: string) => Number(text.replace(",", "."));

function StockBadge({ product }: { product: Product }) {
  if (product.quantity <= 0) return <Badge variant="destructive">Zerado</Badge>;
  if (product.quantity <= product.minQuantity) {
    return (
      <Badge variant="outline" className="border-warning/40 bg-warning/15">
        Baixo
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-success/40 bg-success/15">
      OK
    </Badge>
  );
}

const decimalText = (value: number) => String(Math.round(value * 1000) / 1000).replace(".", ",");
/** Dinheiro com ate 4 casas: o custo por ml ou por grama pode ser menor que 1 centavo. */
const fineMoney = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });

function ProductForm({ product, onDone }: { product: WithId<Product> | null; onDone: () => void }) {
  const { base } = useSession();
  const { suppliers } = useSuppliers();
  // Com embalagem (ex.: vidro de 10 ml), saldo, minimo e custo sao informados POR EMBALAGEM e gravados na medida de uso.
  const [form, setForm] = useState({
    name: product?.name ?? "",
    unit: product?.unit ?? "un",
    packLabel: product?.packLabel ?? "",
    packSize: product?.packSize ? decimalText(product.packSize) : "",
    quantity: "0",
    minQuantity: decimalText(product ? toPacks(product.minQuantity ?? 0, product) : 0),
    cost: product ? packCost(product) : 0,
    supplier: product?.supplier ?? "",
    supplierId: product?.supplierId ?? "",
    category: product?.category ?? "",
    barcode: product?.barcode ?? "",
    lot: product?.lot ?? "",
    expiryDate: product?.expiryDate ?? "",
  });
  const [pending, setPending] = useState(false);
  // Detalhes opcionais: ja abertos quando o produto tem algum deles preenchido.
  const [more, setMore] = useState(() => !!(product?.supplier || product?.lot || product?.expiryDate || product?.barcode));
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const unit = form.unit.trim() || "un";
  const packWord = form.packLabel.trim();
  const size = toNumber(form.packSize);
  const packed = packWord !== "" && size > 0;
  const basis = packed ? size : 1;
  const per = packed ? packWord : unit;
  const quantityUnits = Math.round((toNumber(form.quantity) || 0) * basis * 1000) / 1000;
  const minUnits = Math.round((toNumber(form.minQuantity) || 0) * basis * 1000) / 1000;
  const unitCost = Math.round((form.cost / basis) * 10000) / 10000;

  /** Mudar a embalagem de um produto ja cadastrado nao muda o que ele vale: minimo e custo sao convertidos para a nova embalagem. */
  function setPack(patch: { packLabel?: string; packSize?: string }) {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if (!product) return next;
      const basisOf = (state: typeof prev) => (state.packLabel.trim() !== "" && toNumber(state.packSize) > 0 ? toNumber(state.packSize) : 1);
      const before = basisOf(prev);
      const after = basisOf(next);
      if (before === after) return next;
      return { ...next, minQuantity: decimalText(((toNumber(prev.minQuantity) || 0) * before) / after), cost: Math.round((prev.cost / before) * after) };
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (packWord && !(size > 0)) return void toast.error(`Informe quanto vem em cada ${packWord} (ex.: 10).`);
    setPending(true);
    try {
      const details = { name: form.name.trim(), unit, minQuantity: minUnits, cost: unitCost };
      const pack = packed ? { packLabel: packWord.slice(0, 30), packSize: size } : null;
      const supplier = form.supplier.trim();
      const extras = { barcode: form.barcode.trim(), lot: form.lot.trim(), expiryDate: form.expiryDate, category: form.category.trim() };
      // O saldo de um produto existente so muda por movimentacao: a edicao usa update() e nao toca em `quantity`.
      if (product) {
        await patchItem(`${base}/products/${product.id}`, {
          ...details,
          packLabel: pack?.packLabel ?? null,
          packSize: pack?.packSize ?? null,
          supplier: supplier || null,
          supplierId: form.supplierId || null,
          barcode: extras.barcode || null,
          category: extras.category || null,
          lot: extras.lot || null,
          expiryDate: extras.expiryDate || null,
        });
      } else {
        await saveItem<Product>(`${base}/products`, null, {
          ...details,
          ...(pack ?? {}),
          supplier,
          ...(form.supplierId ? { supplierId: form.supplierId } : {}),
          ...(extras.barcode ? { barcode: extras.barcode } : {}),
          ...(extras.category ? { category: extras.category } : {}),
          ...(extras.lot ? { lot: extras.lot } : {}),
          ...(extras.expiryDate ? { expiryDate: extras.expiryDate } : {}),
          quantity: quantityUnits,
        });
      }
      toast.success("Produto salvo.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  async function remove() {
    if (!product) return;
    await removeItem(`${base}/products/${product.id}`, product.name).then(
      () => toast.success("Produto excluído."),
      (error) => toast.error(errorMessage(error)),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome do produto">
          {(id) => <Input id={id} required placeholder="Ex.: Ácido hialurônico" value={form.name} onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field label="Categoria" hint="Agrupa e filtra o estoque.">
          {(id) => (
            <ChoiceOrText
              id={id}
              value={form.category}
              onChange={(category) => set({ category })}
              options={PRODUCT_CATEGORIES.map((category) => ({ value: category, label: category }))}
              noneLabel="Sem categoria"
              otherLabel="Outra categoria (digitar)"
              maxLength={60}
            />
          )}
        </Field>
      </div>

      <fieldset className="grid gap-4 rounded-xl border p-3.5">
        <legend className="px-1.5 text-sm font-medium">Medida e embalagem</legend>
        <Field label="Medida de uso" hint="Como o produto é gasto e contado: o ácido em ml, a toxina em U, a luva em par, a agulha em un.">
          {(id) => <ChoiceOrText id={id} required value={form.unit} onChange={(value) => set({ unit: value })} options={USE_UNITS} otherLabel="Outra medida (digitar)" maxLength={20} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vem em (embalagem)" hint="Opcional: vidro, pote, seringa...">
            {(id) => (
              <ChoiceOrText
                id={id}
                value={form.packLabel}
                onChange={(packLabel) => setPack({ packLabel })}
                options={PACK_LABELS.map((label) => ({ value: label, label }))}
                noneLabel="Sem embalagem (avulso)"
                otherLabel="Outra embalagem (digitar)"
                maxLength={30}
              />
            )}
          </Field>
          {packWord && (
            <Field label={`Quanto vem em cada ${packWord}`}>
              {(id) => (
                <div className="flex items-center gap-2">
                  <Input id={id} inputMode="decimal" placeholder="Ex.: 10" value={form.packSize} onChange={(e) => setPack({ packSize: e.target.value })} />
                  <span className="shrink-0 text-sm text-muted-foreground">{unit}</span>
                </div>
              )}
            </Field>
          )}
        </div>
        {packed && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs">
            Cada {packWord} tem {decimalText(size)} {unit}. O saldo fica guardado em {unit} (é assim que sai no atendimento) e a tela mostra também em {pluralUnit(packWord, 2)}.
          </p>
        )}
      </fieldset>

      <fieldset className="grid gap-4 rounded-xl border p-3.5">
        <legend className="px-1.5 text-sm font-medium">Saldo e custo</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {!product && (
            <Field label={`Saldo inicial (em ${pluralUnit(per, 2)})`} hint={packed ? `= ${formatQty(quantityUnits, unit)}` : undefined}>
              {(id) => <Input id={id} inputMode="decimal" value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />}
            </Field>
          )}
          <Field label={`Estoque mínimo (em ${pluralUnit(per, 2)})`} hint={packed ? `= ${formatQty(minUnits, unit)}. Avisa quando chegar aqui.` : "Avisa quando chegar aqui."}>
            {(id) => <Input id={id} inputMode="decimal" value={form.minQuantity} onChange={(e) => set({ minQuantity: e.target.value })} />}
          </Field>
          <Field label={`Custo por ${per}`} hint={packed && form.cost > 0 ? `= ${fineMoney(unitCost)} por ${unit}` : undefined}>
            {(id) => <MoneyInput key={basis} id={id} value={form.cost} onChange={(cost) => set({ cost })} />}
          </Field>
        </div>
        {product && <p className="text-xs text-muted-foreground">O saldo deste produto muda em “Movimentar” (entrada, saída ou ajuste), nas compras recebidas e nos atendimentos.</p>}
      </fieldset>

      <details className="rounded-xl border p-3.5" open={more} onToggle={(event) => setMore(event.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-medium">Fornecedor, lote, validade e código de barras (opcional)</summary>
        <div className="mt-4 grid gap-4">
          <Field label="Fornecedor" hint={suppliers.length === 0 ? "Cadastre os fornecedores em Estoque e compras > Fornecedores para escolher aqui e guardar os preços." : undefined}>
            {(id) =>
              suppliers.length > 0 ? (
                <SupplierSelect id={id} suppliers={suppliers} value={form.supplierId} text={form.supplier} allowText onChange={(pick, text) => set({ supplierId: pick?.id ?? "", supplier: pick?.name ?? text })} />
              ) : (
                <Input id={id} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} />
              )
            }
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lote">{(id) => <Input id={id} maxLength={40} value={form.lot} onChange={(e) => set({ lot: e.target.value })} />}</Field>
            <Field label="Validade" hint="Avisamos 30 dias antes de vencer.">
              {(id) => <Input id={id} type="date" value={form.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} />}
            </Field>
          </div>
          <Field label="Código de barras">
            {(id) => (
              <div className="flex gap-2">
                <Input id={id} inputMode="numeric" maxLength={40} value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} />
                <BarcodeScanButton onScan={(barcode) => set({ barcode })} label="Ler" />
              </div>
            )}
          </Field>
        </div>
      </details>

      <DialogFooter>
        {product && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="destructive" className="sm:mr-auto">
                <Trash2 /> Excluir
              </Button>
            }
            title={`Excluir ${product.name}?`}
            description="O produto sai do estoque e das fichas de materiais dos procedimentos."
            confirmLabel="Excluir produto"
            destructive
            onConfirm={remove}
          />
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Salvar</SubmitButton>
      </DialogFooter>
    </form>
  );
}

function MovementForm({ product, onDone }: { product: WithId<Product>; onDone: () => void }) {
  const session = useSession();
  const { adminIds } = useMembers();
  // Entrada e ajuste de saldo so a gestao; os demais so retiram, sempre com explicacao, e a gestao confere depois.
  const manager = session.isAdmin;
  const packed = hasPack(product);
  const [type, setType] = useState<MovementType>(manager ? "entrada" : "saida");
  const [quantity, setQuantity] = useState("");
  // Produto com embalagem: a quantidade pode ser informada em embalagens (4 vidros) ou na medida de uso (40 ml).
  const [measure, setMeasure] = useState<"pack" | "unit">(packed && manager ? "pack" : "unit");
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState<MovementCategory>("atendimento");
  const [justification, setJustification] = useState("");
  const [pending, setPending] = useState(false);
  const withdrawal = type === "saida";
  const typed = toNumber(quantity);
  const amount = packed && measure === "pack" ? fromPacks(typed, product) : typed;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!(amount >= 0) || (type !== "ajuste" && amount === 0)) {
      toast.error("Informe uma quantidade válida.");
      return;
    }
    setPending(true);
    try {
      await moveStock(session, product, type, amount, manager ? reason.trim() : MOVEMENT_CATEGORY_LABEL[category], {
        category: withdrawal ? category : undefined,
        justification,
        notifyIds: adminIds,
      });
      toast.success(manager || !withdrawal ? "Movimentação registrada." : "Retirada registrada. A gestão vai conferir.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Saldo atual: <strong className="text-foreground">{formatQty(product.quantity, product.unit)}</strong>
        {packed && ` (${packsText(product.quantity, product)})`}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo">
          {(id) => (
            <Select value={type} onValueChange={(value) => setType(value as MovementType)}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MOVEMENT_LABEL)
                  .filter(([value]) => manager || value === "saida")
                  .map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={type === "ajuste" ? "Novo saldo" : "Quantidade"} hint={packed && measure === "pack" && typed > 0 ? `= ${formatQty(amount, product.unit)}` : undefined}>
          {(id) => (
            <div className="flex items-center gap-2">
              <Input id={id} inputMode="decimal" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              {packed ? (
                <Select value={measure} onValueChange={(value) => setMeasure(value as "pack" | "unit")}>
                  <SelectTrigger className="w-32 shrink-0" aria-label="Medida da quantidade">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pack">{pluralUnit(product.packLabel ?? "", 2)}</SelectItem>
                    <SelectItem value="unit">{product.unit}</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <span className="shrink-0 text-sm text-muted-foreground">{product.unit}</span>
              )}
            </div>
          )}
        </Field>
      </div>
      {manager ? (
        <Field label="Motivo" hint="Ex.: perda, vencimento, contagem de inventário, doação.">
          {(id) => <Input id={id} required value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      ) : (
        <>
          <Field label="Por que está retirando?">
            {(id) => (
              <Select value={category} onValueChange={(value) => setCategory(value as MovementCategory)}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(MOVEMENT_CATEGORY_LABEL).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Explique: para quem e para quê (obrigatório)" hint="A gestão confere. Retirada sem autorização pode ser cobrada no salário.">
            {(id) => <Input id={id} required minLength={5} maxLength={300} value={justification} onChange={(e) => setJustification(e.target.value)} />}
          </Field>
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs">
            Os materiais dos atendimentos saem sozinhos quando o atendimento é concluído. Use esta retirada só para o que não está na agenda: ela fica registrada com o seu nome e a gestão confere.
          </p>
        </>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Registrar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
function Movements() {
  const { base } = useSession();
  const { data, loading } = useList<StockMovement>(`${base}/stockMovements`, { limitToLast: 100 });
  const movements = [...data].sort((a, b) => b.createdAt - a.createdAt);
  if (loading) return <LoadingBlock />;
  if (movements.length === 0) {
    return <EmptyState icon={ArrowDownUp} title="Sem movimentações" description="Entradas, saídas e baixas por atendimento aparecem aqui." />;
  }
  return (
    <div className="rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Quando</TableHead>
            <TableHead>Produto</TableHead>
            <TableHead className="text-right">Qtd.</TableHead>
            <TableHead className="hidden md:table-cell">Motivo</TableHead>
            <TableHead className="hidden sm:table-cell">Por</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movements.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{formatDateTime(movement.createdAt)}</TableCell>
              <TableCell className="whitespace-normal break-words">
                <span className="font-medium">{movement.productName}</span>
                {movement.review && (
                  <Badge
                    variant="outline"
                    className={`ml-2 ${movement.review === "pendente" ? "border-warning/40 bg-warning/15" : movement.review === "sem_autorizacao" ? "border-destructive/40 bg-destructive/10" : "border-success/40 bg-success/15"}`}
                  >
                    {movement.review === "pendente" ? "Para conferir" : movement.review === "sem_autorizacao" ? "Sem autorização" : "Autorizada"}
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground md:hidden">{movement.reason}</span>
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {movement.type === "entrada" && <span className="text-success">+{movement.quantity}</span>}
                {movement.type === "saida" && <span className="text-destructive">−{movement.quantity}</span>}
                {movement.type === "ajuste" && <span>= {movement.quantity}</span>}
              </TableCell>
              <TableCell className="hidden max-w-72 truncate md:table-cell">{movement.reason}</TableCell>
              <TableCell className="hidden sm:table-cell">{movement.userName.split(" ")[0]}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const FORECAST_DAYS = 30;

/** Frase do alerta: o que os atendimentos marcados vao consumir e qual o efeito no saldo. */
function forecastText(row: StockForecastRow): string {
  const { product, usedBy, needed, shortfall, after } = row;
  const procedures = usedBy.map((use) => use.procedureName).join(", ");
  if (needed === 0) return `o saldo (${formatQty(product.quantity, product.unit)}) já está no mínimo (${formatQty(product.minQuantity, product.unit)}) e é usado em: ${procedures}.`;
  const effect =
    shortfall > 0
      ? `o saldo é ${formatQty(product.quantity, product.unit)}: faltam ${formatQty(shortfall, product.unit)}`
      : `o saldo cai para ${formatQty(after, product.unit)}, no mínimo (${formatQty(product.minQuantity, product.unit)})`;
  return `os atendimentos marcados nos próximos ${FORECAST_DAYS} dias (${procedures}) vão usar ${formatQty(needed, product.unit)}; ${effect}.`;
}

export default function StockPage() {
  const session = useSession();
  const { isAdmin } = session;
  const { adminIds } = useMembers();
  const { products, loading } = useProducts();
  const { procedures } = useProcedures();
  const [suggesting, setSuggesting] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("todas");
  const [editing, setEditing] = useState<WithId<Product> | "new" | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [range] = useState(() => ({ start: todayISO(), end: toISODate(addDays(new Date(), FORECAST_DAYS)) }));
  const upcoming = useAppointmentsBetween(range.start, range.end);

  const moving = products.find((product) => product.id === movingId);
  // Retiradas esperando a conferencia da gestao (aviso no topo e na aba).
  const awaiting = useList<StockMovement>(isAdmin ? `${session.base}/stockMovements` : null, { orderBy: "review", equalTo: "pendente" });
  const low = products.filter((product) => product.quantity <= product.minQuantity);
  const value = products.reduce((sum, product) => sum + Math.round(Math.max(product.quantity, 0) * product.cost), 0);

  // Cada procedimento consome materiais: os atendimentos marcados mostram o que vai faltar antes de faltar.
  const forecast = stockForecast(products, procedures, upcoming.data);
  const forecastByProduct = new Map(forecast.map((row) => [row.product.id, row]));
  const atRisk = forecast.filter((row) => row.level !== "ok");
  const shortages = forecast.filter((row) => row.level === "falta").length;
  const categories = [...new Set(products.map((product) => product.category).filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const needle = catalogKey(query);
  const visible = products.filter(
    (product) =>
      (categoryFilter === "todas" || (categoryFilter === "sem" ? !product.category : product.category === categoryFilter)) &&
      (!needle || catalogKey(`${product.name} ${product.category ?? ""} ${product.supplier ?? ""} ${product.barcode ?? ""}`).includes(needle)),
  );
  const expiring = products
    .map((product) => ({ product, days: daysToExpiry(product.expiryDate, range.start) }))
    .flatMap((row) => (row.days !== null && row.days <= EXPIRY_WARNING_DAYS ? [{ product: row.product, days: row.days }] : []))
    .sort((a, b) => a.days - b.days);

  /** Cria uma solicitacao de compra com o que vai faltar ou esta no minimo (o admin aprova em Compras). */
  async function suggestPurchase() {
    const items: PurchaseItem[] = [];
    for (const product of products) {
      const row = forecastByProduct.get(product.id);
      const isLow = product.quantity <= product.minQuantity;
      if (!isLow && (!row || row.level === "ok")) continue;
      const target = Math.max(product.minQuantity * 2, (row?.needed ?? 0) + product.minQuantity);
      items.push({ productId: product.id, name: product.name, quantity: Math.max(1, Math.ceil(target - product.quantity)), unitCost: product.cost });
    }
    if (items.length === 0) return void toast.info("Nada para comprar agora: nenhum produto vai faltar nem está no mínimo.");
    setSuggesting(true);
    try {
      await createPurchase(
        session,
        {
          items,
          justification: "Sugestão automática do estoque: produtos que estão no mínimo ou que vão faltar pela previsão dos atendimentos marcados.",
          urgency: shortages > 0 ? "alta" : "media",
        },
        adminIds,
      );
      toast.success(`Solicitação criada com ${items.length} item(ns). Aguarde a aprovação em Compras.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setSuggesting(false);
  }

  function findByBarcode(code: string) {
    const found = products.find((product) => product.barcode === code);
    if (!found) return void toast.info(`Código ${code} não cadastrado. Cadastre o produto e leia o código no campo "Código de barras".`);
    if (isAdmin) setEditing(found);
    else toast.info(`${found.name}: saldo ${formatQty(found.quantity, found.unit)}${hasPack(found) ? ` (${packsText(found.quantity, found)})` : ""}.`);
  }

  return (
    <>
      <PageHeader title="Estoque" description="Os materiais dos procedimentos saem daqui automaticamente a cada atendimento concluído.">
        <BarcodeScanButton onScan={findByBarcode} label="Achar por código" />
        {isAdmin && <CatalogImport label="Itens comuns de clínica" />}
        {isAdmin && (
          <Button onClick={() => setEditing("new")}>
            <Plus /> Novo produto
          </Button>
        )}
      </PageHeader>

      {atRisk.length > 0 && (
        <Alert variant={shortages > 0 ? "destructive" : "default"}>
          <AlertTriangle />
          <AlertTitle>Fique de olho no estoque</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 grid gap-1">
              {atRisk.slice(0, 6).map((row) => (
                <li key={row.product.id}>
                  <strong>{row.product.name}</strong>: {forecastText(row)}
                </li>
              ))}
            </ul>
            {atRisk.length > 6 && <p className="mt-1">E mais {atRisk.length - 6} produto(s) na tabela abaixo.</p>}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button size="sm" variant="outline" onClick={suggestPurchase} disabled={suggesting}>
                {suggesting && <Spinner />} Gerar compra sugerida
              </Button>
              <Link href="/compras" className="font-medium underline underline-offset-4">
                Solicitar compra manualmente
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {expiring.length > 0 && (
        <Alert variant={expiring.some((row) => row.days < 0) ? "destructive" : "default"}>
          <AlertTriangle />
          <AlertTitle>Validade</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 grid gap-1">
              {expiring.slice(0, 6).map(({ product, days }) => (
                <li key={product.id}>
                  <strong>{product.name}</strong>
                  {product.lot ? ` (lote ${product.lot})` : ""}: {days < 0 ? `vencido há ${-days} dia(s)` : days === 0 ? "vence hoje" : `vence em ${days} dia(s)`}.
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Produtos" value={String(products.length)} icon={Boxes} />
        <StatCard
          title="Abaixo do mínimo"
          value={String(low.length)}
          icon={AlertTriangle}
          tone={low.length ? "warning" : "success"}
        />
        <StatCard
          title={`Vai faltar (${FORECAST_DAYS} dias)`}
          value={String(shortages)}
          hint="Pelos atendimentos marcados"
          icon={AlertTriangle}
          tone={shortages ? "destructive" : "success"}
        />
        {isAdmin && <StatCard title="Valor em estoque" value={formatMoney(value)} icon={Wallet} />}
      </div>

      {isAdmin && awaiting.data.length > 0 && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Retiradas para conferir</AlertTitle>
          <AlertDescription>
            {awaiting.data.length} retirada(s) de estoque feitas pela equipe esperam a sua conferência (abra “Controle de uso”). O que não tiver autorização pode ser cobrado no salário.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="produtos">
        <TabsList className="h-auto! flex-wrap justify-start">
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="consumo">Consumo padrão</TabsTrigger>
          <TabsTrigger value="movimentacoes">Movimentações</TabsTrigger>
          {isAdmin && <TabsTrigger value="controle">Controle de uso{awaiting.data.length > 0 ? ` (${awaiting.data.length})` : ""}</TabsTrigger>}
        </TabsList>
        <TabsContent value="consumo">
          <StandardUsage />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="controle">
            <UsageControl />
          </TabsContent>
        )}
        <TabsContent value="produtos">
          {loading ? (
            <LoadingBlock />
          ) : products.length === 0 ? (
            <EmptyState
              icon={Package}
              title="Estoque vazio"
              description={
                isAdmin
                  ? "Cadastre os produtos ou use “Itens comuns de clínica” para começar com uma lista pronta (descartáveis, injetáveis, facial, corporal, limpeza...)."
                  : "Peça à administração para cadastrar os produtos."
              }
            />
          ) : (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-48 flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-8 text-ellipsis"
                    placeholder="Buscar produto, categoria, fornecedor ou código"
                    aria-label="Buscar no estoque"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-full sm:w-52" aria-label="Filtrar por categoria">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    <SelectItem value="todas">Todas as categorias</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                    <SelectItem value="sem">Sem categoria</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-sm text-muted-foreground">
                  {visible.length} de {products.length}
                </span>
              </div>
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Mínimo</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Custo</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Previsto ({FORECAST_DAYS} dias)</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="w-0" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((product) => {
                    const row = forecastByProduct.get(product.id);
                    return (
                    <TableRow key={product.id}>
                      <TableCell className="whitespace-normal break-words">
                        <span className="font-medium">{product.name}</span>
                        {product.category && <span className="block text-xs text-muted-foreground">{product.category}</span>}
                        {product.supplier && <span className="block text-xs text-muted-foreground">{product.supplier}</span>}
                        {product.expiryDate && (
                          <span className="block text-xs text-muted-foreground">
                            {product.lot ? `Lote ${product.lot} · ` : ""}validade {formatDate(product.expiryDate)}
                          </span>
                        )}
                        {row && row.usedBy.length > 0 && (
                          <span className="line-clamp-2 max-w-72 text-xs break-words text-muted-foreground sm:line-clamp-1" title={row.usedBy.map((use) => `${use.procedureName} (${use.quantity})`).join(", ")}>
                            Usado em: {row.usedBy.map((use) => `${use.procedureName} (${use.quantity})`).join(", ")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {decimalText(product.quantity)} <span className="text-xs text-muted-foreground">{pluralUnit(product.unit, product.quantity)}</span>
                        {hasPack(product) && <span className="block text-xs text-muted-foreground">{packsText(product.quantity, product)}</span>}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {decimalText(product.minQuantity)}
                        {hasPack(product) && <span className="block text-xs text-muted-foreground">{formatQty(toPacks(product.minQuantity, product), product.packLabel)}</span>}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {formatMoney(packCost(product))}
                        <span className="block text-xs text-muted-foreground">por {hasPack(product) ? product.packLabel : product.unit}</span>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {row && row.needed > 0 ? (
                          <>
                            {decimalText(row.needed)} <span className="text-xs text-muted-foreground">{pluralUnit(product.unit, row.needed)}</span>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <StockBadge product={product} />
                          {row?.level === "falta" && <Badge variant="destructive">Vai faltar</Badge>}
                          {row?.level === "baixo" && row.needed > 0 && (
                            <Badge variant="outline" className="border-warning/40 bg-warning/15">
                              Ficará no mínimo
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => setMovingId(product.id)}>
                            <ArrowDownUp /> <span className="hidden sm:inline">Movimentar</span>
                          </Button>
                          {isAdmin && (
                            <Button variant="ghost" size="icon-sm" aria-label={`Editar ${product.name}`} onClick={() => setEditing(product)}>
                              <Pencil />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {visible.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nenhum produto encontrado com esse filtro.</p>}
            </div>
            </div>
          )}
        </TabsContent>
        <TabsContent value="movimentacoes">
          <Movements />
        </TabsContent>
      </Tabs>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo produto" : "Editar produto"}</DialogTitle>
            <DialogDescription>O saldo muda apenas por movimentações, compras recebidas e atendimentos.</DialogDescription>
          </DialogHeader>
          {editing && <ProductForm product={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!moving} onOpenChange={(open) => !open && setMovingId(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Movimentar {moving?.name}</DialogTitle>
            <DialogDescription>Registre entradas, saídas avulsas ou corrija o saldo após uma contagem.</DialogDescription>
          </DialogHeader>
          {moving && <MovementForm product={moving} onDone={() => setMovingId(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
