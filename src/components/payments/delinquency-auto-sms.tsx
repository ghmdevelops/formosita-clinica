"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { useMembers, useUnpaidAppointments } from "@/hooks/use-clinic";
import { markOverdueSms } from "@/lib/actions";
import { amountRemaining } from "@/lib/finance";
import { delinquencyMessage, delinquencyPlan, type OverdueItem } from "@/lib/sms";
import { sendSms } from "@/lib/sms-client";

/**
 * Aviso AUTOMATICO por SMS de pagamentos em aberto: quando um administrador/gerente esta com o sistema aberto e ha
 * atendimento concluido em dia anterior sem pagamento registrado, a equipe (administracao, gerencia, recepcao e o
 * profissional do atendimento) recebe um SMS. Cada pendencia e avisada uma vez por dia; o servidor
 * (`/api/cron/daily`) faz o mesmo toda manha e usa o mesmo marcador, entao ninguem recebe em duplicidade.
 * Sem provedor de SMS configurado, nao faz nada (e nao marca nada).
 */
export function DelinquencyAutoSms() {
  const session = useSession();
  const { members, loading: loadingMembers } = useMembers();
  const { overdue, loading, today } = useUnpaidAppointments();
  const busy = useRef(false);
  const stopped = useRef(false);

  useEffect(() => {
    if (loading || loadingMembers || busy.current || stopped.current) return;
    const pending = overdue.filter((item) => item.overdueSmsDate !== today);
    if (pending.length === 0) return;

    const items: OverdueItem[] = pending.map((item) => ({
      id: item.id,
      clientName: item.clientName,
      procedureName: item.procedureName,
      date: item.date,
      remaining: amountRemaining(item),
      professionalId: item.professionalId,
    }));
    // Quem esta com a tela aberta ja ve o alerta: o SMS vai para os demais.
    const plan = delinquencyPlan(
      members.filter((member) => member.id !== session.uid).map((member) => ({ id: member.id, phone: member.phone, role: member.role, active: member.active })),
      items,
    );
    if (plan.length === 0) return;
    const ids = [...new Set(plan.flatMap((entry) => entry.items.map((item) => item.id)))];

    busy.current = true;
    void (async () => {
      try {
        // Reserva o dia antes de enviar: outro aparelho aberto ao mesmo tempo nao repete o envio.
        await markOverdueSms(session, ids, today);
        const result = await sendSms(
          session,
          "aviso",
          plan.map((entry) => ({ to: entry.to, text: delinquencyMessage(session.clinic.name, entry.items) })),
        );
        if (!result.configured || result.sent === 0) {
          stopped.current = true;
          await markOverdueSms(session, ids, null);
        } else {
          toast.info(`A equipe foi avisada por SMS: ${ids.length} pagamento(s) em aberto.`);
        }
      } catch {
        stopped.current = true;
        await markOverdueSms(session, ids, null).catch(() => undefined);
      } finally {
        busy.current = false;
      }
    })();
  }, [loading, loadingMembers, overdue, members, today, session]);

  return null;
}
