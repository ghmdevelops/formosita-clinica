"use client";

import { serverTimestamp } from "firebase/database";
import { Check, DatabaseBackup, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useList } from "@/hooks/use-realtime";
import { exportBackup, logAudit, patchItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { downloadJson, formatDateTime, todayISO } from "@/lib/format";
import type { PrivacyRequest } from "@/lib/types";

const TYPE_LABEL: Record<PrivacyRequest["type"], string> = { exclusao: "Exclusão dos dados", correcao: "Correção dos dados", acesso: "Cópia dos dados" };

/** LGPD na administracao: pedidos de privacidade dos clientes e copia de seguranca (backup) dos dados da clinica. */
export function PrivacyAdminCard() {
  const session = useSession();
  const { base, canRelease } = session;
  const requests = useList<PrivacyRequest>(`${base}/privacyRequests`, { orderBy: "status", equalTo: "aberto" });
  const [pending, setPending] = useState(false);

  async function backup() {
    setPending(true);
    try {
      downloadJson(`backup-formosita-${todayISO()}.json`, await exportBackup(session));
      logAudit(session, { action: "Baixou o backup dos dados", target: session.clinic.name });
      toast.success("Backup baixado. Guarde o arquivo em local seguro: ele contém dados pessoais.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const handle = (id: string, name: string) =>
    patchItem(`${base}/privacyRequests/${id}`, { status: "atendido", handledByName: session.name, handledAt: serverTimestamp() }).then(
      () => {
        logAudit(session, { action: "Atendeu pedido de privacidade", target: name });
        toast.success("Pedido marcado como atendido.");
      },
      (error) => toast.error(errorMessage(error)),
    );

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5" /> Privacidade e backup (LGPD)
        </CardTitle>
        <CardDescription>
          Pedidos dos clientes (exclusão, correção, cópia dos dados) e cópia de segurança. Publicamos a{" "}
          <Link href="/privacidade" className="underline underline-offset-4">
            Política de Privacidade
          </Link>{" "}
          no site.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-2">
          <p className="text-sm font-medium">
            Pedidos em aberto {requests.data.length > 0 && <Badge variant="destructive">{requests.data.length}</Badge>}
          </p>
          {requests.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum pedido em aberto.</p>
          ) : (
            requests.data.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <strong>{item.name}</strong> · {TYPE_LABEL[item.type]}
                  <span className="block text-xs text-muted-foreground">
                    {item.email} · {formatDateTime(item.createdAt)}
                    {item.note ? ` · ${item.note}` : ""}
                  </span>
                </span>
                <Button size="sm" variant="outline" onClick={() => handle(item.id, item.name)}>
                  <Check /> Marcar como atendido
                </Button>
              </div>
            ))
          )}
          <p className="text-xs text-muted-foreground">
            Para excluir: abra o cliente em Clientes, use “Excluir” e remova o login em Authentication, no console do Firebase. Mantenha o que a lei exige guardar.
          </p>
        </div>
        {canRelease && (
          <div className="grid gap-2 border-t pt-4">
            <p className="text-sm font-medium">Backup dos dados</p>
            <p className="text-xs text-muted-foreground">Baixa um arquivo JSON com clientes, agenda, financeiro, estoque e equipe (sem as fotos de recibo). Guarde em local seguro.</p>
            <Button variant="outline" className="justify-self-start" onClick={backup} disabled={pending}>
              {pending ? <Spinner /> : <DatabaseBackup />} Baixar backup (JSON)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
