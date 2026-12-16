import type { MetadataRoute } from "next";
import { BRAND, SITE_URL } from "@/lib/brand";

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
    background_color: "#f9f6ec",
    theme_color: "#265c40",
    categories: ["health", "lifestyle", "business"],
    prefer_related_applications: false,
    // O proprio app instalado: com isto o site consegue perguntar ao Chrome do Android se o aplicativo ja esta instalado neste aparelho
    // (navigator.getInstalledRelatedApps) e nao convida a instalar quem ja instalou. Ver lib/pwa-install.ts.
    related_applications: [{ platform: "webapp", url: `${SITE_URL}/manifest.webmanifest` }],
    // Tocar numa notificacao ou num atalho reaproveita a janela que ja esta aberta, em vez de abrir outra.
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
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
