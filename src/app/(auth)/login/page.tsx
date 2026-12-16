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
import { AuthHeader, AuthTabs, Field, GoogleButton, GoogleConsent, OrDivider, PasswordInput, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { continueWithGoogle } from "@/lib/actions";
import { POLICY_VERSION } from "@/lib/brand";
import { useClinic } from "@/lib/clinic-context";
import { storePreference } from "@/lib/cookie-consent";
import { needsEmailConfirmation, sendConfirmationEmail } from "@/lib/email-confirmation";
import { errorMessage, firebase } from "@/lib/firebase";
import { clearLoginNotice, LOGIN_NOTICE_TEXT, readLoginNotice } from "@/lib/login-notice";
import { mfaResolverFrom } from "@/lib/mfa-client";

const REMEMBERED_EMAIL_KEY = "formosita:remembered-email";

/**
 * Para onde ir depois de entrar: o `?next=` do endereco (ex.: voltar ao agendamento), so se for um caminho deste site. Qualquer outra
 * coisa (outro site, "//", barras invertidas) e ignorada e a pessoa cai no Inicio.
 */
function nextPath(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "";
  return /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : "/dashboard";
}

const noStore = () => () => undefined;
/** Chegou pelo botao da pagina de confirmacao do e-mail (`?confirmado=1`)? No servidor (e na hidratacao) e falso. */
const cameFromConfirmation = () => new URLSearchParams(window.location.search).get("confirmado") === "1";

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
      router.replace(nextPath());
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
  const confirmed = useSyncExternalStore(noStore, cameFromConfirmation, () => false);
  // A clinica do site: quem entra com o Google pela primeira vez ja ganha a conta de cliente nela.
  const { clinicId } = useClinic();

  const email = typedEmail ?? remembered;

  /** Lembra o e-mail neste aparelho so se a pessoa aceitou os cookies de preferencias (senao apaga o que houver). */
  function rememberEmail() {
    storePreference(REMEMBERED_EMAIL_KEY, keepSignedIn ? email.trim() : null);
  }

  async function google() {
    setError("");
    setGooglePending(true);
    try {
      // No primeiro acesso a conta de cliente e criada na hora e a pessoa ja entra; o painel avisa para concluir o cadastro.
      await continueWithGoogle(clinicId ? { clinicId, consentVersion: POLICY_VERSION } : undefined);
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
      const { user: signedIn } = await signInWithEmailAndPassword(auth, email.trim(), password);
      rememberEmail();
      // E-mail ainda nao confirmado: a cada entrada vai um link novo (a tela seguinte explica e libera quando ele for aberto).
      if (needsEmailConfirmation(signedIn)) void sendConfirmationEmail(signedIn).catch(() => undefined);
    } catch (cause) {
      const needsCode = mfaResolverFrom(cause);
      if (needsCode) setResolver(needsCode);
      // Senha recusada: quem criou a conta com o Google nao tem senha aqui.
      else setError((cause as { code?: string } | null)?.code === "auth/invalid-credential" ? "E-mail ou senha incorretos. Se você criou a conta com o Google, use “Continuar com Google”." : errorMessage(cause));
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
        {confirmed && (
          <Alert>
            <AlertDescription>E-mail confirmado. Entre para continuar.</AlertDescription>
          </Alert>
        )}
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
        <div className="grid gap-2">
          <GoogleButton pending={googlePending} onClick={google} />
          <GoogleConsent />
        </div>
      </form>

      <div className="mt-8 grid gap-2 text-center text-sm text-muted-foreground">
        <p>
          Ainda não tem conta?{" "}
          <Link href="/conta" className="font-medium text-primary underline-offset-4 hover:underline">
            Criar conta de cliente
          </Link>
        </p>
        <p className="text-xs">
          Recebeu um convite para a equipe da clínica?{" "}
          <Link href="/cadastro" className="underline underline-offset-4 hover:text-foreground">
            Entrar com o convite
          </Link>
        </p>
      </div>
    </>
  );
}
