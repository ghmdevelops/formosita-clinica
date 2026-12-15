"use client";

import { CheckCheck, ClipboardCheck, Eye, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, EmptyState, Field, LoadingBlock, PageHeader, Spinner, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useMembers } from "@/hooks/use-clinic";
import { useList, useValue } from "@/hooks/use-realtime";
import { acknowledgePending, markPendingSeen, removeItem, sendPending } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime } from "@/lib/format";
import type { Pending, PendingPriority, WithId } from "@/lib/types";
import { cn } from "@/lib/utils";

const ALL = "__todos__";

/** Pendencias dirigidas a mim. Abrir a tela registra "visualizou"; o botao registra "ciente". */
function MyPendings() {
  const session = useSession();
  const { base, uid } = session;
  const { data, loading } = useList<Pending>(`${base}/pendings/${uid}`);
  const markedSeen = useRef(new Set<string>());
  const [acking, setAcking] = useState<string | null>(null);

  const items = [...data].sort((a, b) => Number(!!a.ackAt) - Number(!!b.ackAt) || b.createdAt - a.createdAt);

  useEffect(() => {
    for (const item of data) {
      if (item.seenAt || markedSeen.current.has(item.id)) continue;
      markedSeen.current.add(item.id);
      markPendingSeen(session, item.id).catch(() => markedSeen.current.delete(item.id));
    }
  }, [data, session]);

  async function acknowledge(item: WithId<Pending>) {
    setAcking(item.id);
    try {
      await acknowledgePending(session, item);
      toast.success("Confirmado. Quem enviou foi avisado.");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setAcking(null);
  }

  if (loading) return <LoadingBlock />;
  if (items.length === 0) {
    return <EmptyState icon={ClipboardCheck} title="Nenhuma pendência para você" description="Quando alguém enviar um recado que exige confirmação, ele aparece aqui com um alerta." />;
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <Card key={item.id} className={cn(!item.ackAt && "ring-warning/50", item.priority === "urgente" && !item.ackAt && "ring-destructive/50")}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 wrap-anywhere">
              {item.title}
              {item.priority === "urgente" && <Badge variant="destructive">Urgente</Badge>}
              {!item.ackAt && <Badge>Aguardando você</Badge>}
            </CardTitle>
            <p className="text-xs break-words text-muted-foreground">
              De {item.fromName} · {formatDateTime(item.createdAt)}
            </p>
          </CardHeader>
          {item.body && (
            <CardContent>
              <p className="text-sm break-words whitespace-pre-line">{item.body}</p>
            </CardContent>
          )}
          <CardFooter>
            {item.ackAt ? (
              <span className="flex items-center gap-1.5 text-sm text-success">
                <CheckCheck className="size-4" /> Ciente em {formatDateTime(item.ackAt)}
              </span>
            ) : (
              <Button size="sm" disabled={acking === item.id} onClick={() => acknowledge(item)}>
                {acking === item.id ? <Spinner /> : <CheckCheck />} Estou ciente
              </Button>
            )}
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}

function SendPending() {
  const session = useSession();
  const { uid } = session;
  const { members } = useMembers();
  const [to, setTo] = useState("");
  const [form, setForm] = useState({ title: "", body: "", priority: "normal" as PendingPriority });
  const [pending, setPending] = useState(false);
  const team = members.filter((member) => member.active && member.id !== uid);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!to) {
      toast.error("Escolha quem vai receber.");
      return;
    }
    setPending(true);
    try {
      const recipients = to === ALL ? team.map((member) => member.id) : [to];
      await sendPending(session, { recipients, ...form });
      toast.success(recipients.length > 1 ? `Pendência enviada para ${recipients.length} pessoas.` : "Pendência enviada.");
      setForm({ title: "", body: "", priority: "normal" });
      setTo("");
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enviar pendência</CardTitle>
        <CardDescription>
          A pessoa recebe um alerta e precisa clicar em “Estou ciente”. O sistema registra quando ela viu e quando confirmou.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field label="Para quem">
              {(id) => (
                <Select value={to} onValueChange={setTo}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue placeholder="Escolha a pessoa" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    {team.length > 1 && <SelectItem value={ALL}>Toda a equipe (cada um confirma)</SelectItem>}
                    {team.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                        {member.jobTitle ? ` · ${member.jobTitle}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label="Prioridade">
              {(id) => (
                <Select value={form.priority} onValueChange={(value) => setForm({ ...form, priority: value as PendingPriority })}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="urgente">Urgente</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <Field label="Assunto">
            {(id) => <Input id={id} required maxLength={100} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />}
          </Field>
          <Field label="Mensagem (opcional)">
            {(id) => <Textarea id={id} rows={3} maxLength={1000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />}
          </Field>
          <SubmitButton pending={pending}>
            <Send /> Enviar pendência
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}

/** Acompanhamento do que foi enviado: visualizou? confirmou? O admin ve tudo; quem foi liberado ve so o que enviou. */
function SentPendings() {
  const { base, uid, isAdmin } = useSession();
  const { members } = useMembers();
  const tree = useValue<Record<string, Record<string, Pending>>>(`${base}/pendings`);
  const names = new Map(members.map((member) => [member.id, member.name]));

  const sent = Object.entries(tree.data ?? {})
    .flatMap(([toUid, items]) => Object.entries(items).map(([id, pending]) => ({ ...pending, id, toUid })))
    .filter((item) => isAdmin || item.fromUid === uid)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 40);

  if (tree.loading) return <LoadingBlock />;
  if (sent.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Acompanhamento</CardTitle>
        <CardDescription>{isAdmin ? "Todas as pendências enviadas e o status de cada pessoa." : "As pendências que você enviou."}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        {sent.map((item) => (
          <div key={`${item.toUid}-${item.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <div className="min-w-0 basis-full grow sm:basis-0">
              <p className="font-medium break-words sm:truncate">
                {item.title}
                {item.priority === "urgente" && <Badge variant="destructive" className="ml-2">Urgente</Badge>}
              </p>
              <p className="text-xs break-words text-muted-foreground sm:truncate">
                Para {names.get(item.toUid) ?? "pessoa removida"}
                {isAdmin && item.fromUid !== uid ? ` · enviada por ${item.fromName}` : ""} · {formatDateTime(item.createdAt)}
              </p>
            </div>
            {item.ackAt ? (
              <Badge variant="outline" className="border-success/40 bg-success/15">
                <CheckCheck /> Ciente em {formatDateTime(item.ackAt)}
              </Badge>
            ) : item.seenAt ? (
              <Badge variant="outline" className="border-warning/40 bg-warning/15">
                <Eye /> Visualizou em {formatDateTime(item.seenAt)}
              </Badge>
            ) : (
              <Badge variant="secondary">Ainda não visualizou</Badge>
            )}
            {isAdmin && (
              <ConfirmDialog
                trigger={
                  <Button variant="ghost" size="icon-sm" aria-label="Excluir pendência">
                    <Trash2 />
                  </Button>
                }
                title="Excluir esta pendência?"
                description="Ela some do painel da pessoa e do acompanhamento, junto com o registro de ciência."
                confirmLabel="Excluir"
                destructive
                onConfirm={() =>
                  removeItem(`${base}/pendings/${item.toUid}/${item.id}`).then(
                    () => toast.success("Pendência excluída."),
                    (error) => toast.error(errorMessage(error)),
                  )
                }
              />
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default function PendingPage() {
  const { uid, isAdmin } = useSession();
  const { members } = useMembers();
  // O admin sempre pode enviar; os demais so se o admin liberou ("Envia pendencias", em Equipe).
  const canSend = isAdmin || members.find((member) => member.id === uid)?.canAssign === true;

  return (
    <>
      <PageHeader title="Pendências" description="Recados que exigem a sua confirmação. Depois de ler, toque em “Estou ciente”: a confirmação fica registrada." />
      <MyPendings />
      {canSend && <SendPending />}
      {canSend && <SentPendings />}
    </>
  );
}
