"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@/components/auth-provider";
import { useClients, useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { accountNeedsSync, syncAccountToClient } from "@/lib/actions";
import type { Account } from "@/lib/types";

/**
 * Quem cria conta pelo site (Google ou e-mail) aparece direto em Clientes: com a equipe usando o sistema, cada conta
 * nova ganha a ficha (ou e vinculada a ficha que ja existia) com e-mail, nascimento e "como nos conheceu".
 * Contas liberadas para a equipe sao ignoradas.
 */
export function AccountClientSync() {
  const session = useSession();
  const accounts = useList<Account>(`${session.base}/accounts`);
  const { clients, loading: loadingClients } = useClients();
  const { members, loading: loadingMembers } = useMembers();
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    if (accounts.loading || loadingClients || loadingMembers) return;
    const staff = new Set(members.map((member) => member.id));
    for (const account of accounts.data) {
      if (staff.has(account.id) || attempted.current.has(account.id) || !accountNeedsSync(account, clients)) continue;
      // Uma tentativa por conta nesta sessao: se as regras recusarem, nao fica em laco.
      attempted.current.add(account.id);
      void syncAccountToClient(session, account, clients).catch(() => undefined);
    }
  }, [accounts.loading, accounts.data, clients, loadingClients, members, loadingMembers, session]);

  return null;
}
