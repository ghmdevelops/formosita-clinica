import { cacheLife } from "next/cache";
import { BRAND } from "./brand";
import type { PublicBooking } from "./types";

export interface PublicService {
  id: string;
  name: string;
  category?: string;
  durationMin: number;
  /** Centavos. */
  price: number;
  description?: string;
}

export interface PublicClinic {
  clinicId: string;
  name: string;
  depositPct: number;
  services: PublicService[];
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
  return { clinicId, name: data.name || BRAND.name, depositPct: data.depositPct ?? 0, services };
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
