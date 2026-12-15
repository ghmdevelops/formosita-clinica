"use client";

import { ArrowLeft, MessagesSquare, Phone } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/auth-provider";
import { ChatPanel } from "@/components/chat-panel";
import { EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { ClientAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { useList } from "@/hooks/use-realtime";
import { formatDateTime, formatPhone } from "@/lib/format";
import { toE164BR } from "@/lib/sms";
import type { Account, ChatThread } from "@/lib/types";
import { cn } from "@/lib/utils";

const CONTACT = { whatsapp: "WhatsApp", sms: "SMS", email: "e-mail" } as const;

export default function ConversationsPage() {
  const { base, uid, name } = useSession();
  const { data, loading } = useList<ChatThread>(`${base}/chats`);
  const { data: accounts } = useList<Account>(`${base}/accounts`);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const threads = [...data].sort((a, b) => b.lastAt - a.lastAt);
  const selected = threads.find((thread) => thread.id === selectedId);
  const account = accounts.find((item) => item.id === selectedId);

  return (
    <>
      <PageHeader title="Conversas" description="Mensagens dos clientes que criaram conta. Responda por aqui, em tempo real." />

      {loading ? (
        <LoadingBlock />
      ) : threads.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="Nenhuma conversa ainda"
          description="Quando um cliente com conta escrever pelo portal, a conversa aparece aqui."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <div className={cn("grid content-start gap-1.5", selected && "hidden lg:grid")}>
            {threads.map((thread) => {
              const unread = thread.unreadStaff ?? 0;
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => setSelectedId(thread.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2 rounded-xl border bg-card px-3 py-2.5 text-left hover:bg-muted",
                    thread.id === selectedId && "border-primary/40 bg-accent",
                  )}
                >
                  <ClientAvatar base={base} uid={thread.id} name={thread.clientName} avatar={accounts.find((item) => item.id === thread.id)?.avatar} className="size-9" />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm", unread > 0 ? "font-semibold" : "font-medium")}>{thread.clientName}</span>
                    <span className="block truncate text-xs text-muted-foreground">{thread.lastText}</span>
                    <span className="text-[11px] text-muted-foreground">{formatDateTime(thread.lastAt)}</span>
                  </span>
                  {unread > 0 && (
                    <span className="mt-1 shrink-0 rounded-full bg-primary px-1.5 text-[11px] leading-4.5 font-semibold text-primary-foreground">{unread}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className={cn("grid content-start gap-3", !selected && "hidden lg:grid")}>
            {selected ? (
              <>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon-lg" className="lg:hidden" aria-label="Voltar" onClick={() => setSelectedId(null)}>
                    <ArrowLeft />
                  </Button>
                  <ClientAvatar base={base} uid={selected.id} name={selected.clientName} avatar={account?.avatar} className="size-10" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{selected.clientName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[account?.phone ? formatPhone(account.phone) : "", account?.contactPref ? `prefere ${CONTACT[account.contactPref]}` : "", account?.address?.city ? `${account.address.city}${account.address.state ? `/${account.address.state}` : ""}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  {account?.phone && (
                    <Button variant="outline" size="sm" asChild>
                      <a href={`tel:${toE164BR(account.phone) ?? account.phone}`}>
                        <Phone /> Ligar
                      </a>
                    </Button>
                  )}
                </div>
                <ChatPanel
                  key={selected.id}
                  base={base}
                  threadUid={selected.id}
                  viewer="equipe"
                  author={{ uid, name }}
                  clientName={selected.clientName}
                  className="h-[calc(100dvh-17rem)] min-h-96"
                />
              </>
            ) : (
              <p className="rounded-xl border border-dashed px-6 py-16 text-center text-sm text-muted-foreground">Escolha uma conversa ao lado.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
