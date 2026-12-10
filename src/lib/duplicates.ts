/** Fichas repetidas de clientes: mesmo telefone (sinal forte) ou mesmo nome (sinal fraco). Funcoes puras. */
import type { Client, WithId } from "./types";

const clean = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Telefone comparavel: sem o 55 do pais e sem diferenca do "9" extra (DDD + ultimos 8 digitos). Assim
 * "(11) 98533-2879", "11985332879" e "+55 11 8533-2879" sao o mesmo numero. Vazio se for curto demais.
 */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const national = digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits;
  if (national.length >= 10) return national.slice(0, 2) + national.slice(-8);
  return national.length >= 8 ? national.slice(-8) : "";
}

export const nameKey = (name: string): string => clean(name);

export type DuplicateReason = "telefone" | "nome";

export interface DuplicateMatch<T extends WithId<Client> = WithId<Client>> {
  client: T;
  reasons: DuplicateReason[];
}

/** Fichas que parecem ser a mesma pessoa do que esta sendo digitado (usado ao cadastrar). */
export function findMatches<T extends WithId<Client>>(candidate: { name: string; phone: string }, clients: T[], ignoreId?: string): DuplicateMatch<T>[] {
  const phone = phoneKey(candidate.phone);
  const name = nameKey(candidate.name);
  return clients.flatMap((client) => {
    if (client.id === ignoreId) return [];
    const reasons: DuplicateReason[] = [];
    if (phone && phoneKey(client.phone) === phone) reasons.push("telefone");
    if (name.length >= 3 && nameKey(client.name) === name) reasons.push("nome");
    return reasons.length ? [{ client, reasons }] : [];
  });
}

export interface DuplicateGroup<T extends WithId<Client> = WithId<Client>> {
  /** Da ficha mais antiga para a mais nova. */
  clients: T[];
  reasons: DuplicateReason[];
}

/** Grupos de fichas repetidas na base inteira (quem compartilha telefone ou nome cai no mesmo grupo). */
export function duplicateGroups<T extends WithId<Client>>(clients: T[]): DuplicateGroup<T>[] {
  const parent = new Map<string, string>(clients.map((client) => [client.id, client.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    return root;
  };
  const union = (a: string, b: string) => void parent.set(find(a), find(b));

  const reasons = new Map<string, Set<DuplicateReason>>();
  const mark = (ids: string[], reason: DuplicateReason) => {
    for (const id of ids) reasons.set(id, (reasons.get(id) ?? new Set()).add(reason));
    for (const id of ids.slice(1)) union(ids[0], id);
  };
  const index = (key: (client: T) => string, reason: DuplicateReason) => {
    const buckets = new Map<string, string[]>();
    for (const client of clients) {
      const value = key(client);
      if (value) buckets.set(value, [...(buckets.get(value) ?? []), client.id]);
    }
    for (const ids of buckets.values()) if (ids.length > 1) mark(ids, reason);
  };
  index((client) => phoneKey(client.phone), "telefone");
  index((client) => (nameKey(client.name).length >= 3 ? nameKey(client.name) : ""), "nome");

  const groups = new Map<string, T[]>();
  for (const client of clients) {
    if (!reasons.has(client.id)) continue;
    const root = find(client.id);
    groups.set(root, [...(groups.get(root) ?? []), client]);
  }
  return [...groups.values()]
    .filter((members) => members.length > 1)
    .map((members) => ({
      clients: [...members].sort((a, b) => a.createdAt - b.createdAt),
      reasons: [...new Set(members.flatMap((member) => [...(reasons.get(member.id) ?? [])]))],
    }))
    .sort((a, b) => b.clients.length - a.clients.length || a.clients[0].name.localeCompare(b.clients[0].name, "pt-BR"));
}

/** Chave estavel de um grupo (para lembrar "nao sao a mesma pessoa"). */
export const groupKey = (group: DuplicateGroup): string => group.clients.map((client) => client.id).sort().join("|");
