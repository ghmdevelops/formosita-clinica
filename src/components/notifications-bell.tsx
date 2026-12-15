"use client";

import { Bell, BellRing, CalendarDays, ClipboardCheck, CreditCard, Megaphone, Package, ShieldCheck, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useList } from "@/hooks/use-realtime";
import { patchItem } from "@/lib/actions";
import { firebase } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import type { AppNotification, NotificationType, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ref, update } from "firebase/database";

const ICONS: Record<NotificationType, typeof Bell> = {
  agenda: CalendarDays,
  aviso: Megaphone,
  compra: ShoppingCart,
  estoque: Package,
  pendencia: ClipboardCheck,
  pagamento: CreditCard,
  aprovacao: ShieldCheck,
};

/** Mostra a notificacao do sistema (fora da aba) quando o usuario autorizou. */
async function showSystemNotification(item: AppNotification) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options = { body: item.body, icon: "/icons/icon-192.png", data: { href: item.href } };
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) await registration.showNotification(item.title, options);
  else new Notification(item.title, options);
}

export function NotificationsBell() {
  const { base, uid } = useSession();
  const router = useRouter();
  const path = `${base}/notifications/${uid}`;
  const { data, loading } = useList<AppNotification>(path, { limitToLast: 30 });
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );
  const known = useRef<Set<string> | null>(null);

  const items = [...data].sort((a, b) => b.createdAt - a.createdAt);
  const unread = items.filter((item) => !item.read);

  // Compara com os ids ja vistos para avisar apenas do que chegou depois da carga inicial.
  useEffect(() => {
    if (loading) return;
    const previous = known.current;
    known.current = new Set(data.map((item) => item.id));
    if (!previous) return;
    for (const item of data) {
      if (previous.has(item.id) || item.read) continue;
      toast(item.title, { description: item.body });
      void showSystemNotification(item);
    }
  }, [data, loading]);

  function openItem(item: WithId<AppNotification>) {
    setOpen(false);
    if (!item.read) void patchItem(`${path}/${item.id}`, { read: true });
    router.push(item.href);
  }

  function markAllRead() {
    const updates = Object.fromEntries(unread.map((item) => [`${item.id}/read`, true]));
    void update(ref(firebase().db, path), updates);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="relative" aria-label={`Notificações (${unread.length} novas)`}>
          <Bell className="size-5" />
          {unread.length > 0 && (
            <span className="absolute top-0.5 right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
              {unread.length > 9 ? "9+" : unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} className="w-80 max-w-[calc(100vw-1rem)] gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <p className="font-medium">Notificações</p>
          {unread.length > 0 && (
            <Button variant="link" size="xs" onClick={markAllRead}>
              Marcar todas como lidas
            </Button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {items.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">Nenhuma notificação por aqui.</p>
          )}
          {items.map((item) => {
            const Icon = ICONS[item.type] ?? Bell;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openItem(item)}
                className={cn(
                  "flex w-full cursor-pointer items-start gap-2.5 border-b px-3 py-2.5 text-left last:border-b-0 hover:bg-muted",
                  !item.read && "bg-accent/60",
                )}
              >
                <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{item.body}</span>
                  <span className="text-[11px] text-muted-foreground">{formatDateTime(item.createdAt)}</span>
                </span>
                {!item.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>
        {permission === "default" && (
          <div className="border-t p-2">
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => Notification.requestPermission().then(setPermission)}
            >
              <BellRing /> Ativar notificações neste aparelho
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
