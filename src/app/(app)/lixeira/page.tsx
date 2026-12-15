"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { AdminOnly, ConfirmDialog, EmptyState, LoadingBlock, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useList } from "@/hooks/use-realtime";
import { purgeTrash, restoreFromTrash } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import type { TrashItem } from "@/lib/types";

const KIND: Record<string, string> = {
  clients: "Cliente",
  products: "Produto",
  procedures: "Procedimento",
  packages: "Pacote",
  purchases: "Compra",
  notices: "Aviso",
  clientNotices: "Aviso para clientes",
};
const ALL = "todos";
const OLD_DAYS = 90;

function TrashContent() {
  const session = useSession();
  const { data, loading } = useList<TrashItem>(`${session.base}/trash`, { limitToLast: 300 });
  const [kind, setKind] = useState(ALL);
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(Date.now);

  const rows = [...data].filter((item) => kind === ALL || item.collection === kind).sort((a, b) => b.deletedAt - a.deletedAt);
  const kinds = [...new Set(data.map((item) => item.collection))];
  const old = data.filter((item) => now - item.deletedAt > OLD_DAYS * 86_400_000);

  async function run(id: string, action: () => Promise<void>, message: string) {
    setBusy(id);
    try {
      await action();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(null);
  }

  return (
    <>
      <PageHeader title="Lixeira" description="O que foi excluído fica aqui até a gestão restaurar ou apagar de vez.">
        <Hint>
          Cliente, produto, procedimento, pacote, compra e aviso vão para cá em vez de sumir. Lançamentos financeiros nunca são apagados: são estornados (em Financeiro), com o
          motivo registrado.
        </Hint>
        {old.length > 0 && (
          <ConfirmDialog
            trigger={
              <Button variant="outline" className="h-auto min-h-8 max-w-full py-1 whitespace-normal">
                <Trash2 /> Esvaziar itens com mais de {OLD_DAYS} dias ({old.length})
              </Button>
            }
            title="Apagar os itens antigos de vez?"
            description={`${old.length} item(ns) excluídos há mais de ${OLD_DAYS} dias serão apagados definitivamente. Não dá para desfazer.`}
            confirmLabel="Apagar de vez"
            destructive
            onConfirm={() => void run("old", () => purgeTrash(session, old), "Itens antigos apagados.")}
          />
        )}
        {kinds.length > 1 && (
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger className="w-44" aria-label="Filtrar por tipo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos os tipos</SelectItem>
              {kinds.map((item) => (
                <SelectItem key={item} value={item}>
                  {KIND[item] ?? item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </PageHeader>

      {loading ? (
        <LoadingBlock />
      ) : rows.length === 0 ? (
        <EmptyState icon={Trash2} title="Lixeira vazia" description="Quando alguém excluir um cliente, produto ou procedimento, ele aparece aqui para ser restaurado." />
      ) : (
        <ul className="grid gap-2">
          {rows.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2.5">
              <div className="min-w-0 basis-full grow sm:basis-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="min-w-0 break-words sm:truncate">{item.label || item.itemId}</span>
                  <Badge variant="secondary">{KIND[item.collection] ?? item.collection}</Badge>
                </p>
                <p className="text-xs break-words text-muted-foreground">
                  Excluído por {item.deletedByName ?? "—"} em {formatDateTime(item.deletedAt)}
                  {item.reason ? ` · motivo: ${item.reason}` : ""}
                </p>
              </div>
              <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => run(item.id, () => restoreFromTrash(session, item.id, item), "Restaurado.")}>
                <RotateCcw /> Restaurar
              </Button>
              <ConfirmDialog
                trigger={
                  <Button size="sm" variant="ghost" aria-label={`Apagar ${item.label ?? "item"} de vez`}>
                    <Trash2 className="text-destructive" />
                  </Button>
                }
                title="Apagar de vez?"
                description={`“${item.label ?? item.itemId}” será apagado definitivamente. Não dá para desfazer.`}
                confirmLabel="Apagar de vez"
                destructive
                onConfirm={() => void run(item.id, () => purgeTrash(session, [item]), "Apagado de vez.")}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function TrashPage() {
  return (
    <AdminOnly>
      <TrashContent />
    </AdminOnly>
  );
}
