"use client";

import { useEffect, useState } from "react";

/** O instante de agora (milissegundos), atualizado de tempos em tempos: serve a telas que mudam de comportamento com a hora do dia. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
