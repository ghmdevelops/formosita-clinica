"use client";

import { useEffect } from "react";
import { recoverFromStaleChunk } from "@/lib/app-update";
import { reportError } from "@/lib/report-error";

/**
 * Vigia os erros que as telas nao capturam (botao que quebra, promessa sem tratamento) e avisa. Os erros de desenho da tela caem em
 * app/error.tsx, que tambem avisa. Nao muda nada na tela, com uma excecao: quando falta um arquivo da versao antiga do site (saiu do
 * servidor numa publicacao nova), recarrega a tela uma vez para pegar a versao que esta no ar.
 */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      // So o que vem do proprio site (extensoes e anuncios de terceiros nao sao problema nosso).
      if (event.filename && !event.filename.startsWith(window.location.origin)) return;
      if (recoverFromStaleChunk(event.error ?? event.message)) return;
      reportError(event.error ?? event.message, "janela");
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (recoverFromStaleChunk(event.reason)) return;
      reportError(event.reason, "promessa");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
