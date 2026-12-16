"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useMembers } from "@/hooks/use-clinic";
import { useValue } from "@/hooks/use-realtime";
import { removeClientAccess, removeItem } from "@/lib/actions";
import { eraseLogin } from "@/lib/client-access";
import { errorMessage } from "@/lib/firebase";
import type { Account, Client, WithId } from "@/lib/types";

/**
 * "Excluir" da ficha do cliente. A ficha vai para a Lixeira (da para restaurar). Se a pessoa tem conta no site, a ficha nao volta mais
 * sozinha (so se ela agendar de novo ou se alguem restaurar) e o administrador pode, na mesma hora, tirar tambem o acesso dela ao site:
 * conta, painel, conversa e login. Serve para contas de teste, repetidas ou criadas por engano.
 */
export function DeleteClientDialog({ client, onDeleted }: { client: WithId<Client>; onDeleted: () => void }) {
  const session = useSession();
  const { members } = useMembers();
  const account = useValue<Account>(client.uid ? `${session.base}/accounts/${client.uid}` : null).data;
  const [alsoAccess, setAlsoAccess] = useState(false);
  // Conta de quem trabalha na clinica nao e apagada por aqui (o acesso da equipe se muda em Equipe).
  const staff = !!client.uid && members.some((member) => member.id === client.uid);
  const hasAccount = !!client.uid && !!account && !staff;
  const canRemoveAccess = hasAccount && session.canRelease;

  async function remove() {
    const uid = client.uid;
    try {
      await removeItem(`${session.base}/clients/${client.id}`, client.name);
    } catch (error) {
      toast.error(errorMessage(error));
      return;
    }
    const removeAccess = !!uid && canRemoveAccess && alsoAccess;
    // A ficha ja saiu: fecha a tela. A remocao do acesso (se pedida) termina em seguida e avisa o resultado.
    onDeleted();
    if (!uid || !removeAccess) {
      toast.success(hasAccount ? "Cliente excluído. A ficha está na Lixeira e não volta sozinha." : "Cliente excluído. A ficha está na Lixeira.");
      return;
    }
    try {
      await removeClientAccess(session, uid, client.name);
      const login = await eraseLogin(session.clinicId, uid);
      if (login.ok) toast.success("Cliente excluído e acesso ao site removido (conta, painel, conversa e login).");
      else toast.warning(`Cliente excluído e conta removida. ${login.message}`, { duration: 14000 });
    } catch (error) {
      toast.warning(`Cliente excluído, mas o acesso ao site não foi removido: ${errorMessage(error)}`, { duration: 12000 });
    }
  }

  return (
    <AlertDialog onOpenChange={(open) => !open && setAlsoAccess(false)}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive" className="sm:mr-auto">
          <Trash2 /> Excluir
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir {client.name}?</AlertDialogTitle>
          <AlertDialogDescription>A ficha vai para a Lixeira (a gestão pode restaurar). Os agendamentos antigos continuam no histórico da agenda.</AlertDialogDescription>
        </AlertDialogHeader>
        {hasAccount && (
          <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
            <p>
              <strong className="font-medium">Esta pessoa tem conta no site.</strong> A ficha não volta mais sozinha para Clientes: só se ela agendar de novo ou se alguém restaurar pela Lixeira.
            </p>
            {canRemoveAccess ? (
              <div className="flex items-start gap-2">
                <Checkbox id="also-access" checked={alsoAccess} onCheckedChange={(value) => setAlsoAccess(value === true)} className="mt-0.5" />
                <Label htmlFor="also-access" className="min-w-0 text-sm leading-snug font-normal max-lg:block">
                  Tirar também o acesso dela ao site: apaga a conta, o painel, a conversa e o login. Use para contas de teste ou criadas por engano. <strong className="font-medium">Não dá para desfazer.</strong>
                </Label>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Ela continua podendo entrar no site. Só o administrador remove esse acesso.</p>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void remove()}>
            {alsoAccess && canRemoveAccess ? "Excluir cliente e acesso" : "Excluir cliente"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
