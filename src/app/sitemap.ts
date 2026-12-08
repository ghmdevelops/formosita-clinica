import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/brand";
import { getPublicClinic, serviceSlug } from "@/lib/public-data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const clinic = await getPublicClinic();
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/agendar`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/servicos`, changeFrequency: "weekly", priority: 0.8 },
    ...(clinic?.services ?? []).map((service) => ({ url: `${SITE_URL}/servicos/${serviceSlug(service)}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    { url: `${SITE_URL}/privacidade`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/conta`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/login`, changeFrequency: "monthly", priority: 0.4 },
  ];
}
