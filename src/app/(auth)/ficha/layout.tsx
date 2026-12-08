import { pageMetadata } from "@/lib/seo";

// Link pessoal enviado por SMS: nunca deve aparecer em buscadores.
export const metadata = pageMetadata({
  title: "Complete seu cadastro",
  description: "Complete seu cadastro rápido na Formosita - Centro de Estética.",
  path: "/ficha",
  index: false,
});

export default function IntakeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
