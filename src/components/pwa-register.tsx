"use client";

import { useEffect } from "react";

/** Registra o service worker apenas em producao, para o cache nao atrapalhar o hot reload. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error) => {
      console.warn("Falha ao registrar o service worker", error);
    });
  }, []);
  return null;
}
