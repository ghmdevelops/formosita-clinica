"use client";

import { Camera, CircleAlert, CircleCheck, Receipt } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { BrandLoader } from "@/components/brand-loader";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useValue } from "@/hooks/use-realtime";
import { formatDateTime, formatMoney } from "@/lib/format";
import { analyzeReceipt, type ReceiptAnalysis } from "@/lib/receipt";
import type { Receipt as ReceiptRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Foto do recibo, OBRIGATORIA para registrar dinheiro recebido. Abre a camera no celular e confere no aparelho se a
 * foto esta nitida (foco, luz e resolucao). `onChange` recebe o JPEG em data URL, ou null enquanto nao ha foto aprovada.
 */
export function ReceiptPicker({ value, onChange, className }: { value: string | null; onChange: (dataUrl: string | null) => void; className?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [analysis, setAnalysis] = useState<ReceiptAnalysis | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    onChange(null);
    const result = await analyzeReceipt(file);
    setAnalysis(result);
    onChange(result.problems.length === 0 ? result.dataUrl : null);
    setBusy(false);
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
        <Camera className="mt-0.5 size-4 shrink-0" />
        <p>
          <strong>Foto do recibo obrigatória.</strong> Ela precisa estar <strong>nítida</strong>: o <strong>valor</strong>, a data e a forma de pagamento devem
          estar legíveis. Enquadre o recibo inteiro, com boa iluminação, sem reflexo e sem tremer.
        </p>
      </div>

      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} aria-label="Foto do recibo" />

      {analysis?.dataUrl && (
        <Image
          src={analysis.dataUrl}
          alt="Pré-visualização do recibo"
          width={analysis.width}
          height={analysis.height}
          unoptimized
          className="max-h-60 w-auto rounded-lg border object-contain"
        />
      )}

      {value && (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <CircleCheck className="size-4" /> Foto nítida e legível. Confira se o valor aparece no recibo.
        </p>
      )}
      {analysis && analysis.problems.length > 0 && (
        <ul className="grid gap-1 text-sm text-destructive" role="alert">
          {analysis.problems.map((problem) => (
            <li key={problem} className="flex items-start gap-1.5">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}
            </li>
          ))}
        </ul>
      )}

      <Button type="button" variant={value ? "outline" : "default"} disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Spinner /> : <Camera />} {busy ? "Conferindo a foto..." : analysis ? "Tirar outra foto" : "Tirar foto do recibo"}
      </Button>
    </div>
  );
}

/** Botao que abre a foto do recibo de um lancamento (so busca no banco quando aberto). */
export function ReceiptButton({ transactionId }: { transactionId: string }) {
  const { base } = useSession();
  const [open, setOpen] = useState(false);
  const receipt = useValue<ReceiptRecord>(open ? `${base}/receipts/${transactionId}` : null);

  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label="Ver foto do recibo" onClick={() => setOpen(true)}>
        <Receipt />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Foto do recibo</DialogTitle>
            <DialogDescription>
              {receipt.data
                ? `${formatMoney(receipt.data.amount)} · enviada por ${receipt.data.createdByName} em ${formatDateTime(receipt.data.createdAt)}`
                : "Comprovante do pagamento."}
            </DialogDescription>
          </DialogHeader>
          {receipt.loading ? (
            <div className="flex justify-center py-10">
              <BrandLoader className="size-12" />
            </div>
          ) : receipt.data ? (
            <Image src={receipt.data.image} alt="Recibo do pagamento" width={900} height={1200} unoptimized className="h-auto w-full rounded-lg border" />
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">Recibo não encontrado (lançamentos antigos não têm foto).</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
