/**
 * Envio de SMS pelo servidor. Provedor: Twilio (API REST, sem SDK).
 * Para trocar de provedor (Zenvia, Vonage...), basta reimplementar `sendOne`.
 */
import { toE164BR, toGsmText } from "@/lib/sms";

const env = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID,
  token: process.env.TWILIO_AUTH_TOKEN,
  from: process.env.TWILIO_FROM,
  service: process.env.TWILIO_MESSAGING_SERVICE_SID,
});

export function smsConfigured(): boolean {
  const { sid, token, from, service } = env();
  return !!(sid && token && (from || service));
}

async function sendOne(to: string, body: string): Promise<void> {
  const { sid, token, from, service } = env();
  const params = new URLSearchParams({ To: to, Body: body });
  if (service) params.set("MessagingServiceSid", service);
  else params.set("From", from ?? "");
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
    cache: "no-store",
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as { message?: string };
    throw new Error(error.message ?? `Twilio respondeu ${response.status}`);
  }
}

export interface SmsBatchResult {
  sent: number;
  failed: { to: string; error: string }[];
}

/** Envia varias mensagens em sequencia; uma falha nao interrompe as demais. */
export async function sendMany(messages: { to: string; text: string }[]): Promise<SmsBatchResult> {
  const result: SmsBatchResult = { sent: 0, failed: [] };
  for (const message of messages) {
    const to = toE164BR(message.to);
    if (!to) {
      result.failed.push({ to: message.to, error: "Número de celular inválido." });
      continue;
    }
    try {
      await sendOne(to, toGsmText(message.text));
      result.sent += 1;
    } catch (error) {
      result.failed.push({ to: message.to, error: error instanceof Error ? error.message : "Falha no envio." });
    }
  }
  return result;
}
