"use client";

import { useEffect, useState } from "react";

/** Relogio que se atualiza sozinho (a cada minuto por padrao): para linhas de "agora" e tempos de espera. */
export function useClock(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
