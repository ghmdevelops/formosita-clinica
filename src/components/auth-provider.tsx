"use client";

import { onAuthStateChanged, type User } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useValue } from "@/hooks/use-realtime";
import { setAuditActor } from "@/lib/actions";
import { firebase } from "@/lib/firebase";
import type { AreaKey, Permissions } from "@/lib/permissions";
import { signupPending, subscribeSignup } from "@/lib/signup-state";
import type { Clinic, Member, Role, UserProfile } from "@/lib/types";

interface AuthState {
  /** undefined = ainda verificando a sessao. */
  user: User | null | undefined;
  profile: UserProfile | null;
  clinic: Clinic | null;
  member: Member | null;
  /** O que o administrador liberou para cada funcao (null = nada salvo: so o basico). */
  permissions: Permissions | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // Cadastro no meio do caminho (login criado, perfil ainda sendo gravado): continua "carregando" ate terminar.
  const signingUp = useSyncExternalStore(subscribeSignup, signupPending, () => false);

  useEffect(() => onAuthStateChanged(firebase().auth, setUser), []);

  const uid = user?.uid ?? null;
  const profile = useValue<UserProfile>(uid && `users/${uid}`);
  const clinicId = profile.data?.clinicId ?? null;
  const member = useValue<Member>(clinicId && uid && `clinics/${clinicId}/members/${uid}`);
  // Os dados da clinica so sao legiveis para a equipe ativa; clientes (cadastro sem liberacao) nem tentam ler.
  const staffClinicId = member.data?.active ? clinicId : null;
  const clinic = useValue<Clinic>(staffClinicId && `clinics/${staffClinicId}/info`);
  const permissions = useValue<Permissions>(staffClinicId && `clinics/${staffClinicId}/permissions`);

  const value = useMemo<AuthState>(
    () => ({
      user,
      profile: profile.data,
      clinic: clinic.data,
      member: member.data,
      permissions: permissions.data,
      loading: user === undefined || signingUp || profile.loading || member.loading || clinic.loading || permissions.loading,
    }),
    [user, signingUp, profile.data, profile.loading, clinic.data, clinic.loading, member.data, member.loading, permissions.data, permissions.loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return context;
}

export interface Session {
  uid: string;
  name: string;
  email: string;
  clinicId: string;
  clinic: Clinic;
  role: Role;
  jobTitle?: string;
  /**
   * Controles de gestao (aprovar compras, estornar, ajustar estoque, mexer em preco...): o administrador, ou a funcao em que o
   * administrador ligou a "Gestao" em Configuracoes. O gerente, sozinho, nao tem mais.
   */
  isAdmin: boolean;
  /** So o administrador libera pessoas para a equipe, convida e muda acessos. */
  canRelease: boolean;
  commissionPct: number;
  /** O que cada funcao pode acessar (definido pelo administrador em Configuracoes). */
  permissions: Permissions | null;
  /** Esta pessoa pode abrir esta area? O administrador sempre pode. */
  can: (area: AreaKey) => boolean;
  /** Prefixo de todos os dados da clinica: `clinics/{clinicId}`. */
  base: string;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  // A trilha de auditoria automatica (saveItem/patchItem/removeItem) precisa saber quem esta agindo.
  useEffect(() => {
    setAuditActor(session);
    return () => setAuditActor(null);
  }, [session]);
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

/** Sessao garantida: so pode ser usado dentro da area logada (abaixo de <AppShell>). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession precisa estar dentro da área logada");
  return session;
}
