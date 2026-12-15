/**
 * Envio de e-mail pelo servidor, com o Resend (https://resend.com): so uma chamada HTTP, sem biblioteca. Serve ao resumo mensal do
 * dono e ao aviso de falhas. Configure RESEND_API_KEY (e, se quiser, MAIL_FROM) na hospedagem. Sem a chave, `sendMail` lanca
 * `MailNotConfigured` e quem chamou decide o que fazer (as rotas respondem 501).
 *
 * Teste rapido: sem dominio proprio, o remetente padrao "onboarding@resend.dev" entrega so para o e-mail com que voce criou a conta no
 * Resend, o que basta para o resumo do dono. Para enviar a outras pessoas, verifique um dominio no Resend e use MAIL_FROM.
 */
import { BRAND } from "../brand";

export class MailNotConfigured extends Error {
  constructor() {
    super("O envio de e-mail ainda não foi configurado na hospedagem (variável RESEND_API_KEY).");
  }
}

export const mailConfigured = (): boolean => !!process.env.RESEND_API_KEY?.trim();

export interface MailInput {
  to: string[];
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail({ to, subject, text, html }: MailInput): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) throw new MailNotConfigured();
  const from = process.env.MAIL_FROM?.trim() || `${BRAND.short} <onboarding@resend.dev>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text, ...(html ? { html } : {}) }),
    cache: "no-store",
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { message?: string };
    throw new Error(`O serviço de e-mail recusou o envio: ${data.message ?? response.status}`);
  }
}
