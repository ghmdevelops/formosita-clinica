"use client";

import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { AuthHeader, Field, LoadingBlock, PasswordInput, PhoneInput, SubmitButton } from "@/components/shared";
import { EmailSuggestion, PasswordStrength } from "@/components/signup-hints";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { joinClinic, registerClinic } from "@/lib/actions";
import { needsEmailConfirmation, sendConfirmationEmail } from "@/lib/email-confirmation";
import { errorMessage, firebase } from "@/lib/firebase";
import { PASSWORD_MIN } from "@/lib/signup-checks";
import { beginSignup } from "@/lib/signup-state";

/**
 * Cadastro da EQUIPE: so com o convite que o administrador envia (link ou codigo). Nao existe mais "criar clinica" nas telas: a clinica
 * ja existe, e as regras do banco recusam criar outra. `?instalacao=1` abre a criacao da clinica so para a primeira instalacao do
 * sistema, com o banco ainda vazio (ver README).
 */
function RegisterForm() {
  const { user, profile, loading } = useAuth();
  const params = useSearchParams();
  const inviteParam = params.get("convite") ?? "";
  const setup = params.get("instalacao") === "1" && !inviteParam;
  // O link do convite pode trazer nome, e-mail e celular ja preenchidos (enviados por SMS pelo administrador).
  const [form, setForm] = useState({
    name: params.get("nome") ?? "",
    email: params.get("email") ?? "",
    phone: params.get("celular") ?? "",
    birthDate: "",
    password: "",
    clinicName: "",
    code: inviteParam,
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  // Ja esta com login (ex.: criou conta de cliente ou a gravacao falhou no meio): nao pede e-mail e senha de novo.
  const hasLogin = !!user && !loading;
  const completing = hasLogin && !profile;

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!form.birthDate) return setError("Informe a data de nascimento.");
    setPending(true);
    // Entre criar o login e gravar o cadastro, as telas esperam (senao o formulario piscaria como "Concluir cadastro").
    const finish = beginSignup();
    try {
      const account = user ?? (await createUserWithEmailAndPassword(firebase().auth, form.email.trim(), form.password)).user;
      const identity = { uid: account.uid, email: account.email ?? form.email.trim() };
      if (setup) await registerClinic(identity, form.name.trim(), form.clinicName.trim(), form.phone.trim(), form.birthDate);
      else await joinClinic(identity, form.name.trim(), form.code, form.phone.trim(), form.birthDate);
      // Conta nova: o link de confirmacao do e-mail sai na hora e a pessoa so entra depois de abrir o link.
      if (needsEmailConfirmation(account)) await sendConfirmationEmail(account).catch(() => undefined);
      // O redirecionamento acontece no efeito acima, quando o perfil chega em tempo real.
    } catch (cause) {
      const text = errorMessage(cause);
      // Criar clinica com o banco ja em uso: as regras recusam (so existe uma clinica).
      setError(setup && /permiss/i.test(text) ? "Este sistema já tem a clínica cadastrada. Para entrar na equipe, peça um convite ao administrador." : text);
      setPending(false);
    } finally {
      finish();
    }
  }

  return (
    <>
      <AuthHeader
        title={completing ? "Concluir cadastro" : setup ? "Primeira instalação" : "Entrar na equipe"}
        description={setup ? "Crie a clínica deste sistema. Você será o administrador e convidará a equipe. Só funciona uma vez, com o sistema ainda vazio." : "Use o convite que o administrador da clínica enviou para você."}
      />

      <form onSubmit={submit} className="mt-8 grid gap-5">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!setup && (
          <Field label="Código do convite" hint={inviteParam ? undefined : "Está no link ou na mensagem que você recebeu. Sem convite? Peça ao administrador da clínica."}>
            {(id) => <Input id={id} placeholder="XXXX-XXXX" autoCapitalize="characters" required className="h-11 uppercase" {...field("code")} />}
          </Field>
        )}
        <Field label="Seu nome">{(id) => <Input id={id} autoComplete="name" required className="h-11" {...field("name")} />}</Field>
        <Field label="Data de nascimento">
          {(id) => <Input id={id} type="date" autoComplete="bday" required className="h-11" {...field("birthDate")} />}
        </Field>
        <Field label="Celular" hint="Usado para receber a agenda do dia e os avisos por SMS.">
          {(id) => <PhoneInput id={id} className="h-11" {...field("phone")} />}
        </Field>
        {hasLogin && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Você vai entrar na equipe com a conta <strong className="font-medium break-all text-foreground">{user?.email}</strong>.
          </p>
        )}
        {!hasLogin && (
          <>
            <Field label="E-mail" hint="Enviamos um link para confirmar este e-mail antes do primeiro acesso.">
              {(id) => (
                <>
                  <Input id={id} type="email" autoComplete="email" required className="h-11" {...field("email")} />
                  <EmailSuggestion email={form.email} onAccept={(email) => setForm((prev) => ({ ...prev, email }))} />
                </>
              )}
            </Field>
            <Field label="Senha" hint={`Mínimo de ${PASSWORD_MIN} caracteres. Misture letras, números e símbolos.`}>
              {(id) => (
                <>
                  <PasswordInput id={id} autoComplete="new-password" minLength={PASSWORD_MIN} required className="h-11" {...field("password")} />
                  <PasswordStrength password={form.password} />
                </>
              )}
            </Field>
          </>
        )}
        {setup && (
          <Field label="Nome da clínica">
            {(id) => <Input id={id} placeholder="Ex.: Formosita - Centro de Estética" required className="h-11" {...field("clinicName")} />}
          </Field>
        )}
        <SubmitButton pending={pending} className="h-11 w-full text-base">
          {setup ? "Criar clínica" : "Entrar na equipe"}
        </SubmitButton>
      </form>

      <div className="mt-8 grid gap-2 text-center text-sm text-muted-foreground">
        {hasLogin ? (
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
        {!setup && (
          <p className="text-xs">
            É cliente e quer acompanhar seus horários?{" "}
            <Link href="/conta" className="underline underline-offset-4 hover:text-foreground">
              Crie sua conta de cliente
            </Link>
          </p>
        )}
      </div>
    </>
  );
}

/**
 * O formulario (com a senha digitada) so existe enquanto o cadastro nao termina: com Cache Components a rota
 * anterior fica oculta com o estado intacto, entao desmontamos assim que o usuario entra no sistema.
 */
export default function RegisterPage() {
  const { user, profile, member } = useAuth();
  const router = useRouter();
  const registered = !!user && !!profile && !!member;

  useEffect(() => {
    if (registered) router.replace("/dashboard");
  }, [registered, router]);

  if (registered) return <LoadingBlock />;
  return (
    <Suspense fallback={<LoadingBlock />}>
      <RegisterForm />
    </Suspense>
  );
}
