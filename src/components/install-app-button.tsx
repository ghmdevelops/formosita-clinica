"use client";

import { Download, Share } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// O navegador dispara `beforeinstallprompt` uma unica vez; guardamos o evento aqui para qualquer botao usar depois.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}

type Mode = "none" | "prompt" | "ios";

function snapshot(): Mode {
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (installed) return "none";
  if (deferred) return "prompt";
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "none";
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

/** "Instalar aplicativo": abre o instalador do navegador (Android/computador) ou explica o passo no iPhone. Some se ja estiver instalado. */
export function InstallAppButton({ className, variant = "outline" }: { className?: string; variant?: "outline" | "ghost" | "secondary" }) {
  const mode = useSyncExternalStore(subscribe, snapshot, () => "none" as Mode);
  const [help, setHelp] = useState(false);
  if (mode === "none") return null;

  async function install() {
    if (mode === "prompt" && deferred) {
      await deferred.prompt();
      deferred = null;
      emit();
    } else {
      setHelp((value) => !value);
    }
  }

  return (
    <div className="grid justify-items-center gap-1.5">
      <Button type="button" variant={variant} size="sm" className={cn(className)} onClick={install}>
        <Download /> Instalar aplicativo
      </Button>
      {help && (
        <p className="flex max-w-xs items-start gap-1.5 text-center text-xs text-muted-foreground">
          <Share className="mt-0.5 size-3.5 shrink-0" /> No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.
        </p>
      )}
    </div>
  );
}
