"use client";

import { signOut } from "firebase/auth";
import { Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { firebase } from "@/lib/firebase";
import { idleLimitMinutes, idleState, type IdleState } from "@/lib/idle";
import { setLoginNotice } from "@/lib/login-notice";

const ACTIVITY_KEY = "fmrt-last-activity";
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
const WRITE_EVERY_MS = 4_000;

const readLast = () => {
  try {
    return Number(window.localStorage.getItem(ACTIVITY_KEY)) || Date.now();
  } catch {
    return Date.now();
  }
};

const writeLast = (at: number) => {
  try {
    window.localStorage.setItem(ACTIVITY_KEY, String(at));
  } catch {
    // Armazenamento bloqueado: o relogio desta aba segue valendo (guardamos tambem em memoria abaixo).
  }
};

/**
 * Encerra a sessao depois de um tempo sem uso (configurado pelo administrador; padrao 30 minutos), avisando 1 minuto antes.
 * A ultima atividade fica no armazenamento do navegador: usar o sistema em qualquer aba mantem todas as abas conectadas e um
 * computador que dormiu e encerrado ao acordar.
 */
export function IdleGuard() {
  const { clinic } = useSession();
  const limit = idleLimitMinutes(clinic.idleMinutes);
  const [state, setState] = useState<IdleState>({ status: "ativo" });

  useEffect(() => {
    if (limit <= 0) return;
    let memory = Date.now();
    let lastWrite = 0;
    writeLast(memory);
    const touch = () => {
      const now = Date.now();
      memory = now;
      if (now - lastWrite >= WRITE_EVERY_MS) {
        lastWrite = now;
        writeLast(now);
      }
    };
    const leave = () => {
      setLoginNotice("idle");
      void signOut(firebase().auth);
    };
    const check = () => {
      const next = idleState(Date.now(), Math.max(readLast(), memory), limit);
      if (next.status === "expirado") leave();
      else setState((prev) => (prev.status === next.status && (next.status !== "aviso" || (prev.status === "aviso" && prev.secondsLeft === next.secondsLeft)) ? prev : next));
    };
    for (const name of EVENTS) window.addEventListener(name, touch, { passive: true, capture: true });
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 1000);
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, touch, { capture: true });
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [limit]);

  const warning = limit > 0 && state.status === "aviso";
  return (
    <Dialog open={warning} onOpenChange={() => undefined}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Timer className="size-5" /> Você ainda está aí?
          </DialogTitle>
          <DialogDescription>
            Por segurança, a sessão será encerrada em {state.status === "aviso" ? state.secondsLeft : 0} segundos por falta de uso.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setLoginNotice("idle");
              void signOut(firebase().auth);
            }}
          >
            Sair agora
          </Button>
          <Button
            onClick={() => {
              writeLast(Date.now());
              setState({ status: "ativo" });
            }}
          >
            Continuar conectado
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
