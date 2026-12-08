"use client";

import { Download, Printer } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BRAND } from "@/lib/brand";
import { appOrigin } from "@/lib/sms-client";

/**
 * QR Code do agendamento online para imprimir (balcao, cartao, vitrine). O link leva `origem=qr`,
 * entao os clientes que chegam por ele aparecem como "QR Code" em "Como nos conheceu?".
 */
export function BookingQrCard() {
  const [qr, setQr] = useState<{ url: string; link: string } | null>(null);

  useEffect(() => {
    const link = `${appOrigin()}/agendar?origem=qr`;
    let cancelled = false;
    QRCode.toDataURL(link, { margin: 2, width: 720, errorCorrectionLevel: "M" }).then((url) => {
      if (!cancelled) setQr({ url, link });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function print() {
    if (!qr) return;
    const win = window.open("", "_blank", "width=720,height=900");
    if (!win) return;
    win.document.write(
      `<html><head><title>QR Code - ${BRAND.name}</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:48px}h1{font-size:28px;margin:0 0 6px}p{color:#555;margin:6px 0}img{width:420px;height:420px;margin:24px 0}</style></head><body><h1>${BRAND.name}</h1><p>${BRAND.tagline}</p><img src="${qr.url}" alt="QR Code"/><p><strong>Aponte a câmera do celular e agende online</strong></p><p>${qr.link}</p><script>window.onload=()=>window.print()</script></body></html>`,
    );
    win.document.close();
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>QR Code do agendamento</CardTitle>
        <CardDescription>Imprima e deixe no balcão, no cartão de visita ou na vitrine. Quem ler cai direto no agendamento online.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-5">
        {qr ? (
          <Image src={qr.url} alt="QR Code do agendamento online" width={160} height={160} unoptimized className="rounded-lg border bg-white" />
        ) : (
          <div className="size-40 animate-pulse rounded-lg bg-muted" aria-hidden />
        )}
        <div className="grid gap-2">
          <p className="text-xs break-all text-muted-foreground">{qr?.link}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild disabled={!qr}>
              <a href={qr?.url} download="qr-agendamento-formosita.png">
                <Download /> Baixar PNG
              </a>
            </Button>
            <Button variant="outline" size="sm" onClick={print} disabled={!qr}>
              <Printer /> Imprimir cartaz
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
