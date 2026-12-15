"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Field } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { describeWindow, isTime } from "@/lib/online-booking";

/**
 * Marcacao na hora pelo site, fora do expediente (dentro de Configuracoes, logo abaixo de "receber pedidos pela internet"): liga e
 * desliga, escolhe de que hora a que hora vale e mostra se o servidor ja esta pronto. As regras estao em lib/online-booking.ts.
 */
export function OnlineInstantSettings({
  clinicId,
  enabled,
  start,
  end,
  openTime,
  onChange,
}: {
  clinicId: string;
  enabled: boolean;
  start: string;
  end: string;
  openTime: string;
  onChange: (patch: { onlineInstant?: boolean; onlineInstantStart?: string; onlineInstantEnd?: string }) => void;
}) {
  const [ready, setReady] = useState<boolean | null>(null);

  // Pergunta ao servidor se ele tem acesso aos dados desta clinica (sem isso, o site cai no pedido normal).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch(`/api/book?c=${encodeURIComponent(clinicId)}`, { cache: "no-store" })
      .then((response) => response.json() as Promise<{ ready?: boolean }>)
      .then((data) => !cancelled && setReady(data.ready === true))
      .catch(() => !cancelled && setReady(false));
    return () => {
      cancelled = true;
    };
  }, [clinicId, enabled]);

  const valid = isTime(start) && isTime(end) && start !== end;

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Marcar na hora, fora do expediente</p>
          <p className="text-xs text-muted-foreground">
            Na faixa de horário abaixo, quem agendar pelo site já fica com o horário marcado, nos dias e horários livres da agenda, sem esperar a recepção. No resto do dia o site continua recebendo pedidos
            que a recepção confirma.
          </p>
        </div>
        <Switch checked={enabled} onCheckedChange={(onlineInstant) => onChange({ onlineInstant })} aria-label="Marcar na hora, fora do expediente" />
      </div>

      {enabled && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Começa a valer às">{(id) => <Input id={id} type="time" step={900} required value={start} onChange={(event) => onChange({ onlineInstantStart: event.target.value })} />}</Field>
            <Field label="Vale até às" hint={`Em geral, a hora em que a clínica abre (${openTime}).`}>
              {(id) => <Input id={id} type="time" step={900} required value={end} onChange={(event) => onChange({ onlineInstantEnd: event.target.value })} />}
            </Field>
          </div>
          <p className={valid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
            {valid
              ? `Todos os dias, ${describeWindow({ start, end })}${start > end ? " (passa da meia-noite)" : ""}. Procedimentos marcados como “só por pedido” continuam dependendo da confirmação da recepção.`
              : "Informe a hora em que começa e a hora em que termina (não podem ser iguais)."}
          </p>
          {ready !== null && (
            <p className={ready ? "flex items-start gap-1.5 text-xs text-success" : "flex items-start gap-1.5 text-xs text-warning"}>
              {ready ? <CircleCheck className="mt-0.5 size-3.5 shrink-0" /> : <CircleAlert className="mt-0.5 size-3.5 shrink-0" />}
              {ready
                ? "O servidor está pronto: dentro da faixa, o site marca na hora."
                : "O servidor ainda não tem acesso aos dados para marcar sozinho. Enquanto isso, o site segue recebendo pedidos normalmente. Para ligar, configure FIREBASE_SERVICE_ACCOUNT (ou o login de automação) na hospedagem: veja o README."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
