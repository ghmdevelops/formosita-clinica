"use client";

import {
  endAt,
  equalTo,
  limitToLast,
  onValue,
  orderByChild,
  query,
  ref,
  startAt,
  type QueryConstraint,
} from "firebase/database";
import { useEffect, useMemo, useState } from "react";
import { firebase } from "@/lib/firebase";
import type { WithId } from "@/lib/types";

export interface ListFilter {
  orderBy?: string;
  equalTo?: string;
  startAt?: string | number;
  endAt?: string | number;
  limitToLast?: number;
}

function constraints(filter: ListFilter): QueryConstraint[] {
  const list: QueryConstraint[] = [];
  if (filter.orderBy) list.push(orderByChild(filter.orderBy));
  if (filter.equalTo !== undefined) list.push(equalTo(filter.equalTo));
  if (filter.startAt !== undefined) list.push(startAt(filter.startAt));
  if (filter.endAt !== undefined) list.push(endAt(filter.endAt));
  if (filter.limitToLast) list.push(limitToLast(filter.limitToLast));
  return list;
}

interface Snapshot<T> {
  key: string;
  value: T;
  error?: string;
}

/**
 * Assina um caminho do Realtime Database enquanto o componente estiver visivel.
 * O estado guarda a chave da assinatura: se o caminho/filtro mudar, `loading`
 * volta a ser true sem precisar de setState sincrono dentro do efeito.
 */
function useSubscription<T>(path: string | null, filter: ListFilter, parse: (raw: unknown) => T, empty: T) {
  const filterKey = JSON.stringify(filter);
  const key = path ? `${path}|${filterKey}` : null;
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);

  useEffect(() => {
    if (!path || !key) return;
    const target = query(ref(firebase().db, path), ...constraints(JSON.parse(filterKey) as ListFilter));
    return onValue(
      target,
      (snap) => setSnapshot({ key, value: parse(snap.val()) }),
      (error) => setSnapshot({ key, value: empty, error: error.message }),
    );
    // parse/empty sao estaveis por construcao (definidos fora do render nos hooks abaixo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, filterKey]);

  const current = snapshot && snapshot.key === key ? snapshot : null;
  return { data: current ? current.value : empty, loading: key !== null && current === null, error: current?.error };
}

const EMPTY_LIST: never[] = [];
const NO_FILTER: ListFilter = {};

function parseList(raw: unknown): WithId<unknown>[] {
  if (!raw || typeof raw !== "object") return EMPTY_LIST;
  return Object.entries(raw as Record<string, object>).map(([id, value]) => ({ ...value, id }));
}

function parseValue(raw: unknown): unknown {
  return raw ?? null;
}

/** Lista em tempo real; cada item recebe `id` com a chave do no. */
export function useList<T>(path: string | null, filter: ListFilter = NO_FILTER) {
  const result = useSubscription(path, filter, parseList, EMPTY_LIST as WithId<unknown>[]);
  return result as { data: WithId<T>[]; loading: boolean; error?: string };
}

/** Valor unico em tempo real (objeto ou primitivo). */
export function useValue<T>(path: string | null) {
  const result = useSubscription(path, NO_FILTER, parseValue, null);
  return result as { data: T | null; loading: boolean; error?: string };
}

/** Indexa uma lista por id para lookups O(1) em tabelas e selects. */
export function useById<T extends { id: string }>(items: T[]): Map<string, T> {
  return useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
}
