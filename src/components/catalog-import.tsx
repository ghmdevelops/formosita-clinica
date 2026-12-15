"use client";

import { ChevronDown, PackageMinus, PackagePlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Hint } from "@/components/hint";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useProcedures, useProducts } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { importCatalog, logAudit, removeCatalog } from "@/lib/actions";
import { CATALOG_PROCEDURES, CATALOG_PRODUCTS, PROCEDURE_CATEGORIES, PRODUCT_CATEGORIES, catalogKey, planCatalogRemoval } from "@/lib/catalog";
import { errorMessage } from "@/lib/firebase";
import { formatMoney, todayISO } from "@/lib/format";
import type { Appointment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatQty } from "@/lib/units";

type Mode = "adicionar" | "remover";
type Item = { category: string; name: string };

/**
 * Um grupo (produtos ou procedimentos) por categoria. A caixa da categoria marca/desmarca tudo; "ver itens" abre a lista
 * para escolher um por um. Itens indisponiveis para a acao (ja cadastrado ao adicionar, nao cadastrado ao remover) ficam bloqueados.
 */
function Group<T extends Item>({
  title,
  categories,
  items,
  available,
  selected,
  mode,
  describe,
  onChange,
}: {
  title: string;
  categories: string[];
  items: T[];
  available: (item: T) => boolean;
  selected: Set<string>;
  mode: Mode;
  describe: (item: T) => string;
  onChange: (next: Set<string>) => void;
}) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const keysOf = (list: T[]) => list.filter(available).map((item) => catalogKey(item.name));
  const setMany = (keys: string[], on: boolean) => {
    const next = new Set(selected);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    onChange(next);
  };
  const unavailableText = mode === "adicionar" ? "já cadastrado" : "não cadastrado";

  return (
    <fieldset className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-medium">
          {title} <span className="font-normal text-muted-foreground">· {[...selected].filter((key) => items.some((item) => catalogKey(item.name) === key)).length} marcado(s)</span>
        </legend>
        <div className="flex gap-2 text-xs">
          <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => setMany(keysOf(items), true)}>
            Todos
          </button>
          <button type="button" className="text-muted-foreground underline-offset-4 hover:underline" onClick={() => setMany(keysOf(items), false)}>
            Nenhum
          </button>
        </div>
      </div>
      <div className="grid gap-1.5">
        {categories.map((category) => {
          const list = items.filter((item) => item.category === category);
          const keys = keysOf(list);
          const count = keys.filter((key) => selected.has(key)).length;
          const state = keys.length > 0 && count === keys.length ? true : count > 0 ? "indeterminate" : false;
          const open = expanded.includes(category);
          const id = `${mode}-${title}-${category}`;
          return (
            <div key={category} className={cn("rounded-lg border", count > 0 && (mode === "remover" ? "border-destructive/50" : "border-primary/50"), keys.length === 0 && "bg-muted/30")}>
              <div className="flex flex-wrap items-center gap-2 px-2.5 py-2">
                <Checkbox id={id} checked={state} disabled={keys.length === 0} onCheckedChange={() => setMany(keys, state !== true)} />
                <Label htmlFor={id} className="grid min-w-0 grow basis-32 gap-0 text-sm leading-snug font-normal">
                  <span className="font-medium">{category}</span>
                  <span className="text-xs text-muted-foreground">
                    {keys.length === 0 ? `tudo ${unavailableText}` : `${count} de ${keys.length} marcado(s)${list.length > keys.length ? ` · ${list.length - keys.length} ${unavailableText}` : ""}`}
                  </span>
                </Label>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setExpanded((prev) => (open ? prev.filter((item) => item !== category) : [...prev, category]))}
                  className="ml-auto flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {open ? "Ocultar" : `Ver itens (${list.length})`} <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
                </button>
              </div>
              {open && (
                <div className="grid gap-0.5 border-t px-2.5 py-2 sm:grid-cols-2">
                  {list.map((item) => {
                    const key = catalogKey(item.name);
                    const usable = available(item);
                    const itemId = `${id}-${key}`;
                    return (
                      <div key={key} className={cn("flex items-start gap-2 rounded-md px-1.5 py-1", !usable && "bg-muted/30")}>
                        <Checkbox id={itemId} className="mt-0.5" checked={usable && selected.has(key)} disabled={!usable} onCheckedChange={(value) => setMany([key], value === true)} />
                        <Label htmlFor={itemId} className="grid min-w-0 gap-0 text-sm leading-snug font-normal">
                          <span>{item.name}</span>
                          <span className="text-xs text-muted-foreground">{usable ? describe(item) : unavailableText}</span>
                        </Label>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Itens comuns de uma clinica de estetica: ADICIONA os produtos e procedimentos escolhidos do catalogo (so o que ainda
 * nao existe) ou REMOVE os escolhidos que vieram do catalogo (mantendo o que esta em uso).
 */
export function CatalogImport({ label = "Adicionar itens comuns de clínica" }: { label?: string }) {
  const session = useSession();
  const { products } = useProducts();
  const { procedures } = useProcedures();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("adicionar");
  const [productKeys, setProductKeys] = useState<Set<string> | null>(null);
  const [procedureKeys, setProcedureKeys] = useState<Set<string> | null>(null);
  const [startAtMinimum, setStartAtMinimum] = useState(false);
  const [includeStock, setIncludeStock] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [today] = useState(todayISO);
  // Para a previa da remocao: procedimentos com atendimento marcado nao saem.
  const upcoming = useList<Appointment>(open && mode === "remover" ? `${session.base}/appointments` : null, { orderBy: "date", startAt: today });
  const [pending, setPending] = useState(false);

  const have = new Set(products.map((item) => catalogKey(item.name)));
  const haveProcedures = new Set(procedures.map((item) => catalogKey(item.name)));
  const productAvailable = (item: Item) => (mode === "adicionar") !== have.has(catalogKey(item.name));
  const procedureAvailable = (item: Item) => (mode === "adicionar") !== haveProcedures.has(catalogKey(item.name));
  // Ao abrir em "Adicionar", tudo que e novo vem marcado; em "Remover", nada (a pessoa escolhe de proposito).
  const selectedProducts = productKeys ?? new Set(mode === "adicionar" ? CATALOG_PRODUCTS.filter(productAvailable).map((item) => catalogKey(item.name)) : []);
  const selectedProcedures = procedureKeys ?? new Set(mode === "adicionar" ? CATALOG_PROCEDURES.filter(procedureAvailable).map((item) => catalogKey(item.name)) : []);
  const chosenProducts = CATALOG_PRODUCTS.filter((item) => productAvailable(item) && selectedProducts.has(catalogKey(item.name))).map((item) => catalogKey(item.name));
  const chosenProcedures = CATALOG_PROCEDURES.filter((item) => procedureAvailable(item) && selectedProcedures.has(catalogKey(item.name)));

  // Adicionar: os procedimentos escolhidos trazem junto os materiais que usam, mesmo que nao tenham sido marcados.
  const autoMaterials = new Set(chosenProcedures.flatMap((item) => item.materials.map(([name]) => catalogKey(name))).filter((key) => !have.has(key) && !chosenProducts.includes(key)));
  const addCount = chosenProducts.length + (mode === "adicionar" ? autoMaterials.size : 0);
  const plan = planCatalogRemoval({
    productKeys: chosenProducts,
    procedureKeys: chosenProcedures.map((item) => catalogKey(item.name)),
    products,
    procedures,
    bookedProcedureIds: new Set(upcoming.data.filter((item) => item.status === "agendado" || item.status === "confirmado").map((item) => item.procedureId)),
    includeStock,
  });
  const keptStock = plan.kept.filter((item) => item.reason.startsWith("tem saldo")).length;

  function switchMode(next: Mode) {
    setMode(next);
    setConfirming(false);
    setIncludeStock(false);
    setProductKeys(null);
    setProcedureKeys(null);
  }

  async function add() {
    setPending(true);
    try {
      const result = await importCatalog(session, {
        productKeys: chosenProducts,
        procedureKeys: chosenProcedures.map((item) => catalogKey(item.name)),
        startAtMinimum,
        products,
        procedures,
      });
      logAudit(session, { action: "Importou catálogo de clínica", target: `${result.products} produtos e ${result.procedures} procedimentos` });
      toast.success(`Adicionados ${result.products} produto(s) e ${result.procedures} procedimento(s). Ajuste preços, custos e saldos à sua realidade.`);
      setOpen(false);
      switchMode("adicionar");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  async function remove() {
    setPending(true);
    try {
      const result = await removeCatalog(session, {
        productKeys: chosenProducts,
        procedureKeys: chosenProcedures.map((item) => catalogKey(item.name)),
        products,
        procedures,
        includeStock,
      });
      logAudit(session, { action: "Removeu itens do catálogo", target: `${result.productIds.length} produtos e ${result.procedureIds.length} procedimentos` });
      const message = `Removidos ${result.productIds.length} produto(s) e ${result.procedureIds.length} procedimento(s).`;
      if (result.kept.length) toast.warning(`${message} Ficaram ${result.kept.length} em uso: ${result.kept.slice(0, 5).map((item) => `${item.name} (${item.reason})`).join(", ")}${result.kept.length > 5 ? "..." : ""}.`, { duration: 12000 });
      else toast.success(message);
      setOpen(false);
      switchMode("adicionar");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <PackagePlus /> {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) switchMode("adicionar");
        }}
      >
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Itens comuns de uma clínica de estética</DialogTitle>
            <DialogDescription>
              {mode === "adicionar" ? "Marque o que quer adicionar. Só entra o que ainda não existe." : "Marque o que quer tirar do sistema. O que está em uso fica."}
              <Hint>
                {mode === "adicionar" ? (
                  <>
                    Marque categorias inteiras ou abra “Ver itens” para escolher um por um. Nada é apagado ou alterado. Os procedimentos já vêm com a ficha de materiais
                    ligada ao estoque. <strong>Custos e preços são referências de mercado: ajuste para a sua clínica.</strong>
                  </>
                ) : (
                  <>
                    Saem só itens com o nome do catálogo (o que você cadastrou à mão não é tocado). <strong>Fica o que está em uso:</strong> produto com saldo ou na ficha
                    de um procedimento que continua, e procedimento com atendimento marcado. O histórico não muda.
                  </>
                )}
              </Hint>
            </DialogDescription>
          </DialogHeader>

          <div className="flex rounded-lg bg-muted p-0.5" role="group" aria-label="O que fazer">
            {(["adicionar", "remover"] as const).map((item) => (
              <Button
                key={item}
                type="button"
                size="sm"
                className="h-auto min-h-7 min-w-0 flex-1 shrink py-0.5 whitespace-normal"
                variant={mode === item ? (item === "remover" ? "destructive" : "default") : "ghost"}
                aria-pressed={mode === item}
                onClick={() => switchMode(item)}
              >
                {item === "adicionar" ? <PackagePlus /> : <PackageMinus />} {item === "adicionar" ? "Adicionar itens" : "Remover itens do catálogo"}
              </Button>
            ))}
          </div>

          <Group
            title="Produtos do estoque"
            categories={PRODUCT_CATEGORIES}
            items={CATALOG_PRODUCTS}
            available={productAvailable}
            selected={selectedProducts}
            mode={mode}
            describe={(item) => `${item.packLabel && item.packSize ? `${item.packLabel} de ${item.packSize} ${item.unit}` : item.unit} · mínimo ${formatQty(item.min, item.unit)} · custo ref. ${formatMoney(Math.round(item.cost * (item.packSize ?? 1)))} por ${item.packLabel ?? item.unit}`}
            onChange={setProductKeys}
          />
          <Group
            title="Procedimentos"
            categories={PROCEDURE_CATEGORIES}
            items={CATALOG_PROCEDURES}
            available={procedureAvailable}
            selected={selectedProcedures}
            mode={mode}
            describe={(item) => `${item.durationMin} min · preço ref. ${formatMoney(item.price)}${item.materials.length ? ` · ${item.materials.length} material(is)` : ""}`}
            onChange={setProcedureKeys}
          />

          {mode === "adicionar" && autoMaterials.size > 0 && (
            <p className="text-xs text-muted-foreground">
              + {autoMaterials.size} material(is) entram junto porque os procedimentos marcados usam (ex.: {[...autoMaterials].slice(0, 3).map((key) => CATALOG_PRODUCTS.find((item) => catalogKey(item.name) === key)?.name).join(", ")}).
            </p>
          )}

          {mode === "adicionar" && (
            <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
              <Switch id="catalog-min" checked={startAtMinimum} onCheckedChange={setStartAtMinimum} className="mt-0.5" />
              <Label htmlFor="catalog-min" className="grid gap-0 text-sm leading-snug font-normal">
                <span className="font-medium">Começar com o saldo no mínimo sugerido</span>
                <span className="text-xs text-muted-foreground">
                  Desligado, os produtos entram com saldo zero (aparecem como “abaixo do mínimo” até você dar entrada). Ligado, entram já no mínimo, para você só ajustar.
                </span>
              </Label>
            </div>
          )}

          {mode === "remover" && (
            <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <div className="flex items-start gap-3">
                <Switch id="catalog-stock" checked={includeStock} onCheckedChange={setIncludeStock} className="mt-0.5" />
                <Label htmlFor="catalog-stock" className="grid gap-0 leading-snug font-normal">
                  <span className="font-medium">Remover também produtos com saldo em estoque</span>
                  <span className="text-xs text-muted-foreground">Use se o saldo é só o inicial do catálogo (não é estoque de verdade). O saldo desses produtos é perdido.</span>
                </Label>
              </div>
              <p className="font-medium">
                Vão sair: {plan.productIds.length} produto(s) e {plan.procedureIds.length} procedimento(s).
              </p>
              {plan.kept.length > 0 && (
                <div className="text-xs text-muted-foreground">
                  <p>
                    Vão ficar {plan.kept.length} por estarem em uso{keptStock > 0 && !includeStock ? ` (${keptStock} só por terem saldo: ligue a opção acima para tirar)` : ""}:
                  </p>
                  <p className="mt-0.5">
                    {plan.kept.slice(0, 8).map((item) => `${item.name} (${item.reason})`).join(" · ")}
                    {plan.kept.length > 8 ? ` · e mais ${plan.kept.length - 8}` : ""}
                  </p>
                </div>
              )}
              {confirming && (
                <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 font-medium">
                  Clique em “Sim, remover” para confirmar. Não dá para desfazer (mas dá para adicionar de novo depois).
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => (confirming ? setConfirming(false) : setOpen(false))}>
              {confirming ? "Voltar" : "Cancelar"}
            </Button>
            {mode === "adicionar" ? (
              <Button type="button" className="h-auto min-h-8 shrink py-1 whitespace-normal" onClick={add} disabled={pending || addCount + chosenProcedures.length === 0}>
                {pending && <Spinner />} Adicionar {addCount} produto(s) e {chosenProcedures.length} procedimento(s)
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                className="h-auto min-h-8 shrink py-1 whitespace-normal"
                onClick={() => (confirming ? remove() : setConfirming(true))}
                disabled={pending || plan.productIds.length + plan.procedureIds.length === 0}
              >
                {pending && <Spinner />} {confirming ? "Sim, remover" : `Remover ${plan.productIds.length} produto(s) e ${plan.procedureIds.length} procedimento(s)`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
