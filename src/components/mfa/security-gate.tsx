"use client";

import { signOut } from "firebase/auth";
import { LogOut, ShieldCheck } from "lucide-react";
import { useSession } from "@/components/auth-provider";
import { TwoFactorSetup } from "@/components/mfa/two-factor-setup";
import { BrandLoader } from "@/components/brand-loader";
import { Button } from "@/components/ui/button";
import { useSecondFactor } from "@/hooks/use-second-factor";
import { firebase } from "@/lib/firebase";
import { setLoginNotice } from "@/lib/login-notice";

function Screen({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6">{children}</div>;
}

function leave() {
  setLoginNotice("mfa");
  void signOut(firebase().auth);
}

/**
 * Quando a clinica exige a verificacao em duas etapas, administradores e gerentes so passam daqui se ESTA sessao entrou com o
 * codigo: sem a verificacao cadastrada, cadastram agora; cadastrada mas sessao so com senha, entram de novo. (As regras do banco
 * conferem a mesma coisa nas gravacoes importantes.)
 */
export function SecurityGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const factor = useSecondFactor();
  const required = session.clinic.require2fa === true && session.isAdmin;
  if (!required) return <>{children}</>;
  if (!factor.ready) {
    return (
      <Screen>
        <div className="flex justify-center">
          <BrandLoader />
        </div>
      </Screen>
    );
  }
  if (factor.signedIn) return <>{children}</>;
  if (!factor.enrolled) {
    return (
      <Screen>
        <div className="grid gap-1">
          <p className="flex items-center gap-2 text-lg font-medium">
            <ShieldCheck className="size-5 text-primary" /> Ative a verificação em duas etapas
          </p>
          <p className="text-sm text-muted-foreground">A clínica exige que administradores e gerentes usem o código do aplicativo autenticador. Leva 2 minutos.</p>
        </div>
        <TwoFactorSetup onEnrolled={leave} />
        <Button variant="outline" onClick={() => void signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </Screen>
    );
  }
  return (
    <Screen>
      <p className="flex items-center gap-2 text-lg font-medium">
        <ShieldCheck className="size-5 text-primary" /> Entre de novo com o código
      </p>
      <p className="text-sm text-muted-foreground">Você entrou só com a senha. Para usar o sistema, saia e entre de novo digitando o código do aplicativo autenticador.</p>
      <Button onClick={leave}>
        <LogOut /> Sair e entrar de novo
      </Button>
    </Screen>
  );
}
