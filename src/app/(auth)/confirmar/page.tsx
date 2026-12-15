"use client";

import { ref, serverTimestamp, update } from "firebase/database";
import { CalendarCheck, CircleAlert, CircleCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthHeader, LoadingBlock, Spinner } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useValue } from "@/hooks/use-realtime";
import { errorMessage, firebase } from "@/lib/firebase";
import { formatDateLong } from "@/lib/format";
import type { ConfirmChoice, ConfirmLink } from "@/lib/types";

const DONE_TEXT: Record<ConfirmChoice, string> = {
  confirmar: "Presença confirmada! Até lá.",
  remarcar: "Recebemos o seu pedido. A clínica entrará em contato para remarcar.",
  cancelar: "Atendimento cancelado. Se mudar de ideia, agende de novo pelo site.",
};

function ConfirmForm({ clinicId, token }: { clinicId: string; token: string }) {
  const link = useValue<ConfirmLink>(`clinics/${clinicId}/confirmLinks/${token}`);
  const [pending, setPending] = useState<ConfirmChoice | null>(null);
  const [done, setDone] = useState<ConfirmChoice | null>(null);
  const [error, setError] = useState("");
  const [now] = useState(Date.now);

  async function answer(choice: ConfirmChoice) {
    setPending(choice);
    setError("");
    try {
      // O servidor aplica na agenda na hora. Sem servidor configurado (501) ou fora do ar, grava so a resposta e a
      // equipe aplica quando abrir o sistema.
      const response = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clinicId, token, choice }),
      }).catch(() => null);
      if (response && !response.ok && response.status !== 501 && response.status < 500) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Não foi possível registrar a resposta.");
      }
      if (!response?.ok) {
        await update(ref(firebase().db, `clinics/${clinicId}/confirmLinks/${token}`), { response: { choice, at: serverTimestamp() }, status: "respondido" });
      }
      setDone(choice);
    } catch (cause) {
      setError(errorMessage(cause));
    }
    setPending(null);
  }

  const data = link.data;
  if (link.loading) return <LoadingBlock />;
  if (!data || data.expiresAt < now) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>Este link não é mais válido. Fale com a clínica para confirmar o seu horário.</AlertDescription>
      </Alert>
    );
  }
  const answered = done ?? data.response?.choice ?? null;
  if (answered) {
    return (
      <div className="grid gap-3 rounded-2xl border bg-card p-5">
        <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
          <CircleCheck className="size-5" />
        </div>
        <h2 className="font-heading text-xl font-semibold">Resposta enviada</h2>
        <p className="text-sm text-muted-foreground">{DONE_TEXT[answered]}</p>
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1 rounded-2xl border bg-card p-5 break-words">
        <div className="mb-2 flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <CalendarCheck className="size-5" />
        </div>
        <p className="font-medium">{data.procedureName}</p>
        <p className="text-sm">
          <span className="first-letter:uppercase">{formatDateLong(data.date)}</span> às <strong>{data.start}</strong>
        </p>
        <p className="text-sm text-muted-foreground">
          {data.clinicName} · com {data.professionalName}
        </p>
      </div>
      <div className="grid gap-2">
        <Button className="h-11 text-base" disabled={pending !== null} onClick={() => answer("confirmar")}>
          {pending === "confirmar" && <Spinner />} Confirmar presença
        </Button>
        <Button variant="outline" className="h-11" disabled={pending !== null} onClick={() => answer("remarcar")}>
          {pending === "remarcar" && <Spinner />} Preciso remarcar
        </Button>
        <Button variant="ghost" className="h-11 text-destructive" disabled={pending !== null} onClick={() => answer("cancelar")}>
          {pending === "cancelar" && <Spinner />} Cancelar atendimento
        </Button>
      </div>
    </div>
  );
}

function ConfirmContent() {
  const params = useSearchParams();
  const clinicId = params.get("c") ?? "";
  const token = params.get("t") ?? "";
  const valid = /^[\w-]{10,40}$/.test(clinicId) && /^[a-z0-9]{16,40}$/.test(token);
  return (
    <>
      <AuthHeader title="Confirme seu atendimento" description="Leva 1 toque. Assim a clínica se organiza e você garante o seu horário." />
      <div className="mt-8">
        {valid ? (
          <ConfirmForm key={token} clinicId={clinicId} token={token} />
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

export default function ConfirmPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ConfirmContent />
    </Suspense>
  );
}
