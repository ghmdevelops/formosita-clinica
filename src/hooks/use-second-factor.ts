"use client";

import { multiFactor } from "firebase/auth";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";

interface SecondFactorState {
  /** Ja leu o estado desta sessao. */
  ready: boolean;
  /** Tem a verificacao em duas etapas cadastrada na conta. */
  enrolled: boolean;
  /** ESTA sessao entrou com o segundo fator (o token traz `sign_in_second_factor`; as regras do banco conferem isso). */
  signedIn: boolean;
}

/** Estado da verificacao em duas etapas de quem esta logado. `refresh()` relê depois de ativar ou desativar. */
export function useSecondFactor(): SecondFactorState & { refresh: () => void } {
  const { user } = useAuth();
  const [state, setState] = useState<SecondFactorState>({ ready: false, enrolled: false, signedIn: false });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    void user.getIdTokenResult().then(
      (token) => {
        if (!alive) return;
        const firebaseClaims = token.claims.firebase as { sign_in_second_factor?: string } | undefined;
        setState({ ready: true, enrolled: multiFactor(user).enrolledFactors.length > 0, signedIn: !!firebaseClaims?.sign_in_second_factor });
      },
      () => alive && setState((prev) => ({ ...prev, ready: true })),
    );
    return () => {
      alive = false;
    };
  }, [user, tick]);

  const refresh = useCallback(() => setTick((value) => value + 1), []);
  return { ...state, refresh };
}
