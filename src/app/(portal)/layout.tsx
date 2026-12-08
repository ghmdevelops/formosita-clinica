import type { Metadata } from "next";
import { PortalShell } from "@/components/portal-shell";

// Painel do cliente: pessoal, fora dos buscadores.
export const metadata: Metadata = { title: "Meu painel", robots: { index: false, follow: false } };

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
