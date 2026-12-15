/** Verificacao em duas etapas (TOTP): mensagens e validacoes sem depender do Firebase. */

const MFA_ERRORS: Record<string, string> = {
  "auth/invalid-verification-code": "Código incorreto. Confira o aplicativo e digite o código mais recente.",
  "auth/code-expired": "O código expirou. Digite o código mais recente do aplicativo.",
  "auth/requires-recent-login": "Por segurança, confirme sua senha de novo e repita.",
  "auth/unverified-email": "Confirme o seu e-mail antes de ativar a verificação em duas etapas.",
  "auth/operation-not-allowed":
    "A verificação em duas etapas ainda não está ativada no Firebase deste sistema. Quem cuida do projeto precisa ativar o TOTP em Authentication → Configurações → Autenticação multifator.",
  "auth/second-factor-already-in-use": "Este aplicativo autenticador já está cadastrado nesta conta.",
  "auth/maximum-second-factor-count-exceeded": "Esta conta já tem o máximo de verificações cadastradas.",
  "auth/unsupported-first-factor": "Este tipo de login não aceita verificação em duas etapas.",
  "auth/totp-challenge-timeout": "Passou muito tempo. Entre de novo e digite o código.",
  "auth/multi-factor-auth-required": "Digite o código do aplicativo autenticador para entrar.",
};

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? "";

export function isMfaRequired(error: unknown): boolean {
  return codeOf(error) === "auth/multi-factor-auth-required";
}

/** Mensagem em portugues para os erros de verificacao em duas etapas; `null` para qualquer outro erro. */
export function mfaErrorMessage(error: unknown): string | null {
  return MFA_ERRORS[codeOf(error)] ?? null;
}

/** So digitos, no maximo 6 (o aplicativo mostra "123 456"). */
export function normalizeCode(text: string): string {
  return text.replace(/\D/g, "").slice(0, 6);
}

export const validCode = (text: string): boolean => /^\d{6}$/.test(normalizeCode(text)) && normalizeCode(text).length === 6;

/** Chave de configuracao manual em blocos de 4 letras ("ABCD EFGH ..."), mais facil de digitar. */
export function groupSecret(secret: string): string {
  return secret.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}
