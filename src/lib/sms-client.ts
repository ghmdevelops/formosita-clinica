/** SMS pelo celular da pessoa: abre o app de mensagens do aparelho com o texto pronto (link `sms:`). Nada e enviado pelo servidor. */
import { toast } from "sonner";
import { toE164BR } from "./sms";

/** Endereco publico do sistema usado nos links enviados por SMS (defina NEXT_PUBLIC_APP_URL em producao). */
export function appOrigin(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || window.location.origin).replace(/\/$/, "");
}

/** Link `sms:` que abre o app de mensagens do aparelho com o texto pronto (o `?&` funciona no Android e no iOS). */
export function smsLink(phone: string, text: string): string {
  return `sms:${toE164BR(phone) ?? phone}?&body=${encodeURIComponent(text)}`;
}

/** Conversa do WhatsApp (app no celular ou WhatsApp Web no computador) com a mensagem pronta. */
export function whatsappLinkTo(phone: string, text: string): string {
  const digits = (toE164BR(phone) ?? phone).replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Abre o app de mensagens do celular com o texto pronto: e so tocar em enviar. No computador (sem app de SMS) o texto
 * tambem e copiado. O aviso tem um botao para abrir de novo, caso o navegador tenha bloqueado a abertura.
 * Devolve false (com aviso na tela) quando o numero e invalido e nada foi aberto.
 */
export function openSms(phone: string, text: string): boolean {
  if (!toE164BR(phone)) {
    toast.error("Este contato não tem um celular válido cadastrado.");
    return false;
  }
  const link = smsLink(phone, text);
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (!touch) void navigator.clipboard?.writeText(text).catch(() => undefined);
  window.location.href = link;
  toast(touch ? "App de mensagens aberto com o texto pronto. É só enviar." : "Texto copiado. Se o app de mensagens não abriu, cole a mensagem no seu celular.", {
    action: {
      label: "Abrir SMS",
      onClick: () => {
        window.location.href = link;
      },
    },
  });
  return true;
}
