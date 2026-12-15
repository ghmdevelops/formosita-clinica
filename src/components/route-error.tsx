"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { reportError } from "@/lib/report-error";

/**
 * Erro inesperado numa tela: mostra a tela amigavel e avisa a equipe tecnica. `inline`: dentro da area logada ou do portal, onde o menu
 * e o topo continuam de pe e so o conteudo da tela e trocado.
 */
export function RouteError({ error, reset, inline = false }: { error: Error & { digest?: string }; reset: () => void; inline?: boolean }) {
  useEffect(() => {
    reportError(error, "tela", { digest: error.digest });
  }, [error]);
  return <ErrorScreen digest={error.digest} onRetry={reset} inline={inline} />;
}
