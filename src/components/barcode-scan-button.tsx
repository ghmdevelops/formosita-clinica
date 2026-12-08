"use client";

import { ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type DetectorCtor = new (options?: { formats?: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/**
 * Le codigo de barras pela camera do aparelho (API BarcodeDetector: Chrome/Edge no Android e no computador).
 * Onde o navegador nao suporta, mostra um aviso e o campo continua podendo ser digitado a mao.
 */
export function BarcodeScanButton({ onScan, label = "Ler código" }: { onScan: (code: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!open) return;
    const Detector = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let active = true;

    const start = async () => {
      if (!Detector || !navigator.mediaDevices?.getUserMedia) {
        setError("Este navegador não lê código de barras pela câmera. Digite o código ou use o Chrome/Edge.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const video = videoRef.current;
        if (!active || !video) return;
        video.srcObject = stream;
        await video.play();
        const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
        timer = window.setInterval(async () => {
          const found = await detector.detect(video).catch(() => []);
          if (found[0]?.rawValue && active) {
            active = false;
            onScan(found[0].rawValue);
            setOpen(false);
          }
        }, 350);
      } catch {
        setError("Não foi possível abrir a câmera. Libere a permissão no navegador.");
      }
    };
    void start();

    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, onScan]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <ScanBarcode /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ler código de barras</DialogTitle>
            <DialogDescription>Aponte a câmera para o código do produto. A leitura é automática.</DialogDescription>
          </DialogHeader>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : (
            <video ref={videoRef} playsInline muted className="aspect-video w-full rounded-lg bg-black object-cover" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
