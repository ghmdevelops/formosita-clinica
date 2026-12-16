import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Cadastro da equipe",
  description: "Entre na equipe da clínica com o convite enviado pelo administrador.",
  path: "/cadastro",
  index: false,
});

export default function TeamSignupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
