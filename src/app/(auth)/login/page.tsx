"use client";

import {
  browserLocalPersistence,
  browserSessionPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  type MultiFactorResolver,
} from "firebase/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { BrandLoader } from "@/components/brand-loader";
import { MfaChallenge } from "@/components/mfa/challenge";
import { AuthHeader, AuthTabs, Field, GoogleButton, OrDivider, PasswordInput, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { continueWithGoogle } from "@/lib/actions";
import { errorMessage, firebase } from "@/lib/firebase";
import { clearLoginNotice, LOGIN_NOTICE_TEXT, readLoginNotice } from "@/lib/login-notice";
import { mfaResolverFrom } from "@/lib/mfa-client";

const REMEMBERED_EMAIL_KEY = "formosita:remembered-email";

function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
}

/** E-mail salvo neste aparelho. No servidor (e na hidratacao) e vazio, evitando divergencia de HTML. */
function useRememberedEmail(): string {
  return useSyncExternalStore(subscribeToStorage, readRememberedEmail, () => "");
}

/** Aviso de uma saida automatica (inatividade) ou da ativacao das duas etapas, guardado neste aparelho. */
function useLoginNotice() {
  return useSyncExternalStore(subscribeToStorage, readLoginNotice, () => null);
}

/**
 * Com Cache Components o Next mantem as rotas anteriores ocultas (<Activity>) com o estado intacto.
 * Por isso o formulario so existe sem sessao: ao entrar ele e desmontado e a senha digitada some da memoria.
 */
export default function LoginPage() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      clearLoginNotice();
      router.replace("/dashboard");
    }
  }, [user, router]);

  if (user) {
    return (
      <div className="flex justify-center py-24">
        <BrandLoader />
      </div>
    );
  }
  return <LoginForm />;
}

function LoginForm() {
  const remembered = useRememberedEmail();
  // null = o usuario ainda nao digitou; vale o e-mail salvo no aparelho.
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState("");
  // Conta com verificacao em duas etapas: depois da senha (ou do Google) falta o codigo do aplicativo.
  const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const notice = useLoginNotice();

  const email = typedEmail ?? remembered;

  function rememberEmail() {
    try {
      if (keepSignedIn) localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
      else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    } catch {
      // Armazenamento bloqueado (modo privado): so nao lembramos o e-mail.
    }
  }

  async function google() {
    setError("");
    setGooglePending(true);
    try {
      // No primeiro acesso a pessoa segue para "Concluir cadastro" (celular, nascimento e aceite da politica).
      await continueWithGoogle();
    } catch (cause) {
      const needsCode = mfaResolverFrom(cause);
      if (needsCode) setResolver(needsCode);
      else setError(errorMessage(cause));
      setGooglePending(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const { auth } = firebase();
      // Local: a sessao sobrevive ao fechar o navegador. Sessao: termina ao fechar a aba/janela.
      await setPersistence(auth, keepSignedIn ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
      rememberEmail();
    } catch (cause) {
      const needsCode = mfaResolverFrom(cause);
      if (needsCode) setResolver(needsCode);
      else setError(errorMessage(cause));
      setPending(false);
    }
  }

  async function resetPassword() {
    if (!email.trim()) {
      setError("Digite seu e-mail acima para receber o link de redefinição.");
      return;
    }
    try {
      await sendPasswordResetEmail(firebase().auth, email.trim());
      setError("");
      toast.success("Enviamos um link de redefinição para o seu e-mail.");
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  if (resolver) {
    return (
      <MfaChallenge
        resolver={resolver}
        onSuccess={() => {
          rememberEmail();
          setResolver(null);
        }}
        onCancel={() => setResolver(null)}
      />
    );
  }

  return (
    <>
      <AuthTabs active="entrar" />
      <AuthHeader title="Bem-vindo de volta" description="Entre para ver seus agendamentos ou acessar a gestão da clínica." />

      <form onSubmit={submit} className="mt-8 grid gap-5">
        {notice && (
          <Alert>
            <AlertDescription>{LOGIN_NOTICE_TEXT[notice]}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Field label="E-mail">
          {(id) => (
            <Input
              id={id}
              name="email"
              type="email"
              autoComplete="username"
              placeholder="voce@clinica.com"
              required
              className="h-11"
              value={email}
              onChange={(event) => setTypedEmail(event.target.value)}
            />
          )}
        </Field>
        <Field label="Senha">
          {(id) => (
            <PasswordInput
              id={id}
              name="password"
              autoComplete="current-password"
              placeholder="Sua senha"
              required
              className="h-11"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <Checkbox id="keep-signed-in" checked={keepSignedIn} onCheckedChange={(checked) => setKeepSignedIn(checked === true)} />
            <Label htmlFor="keep-signed-in" className="font-normal">
              Manter conectado
            </Label>
          </div>
          <Button type="button" variant="link" className="h-auto p-0 text-sm" onClick={resetPassword}>
            Esqueci a senha
          </Button>
        </div>

        <SubmitButton pending={pending} className="h-11 w-full text-base">
          Entrar
        </SubmitButton>
        <OrDivider />
        <GoogleButton pending={googlePending} onClick={google} />
      </form>

      <div className="mt-8 grid gap-2 text-center text-sm text-muted-foreground">
        <p>
          Ainda não tem conta?{" "}
          <Link href="/conta" className="font-medium text-primary underline-offset-4 hover:underline">
            Criar conta de cliente
          </Link>
        </p>
        <p className="text-xs">
          Tem uma clínica ou recebeu um convite da equipe?{" "}
          <Link href="/cadastro" className="underline underline-offset-4 hover:text-foreground">
            Cadastre-se aqui
          </Link>
        </p>
      </div>
    </>
  );
}
