import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Cadastro da equipe",
  description: "Cadastre sua clínica ou entre na equipe com o convite recebido.",
  path: "/cadastro",
  index: false,
});

export default function TeamSignupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
