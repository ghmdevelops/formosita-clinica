"use client";

import { useEffect } from "react";
import { holdUpdates } from "@/lib/app-update";

/**
 * Enquanto `active`, a atualizacao automatica do sistema espera (a tela nao recarrega sozinha para a versao nova). Para o que nao deve
 * ser interrompido no meio, como os passos do agendamento. Ver lib/app-update.ts.
 */
export function useHoldUpdates(active: boolean): void {
  useEffect(() => (active ? holdUpdates() : undefined), [active]);
}
