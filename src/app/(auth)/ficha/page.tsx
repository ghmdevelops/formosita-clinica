"use client";

import { ref, serverTimestamp, update } from "firebase/database";
import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthHeader, Field, LoadingBlock, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useValue } from "@/hooks/use-realtime";
import { POLICY_VERSION } from "@/lib/brand";
import { errorMessage, firebase } from "@/lib/firebase";
import { isValidPhone } from "@/lib/sms";
import type { IntakeLink } from "@/lib/types";

function IntakeForm({ clinicId, token }: { clinicId: string; token: string }) {
  const link = useValue<IntakeLink>(`clinics/${clinicId}/intakeLinks/${token}`);
  const [typed, setTyped] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [birthDate, setBirthDate] = useState("");
  const [notes, setNotes] = useState("");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const data = link.data;
  const name = typed.name ?? data?.name ?? "";
  const phone = typed.phone ?? data?.phone ?? "";
  const email = typed.email ?? data?.email ?? "";
  // O prazo vem do proprio documento; as regras do banco tambem recusam gravacao depois dele.
  const [now] = useState(Date.now);
  const expired = !!data && data.expiresAt < now;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (name.trim().length < 2) return setError("Informe seu nome completo.");
    if (!isValidPhone(phone)) return setError("Informe um celular válido, com DDD.");
    if (!birthDate) return setError("Informe a data de nascimento.");
    if (!consent) return setError("Para enviar, autorize o uso dos seus dados.");
    setPending(true);
    try {
      const response = {
        name: name.trim(),
        phone: phone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        birthDate,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        consent: true,
        consentVersion: POLICY_VERSION,
        filledAt: serverTimestamp(),
      };
      await update(ref(firebase().db, `clinics/${clinicId}/intakeLinks/${token}`), { response, status: "preenchido" });
      setSent(true);
    } catch (cause) {
      setError(errorMessage(cause));
    }
    setPending(false);
  }

  if (link.loading) return <LoadingBlock />;
  if (!data) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>Este link não é válido ou já foi removido. Peça um novo à clínica.</AlertDescription>
      </Alert>
    );
  }
  if (sent || data.status !== "enviado") {
    return (
      <div className="grid gap-3 rounded-2xl border bg-card p-5">
        <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
          <CircleCheck className="size-5" />
        </div>
        <h2 className="font-heading text-xl font-semibold">Cadastro enviado!</h2>
        <p className="text-sm text-muted-foreground">A {data.clinicName} recebeu seus dados. Obrigado — você já pode fechar esta página.</p>
      </div>
    );
  }
  if (expired) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>Este link expirou. Peça um novo à {data.clinicName}.</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Field label="Nome completo">
        {(id) => <Input id={id} autoComplete="name" required className="h-11" value={name} onChange={(e) => setTyped({ ...typed, name: e.target.value })} />}
      </Field>
      <Field label="Celular (WhatsApp)">
        {(id) => (
          <Input id={id} type="tel" autoComplete="tel" required maxLength={20} className="h-11" value={phone} onChange={(e) => setTyped({ ...typed, phone: e.target.value })} />
        )}
      </Field>
      <Field label="E-mail">
        {(id) => <Input id={id} type="email" autoComplete="email" className="h-11" value={email} onChange={(e) => setTyped({ ...typed, email: e.target.value })} />}
      </Field>
      <Field label="Data de nascimento">
        {(id) => (
          <Input id={id} type="date" autoComplete="bday" required className="h-11" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
        )}
      </Field>
      <Field label="Alergias ou observações de saúde" hint="Opcional. Ajuda a clínica a cuidar melhor de você.">
        {(id) => <Textarea id={id} rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>
      <div className="flex items-start gap-2">
        <Checkbox id="consent" checked={consent} onCheckedChange={(value) => setConsent(value === true)} className="mt-0.5" />
        <Label htmlFor="consent" className="text-sm leading-snug font-normal">
          Li e concordo com a{" "}
          <Link href="/privacidade" target="_blank" className="text-primary underline underline-offset-4">
            Política de Privacidade
          </Link>{" "}
          e autorizo a {data.clinicName} a guardar e usar estes dados para o meu atendimento.
        </Label>
      </div>
      <SubmitButton pending={pending} className="h-11 w-full text-base">
        Enviar meu cadastro
      </SubmitButton>
    </form>
  );
}

function IntakeContent() {
  const params = useSearchParams();
  const clinicId = params.get("c") ?? "";
  const token = params.get("t") ?? "";
  const valid = /^[\w-]{10,40}$/.test(clinicId) && /^[a-z0-9]{16,40}$/.test(token);

  return (
    <>
      <AuthHeader title="Complete seu cadastro" description="Leva menos de um minuto. Assim sua primeira visita é mais rápida." />
      <div className="mt-8">
        {valid ? (
          <IntakeForm key={token} clinicId={clinicId} token={token} />
        ) : (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>Link incompleto. Abra o endereço exatamente como recebeu por SMS.</AlertDescription>
          </Alert>
        )}
      </div>
    </>
  );
}

export default function IntakePage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <IntakeContent />
    </Suspense>
  );
}
