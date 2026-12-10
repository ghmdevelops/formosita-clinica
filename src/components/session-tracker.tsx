"use client";

import { signOut } from "firebase/auth";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { useValue } from "@/hooks/use-realtime";
import { registerSession, SESSION_KEY, touchSession } from "@/lib/actions";
import { firebase } from "@/lib/firebase";
import { describeDevice } from "@/lib/session";
import type { SessionRecord } from "@/lib/types";

const HEARTBEAT_MS = 5 * 60_000;

/** Id deste aparelho/navegador (criado na primeira vez e guardado). */
const deviceId = (): string => {
  let id = window.localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = `s${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    window.localStorage.setItem(SESSION_KEY, id);
  }
  return id;
};

/**
 * Registra este aparelho (navegador, sistema e lugar aproximado), mantem a "ultima atividade" e SAI sozinho quando a
 * sessao e encerrada por outro aparelho ou pela gestao. Nao desenha nada.
 */
export function SessionTracker() {
  const session = useSession();
  const [sid] = useState(deviceId);
  const record = useValue<SessionRecord>(`${session.base}/sessions/${session.uid}/${sid}`).data;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const where = (await fetch("/api/whoami", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null)) as { location?: string; ip?: string } | null;
      if (!cancelled) await registerSession(session, sid, { device: describeDevice(navigator.userAgent), location: where?.location, ip: where?.ip }).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [session, sid]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void touchSession(session, sid).catch(() => undefined);
    }, HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [session, sid]);

  const revoked = !!record?.revokedAt;
  useEffect(() => {
    if (!revoked) return;
    // Esquece o id: quem entrar de novo neste aparelho ganha uma sessao nova (a antiga continua "encerrada" no registro).
    window.localStorage.removeItem(SESSION_KEY);
    toast.error("Esta sessão foi encerrada. Entre de novo para continuar.");
    void signOut(firebase().auth);
  }, [revoked]);

  return null;
}
