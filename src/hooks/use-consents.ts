"use client";

import { useMemo } from "react";
import { useSession } from "@/components/auth-provider";
import { useClock } from "@/hooks/use-clock";
import { useList, useValue } from "@/hooks/use-realtime";
import { DEFAULT_CONSENT_TEMPLATE, validConsent } from "@/lib/consent";
import type { Appointment, Consent, ConsentFiles, Procedure, WithId } from "@/lib/types";

/** Termos assinados de um cliente (os mais recentes primeiro). `unavailable`: as regras do banco ainda nao foram publicadas. */
export function useClientConsents(clientId: string | null) {
  const { base, role } = useSession();
  const list = useList<Consent>(clientId && role !== "apoio" ? `${base}/consents` : null, { orderBy: "clientId", equalTo: clientId ?? "" });
  return useMemo(() => ({ loading: list.loading, unavailable: !!list.error, data: [...list.data].sort((a, b) => b.signedAt - a.signedAt) }), [list.data, list.loading, list.error]);
}

/** Assinatura e foto de um termo (carregadas so quando alguem abre o termo). */
export function useConsentFiles(consentId: string | null) {
  const { base } = useSession();
  return useValue<ConsentFiles>(consentId ? `${base}/consentFiles/${consentId}` : null);
}

/** Texto do termo da clinica: o que o administrador salvou em Configuracoes, ou o modelo padrao. */
export function useConsentTemplate(): { template: string; custom: boolean } {
  const { clinic } = useSession();
  const custom = clinic.consentTemplate?.trim();
  return { template: custom || DEFAULT_CONSENT_TEMPLATE, custom: !!custom };
}

/**
 * Termo de consentimento de um atendimento: o procedimento exige? ja foi assinado (neste atendimento ou, para o mesmo
 * procedimento, no ultimo ano)? Retorno, cancelado e falta nao exigem. `unavailable`: as regras do banco ainda nao foram publicadas.
 */
export function useAppointmentConsent(appointment: WithId<Appointment>, procedure: Procedure | undefined) {
  const required = !!procedure?.requiresConsent && !appointment.returnId && appointment.status !== "cancelado" && appointment.status !== "faltou";
  const list = useClientConsents(required ? appointment.clientId : null);
  const now = useClock().getTime();
  const signed = useMemo(
    () => (required ? validConsent(list.data, { clientId: appointment.clientId, procedureId: appointment.procedureId, appointmentId: appointment.id, now }) : undefined),
    [required, list.data, appointment.clientId, appointment.procedureId, appointment.id, now],
  );
  return { required, signed, loading: required && list.loading, unavailable: required && list.unavailable };
}
