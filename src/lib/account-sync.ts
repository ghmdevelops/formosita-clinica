/**
 * Conta do site (criada pelo proprio cliente, com Google ou e-mail) -> ficha em Clientes: as decisoes, sem banco. Quem grava e
 * `syncAccountToClient` (lib/actions.ts); quem chama e `components/clients/account-client-sync.tsx`, com a equipe usando o sistema.
 * Funcoes puras.
 */
import type { Account, Client, WithId } from "./types";

/** Celular vazio ou so um marcador ("-"): a ficha ainda nao tem numero. */
export const noPhone = (phone: string | undefined): boolean => !/\d/.test(phone ?? "");

/** Ficha ainda sem conta e com o mesmo e-mail da conta: e a mesma pessoa. */
export const sameEmailRecord = (client: Client, account: Account): boolean =>
  !client.uid && !!client.email && !!account.email && client.email.trim().toLowerCase() === account.email.trim().toLowerCase();

/**
 * A conta ja teve ficha e a equipe a excluiu? (`clientId` aponta para uma ficha que nao existe mais e nenhuma outra ficha esta ligada a
 * conta.) Essa ficha NAO e recriada sozinha, senao o cliente excluido voltaria a cada vez que alguem abrisse o sistema. Ela volta se a
 * pessoa agendar de novo, se a equipe vincular a conta a uma ficha (Equipe) ou se a ficha for restaurada da Lixeira.
 */
export function accountRecordRemoved(account: WithId<Account>, clients: WithId<Client>[]): boolean {
  return !!account.clientId && !clients.some((item) => item.id === account.clientId || item.uid === account.id);
}

/**
 * A conta precisa de sincronizacao? Sim quando a ficha vinculada esta sem os dados que o cliente informou, quando outra ficha ja esta
 * ligada a conta (so falta apontar) ou quando a conta e nova e ja da para achar/criar a ficha (tem celular, ou ha uma ficha com o mesmo
 * e-mail). Nao quando a equipe excluiu a ficha da conta (ver `accountRecordRemoved`).
 */
export function accountNeedsSync(account: WithId<Account>, clients: WithId<Client>[]): boolean {
  const client = clients.find((item) => item.id === account.clientId);
  if (client) return (!client.email && !!account.email) || (!client.birthDate && !!account.birthDate) || (!client.source && !!account.source) || (noPhone(client.phone) && !noPhone(account.phone));
  if (clients.some((item) => item.uid === account.id)) return true;
  if (account.clientId) return false;
  return !noPhone(account.phone) || clients.some((item) => sameEmailRecord(item, account));
}
