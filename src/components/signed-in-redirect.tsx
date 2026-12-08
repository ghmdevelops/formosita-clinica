"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth-provider";

/** Quem ja esta logado e abre a pagina inicial vai direto para o painel (cliente ou equipe; o /dashboard decide). */
export function SignedInRedirect() {
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);
  return null;
}
