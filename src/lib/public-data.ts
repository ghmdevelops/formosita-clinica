import { cacheLife } from "next/cache";
import { BRAND } from "./brand";
import type { PublicBooking, PublicReview } from "./types";

export interface PublicService {
  id: string;
  name: string;
  category?: string;
  durationMin: number;
  /** Centavos. */
  price: number;
  description?: string;
}

export interface PublicTeamMember {
  id: string;
  name: string;
  jobTitle?: string;
  bio?: string;
}

export interface PublicClinic {
  clinicId: string;
  name: string;
  depositPct: number;
  services: PublicService[];
  /** Horario de funcionamento (o mesmo que o agendamento online usa). */
  openTime?: string;
  closeTime?: string;
  workDays?: number[];
  /** Profissionais que aparecem no agendamento online. */
  team: PublicTeamMember[];
}

export interface PublicTestimonial extends PublicReview {
  id: string;
}

const databaseUrl = () => (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").replace(/\/$/, "");

async function readJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${databaseUrl()}/${path}.json`);
    return response.ok ? ((await response.json()) as T | null) : null;
  } catch {
    return null;
  }
}

/** Dados publicos da clinica: a mesma copia (publicBooking) que o agendamento online usa. Em cache por alguns minutos. */
export async function getPublicClinic(): Promise<PublicClinic | null> {
  "use cache";
  cacheLife("minutes");
  const clinicId = await readJson<string>("defaultClinic");
  if (!clinicId) return null;
  const data = await readJson<PublicBooking>(`publicBooking/${clinicId}`);
  if (!data?.enabled) return null;
  const services = Object.entries(data.procedures ?? {})
    .map(([id, item]) => ({ id, ...item }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const team = Object.entries(data.professionals ?? {})
    .map(([id, item]) => ({ id, name: item.name, jobTitle: item.jobTitle, bio: item.bio }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { clinicId, name: data.name || BRAND.name, depositPct: data.depositPct ?? 0, services, openTime: data.openTime, closeTime: data.closeTime, workDays: data.workDays, team };
}

/** Depoimentos autorizados pelos clientes (nota 4 ou 5), do mais novo ao mais antigo. Lidos no servidor para ja irem no HTML da pagina. */
export async function getPublicTestimonials(): Promise<PublicTestimonial[]> {
  "use cache";
  cacheLife("minutes");
  const clinicId = await readJson<string>("defaultClinic");
  if (!clinicId) return [];
  const data = await readJson<Record<string, PublicReview>>(`publicReviews/${clinicId}`);
  return Object.entries(data ?? {})
    .map(([id, item]) => ({ id, ...item }))
    .filter((item) => item.rating >= 4)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** "limpeza-de-pele--ID": o nome deixa o endereco legivel e o final identifica o procedimento. */
export const serviceSlug = (service: Pick<PublicService, "id" | "name">): string => `${plain(service.name)}--${service.id}`;
export const parseServiceId = (slug: string): string => slug.split("--").pop() ?? "";
