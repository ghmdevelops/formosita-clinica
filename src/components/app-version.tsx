"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { BUILD, buildDate, publishedBuild, requestUpdateCheck } from "@/lib/app-update";

/**
 * Versao do sistema que esta aberta neste aparelho e o botao "Procurar atualização". O sistema ja troca de versao sozinho (ver
 * components/pwa-register.tsx); o botao serve para conferir na hora, por exemplo logo depois de uma publicacao.
 */
export function AppVersion() {
  const [checking, setChecking] = useState(false);
  const published = buildDate();

  async function check() {
    setChecking(true);
    const latest = await publishedBuild();
    setChecking(false);
    if (!latest) return void toast.error("Não foi possível conferir agora. Veja a sua conexão com a internet.");
    if (BUILD === "dev" || latest === BUILD) return void toast.success("Você já está na versão mais recente.");
    // Ha versao nova: o atualizador troca para ela (na hora, ou assim que a tela estiver livre).
    requestUpdateCheck();
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
      <span>
        Versão deste aparelho: {published ? `publicada em ${published.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}` : "de desenvolvimento"}. As atualizações entram sozinhas.
      </span>
      <Button type="button" variant="outline" size="sm" disabled={checking} onClick={() => void check()}>
        {checking ? <Spinner /> : <RefreshCw />} Procurar atualização
      </Button>
    </div>
  );
}
