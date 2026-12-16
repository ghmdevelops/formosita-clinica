import { firebase } from "./firebase";

export type EraseLoginResult = { ok: true } | { ok: false; message: string };

const MANUAL = "Falta remover o login: no console do Firebase, abra Authentication, procure o e-mail e exclua (com FIREBASE_SERVICE_ACCOUNT configurada na hospedagem o sistema faz isso sozinho).";

/**
 * Pede ao servidor para apagar o login (Authentication) e o perfil de um CLIENTE da clinica. So o administrador consegue (a rota
 * confere). Os dados da clinica (conta, painel, conversa) sao apagados antes, pelo proprio painel (`removeClientAccess`/`eraseClientData`).
 */
export async function eraseLogin(clinicId: string, uid: string): Promise<EraseLoginResult> {
  const token = await firebase().auth.currentUser?.getIdToken().catch(() => "");
  const response = await fetch("/api/privacy/erase-login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
    body: JSON.stringify({ clinicId, uid }),
  }).catch(() => null);
  if (response?.ok) return { ok: true };
  const body = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : {};
  return { ok: false, message: body.error && body.error !== "service_account_not_configured" ? `O login não foi removido: ${body.error}` : MANUAL };
}
