"use client";

import { Check, Clock, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { EmptyState, Field, LoadingBlock, PageHeader, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useApprovals } from "@/hooks/use-approvals";
import { cancelApproval, decideApproval, executeApproval } from "@/lib/actions";
import { APPROVAL_LABEL, approvalDetail, approvalExpiresAt, approvalStatusText } from "@/lib/approvals";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { Approval, WithId } from "@/lib/types";

type Item = WithId<Approval>;

/** A resposta do administrador, como quem pediu precisa ler: ok (com o adendo, se houver) ou o motivo da recusa. */
function answerText(item: Item): string | null {
  if (!item.decidedByName) return null;
  if (item.status === "recusado") return `Recusado por ${item.decidedByName}${item.decisionNote ? `. Motivo: “${item.decisionNote}”` : ""}`;
  return `Aprovado por ${item.decidedByName}${item.decisionNote ? `. Adendo: “${item.decisionNote}”` : ""}`;
}

function ApprovalCard({ item, now, children }: { item: Item; now: number; children?: React.ReactNode }) {
  const until = approvalExpiresAt(item);
  const answer = answerText(item);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
          <Badge variant={item.type === "estorno" ? "destructive" : "secondary"}>{APPROVAL_LABEL[item.type]}</Badge>
          <span className="tabular-nums">{formatMoney(item.amount)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm">
        <p className="font-medium break-words">{item.title}</p>
        <p className="break-words text-muted-foreground">{approvalDetail(item)}</p>
        <p className="text-xs text-muted-foreground">
          Pedido de {item.requestedByName} em {formatDateTime(item.requestedAt)}
        </p>
        {answer && <p className={item.status === "recusado" ? "text-sm font-medium break-words text-destructive" : "text-sm break-words"}>{answer}</p>}
        <p className="flex items-center gap-1.5 text-xs">
          <Clock className="size-3.5" /> {approvalStatusText(item, now)}
          {item.status === "aprovado" && until && until >= now ? ` · vale até ${formatDateTime(until)}` : ""}
        </p>
      </CardContent>
      {children && <CardFooter className="flex-wrap justify-end gap-2">{children}</CardFooter>}
    </Card>
  );
}

function Section({ title, hint, count, children }: { title: string; hint?: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
        {title} <Badge variant="secondary">{count}</Badge>
        {hint && <Hint>{hint}</Hint>}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">{children}</div>
    </section>
  );
}

export default function ApprovalsPage() {
  const session = useSession();
  const { groups, loading, now } = useApprovals();
  const [busy, setBusy] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Item | null>(null);
  const [approving, setApproving] = useState<Item | null>(null);
  const [note, setNote] = useState("");

  async function run(id: string, action: () => Promise<void>, success: string) {
    setBusy(id);
    try {
      await action();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function approve(item: Item, adendo: string) {
    // No estorno o administrador que aprova ja conclui (quem pediu pode nem ter acesso para estornar); nos demais, quem pediu conclui.
    const approved = await run(item.id, () => decideApproval(session, item, true, adendo), item.type === "estorno" ? "Aprovado." : "Aprovado. Quem pediu já pode concluir.");
    if (approved && item.type === "estorno") {
      await run(item.id, () => executeApproval(session, { ...item, status: "aprovado" }), "Estorno concluído.");
    }
    return approved;
  }

  const closeDialogs = () => {
    setApproving(null);
    setDeclining(null);
    setNote("");
  };
  const empty = groups.toDecide.length + groups.toRun.length + groups.mine.length + groups.history.length === 0;
  const limit = session.clinic.approvalLimit;
  const decider = session.canRelease;

  return (
    <>
      <PageHeader
        title="Aprovações"
        description={
          decider
            ? limit
              ? `Estorno, pagamento e sangria a partir de ${formatMoney(limit)} feitos por gerente ou recepção precisam da sua aprovação. Você responde ok (com um adendo, se quiser) ou recusa com o motivo.`
              : "Pedidos de gerente e recepção que precisam da sua aprovação. Você responde ok (com um adendo, se quiser) ou recusa com o motivo."
            : "Seus pedidos ao administrador. Ele responde aqui com ok (e um adendo, se houver) ou com o motivo da recusa; aprovado, você conclui a operação."
        }
      />

      {!limit && decider && (
        <Alert>
          <ShieldCheck />
          <AlertDescription>
            A aprovação do administrador está desligada: ninguém precisa pedir. Para ligar, escolha em{" "}
            <Link href="/configuracoes" className="underline underline-offset-4">
              Configurações → Segurança
            </Link>{" "}
            a partir de que valor (ou “sempre”, para qualquer valor) gerente e recepção pedem a sua aprovação.
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <LoadingBlock />
      ) : empty ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nenhum pedido"
          description={decider ? "Quando gerente ou recepção pedirem um estorno, pagamento ou sangria acima do limite, o pedido aparece aqui para você decidir." : "Quando você pedir um estorno, pagamento ou sangria acima do limite, o pedido e a resposta do administrador aparecem aqui."}
        />
      ) : (
        <>
          <Section title="Para decidir" count={groups.toDecide.length} hint="Pedidos de outras pessoas. Confira o valor e o motivo; ao aprovar você pode deixar um adendo, e ao recusar explica o porquê.">
            {groups.toDecide.map((item) => (
              <ApprovalCard key={item.id} item={item} now={now}>
                <Button variant="outline" size="sm" disabled={busy === item.id} onClick={() => setDeclining(item)}>
                  <X /> Recusar
                </Button>
                <Button size="sm" disabled={busy === item.id} onClick={() => setApproving(item)}>
                  {busy === item.id ? <Spinner /> : <Check />} {item.type === "estorno" ? "Aprovar e estornar" : "Aprovar"}
                </Button>
              </ApprovalCard>
            ))}
          </Section>

          <Section title="Aprovados, falta concluir" count={groups.toRun.length} hint="O pedido aprovado vale por 48 horas e só pode ser usado uma vez.">
            {groups.toRun.map((item) => (
              <ApprovalCard key={item.id} item={item} now={now}>
                <Button size="sm" disabled={busy === item.id} onClick={() => run(item.id, () => executeApproval(session, item), "Concluído.")}>
                  {busy === item.id ? <Spinner /> : <Check />} Concluir agora
                </Button>
              </ApprovalCard>
            ))}
          </Section>

          <Section title="Meus pedidos em aberto" count={groups.mine.length}>
            {groups.mine.map((item) => (
              <ApprovalCard key={item.id} item={item} now={now}>
                {item.status === "pendente" && (
                  <Button variant="outline" size="sm" disabled={busy === item.id} onClick={() => run(item.id, () => cancelApproval(session, item), "Pedido cancelado.")}>
                    Cancelar pedido
                  </Button>
                )}
              </ApprovalCard>
            ))}
          </Section>

          <Section title="Histórico" count={groups.history.length}>
            {groups.history.slice(0, 30).map((item) => (
              <ApprovalCard key={item.id} item={item} now={now} />
            ))}
          </Section>
        </>
      )}

      <Dialog open={approving !== null} onOpenChange={(open) => !open && closeDialogs()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{approving?.type === "estorno" ? "Aprovar e estornar?" : "Aprovar o pedido?"}</DialogTitle>
            <DialogDescription className="break-words">
              {approving?.title} · {approving ? formatMoney(approving.amount) : ""} · pedido de {approving?.requestedByName}
              {approving ? `. ${approvalDetail(approving)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <Field label="Adendo (opcional)" hint="Uma orientação para quem pediu. Ela vê junto com o ok.">
            {(id) => <Textarea id={id} rows={3} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialogs}>
              Voltar
            </Button>
            <Button
              disabled={busy !== null}
              onClick={async () => {
                if (!approving) return;
                const item = approving;
                closeDialogs();
                await approve(item, note);
              }}
            >
              {approving?.type === "estorno" ? "Aprovar e estornar" : "Aprovar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={declining !== null} onOpenChange={(open) => !open && closeDialogs()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Recusar o pedido?</DialogTitle>
            <DialogDescription className="break-words">
              {declining?.title} · {declining ? formatMoney(declining.amount) : ""} · pedido de {declining?.requestedByName}
            </DialogDescription>
          </DialogHeader>
          <Field label="Por que está recusando? (obrigatório)" hint="Quem pediu recebe este motivo.">
            {(id) => <Textarea id={id} rows={3} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialogs}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              disabled={note.trim().length < 3 || busy !== null}
              onClick={async () => {
                if (!declining) return;
                if (await run(declining.id, () => decideApproval(session, declining, false, note), "Pedido recusado.")) closeDialogs();
              }}
            >
              Recusar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
