import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

/**
 * Endereco publico do site: vai no cartao de compartilhamento (WhatsApp, Instagram...), no sitemap, no robots e nos dados para o
 * Google. Vale o NEXT_PUBLIC_APP_URL; sem ele, na Vercel usa o dominio do proprio projeto (o de producao ou, numa versao de teste,
 * o dela), para esses links nunca apontarem para localhost, que nenhum site de fora consegue abrir.
 */
function publicSiteUrl(): string | undefined {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  // Um "localhost" copiado por engano para a Vercel nao vale: de la ninguem de fora abre esse endereco.
  if (explicit && !(process.env.VERCEL && /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(explicit))) return explicit;
  const host = (process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined) || process.env.VERCEL_URL;
  return host ? `https://${host}` : undefined;
}
const siteUrl = publicSiteUrl();

/**
 * Versao desta publicacao, carimbada por scripts/stamp-build.mjs antes de cada `npm run build` (public/version.json). Fica gravada
 * dentro do site; as telas abertas comparam com o /version.json que esta no ar e se atualizam sozinhas quando muda. Sem o arquivo
 * (desenvolvimento), vale "dev" e nada e conferido.
 */
function buildId(): string {
  try {
    const { build } = JSON.parse(readFileSync("public/version.json", "utf8")) as { build?: unknown };
    return typeof build === "string" && build ? build : "dev";
  } catch {
    return "dev";
  }
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  env: { NEXT_PUBLIC_BUILD_ID: buildId(), ...(siteUrl ? { NEXT_PUBLIC_APP_URL: siteUrl } : {}) },
  // As imagens de compartilhamento dos procedimentos sao geradas no servidor e leem as fontes daqui.
  outputFileTracingIncludes: { "/servicos/**": ["./src/assets/fonts/*.ttf"] },
  partialPrefetching: true,
  // Nao anuncia a tecnologia do servidor nas respostas.
  poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // A camera fica liberada so para o proprio site (foto do recibo); o resto nao e usado.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
        ],
      },
      {
        // Icones e telas de abertura: o navegador reaproveita por 1 semana (e revalida em segundo plano por mais 1 dia).
        source: "/(icons|splash)/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
      {
        // A versao no ar e sempre lida de novo: e por ela que as telas abertas descobrem que ha publicacao nova.
        source: "/version.json",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        // O service worker nunca pode ficar em cache, senao os aparelhos nao recebem atualizacoes.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
