/**
 * Acesso do SERVIDOR (rotas /api) ao Firebase pela API REST, sem o Admin SDK.
 * Toda leitura usa o idToken de um usuario real (`?auth=`), entao as regras do banco continuam valendo:
 * o servidor nunca enxerga mais do que o usuario enxergaria.
 */

const apiKey = () => process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
const databaseUrl = () => (process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL ?? "").replace(/\/$/, "");

/** Valida um idToken do Firebase Auth e devolve o uid, ou null se for invalido/expirado. */
export async function verifyIdToken(idToken: string): Promise<string | null> {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { users?: { localId: string }[] };
  return data.users?.[0]?.localId ?? null;
}

export async function signInWithPassword(email: string, password: string): Promise<string> {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
    cache: "no-store",
  });
  const data = (await response.json()) as { idToken?: string; error?: { message?: string } };
  if (!response.ok || !data.idToken) throw new Error(`Login da automacao falhou: ${data.error?.message ?? response.status}`);
  return data.idToken;
}

/** Le um caminho do Realtime Database. `query` aceita orderBy/equalTo (valores ja em JSON, ex.: '"date"'). */
export async function dbGet<T>(path: string, idToken: string, query: Record<string, string> = {}): Promise<T | null> {
  const params = new URLSearchParams({ auth: idToken, ...query });
  const response = await fetch(`${databaseUrl()}/${path}.json?${params}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Realtime Database ${response.status} em ${path}`);
  return (await response.json()) as T | null;
}

/** Atualiza varios campos de uma vez (PATCH). As chaves podem ser caminhos, ex.: "appointments/ID/campo". */
export async function dbPatch(path: string, idToken: string, data: Record<string, unknown>): Promise<void> {
  const response = await fetch(`${databaseUrl()}/${path}.json?auth=${encodeURIComponent(idToken)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Realtime Database ${response.status} ao gravar em ${path}`);
}
