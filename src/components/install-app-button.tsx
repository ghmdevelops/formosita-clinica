"use client";

import { Download, Share } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { canPromptInstall, installDevice, promptInstall, runningInstalled, subscribeInstall } from "@/lib/pwa-install";
import { cn } from "@/lib/utils";

type Mode = "none" | "prompt" | "ios";

function snapshot(): Mode {
  if (runningInstalled()) return "none";
  if (canPromptInstall()) return "prompt";
  return installDevice().os === "ios" ? "ios" : "none";
}

/** "Instalar aplicativo": abre o instalador do navegador (Android/computador) ou explica o passo no iPhone. Some se ja estiver instalado. */
export function InstallAppButton({ className, variant = "outline" }: { className?: string; variant?: "outline" | "ghost" | "secondary" }) {
  const mode = useSyncExternalStore(subscribeInstall, snapshot, () => "none" as Mode);
  const [help, setHelp] = useState(false);
  if (mode === "none") return null;

  async function install() {
    if (mode === "prompt") await promptInstall();
    else setHelp((value) => !value);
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
