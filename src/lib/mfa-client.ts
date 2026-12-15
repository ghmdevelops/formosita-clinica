/** Verificacao em duas etapas (aplicativo autenticador, TOTP) com o Firebase Authentication. So roda no navegador. */
import { getMultiFactorResolver, multiFactor, TotpMultiFactorGenerator, type MultiFactorError, type MultiFactorResolver, type TotpSecret, type User } from "firebase/auth";
import { firebase } from "./firebase";
import { isMfaRequired } from "./mfa";

export const totpFactors = (user: User) => multiFactor(user).enrolledFactors.filter((factor) => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID);

export interface TotpEnrollment {
  secret: TotpSecret;
  /** otpauth://... : vira o QR Code que o aplicativo le. */
  uri: string;
  /** Chave para digitar a mao quando nao der para ler o QR Code. */
  key: string;
}

/** Passo 1 de ativar: pede ao Firebase uma chave nova (exige login recente). */
export async function startTotpEnrollment(user: User, accountName: string, issuer: string): Promise<TotpEnrollment> {
  const session = await multiFactor(user).getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  return { secret, uri: secret.generateQrCodeUrl(accountName, issuer), key: secret.secretKey };
}

/** Passo 2: o codigo de 6 digitos mostrado pelo aplicativo confirma que a chave foi cadastrada. */
export async function finishTotpEnrollment(user: User, secret: TotpSecret, code: string): Promise<void> {
  await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), "Aplicativo autenticador");
}

export async function removeTotp(user: User): Promise<void> {
  for (const factor of totpFactors(user)) await multiFactor(user).unenroll(factor);
}

/** Se o erro do login e "falta o segundo fator", devolve o que e preciso para concluir; senao `null`. */
export function mfaResolverFrom(error: unknown): MultiFactorResolver | null {
  return isMfaRequired(error) ? getMultiFactorResolver(firebase().auth, error as MultiFactorError) : null;
}

export async function resolveTotpSignIn(resolver: MultiFactorResolver, code: string): Promise<void> {
  const hint = resolver.hints.find((item) => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw Object.assign(new Error("Esta conta usa outro tipo de verificação."), { code: "auth/unsupported-first-factor" });
  await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
}
