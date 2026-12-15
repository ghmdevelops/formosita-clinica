/** Aviso mostrado na tela de entrar depois de uma saida automatica (inatividade) ou de ativar a verificacao em duas etapas. */
export type LoginNotice = "idle" | "mfa";

const KEY = "fmrt-login-notice";

export const LOGIN_NOTICE_TEXT: Record<LoginNotice, string> = {
  idle: "Você foi desconectado por ficar um tempo sem usar o sistema. Entre de novo para continuar.",
  mfa: "Verificação em duas etapas ativada. Entre de novo e digite o código do aplicativo para concluir.",
};

export function setLoginNotice(notice: LoginNotice): void {
  try {
    window.localStorage.setItem(KEY, notice);
  } catch {
    // Armazenamento bloqueado: so nao mostramos o aviso.
  }
}

export function readLoginNotice(): LoginNotice | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === "idle" || value === "mfa" ? value : null;
  } catch {
    return null;
  }
}

export function clearLoginNotice(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignora
  }
}
