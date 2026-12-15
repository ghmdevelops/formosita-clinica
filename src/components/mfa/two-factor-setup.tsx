"use client";

import { sendEmailVerification } from "firebase/auth";
import { Copy } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { useState } from "react";
import { toast } from "sonner";
import { useAuth, useSession } from "@/components/auth-provider";
import { useReauth } from "@/components/reauth-dialog";
import { Field, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND } from "@/lib/brand";
import { errorMessage } from "@/lib/firebase";
import { groupSecret, mfaErrorMessage, normalizeCode, validCode } from "@/lib/mfa";
import { finishTotpEnrollment, startTotpEnrollment, type TotpEnrollment } from "@/lib/mfa-client";

/**
 * Ativar a verificacao em duas etapas: (1) confirma o e-mail, se faltar; (2) pede a senha de novo; (3) mostra o QR Code
 * para o aplicativo autenticador ler; (4) o codigo de 6 numeros confirma. O QR Code e gerado no aparelho.
 */
export function TwoFactorSetup({ onEnrolled }: { onEnrolled: () => void }) {
  const { user } = useAuth();
  const session = useSession();
  const { ask: confirmIdentity, dialog } = useReauth("Para ativar a verificação em duas etapas, confirme que é você.");
  const [started, setStarted] = useState<{ enrollment: TotpEnrollment; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [, refresh] = useState(0);
  const needsEmail = !!user && !user.emailVerified && user.providerData.some((item) => item.providerId === "password");

  const fail = (cause: unknown) => setError(mfaErrorMessage(cause) ?? errorMessage(cause));

  async function sendVerification() {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      toast.success(`Enviamos um e-mail para ${user.email}. Abra o link e depois toque em “Já confirmei”.`);
    } catch (cause) {
      toast.error(errorMessage(cause));
    }
  }

  async function checkVerification() {
    if (!user) return;
    await user.reload();
    refresh((value) => value + 1);
    if (!user.emailVerified) toast.info("Ainda não consta como confirmado. Abra o link do e-mail e tente de novo.");
  }

  async function begin() {
    if (!user) return;
    setError("");
    if (!(await confirmIdentity())) return;
    setPending(true);
    try {
      const enrollment = await startTotpEnrollment(user, session.email || user.email || "conta", BRAND.name);
      const qr = await QRCode.toDataURL(enrollment.uri, { margin: 1, width: 240, errorCorrectionLevel: "M" });
      setStarted({ enrollment, qr });
    } catch (cause) {
      fail(cause);
    }
    setPending(false);
  }

  async function finish(event: React.FormEvent) {
    event.preventDefault();
    if (!user || !started) return;
    setPending(true);
    setError("");
    try {
      await finishTotpEnrollment(user, started.enrollment.secret, normalizeCode(code));
      toast.success("Verificação em duas etapas ativada.");
      onEnrolled();
    } catch (cause) {
      fail(cause);
      // Passou do tempo da confirmacao de senha: recomeca.
      if ((cause as { code?: string }).code === "auth/requires-recent-login") setStarted(null);
    }
    setPending(false);
  }

  return (
    <div className="grid gap-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {needsEmail ? (
        <div className="grid gap-3 text-sm">
          <p>Antes de ativar, confirme o seu e-mail ({user?.email}). Enviamos um link; é só abrir.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={sendVerification}>
              Enviar e-mail de confirmação
            </Button>
            <Button type="button" onClick={checkVerification}>
              Já confirmei
            </Button>
          </div>
        </div>
      ) : !started ? (
        <div className="grid gap-3 text-sm">
          <p>
            Você vai precisar de um aplicativo autenticador no celular (Google Authenticator, Microsoft Authenticator, Authy...). Depois de ativar, além da senha o sistema pede um código de 6 números que muda
            a cada 30 segundos.
          </p>
          <Button type="button" className="justify-self-start" onClick={begin} disabled={pending}>
            {pending && <Spinner />} Começar
          </Button>
        </div>
      ) : (
        <form onSubmit={finish} className="grid gap-4 text-sm">
          <ol className="grid list-decimal gap-1 pl-5 text-muted-foreground">
            <li>No aplicativo autenticador, escolha “adicionar conta” e leia o QR Code abaixo.</li>
            <li>Digite aqui o código de 6 números que o aplicativo mostrar.</li>
          </ol>
          <div className="grid justify-items-center gap-2 rounded-xl border bg-card p-4">
            <Image src={started.qr} alt="QR Code para o aplicativo autenticador" width={200} height={200} unoptimized className="rounded-lg border bg-white p-1" />
            <p className="text-xs text-muted-foreground">Não consegue ler? Digite esta chave no aplicativo:</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <code className="rounded bg-muted px-2 py-1 text-xs tracking-wider break-all">{groupSecret(started.enrollment.key)}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  navigator.clipboard.writeText(started.enrollment.key).then(
                    () => toast.success("Chave copiada."),
                    () => toast.error("Não foi possível copiar."),
                  )
                }
              >
                <Copy /> Copiar
              </Button>
            </div>
          </div>
          <Field label="Código de 6 números">
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={7}
                className="h-11 max-w-48 text-center text-lg tracking-[0.3em]"
                value={code}
                onChange={(event) => setCode(normalizeCode(event.target.value))}
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !validCode(code)}>
              {pending && <Spinner />} Ativar
            </Button>
            <Button type="button" variant="outline" onClick={() => setStarted(null)}>
              Recomeçar
            </Button>
          </div>
        </form>
      )}
      {dialog}
    </div>
  );
}
