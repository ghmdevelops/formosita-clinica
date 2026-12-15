"use client";

import { useSession } from "@/components/auth-provider";
import { ClientAvatar } from "@/components/user-avatar";
import { useValue } from "@/hooks/use-realtime";
import { formatPhone } from "@/lib/format";
import type { Account } from "@/lib/types";

const CONTACT = { whatsapp: "WhatsApp", sms: "SMS", email: "e-mail" } as const;

/** Na ficha do cliente: a foto e o que ele mesmo informou no portal (como prefere ser contatado e o endereco). So leitura. */
export function PortalSummary({ uid, name }: { uid: string; name: string }) {
  const { base } = useSession();
  const account = useValue<Account>(`${base}/accounts/${uid}`).data;
  if (!account) return null;
  const address = account.address;
  const where = [
    address?.street ? `${address.street}${address.number ? `, ${address.number}` : ""}${address.complement ? ` (${address.complement})` : ""}` : "",
    address?.neighborhood,
    address?.city ? `${address.city}${address.state ? `/${address.state}` : ""}` : "",
    address?.cep,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-2.5 text-sm">
      <ClientAvatar base={base} uid={uid} name={name} avatar={account.avatar} className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Tem conta no portal</p>
        <p className="text-xs break-words text-muted-foreground">
          {[account.phone ? formatPhone(account.phone) : "", account.contactPref ? `prefere ${CONTACT[account.contactPref]}` : "", where].filter(Boolean).join(" · ") || "Ainda não preencheu o perfil."}
        </p>
      </div>
    </div>
  );
}
