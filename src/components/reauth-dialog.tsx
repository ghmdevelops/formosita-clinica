"use client";

import { EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup } from "firebase/auth";
import { ShieldCheck } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Field, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage, firebase } from "@/lib/firebase";

const WRONG = new Set(["auth/wrong-password", "auth/invalid-credential"]);

function ReauthDialog({ open, reason, onDone }: { open: boolean; reason: string; onDone: (ok: boolean) => void }) {
  const user = firebase().auth.currentUser;
  const withPassword = !!user?.providerData.some((item) => item.providerId === "password");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return;
    setPending(true);
    setError("");
    try {
      if (withPassword) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? "", password));
      else await reauthenticateWithPopup(user, new GoogleAuthProvider());
      setPassword("");
      onDone(true);
    } catch (problem) {
      setError(WRONG.has((problem as { code?: string }).code ?? "") ? "Senha incorreta." : errorMessage(problem));
    }
    setPending(false);
  }

  function close() {
    setPassword("");
    setError("");
    onDone(false);
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={confirm} className="grid gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" /> Confirme que é você
            </DialogTitle>
            <DialogDescription>{reason}</DialogDescription>
          </DialogHeader>
          {withPassword ? (
            <Field label="Sua senha">
              {(id) => <Input id={id} type="password" autoComplete="current-password" autoFocus required value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={!!error} />}
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">Você entra com o Google: vamos abrir a janela do Google para confirmar.</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || (withPassword && !password)}>
              {pending && <Spinner />} {withPassword ? "Confirmar" : "Confirmar com o Google"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Pede a senha de novo (ou o Google) antes de uma acao sensivel, como trocar a chave Pix: protege contra o computador deixado
 * aberto. `ask()` resolve `true` so se a pessoa confirmou; renderize `dialog` na tela.
 */
export function useReauth(reason: string) {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const ask = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOpen(true);
      }),
    [],
  );
  const finish = useCallback((ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  }, []);
  return { ask, dialog: <ReauthDialog open={open} reason={reason} onDone={finish} /> };
}
