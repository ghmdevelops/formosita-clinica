/**
 * Acesso do SERVIDOR aos dados da clinica, para rotinas sem usuario logado no navegador (o resumo mensal do dono por e-mail e a
 * marcacao na hora pelo site). Duas formas, nesta ordem: a conta de servico do Google (FIREBASE_SERVICE_ACCOUNT, ignora as regras)
 * ou o login de automacao (AUTOMATION_EMAIL/AUTOMATION_PASSWORD, um administrador das clinicas em AUTOMATION_CLINIC_IDS, que
 * respeita as regras). Sem nenhuma das duas, devolve null e a rota responde que a configuracao falta.
 */
import { adminDb, adminPatch, googleAccessToken, serviceAccount } from "./google-auth";
import { dbGet, dbPatch, signInWithPassword } from "./firebase-rest";

export interface ServerDb {
  /** Quem grava: o uid do login de automacao, ou "online" com a conta de servico. Vai nos registros da agenda e da auditoria. */
  actor: string;
  get<T>(path: string, query?: Record<string, string>): Promise<T | null>;
  patch(path: string, data: Record<string, unknown>): Promise<void>;
  /** Grava `value` so se o lugar estiver vazio (PUT condicional do Realtime Database). false = ja estava ocupado por outro. */
  claim(path: string, value: string): Promise<boolean>;
  /** Apaga um lugar reservado com `claim` (desfaz uma reserva quando o resto da gravacao falha). */
  release(path: string): Promise<void>;
}

const databaseUrl = () => (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").replace(/\/$/, "");

/** `credential`: o trecho da URL com a credencial ("auth=..." ou "access_token=..."). */
async function claimAt(path: string, credential: string, value: string): Promise<boolean> {
  const response = await fetch(`${databaseUrl()}/${path}.json?${credential}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "if-match": "null_etag" },
    body: JSON.stringify(value),
    cache: "no-store",
  });
  if (response.status === 412) return false;
  if (!response.ok) throw new Error(`Realtime Database ${response.status} ao reservar ${path}`);
  return true;
}

async function releaseAt(path: string, credential: string): Promise<void> {
  await fetch(`${databaseUrl()}/${path}.json?${credential}`, { method: "DELETE", cache: "no-store" }).catch(() => undefined);
}

/** Acesso com o idToken de quem chamou a rota: o servidor nao enxerga mais do que a pessoa enxergaria. */
export function userDb(idToken: string): ServerDb {
  const credential = `auth=${encodeURIComponent(idToken)}`;
  let actor = "automacao";
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString()) as { user_id?: string; sub?: string };
    actor = payload.user_id ?? payload.sub ?? actor;
  } catch {
    // token fora do formato esperado: segue com o nome padrao
  }
  return {
    actor,
    get: (path, query) => dbGet(path, idToken, query),
    patch: (path, data) => dbPatch(path, idToken, data),
    claim: (path, value) => claimAt(path, credential, value),
    release: (path) => releaseAt(path, credential),
  };
}

let cachedToken: { value: string; expires: number } | null = null;

async function adminToken(account: NonNullable<ReturnType<typeof serviceAccount>>): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const value = await googleAccessToken(account);
  cachedToken = { value, expires: Date.now() + 50 * 60_000 };
  return value;
}

export function automationClinics(): string[] {
  return (process.env.AUTOMATION_CLINIC_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/** O servidor tem como acessar os dados desta clinica (conta de servico ou login de automacao)? Nao testa a senha, so a configuracao. */
export function serverConfigured(clinicId: string): boolean {
  if (serviceAccount()) return true;
  return !!process.env.AUTOMATION_EMAIL && !!process.env.AUTOMATION_PASSWORD && automationClinics().includes(clinicId);
}

/** Acesso do servidor aos dados de uma clinica, ou null se o servidor nao tem credencial para ela. */
export async function serverDb(clinicId: string): Promise<ServerDb | null> {
  const account = serviceAccount();
  if (account) {
    const token = await adminToken(account);
    const credential = `access_token=${encodeURIComponent(token)}`;
    return {
      actor: "online",
      get: (path, query) => adminDb(token, path, "GET", query),
      patch: (path, data) => adminPatch(token, path, data),
      claim: (path, value) => claimAt(path, credential, value),
      release: (path) => releaseAt(path, credential),
    };
  }
  const { AUTOMATION_EMAIL, AUTOMATION_PASSWORD } = process.env;
  if (!AUTOMATION_EMAIL || !AUTOMATION_PASSWORD || !automationClinics().includes(clinicId)) return null;
  return userDb(await signInWithPassword(AUTOMATION_EMAIL, AUTOMATION_PASSWORD));
}

/** Clinicas que a rotina automatica atende: todas (conta de servico) ou as listadas em AUTOMATION_CLINIC_IDS. */
export async function serverClinicIds(): Promise<string[]> {
  const account = serviceAccount();
  if (account) {
    const token = await adminToken(account);
    const shallow = await adminDb<Record<string, boolean>>(token, "clinics", "GET", { shallow: "true" });
    return Object.keys(shallow ?? {});
  }
  return automationClinics();
}
