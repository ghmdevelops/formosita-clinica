/**
 * Acesso de ADMINISTRADOR do Firebase pelo servidor, com uma conta de servico do Google (sem o Admin SDK).
 * Usado para o que as regras do banco nao permitem a ninguem (apagar o login e o perfil `users/{uid}` de um cliente na exclusao LGPD) e
 * para as rotinas do servidor sem usuario logado (resumo mensal do dono por e-mail).
 *
 * Configure FIREBASE_SERVICE_ACCOUNT com o JSON da conta de servico (console do Firebase -> Configuracoes do projeto ->
 * Contas de servico -> Gerar nova chave privada), inteiro ou em base64. NUNCA coloque esse valor no codigo ou em variaveis NEXT_PUBLIC_.
 */
import { createSign } from "node:crypto";

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

export function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")) as Partial<ServiceAccount>;
    return parsed.client_email && parsed.private_key && parsed.project_id ? (parsed as ServiceAccount) : null;
  } catch {
    return null;
  }
}

const SCOPES = [
  "https://www.googleapis.com/auth/cloud-platform",
  "https://www.googleapis.com/auth/firebase.database",
  "https://www.googleapis.com/auth/userinfo.email",
];

/** Token de acesso OAuth (1 hora) assinado com a chave da conta de servico. */
export async function googleAccessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
    iss: account.client_email,
    scope: SCOPES.join(" "),
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key.replace(/\\n/g, "\n"), "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
  if (!response.ok || !data.access_token) throw new Error(`Conta de serviço recusada: ${data.error_description ?? response.status}`);
  return data.access_token;
}

/** Apaga o login (Authentication) de um usuario. Sem erro se ele ja nao existir. */
export async function deleteAuthUser(account: ServiceAccount, accessToken: string, uid: string): Promise<void> {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${account.project_id}/accounts:delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ localId: uid }),
    cache: "no-store",
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    if (data.error?.message !== "USER_NOT_FOUND") throw new Error(`Não foi possível apagar o login: ${data.error?.message ?? response.status}`);
  }
}

/** Le ou apaga um caminho do banco como administrador (ignora as regras). `query` aceita orderBy/startAt/endAt/shallow (valores ja em JSON). */
export async function adminDb<T>(accessToken: string, path: string, method: "GET" | "DELETE" = "GET", query: Record<string, string> = {}): Promise<T | null> {
  const base = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").replace(/\/$/, "");
  const params = new URLSearchParams({ access_token: accessToken, ...query });
  const response = await fetch(`${base}/${path}.json?${params}`, { method, cache: "no-store" });
  if (!response.ok) throw new Error(`Realtime Database ${response.status} em ${path}`);
  return method === "GET" ? ((await response.json()) as T | null) : null;
}

/** Grava varios campos de um caminho como administrador (PATCH; ignora as regras). */
export async function adminPatch(accessToken: string, path: string, data: Record<string, unknown>): Promise<void> {
  const base = (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").replace(/\/$/, "");
  const response = await fetch(`${base}/${path}.json?access_token=${encodeURIComponent(accessToken)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Realtime Database ${response.status} ao gravar em ${path}`);
}
