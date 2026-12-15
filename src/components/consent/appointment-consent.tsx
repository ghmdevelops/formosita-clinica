"use client";

import { FileCheck2, FileSignature, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ConsentDialog } from "@/components/consent/consent-dialog";
import { ConsentViewer } from "@/components/consent/consent-viewer";
import { Button } from "@/components/ui/button";
import type { useAppointmentConsent } from "@/hooks/use-consents";
import { formatDateTime } from "@/lib/format";
import type { Appointment, Client, Procedure, WithId } from "@/lib/types";

/** Situacao do termo de consentimento no atendimento: assinado (abre o termo) ou pendente (colhe a assinatura agora). */
export function AppointmentConsent({
  appointment,
  client,
  procedure,
  state,
}: {
  appointment: WithId<Appointment>;
  client: WithId<Client> | undefined;
  procedure: WithId<Procedure> | undefined;
  state: ReturnType<typeof useAppointmentConsent>;
}) {
  const [signing, setSigning] = useState(false);
  const [viewing, setViewing] = useState(false);
  if (!state.required || state.unavailable) return null;
  const open = appointment.status === "agendado" || appointment.status === "confirmado";

  return (
    <>
      {state.signed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
          <p className="flex min-w-0 items-start gap-2">
            <FileCheck2 className="mt-0.5 size-4 shrink-0" />
            <span>
              Termo de consentimento assinado em <strong>{formatDateTime(state.signed.signedAt)}</strong> por {state.signed.signerName}.
            </span>
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => setViewing(true)}>
            Ver termo
          </Button>
        </div>
      ) : open ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="flex min-w-0 items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              <strong>Termo de consentimento pendente.</strong> Este procedimento exige o termo assinado antes de começar.
            </span>
          </p>
          <Button type="button" size="sm" disabled={!client || state.loading} onClick={() => setSigning(true)}>
            <FileSignature /> Colher assinatura
          </Button>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Este atendimento foi concluído sem termo de consentimento assinado.</p>
      )}
      {signing && client && <ConsentDialog client={client} procedure={procedure} appointment={appointment} onClose={() => setSigning(false)} />}
      {viewing && state.signed && <ConsentViewer consent={state.signed} onClose={() => setViewing(false)} />}
    </>
  );
}
