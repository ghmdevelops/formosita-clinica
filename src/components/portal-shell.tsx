"use client";

import { signOut } from "firebase/auth";
import { LogOut, UserRoundX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { Brand } from "@/components/app-shell";
import { CookiePreferencesButton } from "@/components/cookie-consent";
import { EmailConfirmationGate } from "@/components/email-confirmation";
import { CompleteProfileNotice } from "@/components/portal/complete-profile";
import { FullScreenSpinner, Spinner } from "@/components/shared";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useValue } from "@/hooks/use-realtime";
import { forgetMyProfile } from "@/lib/actions";
import { errorMessage, firebase } from "@/lib/firebase";
import type { Account, PublicBooking } from "@/lib/types";

export interface PortalSession {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  clinicId: string;
  clinicName?: string;
  /** Profissionais da clinica (nome, cargo, avatar e apresentacao), do que a clinica publica no agendamento online. */
  professionals?: PublicBooking["professionals"];
  /** Prefixo dos dados da clinica: `clinics/{clinicId}`. */
  base: string;
}

const PortalContext = createContext<PortalSession | null>(null);

export function usePortal(): PortalSession {
  const session = useContext(PortalContext);
  if (!session) throw new Error("usePortal precisa estar dentro do portal do cliente");
  return session;
}

/**
 * Tem login e perfil, mas a conta na clinica nao existe: a clinica removeu o acesso (ou a pessoa saiu da equipe). O painel nao tem o
 * que mostrar; ela pode se cadastrar de novo como cliente ou sair.
 */
function AccountRemoved({ uid }: { uid: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function startOver() {
    setPending(true);
    setError("");
    // Sem o perfil, o porteiro do painel leva para "Concluir cadastro" (/conta).
    await forgetMyProfile(uid).catch((cause) => {
      setError(errorMessage(cause));
      setPending(false);
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 p-6">
      <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UserRoundX className="size-6" />
      </span>
      <div className="grid gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Sua conta não está mais ativa</h1>
        <p className="text-sm text-muted-foreground">O acesso deste login ao painel da clínica foi removido. Você pode criar a sua conta de cliente de novo ou falar com a clínica.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-2">
        <Button className="h-11 text-base" disabled={pending} onClick={() => void startOver()}>
          {pending && <Spinner />} Criar minha conta de novo
        </Button>
        <Button variant="ghost" onClick={() => void signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </div>
    </div>
  );
}

/**
 * Area do cliente: quem tem cadastro mas ainda nao foi liberado pela clinica.
 * So enxerga o que e dele (os proprios atendimentos e a conversa com a clinica). Quem criou a conta com e-mail e senha so entra depois
 * de confirmar o e-mail; quem entrou com o Google ve o aviso para finalizar o cadastro (celular e nascimento).
 */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, profile, member, loading } = useAuth();
  const router = useRouter();
  const clinicId = profile?.clinicId ?? null;
  const pub = useValue<PublicBooking>(clinicId && `publicBooking/${clinicId}`);
  const account = useValue<Account>(clinicId && user ? `clinics/${clinicId}/accounts/${user.uid}` : null);
  const staff = !!member?.active;

  useEffect(() => {
    if (user === null) router.replace("/login");
    else if (!loading && user && !profile) router.replace("/conta");
    else if (staff) router.replace("/dashboard");
  }, [user, profile, loading, staff, router]);

  const session = useMemo<PortalSession | null>(() => {
    if (!user || !profile) return null;
    return {
      uid: user.uid,
      name: account.data?.name ?? profile.name,
      email: profile.email,
      phone: account.data?.phone,
      clinicId: profile.clinicId,
      clinicName: pub.data?.name,
      professionals: pub.data?.professionals,
      base: `clinics/${profile.clinicId}`,
    };
  }, [user, profile, account.data, pub.data?.name, pub.data?.professionals]);

  if (member && !member.active) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-lg font-medium">Seu acesso foi desativado</p>
        <p className="max-w-sm text-sm text-muted-foreground">Fale com a clínica para reativar sua conta.</p>
        <Button variant="outline" onClick={() => signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </div>
    );
  }
  if (!session || loading || staff || account.loading) return <FullScreenSpinner />;
  if (!account.data && !account.error) return <AccountRemoved uid={session.uid} />;

  return (
    <EmailConfirmationGate>
      <PortalContext.Provider value={session}>
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-5">
          <div className="min-w-0 flex-1">
            <Brand name={session.clinicName} />
          </div>
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={() => signOut(firebase().auth)}>
            <LogOut /> Sair
          </Button>
        </header>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-3 pb-10 sm:p-5">
          {account.data && <CompleteProfileNotice account={account.data} owner={{ base: session.base, uid: session.uid }} />}
          {children}
          <p className="mt-auto flex flex-wrap justify-center gap-x-4 gap-y-1 pt-4 text-xs text-muted-foreground">
            <Link href="/privacidade" className="underline-offset-4 hover:underline">
              Política de Privacidade (LGPD)
            </Link>
            <CookiePreferencesButton />
          </p>
        </main>
      </PortalContext.Provider>
    </EmailConfirmationGate>
  );
}
