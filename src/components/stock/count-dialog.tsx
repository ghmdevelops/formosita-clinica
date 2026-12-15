"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Field, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/components/auth-provider";
import { applyStockCount } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatMoney } from "@/lib/format";
import { countLines } from "@/lib/stock-control";
import type { Product, WithId } from "@/lib/types";
import { formatQty } from "@/lib/units";

/**
 * Contagem CEGA do estoque (so a gestao): conte as prateleiras primeiro; so depois o sistema mostra o saldo dele e a diferenca.
 * O que foi contado vira o novo saldo e a diferenca fica registrada com o valor.
 */
export function CountDialog({ products, onClose }: { products: WithId<Product>[]; onClose: () => void }) {
  const session = useSession();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  const counted = Object.fromEntries(Object.entries(typed).filter(([, text]) => text.trim() !== "").map(([id, text]) => [id, Number(text.replace(",", "."))]));
  const lines = countLines(products, counted);
  const different = lines.filter((line) => line.difference !== 0);
  const shortage = different.filter((line) => line.value < 0).reduce((sum, line) => sum - line.value, 0);
  const valid = lines.length > 0 && lines.every((line) => line.counted >= 0);

  async function apply() {
    setPending(true);
    try {
      const result = await applyStockCount(session, lines, note);
      toast.success(result.adjusted ? `Contagem aplicada: ${result.adjusted} produto(s) ajustado(s).` : "Contagem conferida: o estoque bate.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Contagem do estoque</DialogTitle>
          <DialogDescription>
            {checked ? "Confira as diferenças. Aplicar troca o saldo do sistema pelo que foi contado." : "Conte o que há nas prateleiras e digite. Só conta o que você preencher; o saldo do sistema aparece depois."}
          </DialogDescription>
        </DialogHeader>
        {!checked ? (
          <div className="grid gap-2">
            {products.map((product) => (
              <div key={product.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 text-sm break-words">{product.name}</span>
                <div className="flex shrink-0 items-center gap-2">
                  <Input
                    inputMode="decimal"
                    aria-label={`Quantidade contada de ${product.name}`}
                    className="w-24 text-right"
                    placeholder="—"
                    value={typed[product.id] ?? ""}
                    onChange={(event) => setTyped((prev) => ({ ...prev, [product.id]: event.target.value }))}
                  />
                  <span className="w-8 text-xs text-muted-foreground">{product.unit}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-3">
            <ul className="grid gap-1.5 text-sm">
              {lines.map((line) => (
                <li key={line.productId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                  <span className="min-w-0 break-words">{line.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    sistema {formatQty(line.system, line.unit)} · contado {formatQty(line.counted, line.unit)}
                  </span>
                  <strong className={line.difference < 0 ? "text-destructive" : line.difference > 0 ? "text-success" : "text-muted-foreground"}>
                    {line.difference === 0 ? "bate" : `${line.difference > 0 ? "+" : ""}${formatQty(line.difference, line.unit)} (${formatMoney(Math.abs(line.value))})`}
                  </strong>
                </li>
              ))}
            </ul>
            {shortage > 0 && <p className="text-sm text-destructive">Falta de {formatMoney(shortage)} em custo de produtos.</p>}
            <Field label={shortage > 0 ? "O que aconteceu? (obrigatório)" : "Observação (opcional)"}>{(id) => <Textarea id={id} rows={3} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />}</Field>
          </div>
        )}
        <DialogFooter>
          {checked ? (
            <>
              <Button variant="outline" onClick={() => setChecked(false)}>
                Voltar e recontar
              </Button>
              <Button disabled={pending || (shortage > 0 && note.trim().length < 3)} onClick={apply}>
                {pending && <Spinner />} Aplicar contagem
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button disabled={!valid} onClick={() => setChecked(true)}>
                Conferir
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
