"use client";

import { UserRoundPen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, PhoneInput, SubmitButton } from "@/components/shared";
import { Input } from "@/components/ui/input";
import { completeAccount } from "@/lib/actions";
import { errorMessage } from "@/lib/firebase";
import { todayISO } from "@/lib/format";
import { isValidPhone } from "@/lib/sms";
import type { Account } from "@/lib/types";

/** O que ainda falta no cadastro de quem entrou com o Google sem preencher nada: celular e data de nascimento. */
export function missingProfileFields(account: Pick<Account, "phone" | "birthDate">): string[] {
  return [...(account.phone?.trim() ? [] : ["celular"]), ...(account.birthDate ? [] : ["data de nascimento"])];
}

/** O aviso em si (sem banco): diz o que falta e pede os dois dados no mesmo lugar. */
export function CompleteProfileForm({
  missing,
  initial,
  onSubmit,
}: {
  missing: string[];
  initial: { phone: string; birthDate: string };
  onSubmit: (values: { phone: string; birthDate: string }) => Promise<void>;
}) {
  const [form, setForm] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!isValidPhone(form.phone)) return setError("Informe um celular válido, com DDD.");
    if (!form.birthDate) return setError("Informe a data de nascimento.");
    if (form.birthDate > todayISO()) return setError("A data de nascimento não pode ser no futuro.");
    setPending(true);
    await onSubmit(form);
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-warning/50 bg-warning/10 p-4 sm:p-5" aria-label="Finalizar cadastro">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning/20">
          <UserRoundPen className="size-4.5" />
        </span>
        <div className="grid gap-0.5">
          <p className="font-heading font-semibold">Finalize seu cadastro</p>
          <p className="text-sm text-muted-foreground">
            Falta informar: <strong className="font-medium text-foreground">{missing.join(" e ")}</strong>. Com o celular a clínica confirma os seus horários e encontra o seu histórico.
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Celular (WhatsApp)">{(id) => <PhoneInput id={id} required className="h-11 bg-background" value={form.phone} onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))} />}</Field>
        <Field label="Data de nascimento">
          {(id) => <Input id={id} type="date" autoComplete="bday" required max={todayISO()} className="h-11 bg-background" value={form.birthDate} onChange={(event) => setForm((prev) => ({ ...prev, birthDate: event.target.value }))} />}
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <SubmitButton pending={pending} className="h-11 justify-self-start px-5">
        Salvar e concluir
      </SubmitButton>
    </form>
  );
}

/**
 * Aviso no topo do painel do cliente enquanto o cadastro esta incompleto (entrou com o Google: a conta nasce so com nome e e-mail).
 * Some assim que celular e nascimento sao salvos; a clinica entao cria ou encontra a ficha da pessoa pelo celular.
 */
export function CompleteProfileNotice({ account, owner }: { account: Account; owner: { base: string; uid: string } }) {
  const missing = missingProfileFields(account);
  if (missing.length === 0) return null;
  return (
    <CompleteProfileForm
      missing={missing}
      initial={{ phone: account.phone ?? "", birthDate: account.birthDate ?? "" }}
      onSubmit={(values) =>
        completeAccount(owner, values).then(
          () => void toast.success("Cadastro concluído. Obrigado!"),
          (cause) => void toast.error(errorMessage(cause)),
        )
      }
    />
  );
}
