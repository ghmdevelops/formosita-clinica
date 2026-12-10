"use client";

import { Copy, Download, Printer } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { appOrigin } from "@/lib/sms-client";

interface BookingQr {
  /** Imagem do QR Code (data URL). */
  url: string;
  /** Endereco que o QR abre: leva `origem=qr` para marcar "Como nos conheceu?" como "QR Code". */
  qrLink: string;
  /** Endereco da pagina de agendamento, para copiar e divulgar. */
  page: string;
}

function useBookingQr(): BookingQr | null {
  const [qr, setQr] = useState<BookingQr | null>(null);
  useEffect(() => {
    const page = `${appOrigin()}/agendar`;
    const qrLink = `${page}?origem=qr`;
    let cancelled = false;
    QRCode.toDataURL(qrLink, { margin: 2, width: 720, errorCorrectionLevel: "M" }).then((url) => {
      if (!cancelled) setQr({ url, qrLink, page });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return qr;
}

function printPoster(qr: BookingQr) {
  const win = window.open("", "_blank", "width=720,height=900");
  if (!win) return void toast.error("O navegador bloqueou a janela de impressão. Permita pop-ups e tente de novo.");
  win.document.write(
    `<html><head><title>QR Code - ${BRAND.name}</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:48px}h1{font-size:28px;margin:0 0 6px}p{color:#555;margin:6px 0}img{width:420px;height:420px;margin:24px 0}</style></head><body><h1>${BRAND.name}</h1><p>${BRAND.tagline}</p><img src="${qr.url}" alt="QR Code"/><p><strong>Aponte a câmera do celular e agende online</strong></p><p>${qr.page}</p><script>window.onload=()=>window.print()</script></body></html>`,
  );
  win.document.close();
}

/**
 * Link da pagina de agendamento online com o QR Code ao lado: quem le com a camera do celular cai direto no agendamento.
 * Serve para o balcao, cartao de visita e vitrine (baixe o PNG ou imprima o cartaz).
 */
export function BookingLinkBlock() {
  const qr = useBookingQr();
  return (
    <div className="grid gap-4 rounded-lg border bg-muted/40 p-3 text-sm sm:grid-cols-[1fr_auto]">
      <div className="grid content-start gap-2">
        <p className="font-medium">Link da página de agendamento</p>
        <code className="rounded bg-background px-2 py-1 text-xs break-all">{qr?.page ?? "/agendar"}</code>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!qr}
            onClick={() =>
              navigator.clipboard.writeText(qr?.page ?? `${appOrigin()}/agendar`).then(
                () => toast.success("Link copiado. Divulgue no Instagram, WhatsApp e site."),
                () => toast.error("Não foi possível copiar."),
              )
            }
          >
            <Copy /> Copiar link completo
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          É o mesmo endereço da aba “Agendar consulta” da tela de login. A página mostra os procedimentos e profissionais ativos e é atualizada enquanto um administrador
          está com o sistema aberto.
        </p>
      </div>

      <div className="grid justify-items-center content-start gap-2">
        {qr ? (
          <Image src={qr.url} alt="QR Code do agendamento online" width={144} height={144} unoptimized className="rounded-lg border bg-white" />
        ) : (
          <div className="size-36 animate-pulse rounded-lg bg-muted" aria-hidden />
        )}
        <p className="text-center text-xs text-muted-foreground">Aponte a câmera do celular e agende.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="outline" size="sm" asChild disabled={!qr}>
            <a href={qr?.url} download="qr-agendamento-formosita.png">
              <Download /> Baixar PNG
            </a>
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!qr} onClick={() => qr && printPoster(qr)}>
            <Printer /> Imprimir cartaz
          </Button>
        </div>
        <p className="max-w-44 text-center text-[11px] text-muted-foreground">Quem entra pelo QR aparece como “QR Code” em “Como nos conheceu?”.</p>
      </div>
    </div>
  );
}
