"use client";

import { Copy } from "lucide-react";
import { useMemo } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useClients } from "@/hooks/use-clinic";
import { findMatches, type DuplicateMatch } from "@/lib/duplicates";
import { formatPhone } from "@/lib/format";
import type { Client, WithId } from "@/lib/types";

/** Fichas que parecem ser a mesma pessoa do que esta sendo digitado. `strong` = mesmo telefone. */
export function useDuplicateMatches(name: string, phone: string, ignoreId?: string): { matches: DuplicateMatch[]; strong: boolean } {
  const { clients } = useClients();
  return useMemo(() => {
    const matches = findMatches({ name, phone }, clients, ignoreId);
    return { matches, strong: matches.some((match) => match.reasons.includes("telefone")) };
  }, [name, phone, clients, ignoreId]);
}

/** Aviso de cadastro repetido, com a opcao de usar a ficha que ja existe. */
export function DuplicateWarning({ matches, onUse }: { matches: DuplicateMatch[]; onUse?: (client: WithId<Client>) => void }) {
  if (matches.length === 0) return null;
  return (
    <Alert className="border-warning/50 bg-warning/10">
      <Copy />
      <AlertTitle>Já existe cadastro parecido</AlertTitle>
      <AlertDescription>
        <ul className="grid gap-1.5">
          {matches.slice(0, 4).map(({ client, reasons }) => (
            <li key={client.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 font-medium break-words text-foreground">{client.name}</span>
              <span className="tabular-nums">{formatPhone(client.phone)}</span>
              <span className="text-xs">({reasons.map((reason) => (reason === "telefone" ? "mesmo telefone" : "mesmo nome")).join(" e ")})</span>
              {onUse && (
                <Button type="button" size="xs" variant="outline" onClick={() => onUse(client)}>
                  Usar esta ficha
                </Button>
              )}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
