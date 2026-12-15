import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/brand";

/**
 * So as paginas publicas com conteudo (inicio, procedimentos, agendamento e privacidade) entram nos buscadores. Login e cadastro de cliente
 * ficam liberados para rastrear (o Google precisa ler o "noindex" deles); a area logada e as APIs, nao.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/agendar", "/servicos", "/privacidade", "/login", "/conta"],
      disallow: [
        "/api/",
        "/dashboard",
        "/agenda",
        "/chat",
        "/solicitacoes",
        "/conversas",
        "/clientes",
        "/pagamentos",
        "/inadimplencias",
        "/procedimentos",
        "/estoque",
        "/compras",
        "/fornecedores",
        "/financeiro",
        "/avisos",
        "/pendencias",
        "/equipe",
        "/configuracoes",
        "/portal",
        "/confirmar",
        "/avaliar",
        "/espera",
        "/pacotes",
        "/avaliacoes",
        "/auditoria",
        "/extrato",
        "/relacionamento",
        "/ficha",
        "/cadastro",
        "/offline.html",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
