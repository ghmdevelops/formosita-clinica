"use client";

import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";

/**
 * Canto direito do topo das paginas publicas: "Entrar" e "Criar conta" para quem chega; "Meu painel" para quem ja esta com a sessao
 * aberta (clientes vao para o painel deles, a equipe para o sistema). O "Agendar" fica no corpo da pagina e na barra do celular.
 */
export function HeaderAccount() {
  const { user } = useAuth();
  if (user) {
    return (
      <Button className="rounded-full px-4 sm:px-5" asChild>
        <Link href="/dashboard">
          <LayoutDashboard /> Meu painel
        </Link>
      </Button>
    );
  }
  return (
    <>
      <Button variant="ghost" className="px-3" asChild>
        <Link href="/login">Entrar</Link>
      </Button>
      <Button className="rounded-full px-4 sm:px-5" asChild>
        <Link href="/conta">Criar conta</Link>
      </Button>
    </>
  );
}
