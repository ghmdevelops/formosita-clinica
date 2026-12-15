"use client";

import { FlaskConical, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { EmptyState, Field, LoadingBlock, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProcedures, useProducts } from "@/hooks/use-clinic";
import { patchItem } from "@/lib/actions";
import { catalogKey } from "@/lib/catalog";
import { errorMessage } from "@/lib/firebase";
import { formatMoney } from "@/lib/format";
import { round3 } from "@/lib/stock-control";
import type { Procedure, Product, WithId } from "@/lib/types";
import { formatQty } from "@/lib/units";

const decimal = (value: number) => String(value).replace(".", ",");
const parse = (text: string) => round3(Number(text.replace(",", ".")));

/** Custo do material de UM atendimento (centavos): custo unitario x quantidade padrao. */
export function materialCost(materials: Record<string, number> | undefined, products: Map<string, WithId<Product>>): number {
  return Object.entries(materials ?? {}).reduce((sum, [productId, quantity]) => sum + Math.round((products.get(productId)?.cost ?? 0) * quantity), 0);
}

function MaterialsDialog({ procedure, products, onClose }: { procedure: WithId<Procedure>; products: WithId<Product>[]; onClose: () => void }) {
  const { base } = useSession();
  const [rows, setRows] = useState(() => Object.entries(procedure.materials ?? {}).map(([productId, quantity]) => ({ productId, quantity: decimal(quantity) })));
  const [pending, setPending] = useState(false);
  const unit = (productId: string) => products.find((product) => product.id === productId)?.unit ?? "";
  const setRow = (index: number, patch: Partial<(typeof rows)[number]>) => setRows((prev) => prev.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const map: Record<string, number> = {};
    for (const row of rows) {
      const quantity = parse(row.quantity);
      if (!row.productId || !(quantity > 0)) return void toast.error("Escolha o produto e informe uma quantidade maior que zero em cada linha.");
      if (map[row.productId] !== undefined) return void toast.error("O mesmo produto aparece duas vezes. Some as quantidades em uma linha.");
      map[row.productId] = quantity;
    }
    setPending(true);
    try {
      await patchItem(`${base}/procedures/${procedure.id}`, { materials: Object.keys(map).length ? map : null }, procedure.name);
      toast.success("Consumo padrão salvo.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Consumo padrão: {procedure.name}</DialogTitle>
          <DialogDescription>Quanto de cada produto este procedimento usa em UM atendimento (em ml, unidades, gramas...). É o que sai do estoque ao concluir.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">Nenhum produto. Este procedimento não baixa nada do estoque.</p>}
          {rows.map((row, index) => (
            <div key={index} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
              <Field label={index === 0 ? "Produto" : ""}>
                {(id) => (
                  <Select value={row.productId} onValueChange={(value) => setRow(index, { productId: value })}>
                    <SelectTrigger id={id} className="w-full">
                      <SelectValue placeholder="Escolha" />
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((product) => (
                        <SelectItem key={product.id} value={product.id} disabled={rows.some((other, at) => at !== index && other.productId === product.id)}>
                          {product.name} ({product.unit})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={index === 0 ? `Quantidade${unit(row.productId) ? ` (${unit(row.productId)})` : ""}` : ""}>
                {(id) => <Input id={id} inputMode="decimal" placeholder="Ex.: 2 ou 0,5" value={row.quantity} onChange={(event) => setRow(index, { quantity: event.target.value })} />}
              </Field>
              <Button type="button" variant="ghost" size="icon" aria-label="Remover produto" onClick={() => setRows((prev) => prev.filter((_, at) => at !== index))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" className="justify-self-start" onClick={() => setRows((prev) => [...prev, { productId: "", quantity: "" }])}>
            <Plus /> Adicionar produto
          </Button>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <SubmitButton pending={pending}>Salvar</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Consumo padrao por procedimento: quanto de cada produto (ml, unidades...) um atendimento usa. Aparece sozinho na hora de
 * agendar, e e o que baixa do estoque ao concluir; usar mais que isso exige explicacao e a gestao confere (Controle de uso).
 */
export function StandardUsage() {
  const { isAdmin } = useSession();
  const { procedures, loading } = useProcedures();
  const { products } = useProducts();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<WithId<Procedure> | null>(null);
  const byId = new Map(products.map((product) => [product.id, product]));
  const needle = catalogKey(query);
  const visible = procedures.filter((procedure) => procedure.active !== false && (!needle || catalogKey(`${procedure.name} ${procedure.category}`).includes(needle)));
  const missing = visible.filter((procedure) => Object.keys(procedure.materials ?? {}).length === 0).length;

  if (loading) return <LoadingBlock />;
  if (procedures.length === 0) return <EmptyState icon={FlaskConical} title="Nenhum procedimento" description="Cadastre os procedimentos para definir o que cada um consome do estoque." />;

  return (
    <div className="grid gap-4">
      <Alert>
        <FlaskConical />
        <AlertDescription>
          Defina quanto de cada produto cada procedimento usa (por exemplo, 2 ml de toxina). Quem agenda já vê esses materiais ao escolher o procedimento, e ao concluir o atendimento o estoque baixa sozinho.
          Usar mais do que o padrão exige explicação e fica para a gestão conferir.
          <Hint>Isso evita retirar produto “por fora”: o que sai do estoque precisa ter um atendimento, ficar dentro do padrão ou ser explicado e conferido.</Hint>
        </AlertDescription>
      </Alert>
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Buscar procedimento" aria-label="Buscar procedimento" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {missing > 0 && !needle && (
        <p className="text-sm text-muted-foreground">
          {missing} procedimento(s) sem consumo definido: nada sai do estoque quando são concluídos.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((procedure) => {
          const entries = Object.entries(procedure.materials ?? {});
          const cost = materialCost(procedure.materials, byId);
          return (
            <Card key={procedure.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                  {procedure.name}
                  {procedure.category && <Badge variant="secondary">{procedure.category}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {entries.length === 0 ? (
                  <p className="text-muted-foreground">Sem consumo definido.</p>
                ) : (
                  <ul className="grid gap-1">
                    {entries.map(([productId, quantity]) => {
                      const product = byId.get(productId);
                      return (
                        <li key={productId} className="flex items-center justify-between gap-2">
                          <span className="min-w-0 break-words">{product ? product.name : "Produto removido"}</span>
                          <strong className="shrink-0 tabular-nums">
                            {formatQty(quantity, product?.unit ?? "")}
                          </strong>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {isAdmin && cost > 0 ? `Custo de material: ${formatMoney(cost)}${procedure.price > 0 ? ` (${Math.round((cost / procedure.price) * 100)}% do preço)` : ""}` : ""}
                  </span>
                  {isAdmin && (
                    <Button size="sm" variant="outline" onClick={() => setEditing(procedure)}>
                      <Pencil /> {entries.length ? "Editar" : "Definir consumo"}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {editing && <MaterialsDialog procedure={editing} products={products} onClose={() => setEditing(null)} />}
    </div>
  );
}
