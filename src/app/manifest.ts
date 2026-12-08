import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export default function manifest(): MetadataRoute.Manifest {
  const icon = [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }];
  return {
    id: "/",
    name: BRAND.name,
    short_name: BRAND.short,
    description: `${BRAND.tagline} Agende online, acompanhe seus atendimentos e fale com a clínica. Equipe: agenda, estoque, financeiro e pagamentos em um só lugar.`,
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#fdfbfc",
    theme_color: "#b02a68",
    categories: ["health", "lifestyle", "business"],
    prefer_related_applications: false,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Atalhos ao segurar o icone do app instalado.
    shortcuts: [
      { name: "Agendar consulta", short_name: "Agendar", description: "Escolha o procedimento e um horário livre", url: "/agendar", icons: icon },
      { name: "Meu painel", short_name: "Painel", description: "Seus agendamentos e a conversa com a clínica", url: "/dashboard", icons: icon },
      { name: "Agenda do dia", short_name: "Agenda", description: "Atendimentos de hoje (equipe)", url: "/agenda", icons: icon },
      { name: "Pagamentos", short_name: "Pagamentos", description: "Registrar pagamento com foto do recibo (equipe)", url: "/pagamentos", icons: icon },
    ],
  };
}
