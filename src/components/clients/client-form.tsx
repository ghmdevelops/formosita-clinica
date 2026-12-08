"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/agenda/appointment-details";
import { useSession } from "@/components/auth-provider";
import { ConfirmDialog, Field, LoadingBlock, SubmitButton } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useList } from "@/hooks/use-realtime";
import { patchItem, removeItem, saveItem } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { formatDate, formatMoney } from "@/lib/format";
import { SOURCE_OPTIONS, type Appointment, type Client, type WithId } from "@/lib/types";

function ClientHistory({ clientId }: { clientId: string }) {
  const { base } = useSession();
  const { data, loading } = useList<Appointment>(`${base}/appointments`, { orderBy: "clientId", equalTo: clientId });
  const history = [...data].sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  const spent = history.filter((item) => item.status === "concluido").reduce((sum, item) => sum + item.price, 0);
  if (loading) return <LoadingBlock />;
  return (
    <div className="grid gap-2 text-sm">
      <p className="font-medium">
        Histórico · {history.length} agendamento(s) · {formatMoney(spent)} em procedimentos concluídos
      </p>
      {history.slice(0, 6).map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
          <span className="min-w-0 truncate">
            {formatDate(item.date)} {item.start} · {item.procedureName}
          </span>
          <StatusBadge status={item.status} />
        </div>
      ))}
    </div>
  );
}

/**
 * Cadastro manual ou edicao de cliente. `initial` pre-preenche um cadastro novo (ex.: ficha recebida por SMS);
 * `intakeToken` marca essa ficha como "cadastrada" depois de salvar.
 */
export function ClientForm({
  client,
  initial,
  intakeToken,
  onDone,
}: {
  client: WithId<Client> | null;
  initial?: Partial<Client>;
  intakeToken?: string;
  onDone: () => void;
}) {
  const { base, isAdmin } = useSession();
  const source = client ?? initial;
  const [form, setForm] = useState({
    name: source?.name ?? "",
    phone: source?.phone ?? "",
    email: source?.email ?? "",
    birthDate: source?.birthDate ?? "",
    source: source?.source ?? "",
    notes: source?.notes ?? "",
  });
  const [pending, setPending] = useState(false);
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: event.target.value })),
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      // `uid` (conta do portal) precisa ser preservado: o save sobrescreve o registro inteiro.
      const data: Client = {
        ...form,
        name: form.name.trim(),
        ...(client?.uid ? { uid: client.uid } : {}),
        createdAt: client?.createdAt ?? Date.now(),
      };
      const id = await saveItem(`${base}/clients`, client?.id ?? null, data);
      if (intakeToken) await patchItem(`${base}/intakeLinks/${intakeToken}`, { status: "cadastrado", clientId: id });
      toast.success(client ? "Cliente atualizado." : "Cliente cadastrado.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
      setPending(false);
    }
  }

  async function remove() {
    if (!client) return;
    await removeItem(`${base}/clients/${client.id}`).then(
      () => toast.success("Cliente excluído."),
      (error) => toast.error(errorMessage(error)),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Nome completo">{(id) => <Input id={id} required {...bind("name")} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Telefone / WhatsApp">{(id) => <Input id={id} type="tel" required {...bind("phone")} />}</Field>
        <Field label="Data de nascimento">{(id) => <Input id={id} type="date" required max={new Date().toISOString().slice(0, 10)} {...bind("birthDate")} />}</Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="E-mail">{(id) => <Input id={id} type="email" {...bind("email")} />}</Field>
        <Field label="Como conheceu a clínica?">
          {(id) => (
            <Select value={form.source} onValueChange={(value) => setForm((prev) => ({ ...prev, source: value }))}>
              <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder="Escolha uma opção" />
              </SelectTrigger>
              <SelectContent>
                {SOURCE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Observações" hint="Alergias, preferências, restrições...">
        {(id) => <Textarea id={id} rows={3} {...bind("notes")} />}
      </Field>
      {client && <ClientHistory clientId={client.id} />}
      <DialogFooter>
        {client && isAdmin && (
          <ConfirmDialog
            trigger={
              <Button type="button" variant="destructive" className="sm:mr-auto">
                <Trash2 /> Excluir
              </Button>
            }
            title={`Excluir ${client.name}?`}
            description="O cadastro será removido. Os agendamentos antigos continuam no histórico da agenda."
            confirmLabel="Excluir cliente"
            destructive
            onConfirm={remove}
          />
        )}
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton pending={pending}>Salvar</SubmitButton>
      </DialogFooter>
    </form>
  );
}
