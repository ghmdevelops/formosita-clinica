"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useValue } from "@/hooks/use-realtime";

/**
 * Qual clinica a pessoa esta acessando antes de ter conta (agendar, criar conta de cliente).
 * Ordem: link (?c=) > ultima clinica visitada neste aparelho > clinica padrao (`defaultClinic` no banco).
 * No modo "uma clinica so", a clinica padrao e gravada sozinha quando o admin liga a pagina publica
 * (Configuracoes), entao ninguem precisa digitar codigo.
 */
const KEY = "formosita:clinic";

function readStored(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

export function rememberClinic(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Armazenamento bloqueado: so nao lembramos.
  }
}

export const looksLikeClinicId = (value: string): boolean => /^[\w-]{10,40}$/.test(value.trim());

/** `loading` fica true enquanto a clinica padrao ainda esta sendo consultada no banco. */
export function useClinic(fromUrl?: string | null): { clinicId: string; loading: boolean } {
  const stored = useSyncExternalStore(subscribe, readStored, () => "");
  const fallback = useValue<string>("defaultClinic");
  useEffect(() => {
    if (fromUrl && looksLikeClinicId(fromUrl)) rememberClinic(fromUrl);
  }, [fromUrl]);

  const direct = [fromUrl ?? "", stored].find(looksLikeClinicId);
  const clinicId = direct ?? (fallback.data && looksLikeClinicId(fallback.data) ? fallback.data : "");
  return { clinicId, loading: !direct && fallback.loading };
}
