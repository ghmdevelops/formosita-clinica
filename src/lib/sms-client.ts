/** Envio de SMS pelo navegador: chama /api/sms com o login do usuario; sem provedor, abre o app de mensagens. */
import { toast } from "sonner";
import type { Session } from "@/components/auth-provider";
import { firebase } from "./firebase";
import { toE164BR } from "./sms";

export type SmsKind = "cliente" | "self" | "convite" | "agenda" | "aviso";

/** Endereco publico do sistema usado nos links enviados por SMS (defina NEXT_PUBLIC_APP_URL em producao). */
export function appOrigin(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/$/, "");
}

export interface SmsResult {
  /** false = o servidor ainda nao tem um provedor de SMS configurado. */
  configured: boolean;
  sent: number;
  failed: { to: string; error: string }[];
}

export async function sendSms(session: Session, kind: SmsKind, messages: { to: string; text: string }[]): Promise<SmsResult> {
  const token = await firebase().auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sessão expirada. Entre novamente.");
  const response = await fetch("/api/sms", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ clinicId: session.clinicId, kind, messages }),
  });
  if (response.status === 501) return { configured: false, sent: 0, failed: [] };
  const data = (await response.json().catch(() => ({}))) as { error?: string; sent?: number; failed?: SmsResult["failed"] };
  if (!response.ok) throw new Error(data.error ?? "Não foi possível enviar o SMS.");
  return { configured: true, sent: data.sent ?? 0, failed: data.failed ?? [] };
}

/** Mostra o resultado de um envio em lote como aviso na tela. */
export function reportSmsResult(result: SmsResult): void {
  if (!result.configured) {
    toast.error("O envio automático de SMS ainda não está configurado no servidor (veja o README: variáveis TWILIO_*).");
  } else if (result.failed.length > 0) {
    toast.warning(`${result.sent} SMS enviado(s); ${result.failed.length} falharam: ${result.failed[0].error}`);
  } else {
    toast.success(`${result.sent} SMS enviado(s).`);
  }
}

/** Link `sms:` que abre o app de mensagens do aparelho com o texto pronto (o `?&` funciona no Android e no iOS). */
export function smsLink(phone: string, text: string): string {
  return `sms:${toE164BR(phone) ?? phone}?&body=${encodeURIComponent(text)}`;
}

export type SingleSmsOutcome = "enviado" | "app-aberto";

/**
 * Mensagem para UM destinatario: envia pelo provedor; se nao houver provedor configurado, abre o app de
 * mensagens do aparelho com o texto pronto (a pessoa so toca em enviar).
 */
export async function sendSingleSms(session: Session, kind: SmsKind, to: string, text: string): Promise<SingleSmsOutcome> {
  const result = await sendSms(session, kind, [{ to, text }]);
  if (!result.configured) {
    window.location.href = smsLink(to, text);
    return "app-aberto";
  }
  if (result.failed.length) throw new Error(result.failed[0].error);
  return "enviado";
}
