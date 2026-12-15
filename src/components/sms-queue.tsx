"use client";

import { Check, Copy, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/firebase";
import { formatPhone } from "@/lib/format";
import { smsLink } from "@/lib/sms-client";

export interface SmsQueueItem {
  key: string;
  name: string;
  phone: string;
  text: string;
  /** Linha extra sob o nome (ex.: "2 atendimentos"). */
  detail?: string;
}

export interface SmsQueue {
  title: string;
  description?: string;
  items: SmsQueueItem[];
  /** Chamado uma vez por pessoa quando o botao de SMS e tocado (ex.: marcar o lembrete como enviado). */
  onOpened?: (item: SmsQueueItem) => void | Promise<void>;
}

const HELP = "Toque em Enviar SMS: o app de mensagens do seu celular abre com o texto pronto. Depois de enviar, volte aqui para a próxima pessoa.";

function QueueBody({ queue, onClose }: { queue: SmsQueue; onClose: () => void }) {
  const [opened, setOpened] = useState<string[]>([]);

  async function markOpened(item: SmsQueueItem) {
    if (opened.includes(item.key)) return;
    setOpened((prev) => [...prev, item.key]);
    try {
      await queue.onOpened?.(item);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function copy(item: SmsQueueItem) {
    try {
      await navigator.clipboard.writeText(item.text);
      toast.success(`Texto para ${item.name.split(" ")[0]} copiado.`);
    } catch {
      toast.error("Não foi possível copiar. Copie manualmente.");
    }
  }

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle>{queue.title}</DialogTitle>
        <DialogDescription>{queue.description ?? HELP}</DialogDescription>
      </DialogHeader>
      <ul className="grid min-h-0 content-start gap-2 overflow-y-auto">
        {queue.items.map((item) => {
          const done = opened.includes(item.key);
          return (
            <li key={item.key} className="grid gap-2 rounded-lg border p-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words sm:truncate">{item.name}</p>
                  <p className="text-xs break-words text-muted-foreground sm:truncate">
                    {formatPhone(item.phone)}
                    {item.detail ? ` · ${item.detail}` : ""}
                  </p>
                </div>
                {done && (
                  <Badge variant="secondary">
                    <Check /> Aberto
                  </Badge>
                )}
              </div>
              <p className="line-clamp-3 text-xs break-words text-muted-foreground">{item.text}</p>
              <div className="flex gap-2">
                <Button asChild size="lg" variant={done ? "outline" : "default"} className="min-w-0 flex-1">
                  <a href={smsLink(item.phone, item.text)} onClick={() => void markOpened(item)}>
                    <MessageSquareText /> {done ? "Abrir de novo" : "Enviar SMS"}
                  </a>
                </Button>
                <Button type="button" size="icon-lg" variant="outline" aria-label={`Copiar o texto para ${item.name}`} onClick={() => void copy(item)}>
                  <Copy />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <DialogFooter className="items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {opened.length} de {queue.items.length} aberto(s) no app de mensagens
        </p>
        <Button type="button" variant="outline" onClick={onClose}>
          Fechar
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Envio de SMS para varias pessoas, cada uma com o proprio texto: lista quem vai receber e, a cada toque, abre o app de
 * mensagens do celular com o texto pronto (um SMS comum, do numero de quem esta usando o sistema).
 */
export function SmsQueueDialog({ queue, onClose }: { queue: SmsQueue | null; onClose: () => void }) {
  return (
    <Dialog open={queue !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-md">
        {queue && <QueueBody queue={queue} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
