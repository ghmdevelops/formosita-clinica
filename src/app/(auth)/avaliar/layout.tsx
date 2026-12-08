import { pageMetadata } from "@/lib/seo";

// Link pessoal enviado por SMS: fora dos buscadores.
export const metadata = pageMetadata({
  title: "Avalie seu atendimento",
  description: "Conte como foi o seu atendimento.",
  path: "/avaliar",
  index: false,
});

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
