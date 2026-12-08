"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { applyConfirmation } from "@/lib/actions";
import type { ConfirmLink } from "@/lib/types";

/**
 * Aplica sozinho, na agenda, o que o cliente respondeu no link do lembrete: "confirmar" confirma o atendimento,
 * "cancelar" cancela e libera o horario, "remarcar" avisa a equipe. Roda com o sistema aberto (recepcao, gestao).
 */
export function ConfirmationSync() {
  const session = useSession();
  const { adminIds } = useMembers();
  const { data } = useList<ConfirmLink>(`${session.base}/confirmLinks`, { orderBy: "status", equalTo: "respondido" });
  const handled = useRef(new Set<string>());

  useEffect(() => {
    for (const link of data) {
      if (handled.current.has(link.id)) continue;
      handled.current.add(link.id);
      applyConfirmation(session, link.id, link, adminIds)
        .then(() => {
          const choice = link.response?.choice;
          toast.info(`${link.clientName}: ${choice === "confirmar" ? "confirmou presença" : choice === "cancelar" ? "cancelou" : "pediu para remarcar"}.`);
        })
        .catch(() => handled.current.delete(link.id));
    }
  }, [data, session, adminIds]);

  return null;
}
