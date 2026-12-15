"use client";

import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { AuthHeader, Field, LoadingBlock, PasswordInput, PhoneInput, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { joinClinic, registerClinic } from "@/lib/actions";
import { errorMessage, firebase } from "@/lib/firebase";

type Mode = "clinica" | "convite";

function RegisterForm() {
  const { user, profile, loading } = useAuth();
  const params = useSearchParams();
  const inviteParam = params.get("convite") ?? "";
  const [mode, setMode] = useState<Mode>(inviteParam ? "convite" : "clinica");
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

  // Conta ja criada mas sem clinica (ex.: a gravacao falhou no meio): so falta concluir.
  const completing = !!user && !loading && !profile;

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!form.birthDate) return setError("Informe a data de nascimento.");
    setPending(true);
    try {
      const account = user ?? (await createUserWithEmailAndPassword(firebase().auth, form.email.trim(), form.password)).user;
      const identity = { uid: account.uid, email: account.email ?? form.email.trim() };
      if (mode === "clinica") await registerClinic(identity, form.name.trim(), form.clinicName.trim(), form.phone.trim(), form.birthDate);
      else await joinClinic(identity, form.name.trim(), form.code, form.phone.trim(), form.birthDate);
      // O redirecionamento acontece no efeito acima, quando o perfil chega em tempo real.
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <>
      <AuthHeader
        title={completing ? "Concluir cadastro" : "Criar conta"}
        description={
          mode === "clinica"
            ? "Cadastre sua clínica. Você será o administrador e poderá convidar a equipe."
            : "Use o código que o administrador da clínica enviou para você."
        }
      />

      <form onSubmit={submit} className="mt-8 grid gap-5">
        <Tabs value={mode} onValueChange={(value) => setMode(value as Mode)}>
          <TabsList className="h-10 w-full">
            <TabsTrigger value="clinica" className="text-[13px] sm:text-sm">
              Nova clínica
            </TabsTrigger>
            <TabsTrigger value="convite" className="text-[13px] sm:text-sm">
              Tenho um convite
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Field label="Seu nome">{(id) => <Input id={id} autoComplete="name" required className="h-11" {...field("name")} />}</Field>
        <Field label="Data de nascimento">
          {(id) => <Input id={id} type="date" autoComplete="bday" required className="h-11" {...field("birthDate")} />}
        </Field>
        <Field label="Celular" hint="Usado para receber a agenda do dia e os avisos por SMS.">
          {(id) => <PhoneInput id={id} className="h-11" {...field("phone")} />}
        </Field>
        {!completing && (
          <>
            <Field label="E-mail">
              {(id) => <Input id={id} type="email" autoComplete="email" required className="h-11" {...field("email")} />}
            </Field>
            <Field label="Senha" hint="Mínimo de 6 caracteres.">
              {(id) => <PasswordInput id={id} autoComplete="new-password" minLength={6} required className="h-11" {...field("password")} />}
            </Field>
          </>
        )}
        {mode === "clinica" ? (
          <Field label="Nome da clínica">
            {(id) => <Input id={id} placeholder="Ex.: Formosita - Centro de Estética" required className="h-11" {...field("clinicName")} />}
          </Field>
        ) : (
          <Field label="Código do convite">
            {(id) => (
              <Input id={id} placeholder="XXXX-XXXX" autoCapitalize="characters" required className="h-11 uppercase" {...field("code")} />
            )}
          </Field>
        )}
        <SubmitButton pending={pending} className="h-11 w-full text-base">
          {mode === "clinica" ? "Criar clínica" : "Entrar na equipe"}
        </SubmitButton>
      </form>

      <p className="mt-8 text-center text-sm text-muted-foreground">
        {completing ? (
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => signOut(firebase().auth)}>
            Sair desta conta
          </Button>
        ) : (
          <>
            Já tem conta?{" "}
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Entrar
            </Link>
          </>
        )}
      </p>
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
