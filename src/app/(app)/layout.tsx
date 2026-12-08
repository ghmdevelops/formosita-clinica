import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";

// Area logada da equipe: fora dos buscadores.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
