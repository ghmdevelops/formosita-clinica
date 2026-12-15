"use client";

import { ref, serverTimestamp, update } from "firebase/database";
import { CircleAlert, CircleCheck, Star } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AuthHeader, Field, LoadingBlock, SubmitButton } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useValue } from "@/hooks/use-realtime";
import { errorMessage, firebase } from "@/lib/firebase";
import { formatDateLong } from "@/lib/format";
import type { ReviewLink } from "@/lib/types";
import { cn } from "@/lib/utils";

const LABELS = ["", "Ruim", "Poderia melhorar", "Bom", "Muito bom", "Excelente"];

function ReviewForm({ clinicId, token }: { clinicId: string; token: string }) {
  const link = useValue<ReviewLink>(`clinics/${clinicId}/reviewLinks/${token}`);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [publicOk, setPublicOk] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(Date.now);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (rating < 1) return setError("Escolha de 1 a 5 estrelas.");
    setPending(true);
    setError("");
    try {
      await update(ref(firebase().db, `clinics/${clinicId}/reviewLinks/${token}`), {
        status: "respondido",
        response: { rating, ...(comment.trim() ? { comment: comment.trim() } : {}), publicOk, at: serverTimestamp() },
      });
      setDone(true);
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  const data = link.data;
  if (link.loading) return <LoadingBlock />;
  if (!data || data.expiresAt < now) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>Este link de avaliação não é mais válido.</AlertDescription>
      </Alert>
    );
  }
  if (done || data.status === "respondido") {
    return (
      <div className="grid gap-3 rounded-2xl border bg-card p-5">
        <div className="flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
          <CircleCheck className="size-5" />
        </div>
        <h2 className="font-heading text-xl font-semibold">Obrigada pela avaliação!</h2>
        <p className="text-sm text-muted-foreground">Ela ajuda a {data.clinicName} a cuidar cada vez melhor de você.</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-5">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="rounded-2xl border bg-card p-4 text-sm break-words">
        <p className="font-medium">{data.procedureName}</p>
        <p className="text-muted-foreground">
          <span className="first-letter:uppercase">{formatDateLong(data.date)}</span> · com {data.professionalName}
        </p>
      </div>
      <div className="grid gap-2">
        <p className="text-sm font-medium">Como foi o seu atendimento?</p>
        <div className="flex gap-1" role="radiogroup" aria-label="Nota de 1 a 5 estrelas">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} estrela(s)`}
              onClick={() => setRating(value)}
              className="rounded-md p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star className={cn("size-9", value <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
            </button>
          ))}
        </div>
        {rating > 0 && <p className="text-sm text-muted-foreground">{LABELS[rating]}</p>}
      </div>
      <Field label="Quer contar mais? (opcional)">
        {(id) => <Textarea id={id} rows={3} maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} />}
      </Field>
      <div className="flex items-start gap-2">
        <Checkbox id="public-ok" checked={publicOk} onCheckedChange={(value) => setPublicOk(value === true)} className="mt-0.5" />
        <Label htmlFor="public-ok" className="text-sm leading-snug font-normal">
          Autorizo exibir minha avaliação no site, só com meu primeiro nome.
        </Label>
      </div>
      <SubmitButton pending={pending} className="h-11 w-full text-base">
        Enviar avaliação
      </SubmitButton>
    </form>
  );
}

function ReviewContent() {
  const params = useSearchParams();
  const clinicId = params.get("c") ?? "";
  const token = params.get("t") ?? "";
  const valid = /^[\w-]{10,40}$/.test(clinicId) && /^[a-z0-9]{16,40}$/.test(token);
  return (
    <>
      <AuthHeader title="Avalie seu atendimento" description="Leva 20 segundos e ajuda muito a clínica a melhorar." />
      <div className="mt-8">
        {valid ? (
          <ReviewForm key={token} clinicId={clinicId} token={token} />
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

export default function ReviewPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ReviewContent />
    </Suspense>
  );
}
