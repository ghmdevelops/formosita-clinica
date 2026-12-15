"use client";

import { serverTimestamp } from "firebase/database";
import { Check, DatabaseBackup, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { ConfirmDialog, Spinner } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useList } from "@/hooks/use-realtime";
import { eraseClientData, exportBackup, logAudit, patchItem } from "@/lib/actions";
import { errorMessage, firebase } from "@/lib/firebase";
import { downloadJson, formatDateTime, todayISO } from "@/lib/format";
import type { PrivacyRequest, WithId } from "@/lib/types";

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

  /** Exclusao completa: dados da clinica (aqui, pelas regras do banco) e depois o login, pelo servidor. */
  async function erase(item: WithId<PrivacyRequest>) {
    try {
      const { anonymized } = await eraseClientData(session, item);
      const token = await firebase().auth.currentUser?.getIdToken();
      const response = await fetch("/api/privacy/erase-login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
        body: JSON.stringify({ clinicId: session.clinicId, uid: item.uid }),
      }).catch(() => null);
      if (response?.ok) {
        toast.success(`Dados de ${item.name} excluídos, incluindo o login. ${anonymized} atendimento(s) ficaram anônimos no histórico.`);
      } else {
        const body = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : {};
        toast.warning(
          body.error && body.error !== "service_account_not_configured"
            ? `Dados da clínica excluídos, mas o login não: ${body.error}`
            : "Dados da clínica excluídos. Falta remover o login: Firebase → Authentication → procure o e-mail e exclua (ou configure FIREBASE_SERVICE_ACCOUNT para fazer isso sozinho).",
          { duration: 12000 },
        );
      }
    } catch (error) {
      toast.error(errorMessage(error));
    }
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
          Pedidos dos clientes e backup dos dados.
          <Hint>
            Exclusão, correção e cópia dos dados. A{" "}
            <Link href="/privacidade" className="underline underline-offset-4">
              Política de Privacidade
            </Link>{" "}
            está publicada no site.
          </Hint>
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
                <span className="min-w-0 basis-full grow break-words sm:basis-0">
                  <strong>{item.name}</strong> · {TYPE_LABEL[item.type]}
                  <span className="block text-xs break-words text-muted-foreground">
                    {item.email} · {formatDateTime(item.createdAt)}
                    {item.note ? ` · ${item.note}` : ""}
                  </span>
                </span>
                {item.type === "exclusao" && session.role === "admin" && (
                  <ConfirmDialog
                    trigger={
                      <Button size="sm" variant="destructive">
                        <Trash2 /> Excluir dados
                      </Button>
                    }
                    title={`Excluir os dados de ${item.name}?`}
                    description="Apaga a conta, o portal, a conversa, a lista de espera e os pedidos de horário dessa pessoa, anonimiza a ficha e os atendimentos (o histórico financeiro continua, sem o nome) e remove o login. Não dá para desfazer."
                    confirmLabel="Excluir definitivamente"
                    destructive
                    onConfirm={() => erase(item)}
                  />
                )}
                <Button size="sm" variant="outline" onClick={() => handle(item.id, item.name)}>
                  <Check /> Marcar como atendido
                </Button>
              </div>
            ))
          )}
          <p className="text-xs text-muted-foreground">
            “Excluir dados” faz a exclusão completa. Os lançamentos financeiros e a agenda continuam (anônimos), porque a lei exige guardar os registros fiscais.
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
