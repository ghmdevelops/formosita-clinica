"use client";

import { ref, set } from "firebase/database";
import { useEffect, useRef } from "react";
import { useSession } from "@/components/auth-provider";
import { useMembers, useProcedures, useTimeOff } from "@/hooks/use-clinic";
import { useValue } from "@/hooks/use-realtime";
import { firebase } from "@/lib/firebase";
import { instantWindow } from "@/lib/online-booking";
import type { PublicBooking } from "@/lib/types";

/**
 * Mantem `publicBooking/{clinicId}`: a copia publica (legivel sem login) do que o cliente ve na pagina de
 * agendamento. So o admin escreve; roda enquanto um administrador estiver com o sistema aberto e regrava
 * apenas quando algo muda (procedimentos, equipe, horario, sinal ou o interruptor da pagina publica).
 */
export function PublicBookingSync() {
  const { clinicId, clinic } = useSession();
  const { procedures, loading: loadingProcedures } = useProcedures();
  const { professionals, loading: loadingMembers } = useMembers();
  const { timeOff, loading: loadingTimeOff } = useTimeOff();
  const defaultClinic = useValue<string>("defaultClinic");
  const lastWritten = useRef("");

  // Modo "uma clinica so": ao ligar a pagina publica, esta clinica vira a padrao das telas sem login
  // (agendar, criar conta). Ao desligar, solta o ponteiro. As regras impedem uma clinica de tomar a vez da outra.
  useEffect(() => {
    if (defaultClinic.loading) return;
    const db = firebase().db;
    if (clinic.publicBooking === true && !defaultClinic.data) {
      set(ref(db, "defaultClinic"), clinicId).catch((error) => console.warn("Não foi possível definir a clínica padrão", error));
    } else if (clinic.publicBooking !== true && defaultClinic.data === clinicId) {
      set(ref(db, "defaultClinic"), null).catch((error) => console.warn("Não foi possível limpar a clínica padrão", error));
    }
  }, [clinicId, clinic.publicBooking, defaultClinic.data, defaultClinic.loading]);

  useEffect(() => {
    if (loadingProcedures || loadingMembers || loadingTimeOff) return;
    const today = new Date().toISOString().slice(0, 10);
    const enabled = clinic.publicBooking === true;
    const instant = enabled ? instantWindow(clinic, clinic.openTime) : null;
    const snapshot: PublicBooking = {
      enabled,
      name: clinic.name,
      openTime: clinic.openTime,
      closeTime: clinic.closeTime,
      slotMinutes: clinic.slotMinutes,
      workDays: clinic.workDays ?? [],
      depositPct: clinic.depositPct ?? 0,
      ...(instant ? { instant } : {}),
      ...(enabled && clinic.pixKey && { pixKey: clinic.pixKey, pixName: clinic.pixName ?? clinic.name, pixCity: clinic.pixCity ?? "Brasil" }),
      ...(enabled && {
        procedures: Object.fromEntries(
          procedures
            .filter((item) => item.active)
            .map((item) => [
              item.id,
              {
                name: item.name,
                category: item.category,
                durationMin: item.durationMin,
                price: item.price,
                ...(item.description ? { description: item.description } : {}),
                ...(item.resourceIds?.length ? { resourceIds: item.resourceIds } : {}),
                ...(item.photoUrl ? { photoUrl: item.photoUrl } : {}),
                ...(item.beforeAfterUrl ? { beforeAfterUrl: item.beforeAfterUrl } : {}),
                ...(item.requestOnly ? { requestOnly: true } : {}),
              },
            ]),
        ),
        professionals: Object.fromEntries(
          professionals.map((item) => [
            item.id,
            { name: item.name, ...(item.jobTitle ? { jobTitle: item.jobTitle } : {}), ...(item.avatar ? { avatar: item.avatar } : {}), ...(item.bio ? { bio: item.bio.slice(0, 400) } : {}) },
          ]),
        ),
        // Bloqueios que ainda valem, sem o motivo (interno).
        timeOff: timeOff
          .filter((item) => !item.endDate || item.endDate >= today)
          .map(({ professionalId, startDate, endDate, start, end, weekdays }) => ({ professionalId, startDate, endDate, start, end, weekdays })),
      }),
    };
    // JSON descarta campos `undefined`, que o Realtime Database nao aceita.
    const clean = JSON.stringify(snapshot);
    if (clean === lastWritten.current) return;
    lastWritten.current = clean;
    set(ref(firebase().db, `publicBooking/${clinicId}`), JSON.parse(clean)).catch((error) => {
      lastWritten.current = "";
      console.warn("Não foi possível atualizar a página pública de agendamento", error);
    });
  }, [clinicId, clinic, procedures, professionals, timeOff, loadingProcedures, loadingMembers, loadingTimeOff]);

  return null;
}
