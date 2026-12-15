import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Agende seu horário online",
  description:
    "Escolha o procedimento, veja só os horários livres e agende pelo celular. Sem ligação e sem fila, no Formosita - Centro de Estética.",
  path: "/agendar",
});

export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
