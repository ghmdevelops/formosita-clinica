import { adminDb, deleteAuthUser, googleAccessToken, serviceAccount } from "@/lib/server/google-auth";
import { dbGet, verifyIdToken } from "@/lib/server/firebase-rest";
import type { Member, UserProfile } from "@/lib/types";

/**
 * Ultima etapa da exclusao LGPD: apaga o login (Authentication) e o perfil `users/{uid}` de um CLIENTE.
 * Quem chama: administrador da clinica (idToken). So vale para quem e cliente daquela clinica e nao faz parte da equipe.
 * Os dados da clinica (ficha, conversa, portal) o proprio painel ja apagou antes, com as regras do banco.
 * Sem FIREBASE_SERVICE_ACCOUNT responde 501 e a tela orienta a remover o login pelo console do Firebase.
 */
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const account = serviceAccount();
  if (!account) return fail("service_account_not_configured", 501);

  const raw = (await request.json().catch(() => null)) as { clinicId?: unknown; uid?: unknown } | null;
  const clinicId = typeof raw?.clinicId === "string" ? raw.clinicId : "";
  const uid = typeof raw?.uid === "string" ? raw.uid : "";
  if (!/^[\w-]{10,40}$/.test(clinicId) || !/^[\w-]{10,128}$/.test(uid)) return fail("Pedido inválido.", 400);

  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const caller = token ? await verifyIdToken(token).catch(() => null) : null;
  if (!caller) return fail("Sessão inválida. Entre novamente.", 401);
  const me = await dbGet<Member>(`clinics/${clinicId}/members/${caller}`, token).catch(() => null);
  if (!me?.active || me.role !== "admin") return fail("Só o administrador pode excluir dados.", 403);
  if (uid === caller) return fail("Você não pode excluir o seu próprio login por aqui.", 400);

  const accessToken = await googleAccessToken(account);
  const [profile, member] = await Promise.all([
    adminDb<UserProfile>(accessToken, `users/${uid}`),
    adminDb<Member>(accessToken, `clinics/${clinicId}/members/${uid}`),
  ]);
  if (member) return fail("Esta pessoa faz parte da equipe. Exclua-a em Equipe antes.", 409);
  if (profile && profile.clinicId !== clinicId) return fail("Esta conta não é desta clínica.", 403);

  await adminDb(accessToken, `users/${uid}`, "DELETE");
  await deleteAuthUser(account, accessToken, uid);
  return Response.json({ ok: true });
}
