/**
 * Confirmacao de e-mail (Firebase Authentication). Quem cria conta com e-mail e senha recebe um link; sem abrir o link, nao entra:
 *  - clientes (painel): sempre;
 *  - equipe: contas criadas a partir de `STAFF_CONFIRMATION_SINCE`. Quem ja usava o sistema antes so ve um aviso, para ninguem ficar
 *    trancado do lado de fora por causa de um e-mail antigo que nao recebe mensagens.
 * Quem entra com o Google ja vem com o e-mail confirmado pelo proprio Google.
 */
import { sendEmailVerification, type User } from "firebase/auth";

/** Contas da equipe criadas a partir deste dia (17/12/2026) so entram com o e-mail confirmado. */
export const STAFF_CONFIRMATION_SINCE = Date.UTC(2026, 11, 17);

/** Intervalo minimo entre dois envios do link, em segundos. */
export const RESEND_SECONDS = 60;

/** Falta confirmar o e-mail? So vale para login com senha (o Google confirma sozinho). */
export const needsEmailConfirmation = (user: User | null | undefined): boolean => !!user && !user.emailVerified && user.providerData.some((item) => item.providerId === "password");

/** A conta e nova o bastante para a confirmacao ser obrigatoria tambem para a equipe? */
export const createdAfterStaffCutoff = (user: User): boolean => Date.parse(user.metadata.creationTime ?? "") >= STAFF_CONFIRMATION_SINCE;

const SENT_KEY = "fmrt-confirm-sent";

function readSent(): Record<string, number> {
  try {
    return JSON.parse(window.sessionStorage.getItem(SENT_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/** Quando o ultimo link foi enviado para esta conta, nesta aba (0 = ainda nao). */
export function lastConfirmationSentAt(uid: string): number {
  return readSent()[uid] ?? 0;
}

function markSent(uid: string): void {
  try {
    window.sessionStorage.setItem(SENT_KEY, JSON.stringify({ ...readSent(), [uid]: Date.now() }));
  } catch {
    // Armazenamento bloqueado: so nao lembramos o horario do envio.
  }
}

export type ConfirmationSend = "enviado" | "aguarde" | "limite";

/** Envios em andamento, por conta: a tela de confirmacao espera o que comecou na tela de entrar antes de dizer se o link ja foi. */
const inFlight = new Map<string, Promise<ConfirmationSend>>();
export const confirmationInFlight = (uid: string): Promise<ConfirmationSend> | undefined => inFlight.get(uid);

/**
 * Envia o link de confirmacao. "aguarde": ja foi enviado ha menos de um minuto (nao repete). "limite": o Firebase segurou por excesso de
 * envios; o link anterior continua valendo. Depois de confirmar, o botao da pagina do Firebase traz a pessoa de volta para o site.
 */
export function sendConfirmationEmail(user: User): Promise<ConfirmationSend> {
  const running = inFlight.get(user.uid);
  if (running) return running;
  const task = deliver(user).finally(() => inFlight.delete(user.uid));
  inFlight.set(user.uid, task);
  return task;
}

async function deliver(user: User): Promise<ConfirmationSend> {
  if (Date.now() - lastConfirmationSentAt(user.uid) < RESEND_SECONDS * 1000) return "aguarde";
  try {
    try {
      await sendEmailVerification(user, { url: `${window.location.origin}/login?confirmado=1` });
    } catch (cause) {
      // Endereco do site ainda nao autorizado no Firebase (Authentication -> Configuracoes -> Dominios autorizados): envia sem o link de volta.
      if (!/continue-ur[il]/.test((cause as { code?: string } | null)?.code ?? "")) throw cause;
      await sendEmailVerification(user);
    }
  } catch (cause) {
    if ((cause as { code?: string } | null)?.code !== "auth/too-many-requests") throw cause;
    markSent(user.uid);
    return "limite";
  }
  markSent(user.uid);
  return "enviado";
}

/** Pergunta ao Firebase se o e-mail ja foi confirmado e, se foi, renova a sessao (o banco passa a ver a confirmacao). */
export async function refreshEmailConfirmation(user: User): Promise<boolean> {
  await user.reload();
  if (!user.emailVerified) return false;
  await user.getIdToken(true).catch(() => undefined);
  return true;
}
