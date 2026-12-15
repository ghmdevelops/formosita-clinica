"use client";

import { Eraser } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Button } from "@/components/ui/button";

export interface SignaturePadHandle {
  /** PNG (data URL) com fundo branco, ou null se nao ha assinatura. */
  toDataUrl: () => string | null;
  clear: () => void;
}

const HEIGHT = 170;
const LINE_WIDTH = 2.4;
const EXPORT_WIDTH = 640;

/** Quadro para assinar com o dedo, a caneta ou o mouse. Funciona em celular, tablet e computador. */
export function SignaturePad({ ref, onChange }: { ref?: Ref<SignaturePadHandle>; onChange?: (hasInk: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number; mid: { x: number; y: number } } | null>(null);
  const inked = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const mark = useCallback(
    (value: boolean) => {
      inked.current = value;
      setHasInk(value);
      onChange?.(value);
    },
    [onChange],
  );

  const context = () => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = LINE_WIDTH;
      ctx.strokeStyle = "#111";
      ctx.fillStyle = "#111";
    }
    return ctx ?? null;
  };

  // Ajusta a resolucao do quadro ao tamanho na tela (e preserva o desenho se a tela mudar de largura).
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const fit = () => {
      const ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      const width = Math.round(element.clientWidth * ratio);
      const height = Math.round(HEIGHT * ratio);
      if (!width || (element.width === width && element.height === height)) return;
      const copy = document.createElement("canvas");
      copy.width = element.width;
      copy.height = element.height;
      if (element.width) copy.getContext("2d")?.drawImage(element, 0, 0);
      element.width = width;
      element.height = height;
      const ctx = element.getContext("2d");
      if (ctx && copy.width) ctx.drawImage(copy, 0, 0, copy.width, copy.height, 0, 0, width, height);
      ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = context();
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    last.current = { ...p, mid: p };
    ctx.beginPath();
    ctx.arc(p.x, p.y, LINE_WIDTH / 2, 0, Math.PI * 2);
    ctx.fill();
    if (!inked.current) mark(true);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = context();
    const from = last.current;
    if (!ctx || !from) return;
    const p = point(event);
    const mid = { x: (from.x + p.x) / 2, y: (from.y + p.y) / 2 };
    ctx.beginPath();
    ctx.moveTo(from.mid.x, from.mid.y);
    ctx.quadraticCurveTo(from.x, from.y, mid.x, mid.y);
    ctx.stroke();
    last.current = { ...p, mid };
  }

  const end = () => {
    last.current = null;
  };

  const clear = useCallback(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (element && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, element.width, element.height);
      ctx.restore();
    }
    mark(false);
  }, [mark]);

  useImperativeHandle(
    ref,
    () => ({
      clear,
      toDataUrl: () => {
        const source = canvas.current;
        if (!source || !inked.current) return null;
        const scale = Math.min(1, EXPORT_WIDTH / source.width);
        const out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(source.width * scale));
        out.height = Math.max(1, Math.round(source.height * scale));
        const ctx = out.getContext("2d");
        if (!ctx) return null;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(source, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
      },
    }),
    [clear],
  );

  return (
    <div className="grid gap-1.5">
      <div className="relative overflow-hidden rounded-lg border bg-white">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Quadro para assinar com o dedo, a caneta ou o mouse"
          style={{ height: HEIGHT, touchAction: "none" }}
          className="block w-full cursor-crosshair"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
        />
        {!hasInk && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-neutral-400 select-none">Assine aqui</span>}
        <span className="pointer-events-none absolute right-4 bottom-8 left-4 border-b border-dashed border-neutral-300" />
      </div>
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={clear} disabled={!hasInk}>
        <Eraser /> Limpar e assinar de novo
      </Button>
    </div>
  );
}
