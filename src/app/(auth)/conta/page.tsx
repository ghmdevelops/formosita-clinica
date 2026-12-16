"use client";

import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { AuthHeader, Field, GoogleButton, GoogleConsent, LoadingBlock, OrDivider, PasswordInput, PhoneInput, SubmitButton } from "@/components/shared";
import { EmailSuggestion, PasswordStrength } from "@/components/signup-hints";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { continueWithGoogle, registerClient } from "@/lib/actions";
import { POLICY_VERSION } from "@/lib/brand";
import { needsEmailConfirmation, sendConfirmationEmail } from "@/lib/email-confirmation";
import { todayISO } from "@/lib/format";
import { SOURCE_OPTIONS } from "@/lib/types";
import { useClinic } from "@/lib/clinic-context";
import { errorMessage, firebase } from "@/lib/firebase";
import { PASSWORD_MIN } from "@/lib/signup-checks";
import { beginSignup } from "@/lib/signup-state";
import { isValidPhone } from "@/lib/sms";

function ClientSignupForm() {
  const { user, profile, loading } = useAuth();
  const { clinicId, loading: loadingClinic } = useClinic(useSearchParams().get("c"));
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "", birthDate: "", source: "" });
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState("");

  // Entrou (ex.: com Google) mas ainda sem cadastro: so falta concluir.
  const completing = !!user && !loading && !profile;
  const name = form.name || user?.displayName || "";

  const bind = (key: keyof typeof form) => ({
    value: key === "name" ? name : form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  function friendly(cause: unknown): string {
    if ((cause as { code?: string } | null)?.code === "auth/multi-factor-auth-required") return "Esta conta usa verificação em duas etapas. Volte e entre pela tela “Entrar”, onde o código é pedido.";
    const text = errorMessage(cause);
    return /permiss/i.test(text) ? "Esta clínica ainda não aceita cadastros de clientes pela internet. Fale com a recepção." : text;
  }

  async function google() {
    setError("");
    setGooglePending(true);
    try {
      // No primeiro acesso a conta ja e criada com o que o Google informa; celular e nascimento ficam para o aviso do painel.
      const result = await continueWithGoogle(clinicId ? { clinicId, consentVersion: POLICY_VERSION } : undefined);
      // Nao deu para criar sozinho (a clinica nao aceita cadastro pela internet, por exemplo): o formulario abaixo conclui.
      if (result === "precisa-cadastro") setGooglePending(false);
    } catch (cause) {
      setError(friendly(cause));
      setGooglePending(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!clinicId) return;
    if (!isValidPhone(form.phone)) {
      setError("Informe um celular válido, com DDD.");
      return;
    }
    if (!form.birthDate) return setError("Informe a data de nascimento.");
    if (!consent) return setError("Para criar a conta, aceite a Política de Privacidade.");
    setPending(true);
    // Entre criar o login e gravar o cadastro, as telas esperam (senao o formulario piscaria como "Concluir cadastro").
    const finish = beginSignup();
    try {
      const account = user ?? (await createUserWithEmailAndPassword(firebase().auth, form.email.trim(), form.password)).user;
      const google = account.providerData.some((item) => item.providerId === "google.com");
      await registerClient(
        { uid: account.uid, email: account.email ?? form.email.trim() },
        {
          name: name.trim(),
          phone: form.phone,
          clinicId,
          provider: google ? "google" : "senha",
          photoUrl: account.photoURL ?? undefined,
          birthDate: form.birthDate,
          consentVersion: POLICY_VERSION,
          source: form.source || undefined,
        },
      );
      // E-mail e senha: o link de confirmacao sai na hora. Sem abrir o link a pessoa nao entra no painel (a tela seguinte explica).
      if (needsEmailConfirmation(account)) await sendConfirmationEmail(account).catch(() => undefined);
      // O redirecionamento acontece em ClientSignupPage, quando o perfil chega em tempo real.
    } catch (cause) {
      setError(friendly(cause));
      setPending(false);
    } finally {
      finish();
    }
  }

  return (
    <>
      <AuthHeader
        title={completing ? "Concluir cadastro" : "Criar conta de cliente"}
        description="Veja seus agendamentos e seu histórico, e fale com a clínica pelo chat."
      />

      <div className="mt-8 grid gap-5">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {loadingClinic && <LoadingBlock />}
        {!loadingClinic && !clinicId && (
          <Alert>
            <AlertDescription>O cadastro de clientes online ainda não está disponível. Fale com a recepção da clínica.</AlertDescription>
          </Alert>
        )}
        {!completing && clinicId && (
          <>
            <div className="grid gap-2">
              <GoogleButton pending={googlePending} onClick={google} />
              <GoogleConsent />
            </div>
            <OrDivider />
          </>
        )}

        {clinicId && (
        <form onSubmit={submit} className="grid gap-5">
          <Field label="Seu nome">{(id) => <Input id={id} autoComplete="name" required className="h-11" {...bind("name")} />}</Field>
          <Field label="Celular (WhatsApp)" hint="Usamos para confirmar seus horários.">
            {(id) => <PhoneInput id={id} required className="h-11" {...bind("phone")} />}
          </Field>
          <Field label="Data de nascimento">
            {(id) => <Input id={id} type="date" autoComplete="bday" required max={todayISO()} className="h-11" {...bind("birthDate")} />}
          </Field>
          <Field label="Como nos conheceu? (opcional)">
            {(id) => (
              <Select value={form.source} onValueChange={(source) => setForm((prev) => ({ ...prev, source }))}>
                <SelectTrigger id={id} className="h-11 w-full">
                  <SelectValue placeholder="Escolha uma opção" />
                </SelectTrigger>
                <SelectContent>
                  {SOURCE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          {!completing && (
            <>
              <Field label="E-mail" hint="Enviamos um link para confirmar este e-mail. Sem confirmar, a conta não abre.">
                {(id) => (
                  <>
                    <Input id={id} type="email" autoComplete="email" required className="h-11" {...bind("email")} />
                    <EmailSuggestion email={form.email} onAccept={(email) => setForm((prev) => ({ ...prev, email }))} />
                  </>
                )}
              </Field>
              <Field label="Senha" hint={`Mínimo de ${PASSWORD_MIN} caracteres. Misture letras, números e símbolos.`}>
                {(id) => (
                  <>
                    <PasswordInput id={id} autoComplete="new-password" minLength={PASSWORD_MIN} required className="h-11" {...bind("password")} />
                    <PasswordStrength password={form.password} />
                  </>
                )}
              </Field>
            </>
          )}
          <div className="flex items-start gap-2">
            <Checkbox id="consent" checked={consent} onCheckedChange={(value) => setConsent(value === true)} className="mt-0.5" />
            <Label htmlFor="consent" className="min-w-0 text-sm leading-snug font-normal max-lg:block">
              Li e concordo com a{" "}
              <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
                Política de Privacidade
              </Link>
              .
            </Label>
          </div>
          <SubmitButton pending={pending} className="h-11 w-full text-base">
            {completing ? "Concluir cadastro" : "Criar conta"}
          </SubmitButton>
        </form>
        )}
      </div>

      <div className="mt-8 grid gap-2 text-center text-sm text-muted-foreground">
        {completing ? (
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => signOut(firebase().auth)}>
            Sair desta conta
          </Button>
        ) : (
          <p>
            Já tem conta?{" "}
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Entrar
            </Link>
          </p>
        )}
        <p className="text-xs">
          Vai trabalhar na clínica e recebeu um convite?{" "}
          <Link href="/cadastro" className="underline underline-offset-4 hover:text-foreground">
            Entrar com o convite
          </Link>
        </p>
      </div>
    </>
  );
}

/** O formulario (com a senha digitada) sai da tela assim que o cadastro conclui; /dashboard direciona cliente ou equipe. */
export default function ClientSignupPage() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const registered = !!user && !!profile;

  useEffect(() => {
    if (registered) router.replace("/dashboard");
  }, [registered, router]);

  if (registered) return <LoadingBlock />;
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ClientSignupForm />
    </Suspense>
  );
}
