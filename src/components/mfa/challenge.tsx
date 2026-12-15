"use client";

import type { MultiFactorResolver } from "firebase/auth";
import { useState } from "react";
import { AuthHeader, Field, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/firebase";
import { mfaErrorMessage, normalizeCode, validCode } from "@/lib/mfa";
import { resolveTotpSignIn } from "@/lib/mfa-client";

/** Segundo passo do login: o codigo de 6 numeros do aplicativo autenticador. */
export function MfaChallenge({ resolver, onSuccess, onCancel }: { resolver: MultiFactorResolver; onSuccess: () => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await resolveTotpSignIn(resolver, normalizeCode(code));
      onSuccess();
    } catch (cause) {
      setError(mfaErrorMessage(cause) ?? errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <>
      <AuthHeader title="Verificação em duas etapas" description="Abra o aplicativo autenticador no seu celular e digite o código de 6 números." />
      <form onSubmit={submit} className="mt-8 grid gap-5">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Field label="Código">
          {(id) => (
            <Input
              id={id}
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="000000"
              maxLength={7}
              className="h-12 text-center text-xl tracking-[0.4em]"
              value={code}
              onChange={(event) => setCode(normalizeCode(event.target.value))}
            />
          )}
        </Field>
        <SubmitButton pending={pending} className="h-11 w-full text-base">
          Confirmar e entrar
        </SubmitButton>
        <Button type="button" variant="link" className="h-auto p-0 text-sm" onClick={onCancel}>
          Voltar e entrar com outra conta
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">{validCode(code) ? "" : "O código muda a cada 30 segundos."}</p>
    </>
  );
}
