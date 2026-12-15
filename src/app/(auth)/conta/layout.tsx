import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Criar conta de cliente",
  description: "Crie sua conta grátis (com Google ou e-mail) para acompanhar seus agendamentos, ver seu histórico e falar com a Formosita - Centro de Estética pelo chat.",
  path: "/conta",
  index: false,
});

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
