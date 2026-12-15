"use client";

import { Archive, ArchiveRestore, Building2, ExternalLink, Globe, Mail, MessageCircle, Pencil, Phone, Plus, Search, TrendingDown, TrendingUp, Truck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { AdminOnly, ConfirmDialog, EmptyState, Field, LoadingBlock, PageHeader, PhoneInput, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useProducts, useSuppliers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { catalogKey } from "@/lib/catalog";
import { saveSupplier, setSupplierActive, type SupplierInput } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatDateTime, formatMoney, formatPhone, initials } from "@/lib/format";
import { toE164BR } from "@/lib/sms";
import { whatsappLinkTo } from "@/lib/sms-client";
import { formatDocument, formatPrice, priceHistory, purchasesOf, sparklinePoints, supplierSearchKey, supplierTotals, type PriceRow } from "@/lib/suppliers";
import { PURCHASE_STATUS_LABEL, type Purchase, type Supplier, type SupplierPrice, type WithId } from "@/lib/types";
import { purchaseTitle } from "@/lib/actions";
import { cn } from "@/lib/utils";

/** Link para ligar: `tel:+5511...` (o telefone fica guardado so com os numeros). */
const telLink = (phone: string) => `tel:${toE164BR(phone) ?? phone}`;

const TONES = ["sage", "moss", "teal", "sky", "iris", "rose", "clay", "sand"] as const;
const toneOf = (name: string) => TONES[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TONES.length];

/** Quadrado com as iniciais, num tom suave que depende do nome (o mesmo fornecedor tem sempre a mesma cor). */
function SupplierMark({ name, className }: { name: string; className?: string }) {
  return <span className={cn("fm-av flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-semibold", `fm-av-${toneOf(name)}`, className)}>{initials(name)}</span>;
}

function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const points = sparklinePoints(values);
  if (!points) return null;
  return (
    <svg viewBox="0 0 72 22" aria-hidden className={cn("h-6 w-[4.5rem] shrink-0", className)}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Quanto o ultimo preco mudou sobre o anterior: verde quando ficou mais barato, vermelho quando subiu. */
function ChangeBadge({ change }: { change: number | null }) {
  if (change === null) return <Badge variant="outline">1ª compra</Badge>;
  if (change === 0) return <Badge variant="outline">Igual</Badge>;
  const cheaper = change < 0;
  const Icon = cheaper ? TrendingDown : TrendingUp;
  return (
    <Badge variant="outline" className={cn("gap-1 tabular-nums", cheaper ? "border-success/40 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive")}>
      <Icon className="size-3" /> {Math.abs(change).toLocaleString("pt-BR")}%
    </Badge>
  );
}

function PriceList({ rows }: { rows: PriceRow[] }) {
  return (
    <ul className="grid gap-2">
      {rows.map((row) => (
        <li key={row.key} className="rounded-xl border bg-card p-3">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">{row.productName}</p>
                <p className="text-xs text-muted-foreground">
                  Último: <strong className="text-foreground">{formatPrice(row.last.unitCost, row.last)}</strong> · {formatDate(row.last.date)}
                </p>
              </div>
              <Sparkline values={row.entries.map((entry) => entry.unitCost)} className={row.change !== null && row.change > 0 ? "text-destructive" : "text-primary"} />
              <ChangeBadge change={row.change} />
            </summary>
            <div className="mt-3 grid gap-2 border-t pt-3 text-xs">
              <p className="text-muted-foreground">
                Menor {formatPrice(row.min, row.last)} · média {formatPrice(row.average, row.last)} · maior {formatPrice(row.max, row.last)} · {row.entries.length} {row.entries.length === 1 ? "compra" : "compras"}
              </p>
              <ul className="grid gap-1">
                {[...row.entries].reverse().map((entry) => (
                  <li key={entry.id} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{formatDate(entry.date)}</span>
                    <span className="tabular-nums">{formatPrice(entry.unitCost, entry)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-heading text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Line({ icon: Icon, children }: { icon: typeof Phone; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

function SupplierDetail({ supplier, purchases, linkedProducts, onEdit }: { supplier: WithId<Supplier>; purchases: WithId<Purchase>[]; linkedProducts: string[]; onEdit: () => void }) {
  const session = useSession();
  const prices = useList<SupplierPrice>(`${session.base}/supplierPrices/${supplier.id}`);
  const rows = useMemo(() => priceHistory(prices.data), [prices.data]);
  const mine = purchasesOf(purchases, supplier.id);
  const totals = supplierTotals(purchases, supplier.id);
  const [pending, setPending] = useState(false);

  async function toggle() {
    setPending(true);
    try {
      await setSupplierActive(supplier, session.base, !supplier.active);
      toast.success(supplier.active ? "Fornecedor arquivado. O histórico continua aqui." : "Fornecedor reativado.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Tabs defaultValue="dados">
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="dados">Dados</TabsTrigger>
        <TabsTrigger value="compras">Compras{mine.length > 0 && ` (${mine.length})`}</TabsTrigger>
        <TabsTrigger value="precos">Preços</TabsTrigger>
      </TabsList>

      <TabsContent value="dados" className="grid gap-4 pt-2">
        <ul className="grid gap-2.5">
          {supplier.contact && <Line icon={Building2}>{supplier.contact}</Line>}
          {supplier.phone && (
            <Line icon={Phone}>
              {formatPhone(supplier.phone)}{" "}
              <a href={telLink(supplier.phone)} className="ml-1 font-medium text-primary underline-offset-4 hover:underline">
                Ligar
              </a>{" "}
              <a href={whatsappLinkTo(supplier.phone, `Olá! Aqui é da ${session.clinic.name}.`)} target="_blank" rel="noreferrer" className="ml-1 font-medium text-primary underline-offset-4 hover:underline">
                WhatsApp
              </a>
            </Line>
          )}
          {supplier.email && (
            <Line icon={Mail}>
              <a href={`mailto:${supplier.email}`} className="underline-offset-4 hover:underline">
                {supplier.email}
              </a>
            </Line>
          )}
          {supplier.site && (
            <Line icon={Globe}>
              <a href={supplier.site} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                {supplier.site.replace(/^https?:\/\//, "")}
              </a>
            </Line>
          )}
          {supplier.document && <Line icon={Building2}>{supplier.document.length === 14 ? "CNPJ" : "CPF"} {formatDocument(supplier.document)}</Line>}
          {supplier.city && <Line icon={Truck}>{supplier.city}</Line>}
        </ul>
        {supplier.supplies && (
          <div>
            <p className="text-xs font-medium text-muted-foreground">O que fornece</p>
            <p className="text-sm break-words">{supplier.supplies}</p>
          </div>
        )}
        {supplier.terms && (
          <div>
            <p className="text-xs font-medium text-muted-foreground">Combinados (prazo, entrega, pedido mínimo)</p>
            <p className="text-sm break-words">{supplier.terms}</p>
          </div>
        )}
        {supplier.notes && (
          <div>
            <p className="text-xs font-medium text-muted-foreground">Observações</p>
            <p className="text-sm whitespace-pre-line break-words">{supplier.notes}</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {linkedProducts.length > 0 ? `${linkedProducts.length} produto(s) do estoque ligados a este fornecedor: ${linkedProducts.slice(0, 6).join(", ")}${linkedProducts.length > 6 ? "..." : ""}.` : "Nenhum produto do estoque está ligado a este fornecedor ainda (escolha-o no cadastro do produto)."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onEdit}>
            <Pencil /> Editar
          </Button>
          {supplier.active ? (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" disabled={pending}>
                  <Archive /> Arquivar
                </Button>
              }
              title="Arquivar este fornecedor?"
              description="Ele deixa de aparecer nas escolhas (produtos e compras), mas as compras e os preços já registrados continuam aqui. Você pode reativar quando quiser."
              confirmLabel="Arquivar"
              onConfirm={toggle}
            />
          ) : (
            <Button variant="outline" disabled={pending} onClick={toggle}>
              <ArchiveRestore /> Reativar
            </Button>
          )}
        </div>
      </TabsContent>

      <TabsContent value="compras" className="grid gap-3 pt-2">
        <div className="grid grid-cols-3 gap-2">
          <Metric label="Compras recebidas" value={String(totals.count)} />
          <Metric label="Total comprado" value={formatMoney(totals.total)} />
          <Metric label="Última compra" value={totals.lastAt ? formatDate(new Date(totals.lastAt).toISOString().slice(0, 10)) : "—"} />
        </div>
        {mine.length === 0 ? (
          <EmptyState icon={Truck} title="Nenhuma compra ligada a este fornecedor" description="Escolha o fornecedor ao receber uma compra em Compras: ela passa a aparecer aqui, com os preços pagos." />
        ) : (
          <ul className="grid gap-2">
            {mine.map((purchase) => (
              <li key={purchase.id} className="flex items-start justify-between gap-3 rounded-xl border bg-card p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium break-words">{purchaseTitle(purchase)}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(purchase.receivedAt ?? purchase.createdAt)} · {PURCHASE_STATUS_LABEL[purchase.status]}
                  </p>
                </div>
                <span className="shrink-0 font-medium tabular-nums">{formatMoney(purchase.total)}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/compras" className="flex w-fit items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
          Ir para Compras <ExternalLink className="size-3.5" />
        </Link>
      </TabsContent>

      <TabsContent value="precos" className="grid gap-3 pt-2">
        {prices.loading ? (
          <LoadingBlock />
        ) : rows.length === 0 ? (
          <EmptyState icon={TrendingUp} title="Ainda sem preços" description="Quando uma compra deste fornecedor for recebida, o preço pago por cada item entra aqui, com a variação entre uma compra e outra." />
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Toque em um produto para ver cada compra. Verde: ficou mais barato que na compra anterior. Vermelho: subiu.</p>
            <PriceList rows={rows} />
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}

const EMPTY: SupplierInput = { name: "", contact: "", phone: "", email: "", document: "", city: "", site: "", supplies: "", terms: "", notes: "" };

function SupplierForm({ supplier, linkedProductIds, onDone }: { supplier: WithId<Supplier> | null; linkedProductIds: string[]; onDone: (id: string) => void }) {
  const session = useSession();
  const [form, setForm] = useState<SupplierInput>(
    supplier
      ? {
          name: supplier.name,
          contact: supplier.contact ?? "",
          phone: formatPhone(supplier.phone ?? ""),
          email: supplier.email ?? "",
          document: formatDocument(supplier.document ?? ""),
          city: supplier.city ?? "",
          site: supplier.site ?? "",
          supplies: supplier.supplies ?? "",
          terms: supplier.terms ?? "",
          notes: supplier.notes ?? "",
        }
      : EMPTY,
  );
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<SupplierInput>) => setForm((prev) => ({ ...prev, ...patch }));
  const text = (key: keyof SupplierInput) => ({ value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [key]: event.target.value }) });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const id = await saveSupplier(session, supplier?.id ?? null, form, linkedProductIds);
      toast.success(supplier ? "Fornecedor atualizado." : "Fornecedor cadastrado.");
      onDone(id);
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Nome do fornecedor">{(id) => <Input id={id} required maxLength={80} autoFocus={!supplier} placeholder="Ex.: Distribuidora Pele & Saúde" {...text("name")} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Pessoa de contato" hint="Representante ou vendedor.">
          {(id) => <Input id={id} maxLength={80} {...text("contact")} />}
        </Field>
        <Field label="Telefone ou WhatsApp">{(id) => <PhoneInput id={id} value={form.phone} onChange={(event) => set({ phone: event.target.value })} />}</Field>
        <Field label="E-mail">{(id) => <Input id={id} type="email" maxLength={120} {...text("email")} />}</Field>
        <Field label="CNPJ ou CPF (opcional)">{(id) => <Input id={id} inputMode="numeric" maxLength={18} placeholder="Só os números" {...text("document")} />}</Field>
        <Field label="Cidade">{(id) => <Input id={id} maxLength={60} {...text("city")} />}</Field>
        <Field label="Site ou loja online">{(id) => <Input id={id} inputMode="url" maxLength={120} placeholder="www.exemplo.com.br" {...text("site")} />}</Field>
      </div>
      <Field label="O que fornece" hint="Ex.: injetáveis, descartáveis, cosméticos.">
        {(id) => <Input id={id} maxLength={200} {...text("supplies")} />}
      </Field>
      <Field label="Combinados" hint="Prazo de pagamento, prazo de entrega, pedido mínimo.">
        {(id) => <Input id={id} maxLength={200} placeholder="Ex.: 30 dias para pagar; entrega em 3 dias úteis" {...text("terms")} />}
      </Field>
      <Field label="Observações">{(id) => <Textarea id={id} rows={3} maxLength={500} {...text("notes")} />}</Field>
      <DialogFooter>
        <SubmitButton pending={pending}>{supplier ? "Salvar" : "Cadastrar fornecedor"}</SubmitButton>
      </DialogFooter>
    </form>
  );
}

function SuppliersContent() {
  const session = useSession();
  const { suppliers, loading } = useSuppliers();
  const { products } = useProducts();
  const purchasesQuery = useList<Purchase>(`${session.base}/purchases`);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"ativos" | "arquivados">("ativos");
  const [editing, setEditing] = useState<WithId<Supplier> | "novo" | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  const needle = catalogKey(query);
  const shown = suppliers.filter((supplier) => (tab === "ativos" ? supplier.active : !supplier.active) && (!needle || supplierSearchKey(supplier).includes(needle)));
  const archived = suppliers.filter((supplier) => !supplier.active).length;
  const viewing = suppliers.find((supplier) => supplier.id === viewingId) ?? null;
  const productsOf = (id: string) => products.filter((product) => product.supplierId === id);

  return (
    <>
      <PageHeader title="Fornecedores" description="Contatos, compras feitas e histórico de preços pagos a cada fornecedor.">
        <Button onClick={() => setEditing("novo")}>
          <Plus /> Novo fornecedor
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar fornecedor, contato ou produto" aria-label="Buscar fornecedor" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
          <TabsList>
            <TabsTrigger value="ativos">Ativos</TabsTrigger>
            <TabsTrigger value="arquivados">Arquivados{archived > 0 && ` (${archived})`}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {loading ? (
        <LoadingBlock />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={suppliers.length === 0 ? "Nenhum fornecedor cadastrado" : tab === "ativos" ? "Nenhum fornecedor encontrado" : "Nada arquivado"}
          description={suppliers.length === 0 ? "Cadastre quem vende para a clínica: depois escolha o fornecedor nos produtos e ao receber uma compra, e os preços pagos ficam guardados." : "Mude a busca ou a aba."}
        >
          {suppliers.length === 0 && (
            <Button onClick={() => setEditing("novo")}>
              <Plus /> Cadastrar o primeiro
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((supplier) => {
            const totals = supplierTotals(purchasesQuery.data, supplier.id);
            return (
              <Card key={supplier.id} className={cn(!supplier.active && "opacity-75")}>
                <CardContent className="flex items-start gap-3">
                  <SupplierMark name={supplier.name} />
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setViewingId(supplier.id)} className="text-left font-medium break-words underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none">
                      {supplier.name}
                    </button>
                    {(supplier.supplies || supplier.city) && <p className="text-xs break-words text-muted-foreground">{[supplier.supplies, supplier.city].filter(Boolean).join(" · ")}</p>}
                    {supplier.contact && <p className="text-xs break-words text-muted-foreground">Contato: {supplier.contact}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {supplier.phone && (
                        <>
                          <Button asChild variant="outline" size="xs">
                            <a href={telLink(supplier.phone)} aria-label={`Ligar para ${supplier.name}`}>
                              <Phone /> {formatPhone(supplier.phone)}
                            </a>
                          </Button>
                          <Button asChild variant="outline" size="xs">
                            <a href={whatsappLinkTo(supplier.phone, `Olá! Aqui é da ${session.clinic.name}.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${supplier.name}`}>
                              <MessageCircle /> WhatsApp
                            </a>
                          </Button>
                        </>
                      )}
                      {supplier.email && (
                        <Button asChild variant="outline" size="xs">
                          <a href={`mailto:${supplier.email}`} aria-label={`E-mail para ${supplier.name}`}>
                            <Mail /> E-mail
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                    {totals.count > 0 ? (
                      <>
                        <p className="font-medium text-foreground tabular-nums">{formatMoney(totals.total)}</p>
                        <p>
                          {totals.count} {totals.count === 1 ? "compra" : "compras"}
                        </p>
                      </>
                    ) : (
                      <p>Sem compras</p>
                    )}
                    <Button variant="ghost" size="xs" className="mt-1" onClick={() => setViewingId(supplier.id)}>
                      Ver
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewingId(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {viewing?.name}
              {viewing && !viewing.active && <Badge variant="secondary">Arquivado</Badge>}
            </DialogTitle>
            <DialogDescription>Dados de contato, compras recebidas e os preços pagos.</DialogDescription>
          </DialogHeader>
          {viewing && (
            <SupplierDetail
              supplier={viewing}
              purchases={purchasesQuery.data}
              linkedProducts={productsOf(viewing.id).map((product) => product.name)}
              onEdit={() => {
                setEditing(viewing);
                setViewingId(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing === "novo" ? "Novo fornecedor" : "Editar fornecedor"}</DialogTitle>
            <DialogDescription>Só o nome é obrigatório. O resto ajuda a achar e chamar o fornecedor rápido.</DialogDescription>
          </DialogHeader>
          {editing && (
            <SupplierForm
              supplier={editing === "novo" ? null : editing}
              linkedProductIds={editing === "novo" ? [] : productsOf(editing.id).map((product) => product.id)}
              onDone={(id) => {
                setEditing(null);
                setViewingId(id);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function SuppliersPage() {
  return (
    <AdminOnly>
      <SuppliersContent />
    </AdminOnly>
  );
}
