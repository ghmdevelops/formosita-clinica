"use client";

import { useEffect, useRef } from "react";
import { useSession } from "@/components/auth-provider";
import { useClients, useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { accountNeedsSync, syncAccountToClient } from "@/lib/actions";
import type { Account } from "@/lib/types";

/**
 * Quem cria conta pelo site (Google ou e-mail) aparece em Clientes: com a equipe usando o sistema, cada conta nova ganha a ficha (ou e
 * vinculada a ficha que ja existia) com e-mail, nascimento e "como nos conheceu". Quem entrou com o Google e ainda nao informou o
 * celular espera ate informar. Contas liberadas para a equipe sao ignoradas, e a ficha que a equipe excluiu nao e recriada (era o
 * que fazia o cliente excluido voltar): ver `accountNeedsSync`.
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
      // Uma tentativa por conta e por estado dela nesta sessao: se as regras recusarem, nao fica em laco; se o cliente completar o
      // cadastro depois (celular, nascimento), o dado novo ganha a sua tentativa.
      const state = [account.id, account.clientId, account.phone, account.birthDate, account.source, account.email].join("|");
      if (staff.has(account.id) || attempted.current.has(state) || !accountNeedsSync(account, clients)) continue;
      attempted.current.add(state);
      void syncAccountToClient(session, account, clients).catch(() => undefined);
    }
  }, [accounts.loading, accounts.data, clients, loadingClients, members, loadingMembers, session]);

  return null;
}
