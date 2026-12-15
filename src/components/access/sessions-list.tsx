"use client";

import { Laptop, LogOut, MapPin, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { ago, sessionState } from "@/lib/session";
import type { SessionRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface SessionRow {
  uid: string;
  sid: string;
  person?: string;
  record: SessionRecord;
}

const isPhone = (device: string) => /iPhone|iPad|Android/.test(device);

/** Lista de aparelhos conectados: navegador/sistema, lugar aproximado, ultima atividade e o botao de encerrar. */
export function SessionsList({
  rows,
  currentSid,
  now,
  onRevoke,
  emptyText = "Nenhum aparelho registrado ainda.",
}: {
  rows: SessionRow[];
  currentSid?: string;
  now: number;
  onRevoke: (rows: SessionRow[]) => void;
  emptyText?: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ul className="grid gap-2">
      {rows.map((row) => {
        const state = sessionState(row.record, now);
        const Icon = isPhone(row.record.device) ? Smartphone : Laptop;
        const current = row.sid === currentSid;
        return (
          <li key={`${row.uid}-${row.sid}`} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2.5", state === "encerrada" && "opacity-70")}>
            <Icon className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 grow basis-48 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
                {row.person && <span>{row.person}</span>}
                <span className={cn(row.person && "font-normal text-muted-foreground")}>{row.record.device}</span>
                {current && <Badge>Este aparelho</Badge>}
                <Badge variant="outline" className={cn(state === "ativa" && "border-success/40 bg-success/15", state === "encerrada" && "border-destructive/40 bg-destructive/10")}>
                  {state === "ativa" ? "Conectado" : state === "inativa" ? "Sem uso" : "Encerrado"}
                </Badge>
              </p>
              <p className="flex flex-wrap items-center gap-x-3 text-xs wrap-anywhere text-muted-foreground">
                <span className="flex items-center gap-1">
                  <MapPin className="size-3" /> {row.record.location || "lugar desconhecido"}
                  {row.record.ip ? ` · IP ${row.record.ip}` : ""}
                </span>
                <span>Última atividade {ago(row.record.lastSeenAt, now)}</span>
                <span>Entrou em {formatDateTime(row.record.startedAt)}</span>
                {row.record.revokedAt && <span>Encerrado por {row.record.revokedByName ?? "—"} em {formatDateTime(row.record.revokedAt)}</span>}
              </p>
            </div>
            {state !== "encerrada" && (
              <Button size="sm" variant={current ? "outline" : "destructive"} className="ml-auto" onClick={() => onRevoke([row])}>
                <LogOut /> {current ? "Sair deste aparelho" : "Encerrar"}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
