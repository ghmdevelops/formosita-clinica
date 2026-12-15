"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { LoadingBlock, Spinner } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { deleteMember, futureAppointments } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate } from "@/lib/format";
import type { Appointment, Member, WithId } from "@/lib/types";

/**
 * Excluir funcionario. Antes de confirmar mostra os atendimentos que ele ainda tem marcados: a administracao pode abrir a
 * Agenda para reagendar ou cancelar todos de uma vez junto com a exclusao (o horario volta a ficar livre).
 */
export function DeleteMemberButton({ member }: { member: WithId<Member> }) {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [future, setFuture] = useState<WithId<Appointment>[] | null>(null);
  const [pending, setPending] = useState(false);

  async function show() {
    setFuture(null);
    setOpen(true);
    try {
      setFuture(await futureAppointments(session, member.id));
    } catch (error) {
      toast.error(errorMessage(error));
      setOpen(false);
    }
  }

  async function confirm() {
    setPending(true);
    try {
      await deleteMember(session, member, { cancelOpen: (future?.length ?? 0) > 0 });
      toast.success(`${member.name} foi excluído(a) da equipe.`);
      setOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  const pendingCount = future?.length ?? 0;

  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label={`Excluir ${member.name}`} title="Excluir funcionário" onClick={show}>
        <Trash2 className="text-destructive" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir {member.name}?</DialogTitle>
            <DialogDescription>
              O cadastro sai da equipe e da agenda.
              <Hint>Se a pessoa tinha login, perde o acesso ao sistema. O histórico de atendimentos e de comissões é mantido. Para apenas pausar, use a chave “Ativo”.</Hint>
            </DialogDescription>
          </DialogHeader>
          {future === null ? (
            <LoadingBlock />
          ) : pendingCount > 0 ? (
            <div className="grid gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm break-words">
              <p className="font-medium">
                {member.name.split(" ")[0]} tem {pendingCount} atendimento(s) marcado(s):
              </p>
              <ul className="grid gap-1">
                {future.slice(0, 8).map((item) => (
                  <li key={item.id}>
                    {formatDate(item.date)} {item.start} · {item.clientName} · {item.procedureName}
                  </li>
                ))}
              </ul>
              {pendingCount > 8 && <p>E mais {pendingCount - 8}.</p>}
              <p>
                Reagende cada um na Agenda para outro profissional, ou cancele todos aqui: o horário é liberado e o cliente vê o cancelamento no portal (avise-o).
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum atendimento marcado daqui para frente: pode excluir com segurança.</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Voltar
            </Button>
            {pendingCount > 0 && (
              <Button type="button" variant="outline" asChild>
                <Link href="/agenda">Abrir a Agenda</Link>
              </Button>
            )}
            <Button type="button" variant="destructive" className="h-auto min-h-8 shrink py-1 whitespace-normal" disabled={pending || future === null} onClick={confirm}>
              {pending && <Spinner />} {pendingCount > 0 ? `Cancelar ${pendingCount} atendimento(s) e excluir` : "Excluir funcionário"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
