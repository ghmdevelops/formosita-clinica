"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/**
 * Vigia os erros que as telas nao capturam (botao que quebra, promessa sem tratamento) e avisa. Os erros de desenho da tela caem em
 * app/error.tsx, que tambem avisa. Nao muda nada na tela.
 */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // So o que vem do proprio site (extensoes e anuncios de terceiros nao sao problema nosso).
      if (event.filename && !event.filename.startsWith(window.location.origin)) return;
      reportError(event.error ?? event.message, "janela");
    };
    const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason, "promessa");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
