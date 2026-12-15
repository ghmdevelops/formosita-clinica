"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/components/error-screen";
import { reportError } from "@/lib/report-error";
import "./globals.css";

/** Erro na estrutura da pagina inteira (o layout nem carregou): a mesma tela amigavel, sem depender do roteador. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "pagina", { digest: error.digest });
  }, [error]);
  return (
    <html lang="pt-BR">
      <body className="flex min-h-full flex-col">
        <ErrorScreen plain digest={error.digest} onRetry={reset} />
      </body>
    </html>
  );
}
