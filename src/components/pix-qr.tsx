"use client";

import { Copy } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { pixPayload, type PixInput } from "@/lib/pix";

/** QR Code Pix + botao "copia e cola" para o cliente pagar (sinal ou saldo). Gerado no aparelho, sem enviar nada a terceiros. */
export function PixQr({ pix, label = "Pague pelo Pix" }: { pix: PixInput; label?: string }) {
  const payload = pixPayload(pix);
  const [image, setImage] = useState<{ payload: string; url: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(payload, { margin: 1, width: 280, errorCorrectionLevel: "M" }).then((url) => {
      if (!cancelled) setImage({ payload, url });
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  return (
    <div className="grid justify-items-center gap-2 rounded-xl border bg-card p-4 text-center">
      <p className="text-sm font-medium">{label}</p>
      {image?.payload === payload ? (
        <Image src={image.url} alt="QR Code do Pix" width={200} height={200} unoptimized className="rounded-lg border bg-white p-1" />
      ) : (
        <div className="size-[200px] animate-pulse rounded-lg bg-muted" aria-hidden />
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          navigator.clipboard.writeText(payload).then(
            () => toast.success("Pix copia e cola copiado."),
            () => toast.error("Não foi possível copiar."),
          )
        }
      >
        <Copy /> Copiar Pix copia e cola
      </Button>
      <p className="max-w-xs text-xs text-muted-foreground">Abra o app do seu banco, escolha Pix e leia o QR Code (ou cole o código).</p>
    </div>
  );
}
