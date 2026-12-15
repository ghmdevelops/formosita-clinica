"use client";

import { useSession } from "@/components/auth-provider";
import { useValue } from "@/hooks/use-realtime";
import type { ClientHealth } from "@/lib/types";

/** Dados de saude do cliente. So le (e so tenta ler) quem o administrador liberou na area "saude". */
export function useClientHealth(clientId: string | null) {
  const { base, can } = useSession();
  const allowed = can("saude");
  const result = useValue<ClientHealth>(allowed && clientId ? `${base}/clientHealth/${clientId}` : null);
  return { ...result, allowed };
}
