"use client";

import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import {
  AdminOnly,
  ConfirmDialog,
  EmptyState,
  Field,
  LoadingBlock,
  MoneyInput,
  PageHeader,
  SubmitButton,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useProcedures, useProducts } from "@/hooks/use-clinic";
import { useById } from "@/hooks/use-realtime";
import { logAudit, removeItem, saveItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatMoney } from "@/lib/format";
import { LOCK_MINUTES } from "@/lib/schedule";
import type { Procedure, Product, WithId } from "@/lib/types";

const DURATIONS = Array.from({ length: 16 }, (_, i) => (i + 1) * LOCK_MINUTES);

function materialCost(materials: Record<string, number> | undefined, products: Map<string, WithId<Product>>): number {
  return Object.entries(materials ?? {}).reduce(
    (sum, [productId, quantity]) => sum + Math.round((products.get(productId)?.cost ?? 0) * quantity),
    0,
  );
}

function ProcedureForm({ procedure, onDone }: { procedure: WithId<Procedure> | null; onDone: () => void }) {
  const session = useSession();
  const { base } = session;
  const { products } = useProducts();
  const productsById = useById(products);
  const [form, setForm] = useState({
    name: procedure?.name ?? "",
    category: procedure?.category ?? "",
    durationMin: procedure?.durationMin ?? 60,
    price: procedure?.price ?? 0,
    description: procedure?.description ?? "",
    active: procedure?.active ?? true,
  });
  const [materials, setMaterials] = useState(() =>
    Object.entries(procedure?.materials ?? {}).map(([productId, quantity]) => ({ productId, quantity: String(quantity) })),
  );
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
  const setMaterial = (index: number, patch: Partial<(typeof materials)[number]>) =>
    setMaterials((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const materialMap = Object.fromEntries(
    materials
      .map((row) => [row.productId, Number(row.quantity.replace(",", "."))] as const)
      .filter(([productId, quantity]) => productId && quantity > 0),
  );
  const cost = materialCost(materialMap, productsById);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const { description, ...rest } = form;
      const data: Procedure = { ...rest, name: form.name.trim(), category: form.category.trim() || "Geral", ...(description.trim() ? { description: description.trim() } : {}) };
      if (Object.keys(materialMap).length) data.materials = materialMap;
      await saveItem(`${base}/procedures`, procedure?.id ?? null, data);
      if (procedure && procedure.price !== data.price) {
        logAudit(session, { action: "Alterou o preço", target: data.name, detail: `${formatMoney(procedure.price)} -> ${formatMoney(data.price)}` });
      }
      toast.success("Procedimento salvo.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  async function remove() {
    if (!procedure) return;
    logAudit(session, { action: "Excluiu procedimento", target: procedure.name });
    await removeItem(`${base}/procedures/${procedure.id}`).then(
      () => toast.success("Procedimento excluído."),
      (error) => toast.error(errorMessage(error)),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome">{(id) => <Input id={id} required value={form.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <div className="sm:col-span-2">
          <Field label="Descrição para o site (opcional)" hint="Aparece na página pública do procedimento (o que é, para quem serve, o que esperar). Não use dados de pessoas.">
            {(id) => <Textarea id={id} rows={3} maxLength={600} value={form.description} onChange={(e) => set({ description: e.target.value })} />}
          </Field>
        </div>
        <Field label="Categoria">
          {(id) => (
            <Input id={id} placeholder="Facial, Corporal..." value={form.category} onChange={(e) => set({ category: e.target.value })} />
          )}
        </Field>
        <Field label="Duração">
          {(id) => (
            <Select value={String(form.durationMin)} onValueChange={(value) => set({ durationMin: Number(value) })}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DURATIONS.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {minutes} min
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label="Preço">{(id) => <MoneyInput id={id} value={form.price} onChange={(price) => set({ price })} />}</Field>
      </div>

      <div className="grid gap-2 rounded-lg border bg-muted/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Materiais consumidos por atendimento</p>
            <p className="text-xs text-muted-foreground">Ao concluir um atendimento, estes itens saem do estoque automaticamente.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={products.length === 0}
            onClick={() => setMaterials((prev) => [...prev, { productId: "", quantity: "1" }])}
          >
            <Plus /> Material
          </Button>
        </div>
        {products.length === 0 && <p className="text-xs text-muted-foreground">Cadastre produtos no estoque para vinculá-los aqui.</p>}
        {materials.map((row, index) => (
          <div key={index} className="flex items-center gap-2">
            <Select value={row.productId} onValueChange={(productId) => setMaterial(index, { productId })}>
              <SelectTrigger className="min-w-0 flex-1" aria-label="Produto">
                <SelectValue placeholder="Produto" />
              </SelectTrigger>
              <SelectContent>
                {products
                  .filter((p) => p.id === row.productId || !materials.some((other) => other.productId === p.id))
                  .map((product) => (
                    <SelectItem key={product.id} value={product.id}>
                      {product.name} ({product.unit})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <Input
              inputMode="decimal"
              className="w-20"
              aria-label="Quantidade"
              value={row.quantity}
              onChange={(event) => setMaterial(index, { quantity: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remover material"
              onClick={() => setMaterials((prev) => prev.filter((_, i) => i !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {cost > 0 && (
          <p className="text-xs text-muted-foreground">
            Custo de material: {formatMoney(cost)} · Margem estimada: {formatMoney(form.price - cost)}
          </p>
        )}
      </div>

      <Field label="Disponível para agendamento">
        {(id) => <Switch id={id} checked={form.active} onCheckedChange={(active) => set({ active })} />}
      </Field>

      <DialogFooter>
        {procedure && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="destructive" className="sm:mr-auto">
                <Trash2 /> Excluir
              </Button>
            }
            title={`Excluir ${procedure.name}?`}
            description="Agendamentos já feitos não são alterados. Para apenas esconder da agenda, desative em vez de excluir."
            confirmLabel="Excluir procedimento"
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

function ProceduresContent() {
  const { procedures, loading } = useProcedures();
  const { products } = useProducts();
  const productsById = useById(products);
  const [editing, setEditing] = useState<WithId<Procedure> | "new" | null>(null);

  return (
    <>
      <PageHeader title="Procedimentos" description="Serviços, preços e os materiais que cada um consome do estoque.">
        <Button onClick={() => setEditing("new")}>
          <Plus /> Novo procedimento
        </Button>
      </PageHeader>

      {loading ? (
        <LoadingBlock />
      ) : procedures.length === 0 ? (
        <EmptyState icon={Sparkles} title="Nenhum procedimento" description="Cadastre os serviços que a clínica oferece." />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Procedimento</TableHead>
                <TableHead className="hidden sm:table-cell">Duração</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="hidden text-right md:table-cell">Custo material</TableHead>
                <TableHead className="hidden md:table-cell">Materiais</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {procedures.map((procedure) => (
                <TableRow key={procedure.id} className="cursor-pointer" onClick={() => setEditing(procedure)}>
                  <TableCell>
                    <span className="font-medium">{procedure.name}</span>
                    <span className="block text-xs text-muted-foreground">{procedure.category}</span>
                    {!procedure.active && <Badge variant="secondary">Inativo</Badge>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{procedure.durationMin} min</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(procedure.price)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatMoney(materialCost(procedure.materials, productsById))}
                  </TableCell>
                  <TableCell className="hidden max-w-56 truncate text-muted-foreground md:table-cell">
                    {Object.entries(procedure.materials ?? {})
                      .map(([productId, quantity]) => `${quantity}x ${productsById.get(productId)?.name ?? "removido"}`)
                      .join(", ") || "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Novo procedimento" : "Editar procedimento"}</DialogTitle>
            <DialogDescription>Defina duração, preço e a ficha de materiais.</DialogDescription>
          </DialogHeader>
          {editing && <ProcedureForm procedure={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function ProceduresPage() {
  return (
    <AdminOnly>
      <ProceduresContent />
    </AdminOnly>
  );
}
