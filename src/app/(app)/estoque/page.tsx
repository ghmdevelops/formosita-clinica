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
import { useAppointmentsBetween, useMembers, useProcedures, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createPurchase, moveStock, patchItem, removeItem, saveItem } from "@/lib/actions";
import { PRODUCT_CATEGORIES, STOCK_UNITS, catalogKey } from "@/lib/catalog";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatMoney, toISODate, todayISO } from "@/lib/format";
import { daysToExpiry, EXPIRY_WARNING_DAYS, stockForecast, type StockForecastRow } from "@/lib/stock";
import type { MovementType, Product, PurchaseItem, StockMovement, WithId } from "@/lib/types";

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

function ProductForm({ product, onDone }: { product: WithId<Product> | null; onDone: () => void }) {
  const { base } = useSession();
  const [form, setForm] = useState({
    name: product?.name ?? "",
    unit: product?.unit ?? "un",
    quantity: String(product?.quantity ?? 0),
    minQuantity: String(product?.minQuantity ?? 0),
    cost: product?.cost ?? 0,
    supplier: product?.supplier ?? "",
    category: product?.category ?? "",
    barcode: product?.barcode ?? "",
    lot: product?.lot ?? "",
    expiryDate: product?.expiryDate ?? "",
  });
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const details = {
        name: form.name.trim(),
        unit: form.unit.trim() || "un",
        minQuantity: toNumber(form.minQuantity) || 0,
        cost: form.cost,
      };
      const supplier = form.supplier.trim();
      const extras = { barcode: form.barcode.trim(), lot: form.lot.trim(), expiryDate: form.expiryDate, category: form.category.trim() };
      // O saldo de um produto existente so muda por movimentacao: a edicao usa update() e nao toca em `quantity`.
      if (product) {
        await patchItem(`${base}/products/${product.id}`, {
          ...details,
          supplier: supplier || null,
          barcode: extras.barcode || null,
          category: extras.category || null,
          lot: extras.lot || null,
          expiryDate: extras.expiryDate || null,
        });
      } else {
        await saveItem<Product>(`${base}/products`, null, {
          ...details,
          supplier,
          ...(extras.barcode ? { barcode: extras.barcode } : {}),
          ...(extras.category ? { category: extras.category } : {}),
          ...(extras.lot ? { lot: extras.lot } : {}),
          ...(extras.expiryDate ? { expiryDate: extras.expiryDate } : {}),
          quantity: toNumber(form.quantity) || 0,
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
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Nome do produto">
        {(id) => <Input id={id} required value={form.name} onChange={(e) => set({ name: e.target.value })} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Unidade" hint="un, ml, frasco, caixa...">
          {(id) => <Input id={id} required list="unidades-estoque" value={form.unit} onChange={(e) => set({ unit: e.target.value })} />}
        </Field>
        <Field label="Custo unitário">{(id) => <MoneyInput id={id} value={form.cost} onChange={(cost) => set({ cost })} />}</Field>
        {!product && (
          <Field label="Saldo inicial">
            {(id) => <Input id={id} inputMode="decimal" value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />}
          </Field>
        )}
        <Field label="Estoque mínimo" hint="Avisa quando chegar aqui.">
          {(id) => <Input id={id} inputMode="decimal" value={form.minQuantity} onChange={(e) => set({ minQuantity: e.target.value })} />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Categoria" hint="Agrupa e filtra o estoque (ex.: Facial, Descartáveis e EPI).">
          {(id) => <Input id={id} list="categorias-estoque" maxLength={60} value={form.category} onChange={(e) => set({ category: e.target.value })} />}
        </Field>
        <Field label="Fornecedor (opcional)">
          {(id) => <Input id={id} value={form.supplier} onChange={(e) => set({ supplier: e.target.value })} />}
        </Field>
      </div>
      <datalist id="unidades-estoque">
        {STOCK_UNITS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <datalist id="categorias-estoque">
        {PRODUCT_CATEGORIES.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Lote (opcional)">{(id) => <Input id={id} maxLength={40} value={form.lot} onChange={(e) => set({ lot: e.target.value })} />}</Field>
        <Field label="Validade (opcional)" hint="Avisamos 30 dias antes de vencer.">
          {(id) => <Input id={id} type="date" value={form.expiryDate} onChange={(e) => set({ expiryDate: e.target.value })} />}
        </Field>
      </div>
      <Field label="Código de barras (opcional)">
        {(id) => (
          <div className="flex gap-2">
            <Input id={id} inputMode="numeric" maxLength={40} value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} />
            <BarcodeScanButton onScan={(barcode) => set({ barcode })} label="Ler" />
          </div>
        )}
      </Field>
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
  const [type, setType] = useState<MovementType>("entrada");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amount = toNumber(quantity);
    if (!(amount >= 0) || (type !== "ajuste" && amount === 0)) {
      toast.error("Informe uma quantidade válida.");
      return;
    }
    setPending(true);
    try {
      await moveStock(session, product, type, amount, reason.trim());
      toast.success("Movimentação registrada.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Saldo atual: <strong className="text-foreground">{product.quantity} {product.unit}</strong>
      </p>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Tipo">
          {(id) => (
            <Select value={type} onValueChange={(value) => setType(value as MovementType)}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MOVEMENT_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={type === "ajuste" ? "Novo saldo" : "Quantidade"}>
          {(id) => <Input id={id} inputMode="decimal" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />}
        </Field>
      </div>
      <Field label="Motivo" hint="Ex.: perda, vencimento, contagem de inventário, doação.">
        {(id) => <Input id={id} required value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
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
              <TableCell>
                <span className="font-medium">{movement.productName}</span>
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
  if (needed === 0) return `o saldo (${product.quantity} ${product.unit}) já está no mínimo (${product.minQuantity}) e é usado em: ${procedures}.`;
  const effect =
    shortfall > 0
      ? `o saldo é ${product.quantity} ${product.unit}: faltam ${shortfall} ${product.unit}`
      : `o saldo cai para ${after} ${product.unit}, no mínimo (${product.minQuantity})`;
  return `os atendimentos marcados nos próximos ${FORECAST_DAYS} dias (${procedures}) vão usar ${needed} ${product.unit}; ${effect}.`;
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
    else toast.info(`${found.name}: saldo ${found.quantity} ${found.unit}.`);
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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

      <Tabs defaultValue="produtos">
        <TabsList>
          <TabsTrigger value="produtos">Produtos</TabsTrigger>
          <TabsTrigger value="movimentacoes">Movimentações</TabsTrigger>
        </TabsList>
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
                    className="pl-8"
                    placeholder="Buscar produto, categoria, fornecedor ou código"
                    aria-label="Buscar no estoque"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-52" aria-label="Filtrar por categoria">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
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
                      <TableCell>
                        <span className="font-medium">{product.name}</span>
                        {product.category && <span className="block text-xs text-muted-foreground">{product.category}</span>}
                        {product.supplier && <span className="block text-xs text-muted-foreground">{product.supplier}</span>}
                        {product.expiryDate && (
                          <span className="block text-xs text-muted-foreground">
                            {product.lot ? `Lote ${product.lot} · ` : ""}validade {formatDate(product.expiryDate)}
                          </span>
                        )}
                        {row && row.usedBy.length > 0 && (
                          <span className="block max-w-72 truncate text-xs text-muted-foreground" title={row.usedBy.map((use) => `${use.procedureName} (${use.quantity})`).join(", ")}>
                            Usado em: {row.usedBy.map((use) => `${use.procedureName} (${use.quantity})`).join(", ")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {product.quantity} <span className="text-xs text-muted-foreground">{product.unit}</span>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">{product.minQuantity}</TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">{formatMoney(product.cost)}</TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {row && row.needed > 0 ? (
                          <>
                            {row.needed} <span className="text-xs text-muted-foreground">{product.unit}</span>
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo produto" : "Editar produto"}</DialogTitle>
            <DialogDescription>O saldo muda apenas por movimentações, compras recebidas e atendimentos.</DialogDescription>
          </DialogHeader>
          {editing && <ProductForm product={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      <Dialog open={!!moving} onOpenChange={(open) => !open && setMovingId(null)}>
        <DialogContent>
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
