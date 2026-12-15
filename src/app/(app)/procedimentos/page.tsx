"use client";

import { Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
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
import { CatalogImport } from "@/components/catalog-import";
import { SearchSelect } from "@/components/search-select";
import { ResourcesManager } from "@/components/resources-manager";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useProcedures, useProducts, useResources } from "@/hooks/use-clinic";
import { useById } from "@/hooks/use-realtime";
import { logAudit, removeItem, saveItem } from "@/lib/actions";
import { PROCEDURE_CATEGORIES, catalogKey } from "@/lib/catalog";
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
  const { resources } = useResources();
  const productsById = useById(products);
  const [resourceIds, setResourceIds] = useState<string[]>(procedure?.resourceIds ?? []);
  const [form, setForm] = useState({
    name: procedure?.name ?? "",
    category: procedure?.category ?? "",
    durationMin: procedure?.durationMin ?? 60,
    price: procedure?.price ?? 0,
    description: procedure?.description ?? "",
    photoUrl: procedure?.photoUrl ?? "",
    beforeAfterUrl: procedure?.beforeAfterUrl ?? "",
    returnDays: procedure?.returnDays ? String(procedure.returnDays) : "",
    returnLimitDays: procedure?.returnLimitDays ? String(procedure.returnLimitDays) : "",
    returnNote: procedure?.returnNote ?? "",
    requiresConsent: procedure?.requiresConsent ?? false,
    risks: procedure?.risks ?? "",
    requestOnly: procedure?.requestOnly ?? false,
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
      const { description, photoUrl, beforeAfterUrl, returnDays, returnLimitDays, returnNote, requiresConsent, risks, ...rest } = form;
      for (const link of [photoUrl, beforeAfterUrl]) {
        if (link.trim() && !/^https:\/\/\S+$/i.test(link.trim())) throw new Error("O link da imagem precisa começar com https:// (cole o endereço da imagem).");
      }
      const backDays = returnDays.trim() ? Number(returnDays) : 0;
      const limitDays = returnLimitDays.trim() ? Number(returnLimitDays) : 0;
      if (returnDays.trim() && (!Number.isInteger(backDays) || backDays < 1 || backDays > 365)) throw new Error("Em quantos dias o cliente deve voltar: um número inteiro de 1 a 365 (ou deixe em branco se não há retorno).");
      if (returnLimitDays.trim() && (!Number.isInteger(limitDays) || limitDays < 1 || limitDays > 730)) throw new Error("O prazo limite do retorno deve ser um número inteiro de dias (1 a 730).");
      if (backDays > 0 && limitDays > 0 && limitDays < backDays) throw new Error("O prazo limite não pode ser menor que o dia do retorno.");
      const data: Procedure = {
        ...rest,
        name: form.name.trim(),
        category: form.category.trim() || "Geral",
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(photoUrl.trim() ? { photoUrl: photoUrl.trim() } : {}),
        ...(beforeAfterUrl.trim() ? { beforeAfterUrl: beforeAfterUrl.trim() } : {}),
        ...(backDays > 0 ? { returnDays: backDays, ...(limitDays > 0 ? { returnLimitDays: limitDays } : {}), ...(returnNote.trim() ? { returnNote: returnNote.trim().slice(0, 400) } : {}) } : {}),
        ...(requiresConsent ? { requiresConsent: true } : {}),
        ...(risks.trim() ? { risks: risks.trim().slice(0, 2000) } : {}),
      };
      if (Object.keys(materialMap).length) data.materials = materialMap;
      const usable = resourceIds.filter((id) => resources.some((item) => item.id === id));
      if (usable.length) data.resourceIds = usable;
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
            <>
              <Input id={id} list="categorias-procedimento" placeholder="Facial, Corporal..." value={form.category} onChange={(e) => set({ category: e.target.value })} />
              <datalist id="categorias-procedimento">
                {PROCEDURE_CATEGORIES.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </>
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 grow basis-48">
            <p className="text-sm font-medium">Materiais consumidos por atendimento</p>
            <p className="text-xs text-muted-foreground">Ao concluir um atendimento, estes itens saem do estoque automaticamente.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto"
            disabled={products.length === 0}
            onClick={() => setMaterials((prev) => [...prev, { productId: "", quantity: "1" }])}
          >
            <Plus /> Material
          </Button>
        </div>
        {products.length === 0 && <p className="text-xs text-muted-foreground">Cadastre produtos no estoque para vinculá-los aqui.</p>}
        {materials.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <SearchSelect
              className="min-w-0 basis-full sm:flex-1 sm:basis-0"
              aria-label="Produto"
              value={row.productId}
              onChange={(productId) => setMaterial(index, { productId })}
              placeholder="Buscar produto"
              searchPlaceholder="Digite o nome do produto"
              options={products
                .filter((p) => p.id === row.productId || !materials.some((other) => other.productId === p.id))
                .map((product) => ({ value: product.id, label: product.name, hint: product.unit }))}
            />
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

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Foto (link da imagem)" hint="Aparece no agendamento online. Ex.: https://...">
          {(id) => <Input id={id} type="url" inputMode="url" placeholder="https://" value={form.photoUrl} onChange={(e) => set({ photoUrl: e.target.value })} />}
        </Field>
        <Field label="Antes e depois (link da imagem)" hint="Mostrado quando o cliente escolhe este procedimento.">
          {(id) => <Input id={id} type="url" inputMode="url" placeholder="https://" value={form.beforeAfterUrl} onChange={(e) => set({ beforeAfterUrl: e.target.value })} />}
        </Field>
      </div>

      {resources.length > 0 && (
        <div className="grid gap-2 rounded-lg border bg-muted/40 p-3">
          <div>
            <p className="text-sm font-medium">Usa sala ou equipamento</p>
            <p className="text-xs text-muted-foreground">Enquanto este procedimento acontece, o que estiver marcado fica ocupado para os outros atendimentos.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {resources
              .filter((item) => item.active || resourceIds.includes(item.id))
              .map((item) => {
                const on = resourceIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setResourceIds((prev) => (on ? prev.filter((id) => id !== item.id) : [...prev, item.id]))}
                    className={on ? "max-w-full rounded-full border border-primary bg-primary px-3 py-1 text-sm wrap-anywhere text-primary-foreground" : "max-w-full rounded-full border bg-background px-3 py-1 text-sm wrap-anywhere text-muted-foreground"}
                  >
                    {item.name}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      <div className="grid gap-3 rounded-lg border bg-muted/40 p-3">
        <div>
          <p className="text-sm font-medium">Retorno do cliente</p>
          <p className="text-xs text-muted-foreground">
            Se este procedimento pede que a pessoa volte (avaliação, revisão), diga em quantos dias e até quando. Ao concluir o atendimento, o retorno entra em Retornos para a equipe marcar. Deixe em branco se não há retorno.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Voltar em (dias)" hint="Ex.: 15 = retorno a partir de 15 dias depois do procedimento.">
            {(id) => <Input id={id} inputMode="numeric" maxLength={3} placeholder="Sem retorno" value={form.returnDays} onChange={(e) => set({ returnDays: e.target.value.replace(/\D/g, "") })} />}
          </Field>
          <Field label="Prazo limite (dias)" hint="Ex.: 30 = até 1 mês depois. Em branco vale 30.">
            {(id) => <Input id={id} inputMode="numeric" maxLength={3} placeholder="30" disabled={!form.returnDays} value={form.returnLimitDays} onChange={(e) => set({ returnLimitDays: e.target.value.replace(/\D/g, "") })} />}
          </Field>
        </div>
        {form.returnDays && (
          <Field label="Orientação sobre o retorno (adendo, opcional)" hint="A equipe vê em Retornos e entra no termo de consentimento.">
            {(id) => <Textarea id={id} rows={2} maxLength={400} value={form.returnNote} onChange={(e) => set({ returnNote: e.target.value })} />}
          </Field>
        )}
      </div>

      <div className="grid gap-3 rounded-lg border bg-muted/40 p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Exige termo de consentimento</p>
            <p className="text-xs text-muted-foreground">
              O cliente assina antes do procedimento (com data e hora, e foto se quiser) e o termo fica salvo no cadastro dele, para abrir ou baixar em PDF. O texto do termo se edita em Configurações.
            </p>
          </div>
          <Switch aria-label="Exige termo de consentimento" checked={form.requiresConsent} onCheckedChange={(requiresConsent) => set({ requiresConsent })} />
        </div>
        <Field label="Riscos e cuidados específicos (opcional)" hint="Entram no item 4 do termo. Ex.: possíveis reações, contraindicações (gestante, alergias), cuidados depois do procedimento.">
          {(id) => <Textarea id={id} rows={4} maxLength={2000} value={form.risks} onChange={(e) => set({ risks: e.target.value })} />}
        </Field>
      </div>

      <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/40 p-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Só por pedido (a recepção confirma antes)</p>
          <p className="text-xs text-muted-foreground">
            Mesmo na faixa em que o site marca na hora (Configurações), este procedimento continua sendo só pedido: a recepção entra em contato para confirmar. Bom para o que precisa de avaliação antes.
          </p>
        </div>
        <Switch aria-label="Só por pedido" checked={form.requestOnly} onCheckedChange={(requestOnly) => set({ requestOnly })} />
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
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [categoryFilter, setCategoryFilter] = useState("todas");

  const categories = [...new Set(procedures.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const needle = catalogKey(query);
  const visible = procedures.filter(
    (item) => (categoryFilter === "todas" || item.category === categoryFilter) && (!needle || catalogKey(`${item.name} ${item.category}`).includes(needle)),
  );

  return (
    <>
      <PageHeader title="Procedimentos" description="Serviços, preços e os materiais que cada um consome do estoque.">
        <ResourcesManager />
        <CatalogImport label="Itens comuns de clínica" />
        <Button onClick={() => setEditing("new")}>
          <Plus /> Novo procedimento
        </Button>
      </PageHeader>

      {loading ? (
        <LoadingBlock />
      ) : procedures.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Nenhum procedimento"
          description="Cadastre os serviços da clínica ou use “Itens comuns de clínica” para começar com uma lista pronta (facial, injetáveis, corporal, depilação, sobrancelhas e cílios), já ligada ao estoque."
        />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar procedimento ou categoria" aria-label="Buscar procedimento" value={query} onChange={(event) => setQuery(event.target.value)} />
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
              </SelectContent>
            </Select>
            <span className="text-sm text-muted-foreground">
              {visible.length} de {procedures.length}
            </span>
          </div>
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
              {visible.map((procedure) => (
                <TableRow key={procedure.id} className="cursor-pointer" onClick={() => setEditing(procedure)}>
                  <TableCell className="whitespace-normal break-words">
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
          {visible.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nenhum procedimento encontrado com esse filtro.</p>}
        </div>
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
      <Suspense fallback={null}>
        <ProceduresContent />
      </Suspense>
    </AdminOnly>
  );
}
