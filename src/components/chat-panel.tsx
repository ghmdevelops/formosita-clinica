"use client";

import { Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useList, useValue } from "@/hooks/use-realtime";
import { markChatRead, sendChatMessage, type ChatViewer } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import type { ChatMessage, ChatThread } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Conversa entre UM cliente e a clinica, em tempo real. `viewer` diz de que lado o usuario esta:
 * "cliente" (portal) ou "equipe" (painel de conversas). Zera o contador de nao lidas do proprio lado ao abrir.
 */
export function ChatPanel({
  base,
  threadUid,
  viewer,
  author,
  clientName,
  className,
  initialText = "",
}: {
  base: string;
  threadUid: string;
  viewer: ChatViewer;
  author: { uid: string; name: string };
  clientName: string;
  className?: string;
  /** Mensagem ja digitada no campo (ex.: "Tenho uma duvida sobre o meu atendimento..."): a pessoa so completa e envia. */
  initialText?: string;
}) {
  const { data, loading } = useList<ChatMessage>(`${base}/chatMessages/${threadUid}`, { limitToLast: 100 });
  const thread = useValue<ChatThread>(`${base}/chats/${threadUid}`);
  const [text, setText] = useState(initialText);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const messages = useMemo(() => [...data].sort((a, b) => a.createdAt - b.createdAt), [data]);
  const unread = (viewer === "equipe" ? thread.data?.unreadStaff : thread.data?.unreadClient) ?? 0;

  useEffect(() => {
    if (unread > 0) void markChatRead(base, threadUid, viewer).catch(() => undefined);
  }, [unread, base, threadUid, viewer]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    try {
      await sendChatMessage(base, threadUid, viewer, author, clientName, value);
      setText("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setSending(false);
  }

  return (
    <div className={cn("flex min-h-80 flex-col overflow-hidden rounded-xl border bg-card", className)}>
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
        {loading && (
          <div className="flex justify-center py-8 text-muted-foreground">
            <Spinner />
          </div>
        )}
        {!loading && messages.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {viewer === "cliente" ? "Escreva sua mensagem. A recepção responde por aqui." : "Nenhuma mensagem ainda."}
          </p>
        )}
        {messages.map((message) => {
          const mine = message.from === viewer;
          return (
            <div key={message.id} className={cn("flex", mine && "justify-end")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[70%]",
                  mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted",
                )}
              >
                {!mine && <p className="mb-0.5 text-xs font-medium opacity-70">{message.authorName}</p>}
                <p className="whitespace-pre-line">{message.text}</p>
                <p className={cn("mt-1 text-[10px] opacity-60", mine && "text-right")}>{formatDateTime(message.createdAt)}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t p-2.5">
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Digite sua mensagem"
          maxLength={1000}
          className="h-10"
          aria-label="Mensagem"
          autoFocus={initialText !== ""}
        />
        <Button type="submit" size="icon-lg" className="size-10" disabled={sending || !text.trim()} aria-label="Enviar">
          {sending ? <Spinner /> : <Send />}
        </Button>
      </form>
    </div>
  );
}
