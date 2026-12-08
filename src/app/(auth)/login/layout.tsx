import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Entrar",
  description: "Entre na Formosita - Centro de Estética para ver seus agendamentos, seu histórico e conversar com a clínica. Equipe: acesse a gestão da clínica.",
  path: "/login",
});

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
