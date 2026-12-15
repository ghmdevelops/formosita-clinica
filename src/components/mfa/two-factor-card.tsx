"use client";

import { signOut } from "firebase/auth";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth, useSession } from "@/components/auth-provider";
import { TwoFactorSetup } from "@/components/mfa/two-factor-setup";
import { useReauth } from "@/components/reauth-dialog";
import { Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSecondFactor } from "@/hooks/use-second-factor";
import { errorMessage, firebase } from "@/lib/firebase";
import { setLoginNotice } from "@/lib/login-notice";
import { mfaErrorMessage } from "@/lib/mfa";
import { removeTotp } from "@/lib/mfa-client";

/** Em Meu perfil: ativar ou desativar a verificacao em duas etapas da propria conta. */
export function TwoFactorCard() {
  const { user } = useAuth();
  const session = useSession();
  const factor = useSecondFactor();
  const { ask: confirmIdentity, dialog } = useReauth("Para desativar a verificação em duas etapas, confirme que é você.");
  const [setup, setSetup] = useState(false);
  const [pending, setPending] = useState(false);
  const required = session.clinic.require2fa === true && session.isAdmin;

  async function disable() {
    if (!user || !(await confirmIdentity())) return;
    setPending(true);
    try {
      await removeTotp(user);
      toast.success("Verificação em duas etapas desativada.");
      factor.refresh();
    } catch (error) {
      toast.error(mfaErrorMessage(error) ?? errorMessage(error));
    }
    setPending(false);
  }

  function enrolled() {
    setSetup(false);
    factor.refresh();
    // A sessao atual entrou so com a senha: se a clinica exige as duas etapas, sai para entrar de novo com o codigo.
    if (required) {
      setLoginNotice("mfa");
      void signOut(firebase().auth);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {factor.enrolled ? <ShieldCheck className="size-5 text-success" /> : <ShieldOff className="size-5 text-muted-foreground" />} Verificação em duas etapas
          {factor.ready && <Badge variant={factor.enrolled ? "secondary" : "outline"}>{factor.enrolled ? "Ativada" : "Desativada"}</Badge>}
        </CardTitle>
        <CardDescription>
          Além da senha, o sistema pede um código do aplicativo autenticador do seu celular. Mesmo que alguém descubra a sua senha, não consegue entrar.
          {session.isAdmin && " Recomendado para administradores e gerentes."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {!factor.ready ? (
          <Spinner className="text-primary" />
        ) : factor.enrolled ? (
          <>
            <p>
              Ativada. {factor.signedIn ? "Você entrou nesta sessão com o código." : "Na próxima vez que você entrar, o sistema vai pedir o código do aplicativo."}
            </p>
            {required ? (
              <p className="text-muted-foreground">A clínica exige a verificação em duas etapas da gestão: não dá para desativar.</p>
            ) : (
              <Button type="button" variant="outline" className="justify-self-start" onClick={disable} disabled={pending}>
                {pending && <Spinner />} Desativar
              </Button>
            )}
          </>
        ) : setup ? (
          <TwoFactorSetup onEnrolled={enrolled} />
        ) : (
          <Button type="button" className="justify-self-start" onClick={() => setSetup(true)}>
            Ativar verificação em duas etapas
          </Button>
        )}
      </CardContent>
      {dialog}
    </Card>
  );
}
