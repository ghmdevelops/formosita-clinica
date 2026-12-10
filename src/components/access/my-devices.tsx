"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SessionsList, type SessionRow } from "@/components/access/sessions-list";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { LoadingBlock } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useClock } from "@/hooks/use-clock";
import { useValue } from "@/hooks/use-realtime";
import { revokeSessions, SESSION_KEY } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import type { SessionRecord } from "@/lib/types";

/** "Meus aparelhos": onde a pessoa esta conectada e o botao para sair dos outros (celular perdido, computador emprestado). */
export function MyDevices() {
  const session = useSession();
  const clock = useClock(60_000);
  const mine = useValue<Record<string, SessionRecord>>(`${session.base}/sessions/${session.uid}`);
  const [currentSid] = useState(() => window.localStorage.getItem(SESSION_KEY) ?? undefined);

  const rows: SessionRow[] = Object.entries(mine.data ?? {})
    .map(([sid, record]) => ({ uid: session.uid, sid, record }))
    .filter((row) => !row.record.revokedAt)
    .sort((a, b) => b.record.lastSeenAt - a.record.lastSeenAt);
  const others = rows.filter((row) => row.sid !== currentSid);

  async function revoke(targets: SessionRow[], label: string) {
    try {
      await revokeSessions(session, targets, label);
      toast.success(targets.length === 1 ? "Sessão encerrada." : `${targets.length} sessões encerradas.`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  if (mine.loading) return <LoadingBlock />;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          Aparelhos em que a sua conta está conectada.
          <Hint>Se não reconhece algum aparelho ou perdeu o celular, encerre a sessão e troque a senha (em “Trocar senha”). O aparelho encerrado sai sozinho.</Hint>
        </p>
        {others.length > 0 && (
          <Button variant="destructive" size="sm" className="ml-auto" onClick={() => void revoke(others, "meus outros aparelhos")}>
            <LogOut /> Sair de todos os outros ({others.length})
          </Button>
        )}
      </div>
      <SessionsList rows={rows} currentSid={currentSid} now={clock.getTime()} onRevoke={(targets) => void revoke(targets, `${targets[0].record.device}`)} />
    </div>
  );
}
