"use client";

import { Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { ConfirmDialog, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useClients } from "@/hooks/use-clinic";
import { mergeClients } from "@/lib/actions";
import { duplicateGroups, groupKey } from "@/lib/duplicates";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

const IGNORED_KEY = "fmrt-dup-ignored";

const readIgnored = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(IGNORED_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/** Quantas fichas repetidas ainda precisam de atencao (para o selo do botao). */
export function useDuplicateCount(): number {
  const { clients } = useClients();
  const [ignored] = useState(readIgnored);
  return useMemo(() => duplicateGroups(clients).filter((group) => !ignored.includes(groupKey(group))).length, [clients, ignored]);
}

/**
 * "Unir fichas": mostra as fichas que parecem ser da mesma pessoa. Escolha a que fica; atendimentos e pacotes das outras
 * passam para ela e as repetidas vao para a lixeira (da para restaurar). So a gestao une; a recepcao so ve.
 */
export function DuplicatesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isAdmin } = useSession();
  const session = useSession();
  const { clients } = useClients();
  const [ignored, setIgnored] = useState(readIgnored);
  const [keepBy, setKeepBy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const groups = useMemo(() => duplicateGroups(clients).filter((group) => !ignored.includes(groupKey(group))), [clients, ignored]);

  const ignore = (key: string) => {
    const next = [...ignored, key];
    setIgnored(next);
    window.localStorage.setItem(IGNORED_KEY, JSON.stringify(next));
  };

  async function merge(key: string, keepId: string, ids: string[]) {
    const keep = clients.find((client) => client.id === keepId);
    if (!keep) return;
    setBusy(key);
    try {
      let appointments = 0;
      let packages = 0;
      for (const id of ids.filter((item) => item !== keepId)) {
        const drop = clients.find((client) => client.id === id);
        if (!drop) continue;
        const moved = await mergeClients(session, keep, drop);
        appointments += moved.appointments;
        packages += moved.packages;
      }
      toast.success(`Fichas unidas em “${keep.name}”: ${appointments} atendimento(s) e ${packages} pacote(s) movidos. As repetidas estão na Lixeira.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Fichas repetidas</DialogTitle>
          <DialogDescription>
            Fichas que parecem ser da mesma pessoa. {isAdmin ? "Escolha a que fica e una." : "A união é feita pela gestão."}
            <Hint>
              Mesmo telefone é sinal forte; mesmo nome é sinal fraco (podem ser pessoas diferentes). Ao unir, o histórico de atendimentos e os pacotes passam para a ficha mantida e a
              repetida vai para a Lixeira, de onde pode ser restaurada. Famílias que dividem um telefone: use “Não são a mesma pessoa”.
            </Hint>
          </DialogDescription>
        </DialogHeader>

        {groups.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma ficha repetida. Tudo certo.</p>
        ) : (
          <div className="grid gap-4">
            {groups.map((group) => {
              const key = groupKey(group);
              const keepId = keepBy[key] ?? group.clients.find((client) => client.uid)?.id ?? group.clients[0].id;
              return (
                <section key={key} className="grid gap-2 rounded-xl border p-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <Copy className="size-4 text-muted-foreground" /> {group.clients.length} fichas
                    {group.reasons.map((reason) => (
                      <Badge key={reason} variant={reason === "telefone" ? "default" : "secondary"}>
                        {reason === "telefone" ? "mesmo telefone" : "mesmo nome"}
                      </Badge>
                    ))}
                  </p>
                  <ul className="grid gap-1.5" role="radiogroup" aria-label="Ficha que fica">
                    {group.clients.map((client) => (
                      <li key={client.id}>
                        <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-2 text-sm", keepId === client.id && "border-primary bg-accent/40")}>
                          <input
                            type="radio"
                            name={key}
                            className="mt-1"
                            checked={keepId === client.id}
                            disabled={!isAdmin}
                            onChange={() => setKeepBy((prev) => ({ ...prev, [key]: client.id }))}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium break-words">{client.name}</span>
                            <span className="block text-xs break-words text-muted-foreground">
                              {formatPhone(client.phone)}
                              {client.email ? ` · ${client.email}` : ""} · cadastrada em {formatDate(new Date(client.createdAt).toISOString().slice(0, 10))}
                              {client.uid ? " · tem conta no portal" : ""}
                            </span>
                          </span>
                          {keepId === client.id && <Badge>Fica</Badge>}
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => ignore(key)}>
                      Não são a mesma pessoa
                    </Button>
                    {isAdmin && (
                      <ConfirmDialog
                        trigger={
                          <Button type="button" size="sm" disabled={busy === key}>
                            {busy === key && <Spinner />} Unir fichas
                          </Button>
                        }
                        title="Unir estas fichas?"
                        description={`As outras ${group.clients.length - 1} ficha(s) serão unidas em “${group.clients.find((client) => client.id === keepId)?.name}”. O histórico e os pacotes passam para ela e as repetidas vão para a Lixeira.`}
                        confirmLabel="Unir"
                        onConfirm={() => void merge(key, keepId, group.clients.map((client) => client.id))}
                      />
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
