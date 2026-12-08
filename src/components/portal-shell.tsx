"use client";

import { signOut } from "firebase/auth";
import { LogOut, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { createContext, useContext, useEffect, useMemo } from "react";
import { useAuth } from "@/components/auth-provider";
import { Brand } from "@/components/app-shell";
import { FullScreenSpinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useValue } from "@/hooks/use-realtime";
import { firebase } from "@/lib/firebase";
import type { Account, PublicBooking } from "@/lib/types";

export interface PortalSession {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  clinicId: string;
  clinicName?: string;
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
 * Area do cliente: quem tem cadastro mas ainda nao foi liberado pela clinica.
 * So enxerga o que e dele (os proprios atendimentos e a conversa com a clinica).
 */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const { user, profile, member, loading } = useAuth();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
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
      base: `clinics/${profile.clinicId}`,
    };
  }, [user, profile, account.data, pub.data?.name]);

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
  if (!session || loading || staff) return <FullScreenSpinner />;

  const dark = resolvedTheme === "dark";
  return (
    <PortalContext.Provider value={session}>
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-5">
        <div className="min-w-0 flex-1">
          <Brand name={session.clinicName} />
        </div>
        <Button variant="ghost" size="icon-lg" aria-label="Alternar tema" onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? <Sun /> : <Moon />}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => signOut(firebase().auth)}>
          <LogOut /> Sair
        </Button>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-3 pb-10 sm:p-5">{children}</main>
    </PortalContext.Provider>
  );
}
