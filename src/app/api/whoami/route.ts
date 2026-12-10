import { maskIp } from "@/lib/session";

/**
 * Onde esta quem pediu (aproximado): cidade, estado e pais vem dos cabecalhos da hospedagem (Vercel) e o IP sai
 * mascarado (sem o final). Serve ao registro de acessos; nao identifica a pessoa e nao guarda nada.
 */
const decode = (value: string | null): string => {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export function GET(request: Request) {
  const headers = request.headers;
  const city = decode(headers.get("x-vercel-ip-city"));
  const region = decode(headers.get("x-vercel-ip-country-region"));
  const country = decode(headers.get("x-vercel-ip-country"));
  const ip = maskIp((headers.get("x-forwarded-for") ?? headers.get("x-real-ip") ?? "").split(",")[0] ?? "");
  const location = [city, region, country].filter(Boolean).join(", ");
  return Response.json({ location, ip }, { headers: { "Cache-Control": "no-store" } });
}
