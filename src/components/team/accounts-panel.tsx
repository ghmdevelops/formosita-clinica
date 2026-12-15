"use client";

import { BadgeCheck, ChevronRight, Link2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/auth-provider";
import { Hint } from "@/components/hint";
import { Field, LoadingBlock, SubmitButton } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useClients, useMembers } from "@/hooks/use-clinic";
import { useList } from "@/hooks/use-realtime";
import { createClient, linkAccountToClient, releaseAccount } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDateTime, formatPhone } from "@/lib/format";
import { samePhone } from "@/lib/sms";
import { JOB_TITLES, ROLE_HELP, ROLE_LABEL, jobPreset, type Account, type Role, type WithId } from "@/lib/types";

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const LIST_ID = "cargos-liberar";
const NEW_RECORD = "__nova__";

function ReleaseDialog({ account, onClose }: { account: WithId<Account> | null; onClose: () => void }) {
  const session = useSession();
  const [title, setTitle] = useState("");
  const [role, setRole] = useState<Role>("recepcao");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!account) return;
    setPending(true);
    try {
      await releaseAccount(session, account, { role, jobTitle: title });
      toast.success(`${account.name.split(" ")[0]} agora faz parte da equipe (${ROLE_LABEL[role]}).`);
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Dialog open={account !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Liberar {account?.name.split(" ")[0]} para a equipe</DialogTitle>
          <DialogDescription>
            A pessoa passa a ter acesso ao sistema com o cargo e o acesso abaixo. Você pode mudar isso depois na lista da equipe.
          </DialogDescription>
        </DialogHeader>
        <datalist id={LIST_ID}>
          {JOB_TITLES.map((item) => (
            <option key={item.title} value={item.title} />
          ))}
        </datalist>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Cargo">
            {(id) => (
              <Input
                id={id}
                list={LIST_ID}
                placeholder="Ex.: Recepcionista, Doutor(a), Faxineira"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  const preset = jobPreset(event.target.value);
                  if (preset) setRole(preset.role);
                }}
              />
            )}
          </Field>
          <Field label="Acesso ao sistema" hint={ROLE_HELP[role]}>
            {(id) => (
              <Select value={role} onValueChange={(value) => setRole(value as Role)}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ROLE_LABEL[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <SubmitButton pending={pending}>Liberar acesso</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkDialog({ account, onClose }: { account: WithId<Account> | null; onClose: () => void }) {
  const session = useSession();
  const { clients } = useClients();
  const [choice, setChoice] = useState("");
  const [pending, setPending] = useState(false);

  // Fichas com o mesmo celular aparecem primeiro: sao as candidatas mais provaveis.
  const options = account
    ? [...clients].sort(
        (a, b) => Number(samePhone(b.phone, account.phone ?? "")) - Number(samePhone(a.phone, account.phone ?? "")),
      )
    : [];
  const selected = choice || (options[0] && account?.phone && samePhone(options[0].phone, account.phone) ? options[0].id : "");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!account || !selected) return;
    setPending(true);
    try {
      if (selected === NEW_RECORD) {
        await createClient(session, account.name, account.phone || "-", account.id, { birthDate: account.birthDate, source: account.source });
      } else {
        const client = clients.find((item) => item.id === selected);
        if (!client) throw new Error("Cliente não encontrado.");
        await linkAccountToClient(session, account.id, client);
      }
      toast.success("Vinculado. Os atendimentos dessa ficha passam a aparecer no portal da pessoa.");
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPending(false);
  }

  return (
    <Dialog open={account !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Vincular {account?.name.split(" ")[0]} a uma ficha de cliente</DialogTitle>
          <DialogDescription>
            Depois de vincular, os agendamentos e o histórico dessa ficha aparecem no portal da pessoa (somente os dela).
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Ficha de cliente">
            {(id) => (
              <Select value={selected} onValueChange={setChoice}>
                <SelectTrigger id={id} className="w-full">
                  <SelectValue placeholder="Escolha a ficha" />
                </SelectTrigger>
                <SelectContent className="max-w-[calc(100vw-2rem)]">
                  <SelectItem value={NEW_RECORD}>+ Criar ficha nova com os dados do cadastro</SelectItem>
                  {options.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.name} · {client.phone}
                      {client.uid ? " (já vinculada)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <SubmitButton pending={pending}>Vincular</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Pessoas que criaram conta sozinhas (Google ou e-mail). Elas so veem o proprio portal; o administrador
 * libera para a equipe quem deve entrar no sistema e vincula cada cliente a sua ficha.
 */
export function AccountsPanel() {
  const { base } = useSession();
  const { data, loading } = useList<Account>(`${base}/accounts`);
  const { members } = useMembers();
  const { clients } = useClients();
  const [releasing, setReleasing] = useState<WithId<Account> | null>(null);
  const [linking, setLinking] = useState<WithId<Account> | null>(null);

  const staffIds = new Set(members.map((member) => member.id));
  const rows = data.filter((account) => !staffIds.has(account.id)).sort((a, b) => b.createdAt - a.createdAt);

  // Clientes com conta ja aparecem em Clientes (com o selo "Portal"). Aqui fica so a acao rara de transformar
  // uma dessas contas em acesso da equipe; por isso a lista vem fechada.
  return (
    <Card>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium marker:hidden">
          <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" />
          Dar acesso da equipe a quem já tem conta de cliente
          {rows.length > 0 && <Badge variant="secondary">{rows.length}</Badge>}
        </summary>
        <CardHeader className="pt-3">
          <CardTitle className="sr-only">Contas de clientes</CardTitle>
          <CardDescription>
            Quem cria conta pelo site entra direto em <strong>Clientes</strong>.
            <Hint>Essas pessoas só veem o próprio painel. Use esta lista apenas se uma delas for trabalhar na clínica e precisar entrar no sistema.</Hint>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {loading ? (
            <LoadingBlock />
          ) : rows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma conta de cliente ainda.</p>
          ) : (
            rows.map((account) => {
              const record = clients.find((client) => client.id === account.clientId);
              return (
                <div key={account.id} className="grid gap-2 rounded-lg border px-3 py-2 sm:flex sm:flex-wrap sm:items-center">
                  <div className="min-w-0 text-sm sm:flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 font-medium">
                      <span className="min-w-0 wrap-break-word">{account.name}</span>
                      <Badge variant="secondary">{account.provider === "google" ? "Google" : "E-mail"}</Badge>
                      {record ? (
                        <Badge variant="outline" className="max-w-full border-success/40 bg-success/15">
                          <BadgeCheck /> <span className="truncate">Ficha: {record.name}</span>
                        </Badge>
                      ) : (
                        <Badge variant="outline">Sem ficha</Badge>
                      )}
                    </p>
                    <p className="text-xs wrap-break-word text-muted-foreground">
                      {account.email}
                      {account.phone ? ` · ${formatPhone(account.phone)}` : ""} · cadastro em {formatDateTime(account.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!account.clientId && (
                      <Button variant="outline" size="sm" onClick={() => setLinking(account)}>
                        <Link2 /> Vincular ficha
                      </Button>
                    )}
                    <Button size="sm" onClick={() => setReleasing(account)}>
                      <UserPlus /> Liberar para a equipe
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </details>

      <ReleaseDialog key={releasing?.id ?? "release"} account={releasing} onClose={() => setReleasing(null)} />
      <LinkDialog key={linking?.id ?? "link"} account={linking} onClose={() => setLinking(null)} />
    </Card>
  );
}
