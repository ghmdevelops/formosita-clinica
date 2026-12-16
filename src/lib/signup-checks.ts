/** Conferencias dos formularios de cadastro: forca da senha e erro de digitacao comum no e-mail. Funcoes puras. */

/** Tamanho minimo da senha das contas novas (o Firebase aceita 6; pedimos mais). */
export const PASSWORD_MIN = 8;

const WEAK = /^(?:(.)\1+|0?1234567890?|123456789?|12345678|87654321|qwerty.*|asdfgh.*|senha.*|password.*|abc123.*|abcdef.*|iloveyou.*)$/i;

/** Forca da senha, de 0 (nenhuma) a 4 (forte): tamanho e variedade de letras, numeros e simbolos. So orienta quem esta criando a conta. */
export function passwordScore(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  if (password.length < PASSWORD_MIN || WEAK.test(password)) return 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) => kind.test(password)).length;
  const points = kinds + (password.length >= 12 ? 1 : 0) + (password.length >= 16 ? 1 : 0);
  return points <= 1 ? 1 : points === 2 ? 2 : points === 3 ? 3 : 4;
}

export const PASSWORD_LABEL = ["", "Fraca", "Razoável", "Boa", "Forte"] as const;

/** Dominios digitados errado com frequencia -> o certo. So os casos sem duvida: e uma sugestao, quem decide e a pessoa. */
const DOMAIN_FIXES: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmil.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.om": "gmail.com",
  "gmail.comm": "gmail.com",
  "gmail.com.br": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "hotmil.com": "hotmail.com",
  "hotnail.com": "hotmail.com",
  "hotmaill.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "outllok.com": "outlook.com",
  "outlook.con": "outlook.com",
  "outlook.co": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhaoo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "yaho.com.br": "yahoo.com.br",
  "yahoo.com.b": "yahoo.com.br",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
  "icloud.con": "icloud.com",
  "icloud.co": "icloud.com",
  "live.con": "live.com",
  "uol.com.b": "uol.com.br",
  "bol.com.b": "bol.com.br",
  "terra.com.b": "terra.com.br",
};

/** "maria@gmial.com" -> "maria@gmail.com". `null` quando nao ha o que sugerir. */
export function suggestEmail(email: string): string | null {
  const clean = email.trim();
  const at = clean.lastIndexOf("@");
  if (at < 1) return null;
  const fixed = DOMAIN_FIXES[clean.slice(at + 1).toLowerCase()];
  return fixed ? `${clean.slice(0, at)}@${fixed}` : null;
}
