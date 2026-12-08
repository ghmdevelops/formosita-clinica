import { pageMetadata } from "@/lib/seo";

// Link pessoal enviado por SMS: fora dos buscadores.
export const metadata = pageMetadata({
  title: "Confirmar atendimento",
  description: "Confirme, remarque ou cancele o seu atendimento.",
  path: "/confirmar",
  index: false,
});

export default function ConfirmLayout({ children }: { children: React.ReactNode }) {
  return children;
}
