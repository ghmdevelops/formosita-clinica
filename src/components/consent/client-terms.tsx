"use client";

import { FileSignature, Repeat } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ConsentDialog } from "@/components/consent/consent-dialog";
import { ConsentViewer } from "@/components/consent/consent-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useClientConsents } from "@/hooks/use-consents";
import { useClientReturns } from "@/hooks/use-returns";
import { formatDate, formatDateTime, todayISO } from "@/lib/format";
import { returnState } from "@/lib/returns";
import type { Client, WithId } from "@/lib/types";

const TONE_VARIANT = { vencido: "destructive", ultimos: "outline", livre: "secondary", chegando: "outline", agendado: "secondary", realizado: "secondary", cancelado: "outline" } as const;

/** Na ficha do cliente: termos de consentimento assinados (abrir, baixar PDF, colher novo) e retornos do cliente. */
export function ClientTerms({ client }: { client: WithId<Client> }) {
  const consents = useClientConsents(client.id);
  const returns = useClientReturns(client.id);
  const [signing, setSigning] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = consents.data.find((item) => item.id === viewingId);
  const today = todayISO();
  if (consents.unavailable && returns.error) return null;

  return (
    <div className="grid gap-4 text-sm">
      {!consents.unavailable && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">Termos de consentimento · {consents.data.length}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setSigning(true)}>
              <FileSignature /> Colher termo
            </Button>
          </div>
          {consents.data.slice(0, 6).map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
              <span className="min-w-0 truncate">
                {formatDateTime(item.signedAt)} · {item.procedureName}
                {item.revoked && <Badge variant="destructive" className="ml-2">Revogado</Badge>}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setViewingId(item.id)}>
                Abrir / PDF
              </Button>
            </div>
          ))}
          {consents.data.length === 0 && !consents.loading && <p className="text-xs text-muted-foreground">Nenhum termo assinado ainda.</p>}
        </div>
      )}

      {returns.data.length > 0 && (
        <div className="grid gap-2">
          <p className="flex items-center gap-1.5 font-medium">
            <Repeat className="size-4" /> Retornos · {returns.data.length}
          </p>
          {returns.data.slice(0, 5).map((item) => {
            const state = returnState(item, today);
            return (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
                <span className="min-w-0 truncate">
                  {item.procedureName} · feito em {formatDate(item.originDate)}
                </span>
                <Badge variant={TONE_VARIANT[state.tone]}>{state.label}</Badge>
              </div>
            );
          })}
          <Link href="/retornos" className="text-xs underline underline-offset-4">
            Abrir Retornos
          </Link>
        </div>
      )}

      {signing && <ConsentDialog client={client} onClose={() => setSigning(false)} onSigned={setViewingId} />}
      {viewing && <ConsentViewer consent={viewing} onClose={() => setViewingId(null)} />}
    </div>
  );
}
