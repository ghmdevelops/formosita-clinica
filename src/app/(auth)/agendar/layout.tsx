import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Agende seu horário online",
  description:
    "Escolha o procedimento, o dia e um horário livre no Formosita - Centro de Estética. Sem ligação e sem fila: você envia o pedido e a clínica confirma com você.",
  path: "/agendar",
});

export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
