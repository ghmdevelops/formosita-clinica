"use client";

import { useEffect, useState } from "react";
import { BrandLoader } from "@/components/brand-loader";
import { ErrorScreen } from "@/components/error-screen";
import { canRecoverFromStaleChunk, recoverFromStaleChunk } from "@/lib/app-update";
import { reportError } from "@/lib/report-error";

/**
 * Erro inesperado numa tela: mostra a tela amigavel e avisa a equipe tecnica. `inline`: dentro da area logada ou do portal, onde o menu
 * e o topo continuam de pe e so o conteudo da tela e trocado. Se o erro e de um arquivo da versao antiga do site que saiu do servidor
 * (publicacao nova no ar), a tela recarrega sozinha, uma vez, em vez de mostrar erro.
 */
export function RouteError({ error, reset, inline = false }: { error: Error & { digest?: string }; reset: () => void; inline?: boolean }) {
  const [recovering] = useState(() => canRecoverFromStaleChunk(error));
  useEffect(() => {
    if (recovering) recoverFromStaleChunk(error);
    else reportError(error, "tela", { digest: error.digest });
  }, [error, recovering]);
  if (recovering) {
    return (
      <div className="flex flex-1 items-center justify-center p-10">
        <BrandLoader />
      </div>
    );
  }
  return <ErrorScreen digest={error.digest} onRetry={reset} inline={inline} />;
}
